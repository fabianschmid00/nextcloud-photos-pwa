#!/usr/bin/env python3
"""Lens daemon for Nextcloud Memories: semantic ("ice cream", "Eis am Strand") photo search.

Implements the daemon side of Memories' Lens protocol:
  POST   /v1/index          {fileid, parent_id}         Memories: a photo was (re)indexed
  DELETE /v1/index/{fileid}                             Memories: a photo was deleted
  POST   /v1/search         {text, folders, limit}      Memories: search request of a user
It fetches photos from Memories (GET /apps/memories/lens/file/{id}, as the Lens service account),
embeds them with a multilingual CLIP model (German and English queries) and keeps the vectors in SQLite.
A reconciliation loop walks Memories' catalog (POST /apps/memories/lens/scan) to catch up on everything.

  lens.py serve   API + reconciliation + embedding (the normal mode)
  lens.py bulk    one full reconciliation pass, then exit (e.g. first run on a machine with a GPU)
Config via environment: NC_URL, NC_CA + NC_TLS_NAME (LAN access with a pinned certificate), NC_USER, NC_PASS, LENS_DB, LENS_PORT, LENS_ALLOW (comma-separated client IPs),
LENS_TOKEN (shared secret every caller must send), LENS_TLS_CERT + LENS_TLS_KEY (serve HTTPS).
"""
import asyncio, base64, hmac, io, json, logging, os, queue, sqlite3, sys, threading, time
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import open_clip
import requests
import torch
from PIL import Image, ImageOps

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except ImportError:
    pass

# Decompression bombs: Pillow refuses images above twice MAX_IMAGE_PIXELS when it reads the header (the library has
# photos of up to ~110 MP, which open fine), and decode() refuses anything that would still be above DECODE_MAX
# pixels after JPEG's reduced-size decoding, before a single pixel is decoded.
Image.MAX_IMAGE_PIXELS = int(os.environ.get("LENS_MAX_PIXELS", "120000000"))
DECODE_MAX = int(os.environ.get("LENS_DECODE_MAX", "50000000"))
decode_slots = threading.BoundedSemaphore(2)  # full decodes at once (each can take a few hundred MB)


class TooLarge(ValueError):
    pass


def decode(data, size):
    """Untrusted image bytes -> oriented RGB image, decoded at about `size` px where the format allows (JPEG).
    Returns (image, (w, h) of the original as displayed)."""
    im = Image.open(io.BytesIO(data))  # header only
    w, h = im.size
    if im.getexif().get(0x0112, 1) in (5, 6, 7, 8):  # rotated by EXIF orientation
        w, h = h, w
    im.draft("RGB", (size, size))  # fast reduced-size JPEG decode
    if im.size[0] * im.size[1] > DECODE_MAX:
        raise TooLarge(f"image too large: {w}x{h}")
    with decode_slots:
        return ImageOps.exif_transpose(im).convert("RGB"), (w, h)

# any open_clip model; default = multilingual SigLIP 2 (German + English queries). Changing it needs a new LENS_DB.
MODEL = os.environ.get("LENS_MODEL", "ViT-L-16-SigLIP2-256")
PRETRAINED = os.environ.get("LENS_PRETRAINED", "webli")
NC = os.environ.get("NC_URL", "").rstrip("/")
AUTH = (os.environ.get("NC_USER", "lens"), os.environ.get("NC_PASS", ""))
DB = os.environ.get("LENS_DB", "/var/lib/lens/lens.db")
PORT = int(os.environ.get("LENS_PORT", "8790"))
ALLOW = {x.strip() for x in os.environ.get("LENS_ALLOW", "127.0.0.1").split(",") if x.strip()}
HOST = os.environ.get("LENS_HOST", "0.0.0.0")
# Shared secret: callers send "Authorization: Bearer <token>" (the Fotos app) or Basic auth with the token as password
# (Memories, from userinfo in memories.lens.daemon_url). Unset = transition mode: no token needed and requests
# without folders are still answered, so Lens and the Fotos app can be updated in either order.
TOKEN = os.environ.get("LENS_TOKEN", "")
TLS_CERT, TLS_KEY = os.environ.get("LENS_TLS_CERT"), os.environ.get("LENS_TLS_KEY")
MAX_BODY = 16_000_000  # bytes per request (a search picture of up to 8 MB arrives base64-encoded in JSON)
SCAN_EVERY = int(os.environ.get("LENS_SCAN_EVERY", "3600"))
FETCHERS = int(os.environ.get("LENS_FETCHERS", "8" if torch.cuda.is_available() else "2"))
BATCH = int(os.environ.get("LENS_BATCH", "64" if torch.cuda.is_available() else "8"))
log = logging.getLogger("lens")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

