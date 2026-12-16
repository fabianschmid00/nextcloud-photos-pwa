# Lens: semantic photo search for Memories

A small service that implements the Memories "Lens" protocol. Memories forwards free-text searches to it; the app shows the results above the people/places/things matches.

## How it works

- A multilingual CLIP model (`open_clip` `xlm-roberta-base-ViT-B-32`, weights `laion5b_s13b_b90k`) turns every photo into a 512-number vector once. The vectors are stored in SQLite (float16).
- A search text is turned into a vector by the text half of the same model. Photos are ranked by cosine similarity. Because the text encoder is XLM-RoBERTa, German and English (and many other languages) work without translation.
- New and changed photos arrive through Memories (`/v1/index`, `/v1/index/{id}`); in addition the service walks `lens/scan` every hour to catch anything missed.
- Results are filtered to the folders Memories sends with each request, so users only see their own photos.

CLIP scores are relative: good matches are often only a few hundredths above poor ones. The app therefore keeps the results within 0.045 of the best hit.

## Search by picture

Besides the Memories protocol the service offers `POST /v1/similar` (`{fileid, limit}`: photos that look like an indexed photo) and `POST /v1/search_image?limit=` (the picture as request body). Memories doesn't use these; the Fotos app calls them from its own endpoints (`/apps/fotopwa/api/similar/{fileid}`, `/apps/fotopwa/api/similar-image`) and drops every hit the user can't open.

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
   If the service sits next to Nextcloud on the same network, use the LAN address so photos don't travel through a proxy or tunnel. With a self-signed certificate on the server, keep TLS checking on by trusting exactly that certificate and naming one of the names it contains:
   ```
   NC_URL=https://192.168.1.50
   NC_CA=/etc/lens/nextcloud-origin.pem
   NC_TLS_NAME=nextcloud
   ```
4. Run `lens.py serve` (systemd unit below) and point Memories at it:
   `occ config:system:set memories.lens.daemon_url --value=http://<host>:8790`

The first indexing pass is slow on a small CPU (about 1–2 photos/s). It can run on a PC with a GPU instead: `lens.py bulk` with the same environment writes the database, which you then copy to `LENS_DB` on the server.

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
