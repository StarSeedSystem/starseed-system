#!/usr/bin/env bash
# Guardia v2 de Higgsfield (HGF1129B): nada gasta sin aprobación de Maggasukha.
# Sin aprobación solo pasan las órdenes que no gastan. Para generar,
# HIGGSFIELD_APROBACION=<id> debe existir, estar aprobada y coincidir el sha256
# de la orden exacta. Si no coincide -> código 3 y no se ejecuta nada.
set -u

REAL="${HIGGSFIELD_REAL:-$HOME/.local/bin/higgsfield-real}"
REPO="${STARSEED_REPO:-$HOME/Documents/starseed-os-main}"
APROBACIONES="${HIGGSFIELD_APROBACIONES:-$REPO/starseed_memory_root/produccion/higgsfield/aprobaciones.json}"
ID="${HIGGSFIELD_APROBACION:-}"
CMD0="${HIGGSFIELD_CMD0:-higgsfield}"

gasta=1
if [ "$#" -eq 0 ]; then
  gasta=1
else
  cmd="$1"; sub="${2:-}"
  case "$cmd" in
    account|workspace|models|model|presets|preset|voices|voice|auth|upload) gasta=0 ;;
    projects|project|folders|folder|assets|asset)
      case "$sub" in delete|remove|rm|archive|publication) gasta=1 ;; *) gasta=0 ;; esac ;;
    soul-id|workflow)
      case "$sub" in list|get) gasta=0 ;; *) gasta=1 ;; esac ;;
    generate)
      case "$sub" in cost|list|get|wait) gasta=0 ;; *) gasta=1 ;; esac ;;
    *) gasta=1 ;;
  esac
fi

if [ "$gasta" -eq 0 ]; then exec "$REAL" "$@"; fi

if [ -z "$ID" ]; then
  echo "Higgsfield: falta HIGGSFIELD_APROBACION; nada se genera sin aprobación." >&2
  exit 3
fi
if [ ! -f "$APROBACIONES" ]; then
  echo "Higgsfield: no existe $APROBACIONES; no hay aprobación válida." >&2
  exit 3
fi

HASH="$(python3 - "$CMD0" "$@" <<'PY'
import hashlib, json, sys
argv = list(sys.argv[1:])
print(hashlib.sha256(json.dumps(argv, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest())
PY
)"

ESTADO="$(python3 - "$APROBACIONES" "$ID" "$HASH" <<'PY'
import json, sys
ruta, pid, esperado = sys.argv[1], sys.argv[2], sys.argv[3]
try:
    datos = json.load(open(ruta, encoding="utf-8"))
except Exception:
    print("ERROR"); raise SystemExit
a = datos.get(pid) if isinstance(datos, dict) else None
if not isinstance(a, dict):
    print("NOEXISTE")
elif a.get("estado") != "aprobada" or not a.get("por") or not a.get("cuando"):
    print("INCOMPLETA")
elif a.get("sha256") != esperado:
    print("ORDEN")
else:
    print("OK")
PY
)"

case "$ESTADO" in
  OK) exec env HIGGSFIELD_APROBACION="$ID" "$REAL" "$@" ;;
  NOEXISTE) echo "Higgsfield: la aprobación $ID no existe." >&2 ;;
  INCOMPLETA) echo "Higgsfield: la aprobación $ID no está aprobada, o no dice quién ni cuándo." >&2 ;;
  ORDEN) echo "Higgsfield: la orden cambió desde la aprobación (sha256 no coincide)." >&2 ;;
  *) echo "Higgsfield: no se pudo leer la aprobación ($ESTADO)." >&2 ;;
esac
exit 3
