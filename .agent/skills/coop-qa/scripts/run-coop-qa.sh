#!/usr/bin/env bash
# run-coop-qa.sh — Ejecutar suite completa de coop-qa
# Uso: ./run-coop-qa.sh [opciones]

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Colores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

log_info() { echo -e "${BLUE}[INFO]${NC} $*"; }
log_ok() { echo -e "${GREEN}[OK]${NC} $*"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }
log_err() { echo -e "${RED}[ERR]${NC} $*"; }

# Verificar que estamos en el repo correcto
if [[ ! -f "$ROOT_DIR/package.json" ]] || ! grep -q "starseed" "$ROOT_DIR/package.json" 2>/dev/null; then
  log_err "No se encuentra package.json de StarSeed OS en $ROOT_DIR"
  exit 1
fi

# Verificar Node.js version
REQUIRED_NODE="20.19"
CURRENT_NODE=$(node --version | sed 's/v//')
if ! printf '%s\n%s\n' "$REQUIRED_NODE" "$CURRENT_NODE" | sort -V | head -1 | grep -q "$REQUIRED_NODE"; then
  log_warn "Node.js $CURRENT_NODE < $REQUIRED_NODE (requerido). Tests pueden fallar."
fi

# Verificar build previo
if [[ ! -d "$ROOT_DIR/.next" ]]; then
  log_warn "No se encuentra .next/ — ejecuta 'next build' antes de tests coop-qa"
fi

# Verificar variables de entorno
if [[ ! -f "$HOME/.starseed/env" ]]; then
  log_warn "No se encuentra ~/.starseed/env — algunos tests pueden fallar sin claves Supabase"
fi

# Función para ejecutar vitest y verificar resumen
run_vitest() {
  local pattern="$1"
  local label="$2"
  
  log_info "Ejecutando: $label"
  log_info "Patrón: $pattern"
  
  cd "$ROOT_DIR"
  
  # Ejecutar vitest y capturar salida completa
  local output
  output=$(npx vitest run "$pattern" 2>&1)
  local exit_code=$?
  
  echo "$output"
  
  # Verificar resumen de éxito
  if echo "$output" | grep -q "Test Files.*passed"; then
    local files_passed=$(echo "$output" | grep "Test Files" | sed -E 's/.* ([0-9]+) passed.*/\1/')
    local tests_passed=$(echo "$output" | grep "^Tests" | sed -E 's/.* ([0-9]+) passed.*/\1/')
    log_ok "$label: $files_passed archivos, $tests_passed tests pasaron"
    return 0
  else
    log_err "$label: NO se encontró resumen de éxito"
    return 1
  fi
}

# Parsear argumentos
PATTERN="src/lib/**/__tests__/*coop*.test.ts"
ONLY_EXAMPLES=false
ONLY_MUTATIONS=false
VERBOSE=false

while [[ $# -gt 0 ]]; do
  case $1 in
    --examples)
      ONLY_EXAMPLES=true
      PATTERN=".agent/skills/coop-qa/examples/*.test.ts"
      shift
      ;;
    --mutations)
      ONLY_MUTATIONS=true
      shift
      ;;
    --verbose)
      VERBOSE=true
      shift
      ;;
    --pattern)
      PATTERN="$2"
      shift 2
      ;;
    --help|-h)
      echo "Uso: $0 [opciones]"
      echo ""
      echo "Opciones:"
      echo "  --examples     Ejecutar solo ejemplos en .agent/skills/coop-qa/examples/"
      echo "  --mutations    Ejecutar solo tests MUTATION TWINS"
      echo "  --verbose      Salida verbose de vitest"
      echo "  --pattern PAT  Patrón personalizado de vitest"
      echo "  --help         Mostrar esta ayuda"
      echo ""
      echo "Por defecto ejecuta todos los tests *coop*.test.ts en src/lib/"
      exit 0
      ;;
    *)
      log_err "Opción desconocida: $1"
      exit 1
      ;;
  esac
done

# Construir comando vitest
VITEST_ARGS=("run")

if [[ "$VERBOSE" == "true" ]]; then
  VITEST_ARGS+=("--reporter=verbose")
fi

if [[ "$ONLY_MUTATIONS" == "true" ]]; then
  VITEST_ARGS+=("--testNamePattern=MUTATION")
fi

VITEST_ARGS+=("$PATTERN")

log_info "=== Iniciando suite coop-qa ==="
log_info "Directorio: $ROOT_DIR"
log_info "Comando: npx vitest ${VITEST_ARGS[*]}"

# Ejecutar
if run_vitest "${VITEST_ARGS[*]}" "Suite coop-qa"; then
  log_ok "=== Suite coop-qa COMPLETADA ==="
  exit 0
else
  log_err "=== Suite coop-qa FALLÓ ==="
  exit 1
fi