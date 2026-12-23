#!/usr/bin/env bash
# instalar.sh — nodo de encuentro como servicio de USUARIO (NEN1222C). Idempotente, sin administrador.
# Uso: bash instalar.sh [--turn] [--encender]. Secretos en ~/.starseed/nodo-encuentro.env (600), nunca impresos.
# Ver servicios/nodo-encuentro/README.md.
set -euo pipefail

ENCENDER=no
TURN=no
for arg in "$@"; do
    case "$arg" in
        --encender) ENCENDER=yes ;;
        --turn) TURN=yes ;;
        *) echo "instalar.sh: argumento no reconocido: $arg (se admite --turn y --encender)" >&2; exit 2 ;;
    esac
done

SERV="$(cd "$(dirname "$0")/.." && pwd)"
DESTINO="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
ENVF="$HOME/.starseed/nodo-encuentro.env"
TCONF="$HOME/.starseed/nodo-turn.conf"
UNIDAD=starseed-nodo-encuentro.service
UNIDAD_TURN=starseed-nodo-turn.service
TURN_LOCAL="$HOME/.starseed/coturn/usr/bin/turnserver"

paso() { echo "[instalar-nodo-encuentro] $*"; }
fallo() { echo "instalar.sh: $*" >&2; exit 3; }

# Node ≥ 20: primero el del PATH, luego ~/.local/node22.
NODE_ABS=""
for candidato in "$(command -v node 2>/dev/null || true)" "$HOME/.local/node22/bin/node"; do
    if [ -n "$candidato" ] && [ -x "$candidato" ] \
        && "$candidato" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)'; then
        NODE_ABS="$candidato"
        break
    fi
done
[ -n "$NODE_ABS" ] || fallo "falta Node 20 o superior (en el PATH o en ~/.local/node22/bin/node)."
command -v systemctl >/dev/null 2>&1 || fallo "falta systemd (la unidad es de usuario)."
[ -f "$SERV/systemd/$UNIDAD" ] || fallo "no encuentro $SERV/systemd/$UNIDAD."

# La dependencia ws se instala solo en la carpeta del servicio.
if [ ! -f "$SERV/node_modules/ws/package.json" ]; then
    command -v npm >/dev/null 2>&1 || fallo "falta npm para instalar ws."
    paso "instalo ws en $SERV"
    (cd "$SERV" && npm install --omit=dev --no-audit --no-fund) || fallo "npm no pudo instalar ws."
fi

# Entorno: los secretos se generan solo si la clave no existe; nunca se imprimen.
secreto_nuevo() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
asegurar_clave() {
    grep -q "^$1=" "$ENVF" || printf '%s=%s\n' "$1" "$(secreto_nuevo)" >> "$ENVF"
}
mkdir -p "$HOME/.starseed"
if [ ! -f "$ENVF" ]; then
    (umask 077; cat > "$ENVF" <<'EOF'
# Nodo de encuentro de StarSeed. Valores solo en este archivo, nunca en el repo.
# NODO_HOST=127.0.0.1      (0.0.0.0 si debe atender a la red local)
# NODO_PUERTO=8788
# NODO_MODO=privado        (privado: pide NODO_TOKEN · publico: sin token, tope de 2 h)
# NODO_NOMBRE=
# NODO_TURN_URLS=          (turn:<host-del-nodo>:3478, separadas por coma)
EOF
    )
    paso "creado $ENVF (permisos 600)"
fi
chmod 600 "$ENVF"
asegurar_clave NODO_TOKEN
asegurar_clave NODO_TURN_SECRETO

# Unidad del nodo: la plantilla usa %h/starseed-system; aquí se pone la ruta real y el node absoluto.
mkdir -p "$DESTINO"
sed -e "s|/usr/bin/env node|$NODE_ABS|" \
    -e "s|%h/starseed-system/servicios/nodo-encuentro|$SERV|g" \
    "$SERV/systemd/$UNIDAD" > "$DESTINO/$UNIDAD"

# TURN (opcional): coturn con secreto compartido. El secreto va en un archivo 600, no en la orden.
TURN_BIN=""
if command -v turnserver >/dev/null 2>&1; then
    TURN_BIN="$(command -v turnserver)"
elif [ -x "$TURN_LOCAL" ]; then
    TURN_BIN="$TURN_LOCAL"
fi
if [ "$TURN" = yes ] && [ -z "$TURN_BIN" ]; then
    paso "no hay turnserver (ni en el PATH ni en ~/.starseed/coturn): sigo sin TURN. Ver README, apartado coturn."
elif [ "$TURN" = yes ]; then
    SECRETO="$(sed -n 's/^NODO_TURN_SECRETO=//p' "$ENVF" | head -n 1)"
    (umask 077; cat > "$TCONF" <<EOF
# turnserver del nodo de encuentro (generado por instalar.sh). Contiene el secreto.
listening-port=3478
min-port=49160
max-port=49200
realm=starseed
use-auth-secret
static-auth-secret=$SECRETO
no-cli
no-multicast-peers
no-loopback-peers
fingerprint
EOF
    )
    chmod 600 "$TCONF"
    LIB_LINEA=""
    if [ "${TURN_BIN#"$HOME/.starseed/coturn/"}" != "$TURN_BIN" ]; then
        LIB_LINEA="Environment=LD_LIBRARY_PATH=$HOME/.starseed/coturn/usr/lib/x86_64-linux-gnu:$HOME/.starseed/coturn/usr/lib"
    fi
    cat > "$DESTINO/$UNIDAD_TURN" <<EOF
[Unit]
Description=StarSeed · TURN del nodo de encuentro (coturn, usuario)
After=network-online.target

[Service]
Type=simple
$LIB_LINEA
ExecStart=$TURN_BIN -c $TCONF
Restart=on-failure
RestartSec=30
NoNewPrivileges=yes

[Install]
WantedBy=default.target
EOF
    paso "unidad TURN creada en $DESTINO/$UNIDAD_TURN"
    grep -q '^NODO_TURN_URLS=.' "$ENVF" \
        || paso "falta NODO_TURN_URLS en $ENVF: el nodo no anuncia TURN hasta que la pongas (turn:<host>:3478)"
fi

paso "unidades en $DESTINO (sin secretos en la unidad)"
systemctl --user daemon-reload
if [ "$ENCENDER" = yes ]; then
    systemctl --user enable --now "$UNIDAD"
    if [ -f "$DESTINO/$UNIDAD_TURN" ]; then
        systemctl --user enable --now "$UNIDAD_TURN"
    fi
    paso "encendido. Comprueba: curl -s http://127.0.0.1:8788/salud"
else
    paso "sin encender. Para arrancar: bash $0 --encender"
fi
