#!/bin/sh
set -eu
image=${1:?pass a locally built image}
arch=${2:-amd64}
case "$arch" in amd64|arm64) ;; *) exit 2 ;; esac
base=$(CDPATH='' cd "$(dirname "$0")" && pwd)
id="fc-verify-$arch-$(date +%s)-$$"
vol="$id-data"
created=0
instance=0
stop_check(){
  if [ "$instance" = 1 ]; then
    docker rm -f "$id" >/dev/null
    instance=0
  fi
}
cleanup(){
  stop_check
  if [ "$created" = 1 ]; then docker volume rm "$vol" >/dev/null; fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM
docker volume create --label "fc.check=$id" "$vol" >/dev/null
created=1
for phase in first restart; do
  docker run --pull never --platform "linux/$arch" -d --init --name "$id" --label "fc.check=$id" \
    --network none --cap-drop ALL --security-opt=no-new-privileges --read-only \
    --tmpfs /tmp:rw,mode=1777,size=512m -v "$vol:/app/.demo-data" \
    --mount "type=bind,src=$base/checks,dst=/app/.fc-check,readonly" \
    -e FC_PUBLIC_ORIGIN=https://fc-test.invalid -e FC_IDENTITY_SECRET=offline-assertion-fixture-for-persistent-smoke "$image" >/dev/null
  instance=1
  docker exec "$id" node .fc-check/smoke.mjs "$phase" || { docker logs --tail 12 "$id"; exit 1; }
  if [ "$phase" = first ]; then
    docker exec -e FC_PROBE_PREVIEW=1 "$id" node .fc-check/media.mjs
    if [ -n "${FC_EVIDENCE:-}" ]; then
      mkdir -p "$FC_EVIDENCE"
      for file in $(docker exec "$id" sh -c 'ls /tmp/title-*.png'); do
        docker exec "$id" cat "$file" > "$FC_EVIDENCE/$arch-$(basename "$file")"
      done
    fi
  fi
  docker stop -t 12 "$id" >/dev/null
  stop_check
done
docker run --rm --name "$id-business" --pull never --platform "linux/$arch" --init --network none \
  --cap-drop ALL --security-opt=no-new-privileges --read-only --tmpfs /tmp:rw,mode=1777,size=512m \
  --mount "type=bind,src=$base/checks,dst=/app/.fc-check,readonly" \
  --mount "type=bind,src=$base/checks/offline.json,dst=/etc/flowcommerce/credentials/niguang.json,readonly" \
  "$image" node .fc-check/business.mjs