dev = "cuda" if torch.cuda.is_available() else "cpu"
torch.set_num_threads(max(1, os.cpu_count() or 1))
WEIGHTS = os.environ.get("LENS_WEIGHTS")  # optional local bf16 state dict: low memory (small servers)
if WEIGHTS and dev == "cpu":
    # Load straight into place (no second fp32 copy while loading). The text tower runs in fp32 (searches
    # must be fast: bf16 matmuls are slow on most CPUs), its big token table and the image tower stay bf16
    # (image vectors are made in the background, only for new photos).
    with torch.device("meta"):
        model = open_clip.create_model(MODEL, pretrained=None, device="meta")
    model.load_state_dict(torch.load(WEIGHTS, mmap=True, weights_only=True), assign=True)
    for name, part in model.text.named_children():  # one part at a time, the token table stays bf16
        if name != "token_embedding":
            part.float()
    for name, prm in model.text.named_parameters(recurse=False):
        prm.data = prm.data.float()
    _pc = open_clip.get_pretrained_cfg(MODEL, PRETRAINED)
    preprocess = open_clip.image_transform(model.visual.image_size, is_train=False, mean=_pc.get("mean"), std=_pc.get("std"),
                                           interpolation=_pc.get("interpolation"), resize_mode=_pc.get("resize_mode"))
else:
    model, _, preprocess = open_clip.create_model_and_transforms(MODEL, pretrained=PRETRAINED, device=dev)
model.eval()
VDT = next(model.visual.parameters()).dtype  # images must come in the image tower's dtype
LOGIT_SCALE = float(model.logit_scale.exp()) if hasattr(model, "logit_scale") else 100.0
# SigLIP models are trained with a sigmoid, so sigmoid(scale * cos + bias) is a real "does this text match" probability:
# results can be cut at an absolute level instead of "close to the best hit" (absent things then give no results).
LOGIT_BIAS = float(model.logit_bias) if getattr(model, "logit_bias", None) is not None else None
TEXT_MIN = float(os.environ.get("LENS_TEXT_MIN", "0.01"))  # min. match probability for text search (SigLIP)
TEXT_FALLBACK = 12  # nothing above TEXT_MIN: show the best few anyway
tokenizer = open_clip.get_tokenizer(MODEL)
http = requests.Session()
http.auth = AUTH
if os.environ.get("NC_CA"):
    # Reach Nextcloud over the LAN (NC_URL=https://<LAN IP>) while still verifying TLS fully:
    # trust exactly the server's own certificate (NC_CA) and check it for the name in that
    # certificate (NC_TLS_NAME) instead of the IP.
    from requests.adapters import HTTPAdapter

    class _PinnedAdapter(HTTPAdapter):
        def init_poolmanager(self, *a, **kw):
            kw["assert_hostname"] = os.environ.get("NC_TLS_NAME") or None
            super().init_poolmanager(*a, **kw)

    http.verify = os.environ["NC_CA"]
    http.mount(NC.rstrip("/") + "/", _PinnedAdapter(pool_maxsize=32))
http.headers.update({"OCS-APIRequest": "true"})

# ---------------------------------------------------------------- storage
os.makedirs(os.path.dirname(DB) or ".", exist_ok=True)
db = sqlite3.connect(DB, check_same_thread=False)
db.execute("pragma journal_mode=wal")
db.execute("""create table if not exists photos (fileid integer primary key, parent_id integer, etag text, w integer, h integer,
              mimetype text, epoch integer, dayid integer, vec blob)""")
db.execute("create table if not exists meta (k text primary key, v text)")
_m = db.execute("select v from meta where k='model'").fetchone()
if not _m:  # databases from before LENS_MODEL existed hold the old default model's vectors
    _m = ("xlm-roberta-base-ViT-B-32/laion5b_s13b_b90k",) if db.execute("select 1 from photos limit 1").fetchone() else (f"{MODEL}/{PRETRAINED}",)
    db.execute("insert into meta values ('model', ?)", _m); db.commit()
