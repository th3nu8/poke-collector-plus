#!/usr/bin/env bash
# Installs or updates Poke Collector Plus as a service. Run as root from the unzipped folder.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run this with sudo."; exit 1; }
NODE="$(command -v node || true)"
if [ -z "$NODE" ] || ! "$NODE" -e 'const[a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||a===22&&b>=13?0:1)'; then
  echo "This needs Node 22.13 or newer. Yours: $([ -n "$NODE" ] && "$NODE" -v || echo none). Install it, then run this again."; exit 1; fi
SRC="$(cd "$(dirname "$0")" && pwd)"; APP=/opt/poke-collector-plus; VAR=/var/lib/poke-collector-plus
id pokeplus >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin pokeplus
mkdir -p "$APP" "$VAR"
if [ "$SRC" != "$APP" ]; then rm -rf "$APP/public" "$APP/data"; cp -r "$SRC/public" "$SRC/data" "$SRC/server.mjs" "$SRC/.env.example" "$APP/"; fi
[ -f "$APP/.env" ] || cp "$APP/.env.example" "$APP/.env"
chown -R root:pokeplus "$APP"; chmod -R u=rwX,g=rX,o= "$APP"; chown -R pokeplus:pokeplus "$VAR"; chmod 700 "$VAR"
cat > /etc/systemd/system/poke-collector-plus.service <<UNIT
[Unit]
Description=Poke Collector Plus
After=network-online.target
Wants=network-online.target
[Service]
User=pokeplus
WorkingDirectory=$APP
EnvironmentFile=$APP/.env
Environment=DATA_DIR=$VAR NODE_NO_WARNINGS=1
ExecStart=$(readlink -f "$NODE") $APP/server.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=$VAR
PrivateTmp=true
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload; systemctl enable poke-collector-plus >/dev/null 2>&1; systemctl restart poke-collector-plus
PORT="$(sed -n 's/^PORT=//p' "$APP/.env")"; PORT="${PORT:-3377}"
for _ in $(seq 20); do curl -fs "http://127.0.0.1:$PORT/health" >/dev/null 2>&1 && { echo "Running at http://127.0.0.1:$PORT. Point your Cloudflare tunnel there, then create your account."; exit 0; }; sleep .5; done
echo "It did not start. See: journalctl -u poke-collector-plus -n 50"; exit 1
