#!/usr/bin/env bash
# Guardia v2 de Higgsfield (HGF1129B).
# Solo deja pasar lo que no gasta; para generar exige HIGGSFIELD_APROBACION=<id>
# con estado «aprobada», quién, cuándo y el sha256 del argv EXACTO.
# Fuente versionada: deploy/nodo/higgsfield-guardia.sh. Instalada como ~/.local/bin/higgsfield.
set -u

REPO="${STARSEED_REPO:-$HOME/Documents/starseed-os-main}"
APROB="${HIGGSFIELD_APROBACIONES:-$REPO/starseed_memory_root/produccion/higgsfield/aprobaciones.json}"
ID="${HIGGSFIELD_APROBACION:-}"

REAL="${HIGGSFIELD_REAL:-}"
if [ -z "$REAL" ]; then
  if [ -x "$HOME/.local/bin/higgsfield-oficial" ]; then REAL="$HOME/.local/bin/higgsfield-oficial"
  elif [ -x "/usr/local/bin/higgsfield" ]; then REAL="/usr/local/bin/higgsfield"
  else REAL="higgsfield"; fi
fi

hash_argv() {
  python3 - "$@" <<'PY'
import hashlib, json, sys
argv = ["higgsfield"] + sys.argv[1:]
print(hashlib.sha256(json.dumps(argv, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest())
PY
}

sha_aprobado() {
  python3 - "$APROB" "$ID" <<'PY'
import json, sys
try:
    datos = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    datos = {}
a = datos.get(sys.argv[2]) if isinstance(datos, dict) else None
if isinstance(a, dict) and a.get("estado") == "aprobada" and a.get("por") and a.get("cuando") and a.get("sha256"):
    print(a["sha256"])
PY
}

for arg in "$@"; do
  case "$arg" in
    delete|archive|remove|rm|publish|publication|publicar)
      echo "higgsfield-guardia: «$arg» está bloqueado; ni con aprobación se borra desde aquí." >&2
      exit 3 ;;
  esac
done

GASTA=0
case "${1:-}" in
  generate)
    case "${2:-}" in
      cost|list|get|wait) GASTA=0 ;;
      *) GASTA=1 ;;
    esac ;;
  soul-id|workflow)
    case "${2:-}" in
      list|get) GASTA=0 ;;
      *) GASTA=1 ;;
    esac ;;
  account|workspace|models|model|presets|preset|voices|voice|auth|projects|project|folders|folder|assets|asset|upload)
    GASTA=0 ;;
  version|help|--version|-h|--help)
    GASTA=0 ;;
  *)
    echo "higgsfield-guardia: orden «${1:-}» no permitida sin aprobación." >&2
    exit 3 ;;
esac

if [ "$GASTA" = "1" ]; then
  if [ -z "$ID" ]; then
    echo "higgsfield-guardia: falta HIGGSFIELD_APROBACION=<id> para generar." >&2
    exit 3
  fi
  SHA_APROBADO="$(sha_aprobado)"
  if [ -z "$SHA_APROBADO" ]; then
    echo "higgsfield-guardia: la aprobación «$ID» no existe, no está aprobada o no dice quién ni cuándo." >&2
    exit 3
  fi
  if [ "$(hash_argv "$@")" != "$SHA_APROBADO" ]; then
    echo "higgsfield-guardia: la orden no coincide con la aprobación «$ID» (sha256 distinto)." >&2
    exit 3
  fi
  export HIGGSFIELD_APROBACION="$ID"
fi

REAL_BIN="$(command -v "$REAL" 2>/dev/null || true)"
if [ -n "$REAL_BIN" ] && [ "$REAL_BIN" -ef "$0" ]; then
  echo "higgsfield-guardia: HIGGSFIELD_REAL apunta a la propia guardia; configura el binario oficial." >&2
  exit 3
fi
exec "$REAL" "$@"