if _m[0] != f"{MODEL}/{PRETRAINED}":
    sys.exit(f"{DB} holds vectors of {_m[0]}, not {MODEL}/{PRETRAINED}: use a new LENS_DB (or set LENS_MODEL/LENS_PRETRAINED back)")
dblock = threading.Lock()


# ---------------------------------------------------------------- topics (zero-shot classification)
# "Things" in the app: each photo is compared with all topics plus some background classes at once (softmax),
# so a topic only gets photos that fit it better than anything else - unlike a plain search, which always
# returns the "closest" photos even if the library has no beach at all. Queried as text "topic:<key>".
TOPICS = {
    "beach": ["a photo of a beach", "a photo of a sandy beach with the sea"],
    "mountains": ["a photo of mountains", "a photo of a mountain landscape"],
    "food": ["a photo of food", "a photo of a meal on a plate"],
    "sunset": ["a photo of a sunset", "a photo of a sunrise sky"],
    "dog": ["a photo of a dog"],
    "cat": ["a photo of a cat"],
    "snow": ["a photo of snow", "a photo of a winter landscape with snow"],
    "flowers": ["a photo of flowers", "a close-up photo of a flower"],
    "forest": ["a photo of a forest", "a photo of trees in a forest"],
    "city": ["a photo of a city street", "a photo of a city skyline"],
    "water": ["a photo of a lake", "a photo of the sea", "a photo of a river"],
    "car": ["a photo of a car"],
    "party": ["a photo of people at a party", "a photo of a celebration"],
    "sports": ["a photo of people doing sports"],
    "kids": ["a photo of a child", "a photo of a baby"],
    "architecture": ["a photo of a building", "a photo of a church", "a photo of architecture"],
    "animals": ["a photo of an animal", "a photo of a bird", "a photo of a wild animal"],
    "plants": ["a photo of plants", "a photo of a garden"],
    "documents": ["a photo of a document", "a photo of a receipt", "a photo of a page of text"],
    "screenshots": ["a screenshot of a phone screen", "a screenshot of an app"],
}
BACKGROUND = ["a photo", "a photo of a person", "a photo of a group of people", "a selfie", "a photo of a room",
              "a photo of an object", "a blurry photo", "a dark photo", "a photo of a street", "a photo of a landscape"]
TOPIC_MIN = float(os.environ.get("LENS_TOPIC_MIN", "0.3"))
_topic_text = None


def topic_matrix():
    global _topic_text
    if _topic_text is None:
        rows = []
        with torch.no_grad():
            for prompts in [*TOPICS.values(), *[[b] for b in BACKGROUND]]:
                e = torch.nn.functional.normalize(model.encode_text(tokenizer(prompts).to(dev)), dim=-1).mean(0)
                rows.append(torch.nn.functional.normalize(e, dim=-1).float().cpu().numpy())
        _topic_text = np.stack(rows)
    return _topic_text


