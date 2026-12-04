#!/usr/bin/env bash
# Liga o robô e envia (após pairing, só o send funciona de cara)
set -euo pipefail
BASE="${BASE_URL:-http://127.0.0.1:8080/api}"
ORIGIN="${ORIGIN:-5531998600203}"
DEST="${DEST:-5548984199972}"
MSG="${MSG:-Olá}"
HDR=(-H "Content-Type: application/json")

echo "==> status"
curl -s "$BASE/robot/status"; echo

echo "==> start $ORIGIN"
curl -s -X POST "$BASE/robot/start" "${HDR[@]}" -d "{\"number\":\"$ORIGIN\"}"; echo

for i in $(seq 1 40); do
  st=$(curl -s "$BASE/robot/status")
  status=$(printf '%s' "$st" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{const s=JSON.parse(d).data||{};process.stdout.write((s.status||'')+'|'+(s.pairingCode||''))})")
  echo "[$i] $status"
  if [[ "$status" == connected* ]]; then
    echo "==> send → $DEST"
    curl -s -X POST "$BASE/robot/send" "${HDR[@]}" \
      -d "{\"to\":\"$DEST\",\"text\":\"$MSG\"}"
    echo
    exit 0
  fi
  sleep 3
done

echo "Robô ainda não ligado. Digite o código no WhatsApp de $ORIGIN e rode de novo."
exit 2
