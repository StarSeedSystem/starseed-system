#!/bin/bash
# validar-bonsai-q2.sh — Valida carga Ternary Bonsai 2 Q2_0 en neuronas 4-8GB (capacidad-1002).
# Ejecuta la prueba Python y verifica umbrales de compatibilidad y rendimiento.
# Sin red, sin credenciales, solo hardware local.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
TEST_PY="$REPO_ROOT/tests/bonsai-q2-load-test.py"

UMBRAL_RAM_LIBRE_GB=3.5
UMBRAL_CARGA_MS=30000
UMBRAL_PRIMER_TOKEN_MS=5000
UMBRAL_TOK_S=5.0

log() { echo "[validar-bonsai-q2] $*"; }
error() { echo "[validar-bonsai-q2] ERROR: $*" >&2; }

if [[ ! -f "$TEST_PY" ]]; then
    error "No se encuentra $TEST_PY"
    exit 1
fi

log "Ejecutando prueba de carga Bonsai Q2_0..."
REPORTE_JSON=$(python3 "$TEST_PY" 2>&1)
EXIT_CODE=$?

echo "$REPORTE_JSON" | python3 -m json.tool > /dev/null 2>&1 || {
    error "Salida no es JSON válido:"
    echo "$REPORTE_JSON"
    exit 1
}

carga_exitosa=$(echo "$REPORTE_JSON" | python3 -c "import sys, json; print(str(json.load(sys.stdin).get('carga_exitosa', False)).lower())")
ram_libre=$(echo "$REPORTE_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin).get('ram_libre_gb', 0))")
tiempo_carga=$(echo "$REPORTE_JSON" | python3 -c "import sys, json; d=json.load(sys.stdin); print(d.get('tiempo_carga_ms') or 0)")
primer_token=$(echo "$REPORTE_JSON" | python3 -c "import sys, json; d=json.load(sys.stdin); print(d.get('primer_token_ms') or 0)")
tok_s=$(echo "$REPORTE_JSON" | python3 -c "import sys, json; d=json.load(sys.stdin); print(d.get('tokens_por_segundo') or 0)")
modelo=$(echo "$REPORTE_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin).get('modelo', ''))")
cuant=$(echo "$REPORTE_JSON" | python3 -c "import sys, json; print(json.load(sys.stdin).get('cuantizacion', ''))")

log "Modelo: $modelo ($cuant)"
log "RAM libre: ${ram_libre} GB"
log "Carga exitosa: $carga_exitosa"
[[ $tiempo_carga != "0" ]] && log "Tiempo de carga: ${tiempo_carga} ms"
[[ $primer_token != "0" ]] && log "Primer token: ${primer_token} ms"
[[ $tok_s != "0" ]] && log "Tokens/seg: ${tok_s}"

# Verificar umbrales
FALLOS=0

if [[ "$carga_exitosa" != "True" && "$carga_exitosa" != "true" ]]; then
    error "La carga del modelo FALLÓ"
    FALLOS=$((FALLOS + 1))
fi

if (( $(echo "$ram_libre < $UMBRAL_RAM_LIBRE_GB" | bc -l) )); then
    error "RAM libre (${ram_libre} GB) < umbral (${UMBRAL_RAM_LIBRE_GB} GB)"
    FALLOS=$((FALLOS + 1))
else
    log "RAM libre OK (≥ ${UMBRAL_RAM_LIBRE_GB} GB)"
fi

if [[ $tiempo_carga != "0" ]]; then
    if (( $(echo "$tiempo_carga > $UMBRAL_CARGA_MS" | bc -l) )); then
        error "Tiempo de carga (${tiempo_carga} ms) > umbral (${UMBRAL_CARGA_MS} ms)"
        FALLOS=$((FALLOS + 1))
    else
        log "Tiempo de carga OK (< ${UMBRAL_CARGA_MS} ms)"
    fi
fi

if [[ $primer_token != "0" ]]; then
    if (( $(echo "$primer_token > $UMBRAL_PRIMER_TOKEN_MS" | bc -l) )); then
        error "Primer token (${primer_token} ms) > umbral (${UMBRAL_PRIMER_TOKEN_MS} ms)"
        FALLOS=$((FALLOS + 1))
    else
        log "Primer token OK (< ${UMBRAL_PRIMER_TOKEN_MS} ms)"
    fi
fi

if [[ $tok_s != "0" ]]; then
    if (( $(echo "$tok_s < $UMBRAL_TOK_S" | bc -l) )); then
        error "Throughput (${tok_s} tok/s) < umbral (${UMBRAL_TOK_S} tok/s)"
        FALLOS=$((FALLOS + 1))
    else
        log "Throughput OK (≥ ${UMBRAL_TOK_S} tok/s)"
    fi
fi

if [[ $FALLOS -eq 0 ]]; then
    log "✅ Validación Bonsai Q2_0: PASA"
    exit 0
else
    error "❌ Validación Bonsai Q2_0: $FALLOS fallo(s)"
    exit 1
fi