class Index:
    """All vectors in memory for brute-force cosine search (20k photos x 512 floats = 40 MB)."""
    def __init__(self):
        self.lock = threading.Lock()
        self.dirty = True
        self.load()

    def load(self):
        with dblock:
            rows = db.execute("select fileid, parent_id, w, h, etag, mimetype, epoch, dayid, vec from photos where vec is not null").fetchall()
        with self.lock:
            self.meta = rows
            self.ids = np.array([r[0] for r in rows], dtype=np.int64)
            self.parents = np.array([r[1] for r in rows], dtype=np.int64)
            self.vecs = np.stack([np.frombuffer(r[8], dtype=np.float16) for r in rows]).astype(np.float32) if rows else np.zeros((0, 512), np.float32)
            self.dirty = False

    def topic(self, key, folders, limit):
        if self.dirty:
            self.load()
        k = list(TOPICS).index(key)
        with self.lock:
            if getattr(self, "probs_for", None) is not self.vecs:  # classify all photos once per index version
                logits = LOGIT_SCALE * (self.vecs @ topic_matrix().T)
                logits -= logits.max(axis=1, keepdims=True)
                p = np.exp(logits); p /= p.sum(axis=1, keepdims=True)
                self.probs, self.probs_for = p.astype(np.float32), self.vecs
            scores = self.probs[:, k].copy()
            scores[scores < TOPIC_MIN] = -1
            return self._rank(scores, folders, limit)  # same lock: the index can't be reloaded in between

    def search(self, text, folders, limit):
        if text.startswith("topic:") and text[6:] in TOPICS:
            return self.topic(text[6:], folders, limit)
        with torch.no_grad():
            q = model.encode_text(tokenizer([text]).to(dev))
            q = torch.nn.functional.normalize(q, dim=-1)[0].float().cpu().numpy()
        hits = self.nearest(q, folders, limit)
        if LOGIT_BIAS is None:
            return hits
        for h in hits:  # score = match probability
            h["score"] = round(float(1 / (1 + np.exp(-(LOGIT_SCALE * h["score"] + LOGIT_BIAS)))), 6)
        good = [h for h in hits if h["score"] >= TEXT_MIN]
        return good or hits[:TEXT_FALLBACK]

    def close(self, hits):
        """Image-to-image: keep the clearly similar photos (SigLIP similarities sit much higher than CLIP's)."""
        if LOGIT_BIAS is None or not hits:
            return hits
        cut = max(hits[0]["score"] - 0.1, 0.8)
        return [h for h in hits if h["score"] >= cut] or hits[:TEXT_FALLBACK]

    def search_image(self, data, folders, limit):
        """Photos that look like an uploaded image (camera shot, screenshot, any picture)."""
        im, _ = decode(data, 448)  # same reduced decode as the indexer
        with torch.no_grad():
            q = model.encode_image(preprocess(im).unsqueeze(0).to(dev, VDT)).float()
            q = torch.nn.functional.normalize(q, dim=-1)[0].float().cpu().numpy()
        return self.close(self.nearest(q, folders, limit))

    def similar(self, fileid, folders, limit):
        """Photos that look like an already indexed photo; None if that photo is not indexed (yet)."""
        if self.dirty:
            self.load()
        with self.lock:
            pos = np.flatnonzero(self.ids == fileid)
            if not len(pos):
                return None
            q = self.vecs[pos[0]].copy()
        return self.close([x for x in self.nearest(q, folders, limit + 1) if x["fileid"] != fileid][:limit])

    def nearest(self, q, folders, limit):
        if self.dirty:
            self.load()
        with self.lock:
            if not len(self.ids):
                return []
            return self._rank(self.vecs @ q, folders, limit)

    def _rank(self, scores, folders, limit):
        """Best hits among the given folders only (call with self.lock held, scores for the current index)."""
        if not len(self.ids):
            return []
        if folders is not None:
            scores = np.where(np.isin(self.parents, np.array(folders, dtype=np.int64)), scores, -1)
        top = np.argsort(-scores)[:limit]
        out = []
        for i in top:
            if scores[i] < 0:
                break
            fid, _, w, h, etag, mime, epoch, dayid, _ = self.meta[i]
            out.append({"fileid": fid, "score": round(float(scores[i]), 4), "w": w, "h": h, "etag": etag, "mimetype": mime, "epoch": epoch, "dayid": dayid})
        return out

index = Index()

# ---------------------------------------------------------------- embedding pipeline
todo = queue.Queue()          # fileids to fetch
ready = queue.Queue(maxsize=256)  # (fileid, tensor, meta)
pending = set()
plock = threading.Lock()
stats = {"embedded": 0, "failed": 0}


def enqueue(fileid, parent_id=None):
    with plock:
        if fileid in pending:
            return
        pending.add(fileid)
    todo.put((fileid, parent_id))


def fetch(item):
    fileid, parent_id = item
    try:
        r = http.get(f"{NC}/index.php/apps/memories/lens/file/{fileid}", timeout=120)
        if r.status_code == 404:
            delete(fileid)
            return
        if r.status_code in (502, 503, 504):  # maintenance mode during an update, or overloaded: try again later
            threading.Timer(30, enqueue, (fileid, parent_id)).start()
            return
        r.raise_for_status()
        meta = json.loads(base64.b64decode(r.headers.get("X-Memories-Metadata", "") or "e30=") or "{}")
        info = {"parent_id": meta.get("parent_id") or parent_id, "etag": meta.get("etag"),
                "mimetype": meta.get("mimetype") or r.headers.get("Content-Type"), "epoch": meta.get("epoch"), "dayid": meta.get("dayid")}
        try:
            im, (w, h) = decode(r.content, 448)
        except TooLarge as e:  # remember it without a vector, so the hourly scan doesn't fetch it again
            log.warning("fetch %s skipped: %s", fileid, e)
            with dblock:
                db.execute("insert or replace into photos values (?,?,?,?,?,?,?,?,NULL)", (
                    fileid, info["parent_id"], info["etag"], None, None, info["mimetype"], info["epoch"], info["dayid"]))
                db.commit()
            return
        ready.put((fileid, preprocess(im), {**info, "w": w, "h": h}))
    except Exception as e:  # noqa: BLE001 - one bad file must not stop the pipeline
        stats["failed"] += 1
        log.warning("fetch %s failed: %s", fileid, e)
    finally:
        with plock:
            pending.discard(fileid)


