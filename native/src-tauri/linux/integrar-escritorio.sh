#!/bin/sh
# integrar-escritorio.sh — deja el icono «starseed-os» en el tema del sistema
# tras instalar o actualizar el .deb/.rpm (LNX1128A · 2026-11-29).
#
# Tauri instala los iconos con el nombre del binario (`starseed-native.png`) y el
# .desktop de la plantilla apunta a `Icon=starseed-os`. Este guion copia el icono
# con el nombre que espera el .desktop. Idempotente y sin fallar si algo no está.

set -eu

for dir in /usr/share/icons/hicolor/*/apps; do
    [ -d "$dir" ] || continue
    destino="$dir/starseed-os.png"
    for origen in "$dir/starseed-native.png" "$dir/StarSeed OS.png" "$dir/star-seed-os.png"; do
        [ -f "$origen" ] || continue
        [ "$origen" = "$destino" ] && continue
        cp -f "$origen" "$destino" 2>/dev/null || true
    done
done

if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true
fi

exit 0
