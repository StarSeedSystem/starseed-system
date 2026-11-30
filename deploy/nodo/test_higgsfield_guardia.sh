#!/usr/bin/env bash
# -*- coding: utf-8 -*-
# Pruebas para higgsfield-guardia.sh (HGF1129B)
# Sin id → 3; id inexistente → 3; aprobada pero orden distinta → 3; aprobada y misma orden → pasa
# HIGGSFIELD_REAL=echo, STARSEED_REPO=tmp. Nunca usa el binario real para generar.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GUARDIA="$SCRIPT_DIR/higgsfield-guardia.sh"

# Colores para output
ROJO='\033[0;31m'
VERDE='\033[0;32m'
NC='\033[0m' # No Color

pasaron=0
fallaron=0

probar() {
    local nombre="$1"
    local esperado="$2"
    shift 2
    local salida
    local codigo=0
    set +e
    salida=$("$@" 2>&1)
    codigo=$?
    set -e
    if [[ "$codigo" -eq "$esperado" ]]; then
        echo -e "${VERDE}  ok   $nombre${NC}"
        ((pasaron++))
    else
        echo -e "${ROJO}  ROJO $nombre: esperado $esperado, obtuvo $codigo${NC}"
        echo "       Salida: $salida"
        ((fallaron++))
    fi
}

# Configurar directorio temporal para pruebas
TMP_BASE=$(mktemp -d)
export HIGGSFIELD_BASE="$TMP_BASE/higgsfield"
mkdir -p "$HIGGSFIELD_BASE"

# Crear aprobaciones.json de prueba
APROBACION_ID="test-123"
COMANDO_APROBADO=("higgsfield" "generate" "create" "--model" "magi_2" "--duration" "5")
SHA256=$(python3 -c '
import json, hashlib
argv = ["higgsfield", "generate", "create", "--model", "magi_2", "--duration", "5"]
crudo = json.dumps(argv, ensure_ascii=False, separators=(",", ":"))
print(hashlib.sha256(crudo.encode("utf-8")).hexdigest())
')

cat > "$HIGGSFIELD_BASE/aprobaciones.json" <<EOF
{
  "$APROBACION_ID": {
    "id": "$APROBACION_ID",
    "proyecto": "demo",
    "estado": "aprobada",
    "sha256": "$SHA256",
    "por": "Maggasukha",
    "cuando": "2026-11-29T10:00:00+00:00",
    "motivo": "prueba"
  }
}
EOF

echo "=== Pruebas de higgsfield-guardia.sh ==="
echo "Directorio temporal: $TMP_BASE"
echo

# 1. Sin HIGGSFIELD_APROBACION para comando que gasta → código 3
probar "sin id para generate create" 3 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' '$GUARDIA' higgsfield generate create --model magi_2 --duration 5"

# 2. HIGGSFIELD_APROBACION con id inexistente → código 3
probar "id inexistente" 3 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' HIGGSFIELD_APROBACION='inexistente' '$GUARDIA' higgsfield generate create --model magi_2 --duration 5"

# 3. HIGGSFIELD_APROBACION con id válido pero comando diferente (sha256 no coincide) → código 3
probar "comando diferente (--duration 10)" 3 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' HIGGSFIELD_APROBACION='$APROBACION_ID' '$GUARDIA' higgsfield generate create --model magi_2 --duration 10"

# 4. HIGGSFIELD_APROBACION con id válido y mismo comando → pasa (usa echo como binario real)
probar "misma orden aprobada (con echo)" 0 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' HIGGSFIELD_APROBACION='$APROBACION_ID' HIGGSFIELD_REAL=echo '$GUARDIA' higgsfield generate create --model magi_2 --duration 5"

# 5. Comandos que no gastan pasan sin aprobación
probar "account status sin aprobación" 0 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' '$GUARDIA' higgsfield account status --json"

probar "generate cost sin aprobación" 0 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' '$GUARDIA' higgsfield generate cost --model magi_2 --duration 5"

probar "projects list sin aprobación" 0 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' '$GUARDIA' higgsfield projects list"

# 6. Aprobación rechazada → código 3
cat > "$HIGGSFIELD_BASE/aprobaciones.json" <<EOF
{
  "rechazada-1": {
    "id": "rechazada-1",
    "proyecto": "demo",
    "estado": "rechazada",
    "sha256": "$SHA256",
    "por": "Maggasukha",
    "cuando": "2026-11-29T10:00:00+00:00",
    "motivo": "caro"
  }
}
EOF
probar "aprobación rechazada" 3 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' HIGGSFIELD_APROBACION='rechazada-1' '$GUARDIA' higgsfield generate create --model magi_2 --duration 5"

# 7. Aprobación sin "por" → código 3
cat > "$HIGGSFIELD_BASE/aprobaciones.json" <<EOF
{
  "sin-por": {
    "id": "sin-por",
    "proyecto": "demo",
    "estado": "aprobada",
    "sha256": "$SHA256",
    "cuando": "2026-11-29T10:00:00+00:00",
    "motivo": "prueba"
  }
}
EOF
probar "aprobación sin por" 3 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' HIGGSFIELD_APROBACION='sin-por' '$GUARDIA' higgsfield generate create --model magi_2 --duration 5"

# 8. Aprobación sin "cuando" → código 3
cat > "$HIGGSFIELD_BASE/aprobaciones.json" <<EOF
{
  "sin-cuando": {
    "id": "sin-cuando",
    "proyecto": "demo",
    "estado": "aprobada",
    "sha256": "$SHA256",
    "por": "Maggasukha",
    "motivo": "prueba"
  }
}
EOF
probar "aprobación sin cuando" 3 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' HIGGSFIELD_APROBACION='sin-cuando' '$GUARDIA' higgsfield generate create --model magi_2 --duration 5"

# 9. assets delete (gasta) requiere aprobación
probar "assets delete sin aprobación" 3 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' '$GUARDIA' higgsfield assets delete --id abc"

# 10. assets list (no gasta) pasa sin aprobación
probar "assets list sin aprobación" 0 \
    bash -c "HIGGSFIELD_BASE='$HIGGSFIELD_BASE' '$GUARDIA' higgsfield assets list"

# Limpiar
rm -rf "$TMP_BASE"

echo
echo "=== Resumen ==="
echo -e "${VERDE}Pasaron: $pasaron${NC}"
echo -e "${ROJO}Fallaron: $fallaron${NC}"

if [[ $fallaron -gt 0 ]]; then
    exit 1
fi
exit 0