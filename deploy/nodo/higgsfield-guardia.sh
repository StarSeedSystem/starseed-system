#!/usr/bin/env bash
# Guardia v2 de Higgsfield (HGF1129B): deja pasar solo lo que no gasta y, para
# generar, exige una aprobación humana con el sha256 de la orden exacta.
# Se instala como ~/.local/bin/higgsfield; el binario real va en HIGGSFIELD_REAL.
# Pruebas sin red ni créditos: bash higgsfield-guardia.sh --autoprueba
set -uo pipefail

REPO="${STARSEED_REPO:-${STARSEED_ROOT:-$HOME/starseed-system}}"
APROB="$REPO/starseed_memory_root/produccion/higgsfield/aprobaciones.json"

die() { printf 'higgsfield-guardia: %s\n' "$*" >&2; exit 3; }

resolver_real() {
  if [ -n "${HIGGSFIELD_REAL:-}" ]; then printf '%s\n' "$HIGGSFIELD_REAL"; return 0; fi
  local c
  for c in "${HIGGSFIELD_BIN:-}" "$HOME/.npm-global/bin/higgsfield.real" \
           "$HOME/.starseed/herramientas/higgsfield-cli/higgsfield" "$HOME/.local/bin/higgsfield.real"; do
    [ -n "$c" ] && [ -x "$c" ] && { printf '%s\n' "$c"; return 0; }
  done
  return 1
}

