#!/bin/bash
# StarSeed · MetaGenesis — copia a la nube de Cloudroom las claves de proveedores GRATUITOS
# que ya están en esta Mac (~/.hermes/.env y .env.local del repo).
# - Nunca muestra los valores: se leen del archivo y se pasan por stdin a `room-cli cloud env set`.
# - Solo claves de proveedores con modelos gratuitos (nada de pago: ni Anthropic, ni OpenAI, ni xAI).
# - Cloudroom guarda las claves cifradas. Lo ejecuta Maggasukha, no un agente.
set -u
ROOM="${ROOM_CLI:-$HOME/.local/bin/room-cli}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
FUENTES=("$HOME/.hermes/.env" "$REPO/.env.local")
CLAVES=(GEMINI_API_KEY GROQ_API_KEY AIHUBMIX_API_KEY TOKENROUTER_API_KEY MISTRAL_API_KEY OPENROUTER_API_KEY)

valor_de() {  # imprime el valor de $1 (sin «export », sin comillas) desde la primera fuente que lo tenga
  local nombre="$1" f linea
  for f in "${FUENTES[@]}"; do
    [ -f "$f" ] || continue
    linea="$(grep -E "^(export[[:space:]]+)?${nombre}=" "$f" | tail -n 1)" || true
    [ -n "$linea" ] || continue
    linea="${linea#export }"; linea="${linea#*=}"
    linea="${linea%$'\r'}"; linea="${linea%\"}"; linea="${linea#\"}"; linea="${linea%\'}"; linea="${linea#\'}"
    [ -n "$linea" ] && { printf '%s' "$linea"; return 0; }
  done
  return 1
}

[ -x "$ROOM" ] || { echo "No encuentro room-cli en $ROOM"; exit 1; }
ok=0
for k in "${CLAVES[@]}"; do
  if v="$(valor_de "$k")"; then
    if printf '%s' "$v" | "$ROOM" cloud env set "$k" >/dev/null 2>&1; then
      echo "✓ $k copiada a la nube de Cloudroom"; ok=$((ok+1))
    else
      echo "✗ $k: Cloudroom no la aceptó"
    fi
  else
    echo "· $k: no está en esta Mac, la salto"
  fi
  unset v
done
echo
echo "$ok clave(s) copiadas. Claves en la nube ahora (solo nombres):"
"$ROOM" cloud env list 2>/dev/null | sed -n '/API keys:/,/GitHub repos:/p' | grep -o '^ *[A-Z0-9_]*_API_KEY' | sed 's/^ */  /'
