# Lens: semantic photo search for Memories

A small service that implements the Memories "Lens" protocol. Memories forwards free-text searches to it; the app shows the results above the people/places/things matches.

## How it works

- An image–text model (default: SigLIP 2 `ViT-L-16-SigLIP2-256`, weights `webli`, via `open_clip`) turns every photo into a 1024-number vector once. The vectors are stored in SQLite (float16). Another model can be chosen with `LENS_MODEL`/`LENS_PRETRAINED`; a database only ever holds one model's vectors (the service refuses to start on a mismatch, use a new `LENS_DB`).
- A search text is turned into a vector by the text half of the same model; the multilingual text encoder understands German and English without translation.
- SigLIP is trained with a sigmoid, so `sigmoid(scale · cos + bias)` is a real match probability: text searches keep hits above `LENS_TEXT_MIN` (default 0.01, checked on ~44,000 photos: above it hits were real, below mostly noise), otherwise the best 12. A search for something that isn't in the library therefore shows (almost) nothing. "Similar photos" keep hits within 0.1 of the best one (at least 0.8 cosine).
- New and changed photos arrive through Memories (`/v1/index`, `/v1/index/{id}`); in addition the service walks `lens/scan` every hour to catch anything missed.
- Results are filtered to the folders Memories (or the Fotos app) sends with each request, before ranking and cut-offs, so users only see their own photos and other users' photos never change which ones they get. Once `LENS_TOKEN` is set, search requests without folders are refused.
- Pictures are decoded at reduced size where the format allows (JPEG); anything that would still be above `LENS_DECODE_MAX` pixels (default 50 million) is refused before decoding, so a small "decompression bomb" can't eat the server's memory.

## Faces for Recognize

`POST /v1/faces` (`{fileids}`) returns faces per photo in Recognize's format (relative box, score, 512-number vector) from InsightFace `buffalo_l` (SCRFD detector + ArcFace). The Fotos app registers a TaskProcessing provider for Recognize's `recognize:image:facerecognition` task that calls it, so Recognize keeps clustering, naming and merging but gets far better detections and vectors. Enable with `occ config:app:set recognize taskprocessing.enabled --value=true`, then `occ recognize:reset-faces` and `occ recognize:recrawl`. Faces with a detector score below `LENS_FACE_MIN` (default 0.6) are left out: below it they were mostly food, patterns and backs of heads, which Recognize would group into a junk "person". Models are looked up under `LENS_FACE_MODELS` (default `~/.insightface`, containing `models/buffalo_l`). Note the `buffalo_l` models are licensed for non-commercial use only.

## Search by picture

Besides the Memories protocol the service offers `POST /v1/similar` (`{fileid, folders, limit}`: photos that look like an indexed photo) and `POST /v1/search_image` (`{image: <base64>, folders, limit}`). Memories doesn't use these; the Fotos app calls them from its own endpoints (`/apps/fotopwa/api/similar/{fileid}`, `/apps/fotopwa/api/similar-image`) with the user's timeline folders (the same ones Memories sends for a text search) and also drops every hit the user can't open.

## Setup

1. Create a Nextcloud user for the service (no admin rights) and an app password for it:
   ```sh
   occ user:add --password-from-env lens
   occ user:auth-tokens:add lens
   occ config:system:set memories.lens.service_user --value=lens
   ```
2. Install on a host Nextcloud can reach:
   ```sh
   python3 -m venv /opt/lens/venv
   /opt/lens/venv/bin/pip install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt
   # torch and torchvision must be a matching pair from the CPU index, e.g. torch==2.14.* torchvision==0.29.2
   ```
3. Environment (e.g. `/etc/lens/lens.env`):
   ```
   NC_URL=https://cloud.example.com
   NC_USER=lens
   NC_PASS=<app password>
   LENS_DB=/var/lib/lens/lens.db
   LENS_ALLOW=127.0.0.1,<Nextcloud server IP>
   ```
   `LENS_ALLOW` is checked against the connection's address (forwarded headers are ignored).
   On a server with little memory (the SigLIP 2 model needs about 3.5 GB in float32, and twice that while loading) save the weights once as bfloat16 on a bigger machine and point `LENS_WEIGHTS` at the file; the service then loads them in place (about 2 GB), keeps the text half in float32 so searches stay fast and makes image vectors in bfloat16:
   ```python
   import torch, open_clip
   m, _, _ = open_clip.create_model_and_transforms("ViT-L-16-SigLIP2-256", pretrained="webli")
   torch.save({k: v.bfloat16() if v.is_floating_point() else v for k, v in m.state_dict().items()}, "siglip2-l16-256-bf16.pt")
   ```
   If the service sits next to Nextcloud on the same network, use the LAN address so photos don't travel through a proxy or tunnel. With a self-signed certificate on the server, keep TLS checking on by trusting exactly that certificate and naming one of the names it contains:
   ```
   NC_URL=https://192.168.1.50
   NC_CA=/etc/lens/nextcloud-origin.pem
   NC_TLS_NAME=nextcloud
   ```
4. Run `lens.py serve` (systemd unit below) and point Memories at it:
   `occ config:system:set memories.lens.daemon_url --value=http://<host>:8790`

### Token and HTTPS (when Lens runs on another host)

Without them, anything that can send from an allowed IP can query every user's photos and faces, and searches cross the network in clear text. Lens checks a shared secret on every request (except `/v1/status` from the Lens host itself) and can serve HTTPS with its own certificate:

```sh
# on the Lens host: certificate for the address Nextcloud uses, and a random token
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 3650 -subj /CN=lens \
  -addext "subjectAltName=IP:<Lens IP>,IP:127.0.0.1" -keyout /etc/lens/lens.key -out /etc/lens/lens.crt
chown root:lens /etc/lens/lens.key && chmod 640 /etc/lens/lens.key
```
```
LENS_TOKEN=<random token, e.g. openssl rand -hex 32>
LENS_TLS_CERT=/etc/lens/lens.crt
LENS_TLS_KEY=/etc/lens/lens.key
```
On the Nextcloud server, trust exactly that certificate and put the token into the URL (Memories can only send it that way; it becomes Basic auth, the Fotos app sends it as a Bearer header):
```sh
occ security:certificates:import lens.crt
occ config:system:set memories.lens.daemon_url --value="https://lens:<token>@<Lens IP>:8790"
```
While `LENS_TOKEN` is unset, Lens accepts requests without a token and without folders (the behaviour of older versions), so the service and the Fotos app can be updated in any order; set the token once both are updated.

The first indexing pass is slow on a small CPU (a few seconds per photo). It can run on a PC with a GPU instead: `lens.py bulk` with the same environment writes the database, which you then copy to `LENS_DB` on the server.

```ini
[Unit]
Description=Memories Lens
After=network-online.target

[Service]
User=lens
EnvironmentFile=/etc/lens/lens.env
Environment=HF_HOME=/var/lib/lens/hf
ExecStart=/opt/lens/venv/bin/python /opt/lens/lens.py serve
Restart=on-failure

[Install]
WantedBy=multi-user.target
```
