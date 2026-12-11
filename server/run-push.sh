#!/usr/bin/env bash
# ============================================================
#  Luna — servidor de notificações push (Web Push / VAPID)
#
#  Sobe o servidor Node + o tunnel público do Cloudflare e
#  publica a URL em push-config.json (no repositório), para que
#  a PWA sempre encontre o servidor certo.
#
#  Uso:  ./run-push.sh
#  Logs: ~/.local/state/luna-push/{server,tunnel}.log
# ============================================================
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"
PORT="${PORT:-8787}"
LOG_DIR="${XDG_STATE_HOME:-$HOME/.local/state}/luna-push"
DATA_DIR="${LUNA_PUSH_DATA_DIR:-$HOME/.config/luna-push}"
mkdir -p "$LOG_DIR" "$DATA_DIR"

log() { echo "[$(date +%H:%M:%S)] $*"; }

# ---------- limpa processos antigos ----------
for pat in "server/server.js" "node server.js" "cloudflared tunnel --url http://127.0.0.1:$PORT"; do
  pkill -f "$pat" 2>/dev/null || true
done
sleep 2

# garante que a porta está livre (sobra de execuções anteriores)
for i in $(seq 1 10); do
  if ! (exec 3<>/dev/tcp/127.0.0.1/"$PORT") 2>/dev/null; then break; fi
  log "Porta $PORT ainda ocupada, aguardando..."
  sleep 1
done

# ---------- servidor ----------
log "Iniciando servidor de push na porta $PORT"
LUNA_PUSH_DATA_DIR="$DATA_DIR" PORT="$PORT" \
  node "$HERE/server.js" > "$LOG_DIR/server.log" 2>&1 &
SERVER_PID=$!

for i in $(seq 1 20); do
  if curl -sf "http://127.0.0.1:$PORT/api/health" > /dev/null 2>&1; then break; fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    log "ERRO: o servidor não subiu. Log:"; tail -20 "$LOG_DIR/server.log"; exit 1
  fi
  sleep 1
done

if ! kill -0 "$SERVER_PID" 2>/dev/null; then
  log "ERRO: o servidor morreu logo após subir"; tail -20 "$LOG_DIR/server.log"; exit 1
fi

if ! curl -sf "http://127.0.0.1:$PORT/api/health" > /dev/null 2>&1; then
  log "ERRO: servidor sem resposta"; exit 1
fi
log "Servidor no ar (pid $SERVER_PID)"

# ---------- tunnel (com reconexão automática) ----------
TUNNEL_PID=""
CURRENT_URL=""

start_tunnel() {
  : > "$LOG_DIR/tunnel.log"
  cloudflared tunnel --url "http://127.0.0.1:$PORT" --no-autoupdate \
    > "$LOG_DIR/tunnel.log" 2>&1 &
  TUNNEL_PID=$!
  echo "$TUNNEL_PID" > "$LOG_DIR/tunnel.pid"

  local url=""
  for _ in $(seq 1 45); do
    url="$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG_DIR/tunnel.log" | head -1 || true)"
    [ -n "$url" ] && break
    sleep 1
  done
  if [ -z "$url" ]; then
    log "ERRO: tunnel não subiu"; tail -10 "$LOG_DIR/tunnel.log"; return 1
  fi
  CURRENT_URL="$url"
  echo "$url" > "$LOG_DIR/url"
  log "Tunnel no ar: $url"
  publish_config "$url"
}

# ---------- publica push-config.json ----------
publish_config() {
  local url="$1"
  local key
  key="$(curl -sf "http://127.0.0.1:$PORT/api/health" 2>/dev/null | node -e \
    "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.parse(s).vapidPublicKey||'')}catch(e){console.log('')}})")"
  [ -z "$key" ] && { log "Aviso: não consegui ler a chave VAPID"; return 0; }

  cat > "$REPO/push-config.json" <<JSON
{
  "serverUrl": "$url",
  "vapidPublicKey": "$key",
  "updatedAt": "$(date -Iseconds)"
}
JSON
  log "push-config.json atualizado"

  if command -v gh >/dev/null 2>&1 && [ -d "$REPO/.git" ]; then
    ( cd "$REPO" \
      && git add push-config.json \
      && ( git diff --cached --quiet || git commit -m "chore: atualiza URL do servidor de push" >/dev/null 2>&1 ) \
      && git push >/dev/null 2>&1 ) \
      && log "Publicado no GitHub (Pages)" \
      || log "Aviso: não consegui publicar no GitHub"
  fi
}

cleanup() {
  log "Encerrando..."
  [ -n "$TUNNEL_PID" ] && kill "$TUNNEL_PID" 2>/dev/null
  kill "$SERVER_PID" 2>/dev/null
  exit 0
}
trap cleanup EXIT INT TERM

start_tunnel

# ---------- monitor: reinicia o tunnel se ele cair ----------
while true; do
  sleep 15
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    log "ERRO: o servidor morreu. Log:"; tail -20 "$LOG_DIR/server.log"
    exit 1
  fi
  if ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
    log "Tunnel caiu — reiniciando..."
    start_tunnel
  fi
done