hash_argv() {
  python3 - "$@" <<'PY'
import hashlib, json, sys
argv = ["higgsfield"] + sys.argv[1:]
print(hashlib.sha256(json.dumps(argv, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).hexdigest())
PY
}

verificar() {
  python3 - "$APROB" "$1" "$2" <<'PY'
import json, sys
ruta, pid, sha = sys.argv[1:4]
try:
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
except (OSError, ValueError):
    print("no se pudo leer aprobaciones.json"); raise SystemExit(3)
a = datos.get(pid) if isinstance(datos, dict) else None
if not isinstance(a, dict):
    print("no existe la aprobación %s" % pid); raise SystemExit(3)
if a.get("estado") != "aprobada":
    print("la aprobación %s no está aprobada" % pid); raise SystemExit(3)
if not a.get("por") or not a.get("cuando"):
    print("la aprobación %s no dice quién ni cuándo" % pid); raise SystemExit(3)
if a.get("sha256") != sha:
    print("la orden no coincide con la aprobación (sha256)"); raise SystemExit(3)
PY
}

autoprueba() {
  local tmp fallos=0 pruebas=0
  tmp="$(mktemp -d)" || { echo "no se pudo crear el directorio temporal" >&2; return 1; }
  mkdir -p "$tmp/repo/starseed_memory_root/produccion/higgsfield"
  local apr="$tmp/repo/starseed_memory_root/produccion/higgsfield/aprobaciones.json"
  local real="$tmp/higgsfield-real" salida="$tmp/salida"
  local APROB="" CODIGO=0
  cat > "$real" <<'SH'
#!/usr/bin/env bash
printf '%s' "$*" > "$HIGGSFIELD_PRUEBA_SALIDA"
exit "${HIGGSFIELD_PRUEBA_CODIGO:-0}"
SH
  chmod +x "$real"
  local orden=(generate seedance_2_0 --duration 5)
  local sha
  sha="$(hash_argv "${orden[@]}")"
  python3 - "$apr" "$sha" <<'PY'
import json, sys
ruta, sha = sys.argv[1:3]
datos = {"h1": {"id": "h1", "estado": "aprobada", "por": "Maggasukha",
                "cuando": "2026-11-30T10:00:00+00:00", "sha256": sha}}
with open(ruta, "w", encoding="utf-8") as f:
    json.dump(datos, f, ensure_ascii=False)
PY
  correr() {
    : > "$salida"
    STARSEED_REPO="$tmp/repo" HIGGSFIELD_REAL="$real" HIGGSFIELD_PRUEBA_SALIDA="$salida" \
      HIGGSFIELD_PRUEBA_CODIGO="$CODIGO" HIGGSFIELD_APROBACION="$APROB" \
      bash "$0" "$@" >/dev/null 2>&1
    printf '%s' "$?"
  }
  comprobar() {
    pruebas=$((pruebas + 1))
    if [ "$1" = "$2" ]; then printf '  ok   %s\n' "$3"
    else fallos=$((fallos + 1)); printf '  ROJO %s (esperado %s, obtenido %s)\n' "$3" "$1" "$2"; fi
  }

  comprobar 0 "$(correr account status --json)" "comando libre: account status se ejecuta"
  comprobar "account status --json" "$(cat "$salida")" "comando libre: llega al CLI real"
  CODIGO=7
  comprobar 7 "$(correr account status --json)" "comando libre: propaga el código del CLI"
  CODIGO=0
  comprobar 3 "$(correr generate seedance_2_0 --duration 5)" "sin id de aprobación: 3"
  APROB="no-existe"
  comprobar 3 "$(correr generate seedance_2_0 --duration 5)" "id inexistente: 3"
  APROB="h1"
  comprobar 3 "$(correr generate seedance_2_0 --duration 5 --resolution 1080p)" "aprobada pero orden distinta: 3"
  comprobar 0 "$(correr "${orden[@]}")" "aprobada y misma orden: pasa"
  comprobar "generate seedance_2_0 --duration 5" "$(cat "$salida")" "no duplica el ejecutable higgsfield"
  comprobar 0 "$(correr higgsfield "${orden[@]}")" "sintaxis con ejecutable incluido: pasa"
  comprobar "generate seedance_2_0 --duration 5" "$(cat "$salida")" "sintaxis con ejecutable: no lo duplica"

  rm -rf "$tmp"
  printf '\n%d passed, %d failed\n' "$((pruebas - fallos))" "$fallos"
  [ "$fallos" -eq 0 ]
}

if [ "${1:-}" = "--autoprueba" ]; then
  autoprueba
  exit $?
fi

# La sintaxis documentada incluye el ejecutable en la orden aprobada
# (["higgsfield", ...]); aquí se recibe sin él, así que se quita si viene.
ARGS=("$@")
if [ "${#ARGS[@]}" -gt 0 ] && [ "${ARGS[0]}" = "higgsfield" ]; then
  ARGS=("${ARGS[@]:1}")
fi
[ "${#ARGS[@]}" -gt 0 ] || die "sin comando (uso: higgsfield <comando> [args])"

grupo="${ARGS[0]}"
sub="${ARGS[1]:-}"
case "$grupo" in
  delete|archive|publication|publish) die "operación bloqueada: $grupo" ;;
esac
case "$sub" in
  delete|archive|publication|publish) die "operación bloqueada: $grupo $sub" ;;
esac

# Lo que no gasta pasa tal cual al CLI real (antes terminaba en un exit 0 mudo).
libre=0
case "$grupo" in
  generate)
    case "$sub" in cost|list|get|wait) libre=1 ;; esac ;;
  account|workspace|model|models|preset|presets|voice|voices|auth|project|projects|folder|folders|asset|assets|upload|soul-id|workflow|workflows|config) libre=1 ;;
esac

REAL="$(resolver_real)" || die "no encuentro el CLI real de Higgsfield (define HIGGSFIELD_REAL)"

if [ "$libre" -eq 1 ]; then
  exec "$REAL" "${ARGS[@]}"
fi

pid="${HIGGSFIELD_APROBACION:-}"
[ -n "$pid" ] || die "falta HIGGSFIELD_APROBACION=<id> para gastar créditos"
sha="$(hash_argv "${ARGS[@]}")" || die "no se pudo calcular el sha256 de la orden"
motivo="$(verificar "$pid" "$sha" 2>&1)" || die "${motivo:-aprobación no válida}"
export HIGGSFIELD_APROBACION="$pid"
# Se lanza el argv EXACTO aprobado, sin repetir "higgsfield" como argumento.
exec "$REAL" "${ARGS[@]}"
