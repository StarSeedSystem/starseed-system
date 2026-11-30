#!/usr/bin/env bash
# Guardia v2 del CLI de Higgsfield (HGF1129B).
# Deja pasar lo que no gasta; para generar exige HIGGSFIELD_APROBACION=<id> con estado
# «aprobada», quién, cuándo y el sha256 de la orden EXACTA. Nunca usa la API de pago.
set -u
REAL="${HIGGSFIELD_REAL:-}"
if [ -z "$REAL" ]; then
  for cand in "${HIGGSFIELD_BIN:-}" "$HOME/.local/bin/higgsfield-real" "/usr/local/bin/higgsfield-real"; do
    [ -n "$cand" ] && [ -x "$cand" ] && REAL="$cand" && break
  done
fi
[ -n "$REAL" ] || { echo "guardia higgsfield: no hay binario real (HIGGSFIELD_REAL)" >&2; exit 2; }
sub="${1:-}"; act="${2:-}"
bloquea() { echo "guardia higgsfield: $1" >&2; exit 3; }

case "$sub" in ""|-h|--help|help|--version|version) exec "$REAL" "$@";; esac
for palabra in "$sub" "$act"; do
  case "$palabra" in delete|archive|publish|publication|remove) bloquea "operación bloqueada: $palabra";; esac
done

# Órdenes que no gastan: pasan sin aprobación.
case "$sub" in
  account|workspace|models|presets|voices|auth|projects|folders|assets|upload|soul-id|workflow) exec "$REAL" "$@";;
  generate)
    case "$act" in cost|list|get|wait) exec "$REAL" "$@";; esac;;
  *) bloquea "orden desconocida: $sub";;
esac

# Todo lo demás (generar) exige una aprobación humana válida para la orden exacta.
pid="${HIGGSFIELD_APROBACION:-}"
[ -n "$pid" ] || bloquea "falta HIGGSFIELD_APROBACION para generar"
if [ -n "${HIGGSFIELD_DIR:-}" ]; then dir="$HIGGSFIELD_DIR"
elif [ -n "${STARSEED_REPO:-}" ]; then dir="$STARSEED_REPO/starseed_memory_root/produccion/higgsfield"
else dir="$HOME/.starseed/produccion/higgsfield"; fi
archivo="$dir/aprobaciones.json"
[ -f "$archivo" ] || bloquea "no hay aprobaciones en $dir"
python3 - "$archivo" "$pid" "$@" <<'PY'
import hashlib, json, sys
ruta, pid = sys.argv[1], sys.argv[2]
argv = ["higgsfield"] + sys.argv[3:]
try:
    datos = json.load(open(ruta, encoding="utf-8"))
except Exception as error:
    print("no se pudo leer %s: %s" % (ruta, error), file=sys.stderr); sys.exit(3)
aprobacion = datos.get(pid) if isinstance(datos, dict) else None
if not isinstance(aprobacion, dict) or aprobacion.get("estado") != "aprobada":
    print("la aprobación %s no existe o no está aprobada" % pid, file=sys.stderr); sys.exit(3)
if not aprobacion.get("por") or not aprobacion.get("cuando"):
    print("la aprobación %s no dice quién ni cuándo" % pid, file=sys.stderr); sys.exit(3)
crudo = json.dumps(argv, ensure_ascii=False, separators=(",", ":"))
if hashlib.sha256(crudo.encode("utf-8")).hexdigest() != aprobacion.get("sha256"):
    print("la orden no coincide con la aprobación %s (sha256)" % pid, file=sys.stderr); sys.exit(3)
PY
[ $? -eq 0 ] || exit 3
exec "$REAL" "$@"