def fetcher():
    with ThreadPoolExecutor(FETCHERS) as pool:
        while True:
            pool.submit(fetch, todo.get())
            while pool._work_queue.qsize() > FETCHERS * 2:  # keep memory bounded
                time.sleep(.05)


def embedder():
    while True:
        batch = [ready.get()]
        t0 = time.time()
        while len(batch) < BATCH and time.time() - t0 < .5:
            try:
                batch.append(ready.get(timeout=.1))
            except queue.Empty:
                pass
        with torch.no_grad():
            v = model.encode_image(torch.stack([b[1] for b in batch]).to(dev, VDT)).float()
            v = torch.nn.functional.normalize(v, dim=-1).half().cpu().numpy()
        with dblock:
            db.executemany("insert or replace into photos values (?,?,?,?,?,?,?,?,?)", [
                (fid, m["parent_id"], m["etag"], m["w"], m["h"], m["mimetype"], m["epoch"], m["dayid"], v[i].tobytes())
                for i, (fid, _, m) in enumerate(batch)])
            db.commit()
        stats["embedded"] += len(batch)
        index.dirty = True


# ---------------------------------------------------------------- faces (for Recognize, through the Fotos app)
# Recognize can hand face detection to a Nextcloud TaskProcessing provider ("recognize:image:facerecognition",
# 512-dim buffalo_l embeddings) and keeps doing the clustering, naming and merging itself. The Fotos app is that
# provider and asks this service: InsightFace buffalo_l (RetinaFace/SCRFD detector + ArcFace), far more accurate
# than Recognize's built-in face model. Results are cached per file (also filled in bulk from a GPU machine).
FACE_MAX = 1600
db.execute("create table if not exists faces (fileid integer primary key, etag text, faces text)")
_face_app = None
face_lock = threading.Lock()


def face_app():
    global _face_app
    if _face_app is None:
        from insightface.app import FaceAnalysis
        gpu = dev == "cuda"
        a = FaceAnalysis(name="buffalo_l", root=os.environ.get("LENS_FACE_MODELS", os.path.expanduser("~/.insightface")),
                         allowed_modules=["detection", "recognition"],
                         providers=["CUDAExecutionProvider", "CPUExecutionProvider"] if gpu else ["CPUExecutionProvider"])
        a.prepare(ctx_id=0 if gpu else -1, det_size=(640, 640), det_thresh=0.5)
        _face_app = a
    return _face_app


def detect_faces(im):
    """faces in a PIL image (already oriented): Recognize's format, coordinates relative to the image"""
    im = im.convert("RGB")
    im.thumbnail((FACE_MAX, FACE_MAX))
    arr = np.asarray(im)[:, :, ::-1].copy()
    H, W = arr.shape[:2]
    with face_lock:
        found = face_app().get(arr)
    return [{"x": round(float(f.bbox[0]) / W, 5), "y": round(float(f.bbox[1]) / H, 5),
             "width": round(float(f.bbox[2] - f.bbox[0]) / W, 5), "height": round(float(f.bbox[3] - f.bbox[1]) / H, 5),
             "score": round(float(f.det_score), 4), "vector": [round(float(v), 6) for v in f.normed_embedding]} for f in found]


FACE_MIN = float(os.environ.get("LENS_FACE_MIN", "0.6"))  # detector score; below it mostly food, patterns, backs of heads


def faces_for(fileid):
    faces = _faces_for(fileid)
    return None if faces is None else [f for f in faces if f["score"] >= FACE_MIN]


