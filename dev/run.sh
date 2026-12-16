#!/usr/bin/env bash
# Screenshot/interaction test of the Fotos app on a simulated iPhone (Playwright WebKit in Docker).
# Needs: a Nextcloud test container (default name nc-pwatest, reachable at $NC_URL) with Memories and this
# repo mounted as custom_apps/fotopwa; the test user's password in $SECRETS/admin; docker image $PW_IMAGE
# (mcr.microsoft.com/playwright/python + pip playwright). Usage: dev/run.sh main viewer collections ...
set -e
DIR=$(cd "$(dirname "$0")" && pwd)
NC_CONTAINER=${NC_CONTAINER:-nc-pwatest}
SECRETS=${SECRETS:-$HOME/.config/fotopwa-test}
OUT=${OUT:-/tmp/fotos-shots}
PW_IMAGE=${PW_IMAGE:-pw-local}
mkdir -p "$OUT"
python3 "$DIR/../build.py" >/dev/null
docker exec -u www-data "$NC_CONTAINER" php occ upgrade >/dev/null 2>&1 || true
docker exec "$NC_CONTAINER" apache2ctl graceful 2>/dev/null; sleep 1
docker run --rm --network host -e NC_URL -e NC_USER -v "$DIR":/t:ro -v "$SECRETS":/secrets:ro -v "$OUT":/out "$PW_IMAGE" python3 /t/shots.py "$@"
