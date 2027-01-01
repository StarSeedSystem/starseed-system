#!/bin/bash
# VIG0101A · Que StarSeed OS se reabra sola en un nodo Linux si se cae (no si la cierra una persona).
# Uso, desde la Mac:  bash deploy/nodo/instalar-vigia-app.sh <nodo> [--quitar]
# No pide administrador. Cambia solo el programa del arranque automático y del menú; guarda copia `.antes-vigia`.
# La app respeta ese cambio: solo corrige un `Exec` cuyo programa ya no existe.
set -euo pipefail
NODO="${1:?Uso: instalar-vigia-app.sh <nodo> [--quitar]}"
ACCION="${2:-poner}"
AQUI="$(cd "$(dirname "$0")" && pwd)"
SSH=(ssh -o ConnectTimeout=90 "$NODO")
if [ "$ACCION" != "--quitar" ]; then
    "${SSH[@]}" 'mkdir -p ~/.starseed/nodo && cat > ~/.starseed/nodo/vigia-app.py.nuevo && python3 -m py_compile ~/.starseed/nodo/vigia-app.py.nuevo && chmod 755 ~/.starseed/nodo/vigia-app.py.nuevo && mv ~/.starseed/nodo/vigia-app.py.nuevo ~/.starseed/nodo/vigia-app.py' <"$AQUI/vigia-app.py"
fi
"${SSH[@]}" "ACCION='$ACCION' bash -s" <<'NODO'
set -euo pipefail
APP="$HOME/StarSeed/StarSeed-OS.AppImage"
VIGIA="$HOME/.starseed/nodo/vigia-app.py"
[ -x "$APP" ] || { echo "No está $APP: no se cambia nada"; exit 1; }
for f in "$HOME/.config/autostart/StarSeed OS.desktop" "$HOME/.local/share/applications/starseed-os.desktop"; do
    [ -f "$f" ] || { echo "no está: $f"; continue; }
    if [ "$ACCION" = "--quitar" ]; then
        sed -i "s|^Exec=$VIGIA |Exec=|" "$f"
    elif ! grep -q "^Exec=$VIGIA " "$f"; then
        cp -p "$f" "$f.antes-vigia"
        sed -i "s|^Exec=\"\{0,1\}$APP\"\{0,1\}|Exec=$VIGIA $APP|" "$f"
    fi
    grep -H '^Exec=' "$f"
done
NODO
