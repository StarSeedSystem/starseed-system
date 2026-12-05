#!/usr/bin/env bash
# Música de fondo instrumental con ACE-Step 1.5 (acestep.cpp, Metal en la Mac). ARS1205.
# Uso: musica_ace.sh "descripción de estilo" salida.(mp3|wav) [duracion_s=60] [bpm=90] [tono="D major"] [semilla=-1] [--liberar]
# Modelos (DiT turbo Q4 + embedding + VAE, ~2,6 GB) viven en la Maggabox; se traen bajo demanda por la LAN
# si hay ≥5 GB libres y, con --liberar, se borran de la Mac al terminar. Licencia ACE-Step 1.5: MIT.
set -eu
DESC="${1:?descripción}"; SAL="${2:?salida}"; DUR="${3:-60}"; BPM="${4:-90}"; TONO="${5:-D major}"; SEM="${6:--1}"
LIBERAR=0; for a in "$@"; do [ "$a" = "--liberar" ] && LIBERAR=1; done
ACE="$HOME/.starseed/arsenal/acestep.cpp"; MOD="$ACE/models"
FICH="vae-BF16.gguf Qwen3-Embedding-0.6B-Q8_0.gguf acestep-v15-turbo-Q4_K_M.gguf"
mkdir -p "$MOD"
falta=0; for f in $FICH; do [ -s "$MOD/$f" ] || falta=1; done
if [ $falta = 1 ]; then
  libre=$(df -g "$HOME" | awk 'NR==2{print $4}')
  [ "${libre:-0}" -ge 5 ] || { echo '{"ok":false,"error":"menos de 5 GB libres en la Mac para traer los modelos"}'; exit 2; }
  SSHO="ssh -i $HOME/.ssh/starseed_nodo1 -o IdentitiesOnly=yes -o BatchMode=yes -o UserKnownHostsFile=$HOME/.ssh/known_hosts_starseed_nodo"
  for f in $FICH; do
    [ -s "$MOD/$f" ] || rsync -a -e "$SSHO" "maggasukha@starseed-nodo-1.local:StarSeed-almacen/modelos/ace-step-1.5-gguf/$f" "$MOD/"
  done
fi
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
FMT=mp3; case "$SAL" in *.wav) FMT=wav16;; esac
python3 - "$T/pedido.json" "$DESC" "$DUR" "$BPM" "$TONO" "$SEM" "$FMT" <<'EOF'
import json,sys
r,desc,dur,bpm,tono,sem,fmt=sys.argv[1:]
json.dump({"synth_model":"acestep-v15-turbo-Q4_K_M.gguf","caption":desc,"lyrics":"[Instrumental]","bpm":int(bpm),
           "duration":float(dur),"keyscale":tono,"timesignature":"4","vocal_language":"en","inference_steps":8,
           "guidance_scale":1.0,"shift":3.0,"seed":int(sem),"output_format":fmt},open(r,"w"))
EOF
( cd "$T" && "$ACE/build/ace-synth" --models "$MOD" --request "$T/pedido.json" > "$T/log.txt" 2>&1 ) || { tail -5 "$T/log.txt"; exit 1; }
gen=$(ls "$T"/pedido0*.mp3 "$T"/pedido0*.wav 2>/dev/null | head -1)
[ -n "$gen" ] || { tail -5 "$T/log.txt"; echo '{"ok":false,"error":"sin audio"}'; exit 1; }
mkdir -p "$(dirname "$SAL")"; cp "$gen" "$SAL"
[ $LIBERAR = 1 ] && for f in $FICH; do rm -f "$MOD/$f"; done
d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$SAL" 2>/dev/null || echo 0)
printf '{"ok":true,"salida":"%s","duracion_s":%s,"modelo":"ACE-Step 1.5 turbo Q4_K_M (Metal)","licencia":"MIT"}\n' "$SAL" "$d"
