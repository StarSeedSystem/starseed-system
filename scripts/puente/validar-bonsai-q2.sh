#!/usr/bin/env bash
# validar-bonsai-q2.sh — mide la carga LOCAL de Ternary Bonsai 2 Q2_0 en una neurona.
# Sin red externa: solo llama-server en 127.0.0.1 (loopback). Nunca Hugging Face,
# SSH, credenciales ni APIs. El reporte JSON lo decide tests/bonsai-q2-load-test.py.
set -uo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MODULO="$RAIZ/tests/bonsai-q2-load-test.py"
PY="${PYTHON:-python3}"
BIN="${STARSEED_BONSAI_BIN:-$HOME/herramientas/llama.cpp/build/bin/llama-server}"
MODELO="${STARSEED_BONSAI_MODELO:-$HOME/modelos/bonsai-9b.gguf}"
PUERTO="${STARSEED_BONSAI_PUERTO:-8791}"
SHA="${STARSEED_BONSAI_SHA256:-por-verificar}"
SALIDA="${STARSEED_BONSAI_REPORTE:-$RAIZ/tests/bonsai-q2-reporte.json}"

memo_gb() { # $1=ruta meminfo, $2=campo MemTotal|MemAvailable → GB con 2 decimales
    awk -v c="$2" '$1==c":"{printf "%.2f", $2/1024/1024; exit}' "$1" 2>/dev/null
}

command -v "$PY" >/dev/null 2>&1 || { echo "[bonsai-q2] falta python3" >&2; exit 2; }

MEMINFO=/proc/meminfo
[ -r "$MEMINFO" ] || MEMINFO=/dev/null
RAM_TOTAL="$(memo_gb "$MEMINFO" MemTotal)"; RAM_TOTAL="${RAM_TOTAL:-0}"
RAM_LIBRE="$(memo_gb "$MEMINFO" MemAvailable)"; RAM_LIBRE="${RAM_LIBRE:-0}"

CARGA_S=0; RAM_MB=0; TOKEN_S=0; EJECUTADO=0

if [ "$RAM_TOTAL" = 0 ] && command -v sysctl >/dev/null 2>&1; then
    RAM_TOTAL="$(awk -v b="$(sysctl -n hw.memsize 2>/dev/null)" 'BEGIN{printf "%.2f", b/1073741824}')"
    RAM_LIBRE="$RAM_TOTAL"
fi

if [ ! -x "$BIN" ] || [ ! -f "$MODELO" ]; then
    echo "[bonsai-q2] Aviso: falta el binario o el modelo; solo autoprueba pura." >&2
else
    LOG="$(mktemp "${TMPDIR:-/tmp}/bonsai-q2.XXXXXX")"
    "$BIN" --model "$MODELO" --host 127.0.0.1 --port "$PUERTO" \
        --ctx-size 4096 --parallel 1 --n-gpu-layers 0 >"$LOG" 2>&1 &
    PID=$!
    INICIO="$("$PY" -c 'import time; print(time.time())')"
    LISTO=0
    for _ in $(seq 1 600); do
        if "$PY" - "$PUERTO" >/dev/null 2>&1 <<'PY'
import sys, urllib.request
urllib.request.urlopen("http://127.0.0.1:%s/health" % sys.argv[1], timeout=1).read()
PY
        then LISTO=1; break; fi
        kill -0 "$PID" 2>/dev/null || break
        sleep 0.5
    done
    FIN="$("$PY" -c 'import time; print(time.time())')"
    if [ "$LISTO" = 1 ]; then
        CARGA_S="$("$PY" -c 'import sys; print(round(float(sys.argv[2])-float(sys.argv[1]),2))' "$INICIO" "$FIN")"
        RAM_MB="$(awk '/VmRSS/{printf "%.1f", $2/1024; exit}' "/proc/$PID/status" 2>/dev/null)"
        RAM_MB="${RAM_MB:-0}"
        TOKEN_S="$("$PY" - "$PUERTO" <<'PY'
import sys, time, json, urllib.request
cuerpo = json.dumps({"prompt": "Hola", "n_predict": 1}).encode()
req = urllib.request.Request("http://127.0.0.1:%s/completion" % sys.argv[1], data=cuerpo,
                             headers={"Content-Type": "application/json"})
t0 = time.time()
urllib.request.urlopen(req, timeout=120).read()
print(round(time.time() - t0, 2))
PY
)"
        TOKEN_S="${TOKEN_S:-0}"
        EJECUTADO=1
    fi
    kill "$PID" 2>/dev/null; wait "$PID" 2>/dev/null
    rm -f "$LOG"
fi

if [ "$EJECUTADO" != 1 ]; then
    "$PY" "$MODULO" --autoprueba
fi

"$PY" "$MODULO" --ram-total-gb "$RAM_TOTAL" --ram-disponible-gb "$RAM_LIBRE" \
    --carga-s "$CARGA_S" --ram-mb "$RAM_MB" --primer-token-s "$TOKEN_S" \
    --sha256 "$SHA" --salida "$SALIDA" || true

"$PY" - "$SALIDA" "$EJECUTADO" <<'PY'
import json, sys
ruta, ejecutado = sys.argv[1], sys.argv[2] == "1"
with open(ruta, encoding="utf-8") as f:
    r = json.load(f)
r["ejecutado_en_local"] = ejecutado
if not ejecutado:
    r["aprobado"] = False
    r["nota"] = "Sin binario/modelo local: solo se validaron las funciones puras."
with open(ruta, "w", encoding="utf-8") as f:
    json.dump(r, f, ensure_ascii=False, indent=2, sort_keys=True)
PY

echo "[bonsai-q2] Reporte: $SALIDA"
