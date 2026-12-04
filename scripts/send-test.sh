#!/usr/bin/env bash
# Teste: cria/conecta instância e envia Olá
set -euo pipefail
BASE="${BASE_URL:-http://127.0.0.1:8080/api}"
ORIGIN="${ORIGIN:-5531998600203}"
DEST="${DEST:-5548984199972}"
INSTANCE="${INSTANCE:-origem}"
MSG="${MSG:-Olá}"
APIKEY="${API_KEY:-}"
HDR=(-H "Content-Type: application/json")
if [[ -n "$APIKEY" ]]; then HDR+=(-H "apikey: $APIKEY"); fi

echo "==> Base $BASE"
echo "==> Instância $INSTANCE | $ORIGIN -> $DEST | '$MSG'"

# cria se não existir
code=$(curl -s -o /tmp/dd-create.json -w "%{http_code}" -X POST "$BASE/instance/create" \
  "${HDR[@]}" -d "{\"instanceName\":\"$INSTANCE\",\"number\":\"$ORIGIN\"}" || true)
echo "create HTTP $code $(cat /tmp/dd-create.json)"

echo "==> connect"
curl -s -X POST "$BASE/instance/connect/$INSTANCE" "${HDR[@]}" \
  -d "{\"number\":\"$ORIGIN\"}" | tee /tmp/dd-connect.json
echo

for i in $(seq 1 60); do
  state=$(curl -s "$BASE/instance/connectionState/$INSTANCE" "${HDR[@]}")
  status=$(printf '%s' "$state" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{const j=JSON.parse(d);const s=j.data||{};process.stdout.write((s.status||'')+'|'+(s.pairingCode||''))})")
  echo "[$i] $status"
  if [[ "$status" == connected* ]]; then
    echo "==> enviando"
    curl -s -X POST "$BASE/message/sendText/$INSTANCE" "${HDR[@]}" \
      -d "{\"number\":\"$DEST\",\"text\":\"$MSG\"}"
    echo
    exit 0
  fi
  sleep 2
done

echo "Ainda em pairing. Digite o código no WhatsApp do $ORIGIN e rode de novo:"
echo "  bash scripts/send-test.sh"
exit 2