def _faces_for(fileid):
    with dblock:
        row = db.execute("select faces from faces where fileid=?", (fileid,)).fetchone()
    if row:
        return json.loads(row[0])
    r = http.get(f"{NC}/index.php/apps/memories/lens/file/{fileid}", timeout=120)
    if r.status_code == 404:
        return None
    r.raise_for_status()
    meta = json.loads(base64.b64decode(r.headers.get("X-Memories-Metadata", "") or "e30=") or "{}")
    try:
        im, _ = decode(r.content, FACE_MAX)
    except TooLarge as e:
        log.warning("faces %s skipped: %s", fileid, e)
        return None
    faces = detect_faces(im)
    with dblock:
        db.execute("insert or replace into faces values (?,?,?)", (fileid, meta.get("etag"), json.dumps(faces)))
        db.commit()
    return faces


def delete(fileid):
    with dblock:
        db.execute("delete from photos where fileid=?", (fileid,))
        db.execute("delete from faces where fileid=?", (fileid,))
        db.commit()
    index.dirty = True


def reconcile():
    """Walk Memories' catalog once: embed new/changed photos, drop photos that no longer exist."""
    n_new = 0
    while True:
        for attempt in range(6):  # the small server sometimes answers busy/odd errors under load
            try:
                r = http.post(f"{NC}/index.php/apps/memories/lens/scan", timeout=120)
            except requests.RequestException as e:
                log.warning("scan: %s", e)
                time.sleep(5 * (attempt + 1))
                continue
            if r.status_code < 400 or r.status_code in (401, 403):
                break
            log.warning("scan: HTTP %s, retrying", r.status_code)
            time.sleep(5 * (attempt + 1))
        r.raise_for_status()
        b = r.json()
        files = b["files"]
        lo, hi = b["start"], b["end"]
        with dblock:
            q = "select fileid, etag, parent_id from photos where fileid >= ?" + (" and fileid <= ?" if hi is not None else "")
            known = {row[0]: row for row in db.execute(q, (lo, hi) if hi is not None else (lo,))}
        seen = set()
        for f in files:
            if f["isvideo"]:
                continue
            seen.add(f["fileid"])
            k = known.get(f["fileid"])
            if not k or k[1] != f["etag"]:
                enqueue(f["fileid"], f["parentid"])
                n_new += 1
            elif k[2] != f["parentid"]:  # moved: update folder without re-embedding
                with dblock:
                    db.execute("update photos set parent_id=? where fileid=?", (f["parentid"], f["fileid"]))
                    db.commit()
                index.dirty = True
        for fid in set(known) - seen:
            delete(fid)
        if b["done"]:
            return n_new


def scan_loop():
    while True:
        try:
            n = reconcile()
            log.info("reconcile: %d photos queued", n)
        except Exception as e:  # noqa: BLE001
            log.warning("reconcile failed: %s", e)
        time.sleep(SCAN_EVERY)


def start_workers():
    threading.Thread(target=fetcher, daemon=True).start()
    threading.Thread(target=embedder, daemon=True).start()


