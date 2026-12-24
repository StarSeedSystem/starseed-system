#!/usr/bin/env bash
# Las mismas órdenes de nmcli que da vpn_aparato.rs, contra el servidor de prueba (VPN1224B). Solo en las máquinas de GitHub.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo "Solo en las máquinas de GitHub: cambia la red del equipo."; exit 1; }
RAIZ=$(cd "$(dirname "$0")/.." && pwd)
D=$(mktemp -d)
# Que NetworkManager solo toque el túnel: la red de esta máquina la lleva otro programa.
printf '[keyfile]\nunmanaged-devices=*,except:type:wireguard\n' | sudo tee /etc/NetworkManager/conf.d/99-prueba.conf > /dev/null
sudo systemctl restart NetworkManager
cargo build --locked --example servidor_prueba --manifest-path "$RAIZ/Cargo.toml"
"$RAIZ/target/debug/examples/servidor_prueba" "$D/starseed-os.conf" 10.99.0.0/24 > "$D/listo" &
trap 'kill %1' EXIT
until [ -s "$D/listo" ]; do sleep 0.1; done
nm() { sudo env LC_ALL=C.UTF-8 LANGUAGE= nmcli "$@"; }
mal() { echo "✗ $1"; exit 1; }
UUID=$(nm connection import type wireguard file "$D/starseed-os.conf" | grep -oE '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}')
nm connection modify uuid "$UUID" connection.autoconnect no connection.id "StarSeed · Mi nodo"
nm connection down uuid "$UUID" || true
nm -t -f UUID,AUTOCONNECT,STATE connection show | grep "^$UUID:no:$"
echo "✓ puesta y apagada"
nm --wait 20 connection up uuid "$UUID"
ping -c 1 -W 5 10.99.0.1 > /dev/null
[ "$(cat /sys/class/net/starseed-os/statistics/rx_bytes)" -gt 0 ]
echo "✓ encendida: el servidor contesta por el túnel"
nm connection down uuid "$UUID"
if ping -c 1 -W 2 10.99.0.1 > /dev/null; then mal "sigue saliendo por el túnel después de apagarla"; fi
nm connection delete uuid "$UUID"
if nm -t -f UUID connection show | grep "$UUID"; then mal "la conexión sigue ahí después de quitarla"; fi
echo "✓ apagada y quitada"