# ---------------------------------------------------------------- HTTP API
def serve():
    from fastapi import FastAPI, Request
    from fastapi.responses import JSONResponse
    import uvicorn

    app = FastAPI()

    def token_ok(request):
        if not TOKEN:
            return True
        auth = request.headers.get("authorization", "")
        scheme, _, cred = auth.partition(" ")
        given = ""
        if scheme.lower() == "bearer":
            given = cred.strip()
        elif scheme.lower() == "basic":  # Memories: https://lens:<token>@host:port as daemon_url
            try:
                given = base64.b64decode(cred.strip(), validate=True).decode().partition(":")[2]
            except ValueError:
                given = ""
        return hmac.compare_digest(given.encode(), TOKEN.encode())

    @app.middleware("http")
    async def only_allowed(request: Request, call_next):
        host = request.client.host if request.client else None
        if host not in ALLOW:
            return JSONResponse({"message": "forbidden"}, status_code=403)
        # /v1/status (counts only) stays open to local health checks on the Lens host itself
        if not token_ok(request) and not (request.url.path == "/v1/status" and host in ("127.0.0.1", "::1")):
            return JSONResponse({"message": "unauthorized"}, status_code=401)
        size = request.headers.get("content-length")
        if request.method in ("POST", "PUT") and (size is None or not size.isdigit() or int(size) > MAX_BODY):
            return JSONResponse({"message": f"send a body of at most {MAX_BODY} bytes with a Content-Length"}, status_code=413)
        return await call_next(request)

    def scope(body):
        """Folders to search in: always required once LENS_TOKEN is set, so results never depend on other
        users' photos (ranking and cut-offs only ever see the caller's own folders)."""
        folders = body.get("folders")
        if folders is None:
            if TOKEN:
                raise ValueError("folders missing")
            return None
        return [int(x) for x in folders]

    @app.post("/v1/index")
    async def add(body: dict):
        enqueue(int(body["fileid"]), body.get("parent_id"))
        return {"ok": True}

    @app.delete("/v1/index/{fileid}")
    async def remove(fileid: int):
        delete(fileid)
        return {"ok": True}

    @app.post("/v1/search")
    def search(body: dict):
        text = str(body.get("text", "")).strip()
        if not text:
            return JSONResponse({"message": "empty"}, status_code=400)
        try:
            folders = scope(body)
        except (ValueError, TypeError):
            return JSONResponse({"message": "folders missing"}, status_code=400)
        return {"hits": index.search(text, folders, max(1, min(500, int(body.get("limit", 50)))))}

    def _limit(v):
        return max(1, min(2000, int(v or 50)))

    @app.post("/v1/faces")
    def faces(body: dict):
        """{fileids: [...]} -> {faces: {fileid: [face, ...] | null}} (null: file not found or not readable)"""
        out = {}
        for fid in [int(x) for x in body.get("fileids", [])][:1000]:
            try:
                out[str(fid)] = faces_for(fid)
            except Exception as e:  # noqa: BLE001 - one bad file must not fail the whole batch
                log.warning("faces %s failed: %s", fid, e)
                out[str(fid)] = None
        return {"faces": out}

    @app.post("/v1/similar")
    def similar(body: dict):
        try:
            folders = scope(body)
        except (ValueError, TypeError):
            return JSONResponse({"message": "folders missing"}, status_code=400)
        hits = index.similar(int(body["fileid"]), folders, _limit(body.get("limit")))
        if hits is None:
            return JSONResponse({"message": "not indexed"}, status_code=404)
        return {"hits": hits}

    @app.post("/v1/search_image")
    async def search_image(request: Request, limit: int = 50):
        """JSON {image: base64, folders, limit}; the picture alone as the body (no folders) only in transition mode."""
        data = await request.body()
        folders = None
        if request.headers.get("content-type", "").startswith("application/json"):
            try:
                body = json.loads(data)
                data = base64.b64decode(body.get("image") or "", validate=True)
                folders = scope(body)
                limit = body.get("limit", limit)
            except (ValueError, TypeError, AttributeError):
                return JSONResponse({"message": "send {image, folders, limit}"}, status_code=400)
        elif TOKEN:
            return JSONResponse({"message": "folders missing"}, status_code=400)
        if not data:
            return JSONResponse({"message": "send one image"}, status_code=400)
        try:
            hits = await asyncio.to_thread(index.search_image, data, folders, _limit(limit))
        except Exception as e:  # noqa: BLE001
            return JSONResponse({"message": f"not an image: {e}"}, status_code=400)
        return {"hits": hits}

    @app.get("/v1/status")
    async def status():
        return {"photos": int(len(index.ids)), "queued": todo.qsize() + ready.qsize(), **stats, "device": dev, "model": MODEL}

    start_workers()
    threading.Thread(target=scan_loop, daemon=True).start()
    if not TOKEN:
        log.warning("LENS_TOKEN is not set: requests are not authenticated (transition mode)")
    # proxy_headers off: the client address must come from the connection, never from X-Forwarded-For
    uvicorn.run(app, host=HOST, port=PORT, log_level="warning", proxy_headers=False,
                ssl_certfile=TLS_CERT or None, ssl_keyfile=TLS_KEY or None)


def bulk():
    start_workers()
    n = reconcile()
    log.info("bulk: %d photos to embed", n)
    t0 = time.time()
    while todo.qsize() or ready.qsize() or pending:
        time.sleep(5)
        done = stats["embedded"] + stats["failed"]
        rate = done / max(1, time.time() - t0)
        log.info("bulk: %d/%d done (%d failed), %.1f/s, ~%d min left", done, n, stats["failed"], rate, (n - done) / max(rate, .01) / 60)
    time.sleep(2)
    log.info("bulk finished: %d embedded, %d failed", stats["embedded"], stats["failed"])


if __name__ == "__main__":
    {"serve": serve, "bulk": bulk}[sys.argv[1] if len(sys.argv) > 1 else "serve"]()
