#!/bin/sh
# instalar-nodo.sh — deja el icono y el lanzador de StarSeed OS en el escritorio (LNX1128A).
#
# No pide sudo: todo va a la carpeta de la persona (~/.local). Idempotente: se puede
# lanzar las veces que haga falta y solo añade lo que falta; respeta lo que ya editaste.
#
# Uso:
#   claude/nodo/instalar-nodo.sh [RUTA.AppImage]
#   claude/nodo/instalar-nodo.sh --ayuda
#
# Sin argumento usa $HOME/StarSeed/StarSeed-OS.AppImage; si no existe, el binario
# instalado (starseed-native) o la ruta que ya tenga el lanzador.

set -eu

NOMBRE="StarSeed OS"
CLASE_WM="starseed-os"
ID_ICONO="starseed-os"
APPS="$HOME/.local/share/applications"
DESKTOP="$APPS/starseed-os.desktop"
ICONOS="$HOME/.local/share/icons/hicolor"
PIXMAPS="$HOME/.local/share/pixmaps"
AUTOSTART="$HOME/.config/autostart"

case "${1:-}" in
    -h|--ayuda)
        sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
        exit 0
        ;;
esac

APPIMAGE=${1:-"$HOME/StarSeed/StarSeed-OS.AppImage"}
if [ -n "${1:-}" ] && [ ! -f "$APPIMAGE" ]; then
    echo "No encuentro el AppImage: $APPIMAGE" >&2
    exit 1
fi

# ── 1. ¿Qué ejecutable va en Exec? ──────────────────────────────────────────
if [ -n "${1:-}" ] && [ -f "$APPIMAGE" ]; then
    RUTA_EJECUTABLE=$(cd "$(dirname "$APPIMAGE")" && pwd)/$(basename "$APPIMAGE")
elif [ -f "$HOME/StarSeed/StarSeed-OS.AppImage" ]; then
    RUTA_EJECUTABLE="$HOME/StarSeed/StarSeed-OS.AppImage"
elif command -v starseed-native >/dev/null 2>&1; then
    RUTA_EJECUTABLE=$(command -v starseed-native)
else
    RUTA_EJECUTABLE=""
    if [ -f "$DESKTOP" ]; then
        RUTA_EJECUTABLE=$(sed -n 's/^Exec=//p' "$DESKTOP" | head -n1 | sed -e 's/^"//' -e 's/".*//' -e 's/ .*//')
    fi
    if [ -z "$RUTA_EJECUTABLE" ] || [ ! -e "$RUTA_EJECUTABLE" ]; then
        echo "No encuentro StarSeed OS. Pásame la ruta del AppImage:" >&2
        echo "  $0 /ruta/a/StarSeed-OS.AppImage" >&2
        exit 1
    fi
fi
case "$RUTA_EJECUTABLE" in
    *[[:space:]]*|*\"*) EXEC="\"$RUTA_EJECUTABLE\" %U" ;;
    *) EXEC="$RUTA_EJECUTABLE %U" ;;
esac
echo "[1/4] Ejecutable: $RUTA_EJECUTABLE"

# ── 2. Iconos (del AppImage si es AppImage; si no, ya los pone la app al abrir) ─
if [ -f "$RUTA_EJECUTABLE" ] && head -c 4 "$RUTA_EJECUTABLE" 2>/dev/null | grep -q ELF; then
    :
elif [ -f "$RUTA_EJECUTABLE" ]; then
    TMP=$(mktemp -d)
    trap 'rm -rf "$TMP"' EXIT INT TERM
    if (cd "$TMP" && "$RUTA_EJECUTABLE" --appimage-extract >/dev/null 2>&1); then
        encontrados=0
        for png in $(find "$TMP/squashfs-root" -type f -name '*.png' 2>/dev/null); do
            talla=$(printf '%s' "$png" | sed -n 's#.*/hicolor/\([^/]*\)/apps/.*#\1#p')
            [ -n "$talla" ] || talla=256x256
            mkdir -p "$ICONOS/$talla/apps"
            cp -f "$png" "$ICONOS/$talla/apps/$ID_ICONO.png"
            encontrados=$((encontrados + 1))
        done
        if [ "$encontrados" -gt 0 ]; then
            mkdir -p "$PIXMAPS"
            for talla in 512x512 256x256 128x128 64x64 48x48 32x32; do
                if [ -f "$ICONOS/$talla/apps/$ID_ICONO.png" ]; then
                    cp -f "$ICONOS/$talla/apps/$ID_ICONO.png" "$PIXMAPS/$ID_ICONO.png"
                    break
                fi
            done
            echo "[2/4] Iconos instalados ($encontrados tamaños)"
        else
            echo "[2/4] El AppImage no traía iconos; la app los pondrá al abrirse"
        fi
    else
        echo "[2/4] No pude extraer el AppImage; la app pondrá los iconos al abrirse"
    fi
else
    echo "[2/4] Sin AppImage; los iconos los pone la app al abrirse"
fi

# ── 3. Lanzador: crea o completa sin pisar lo editado ───────────────────────
mkdir -p "$APPS"
DESEADAS="Type=Application|Name=$NOMBRE|Comment=Sistema Operativo Social Descentralizado StarSeed|Icon=$ID_ICONO|Terminal=false|Categories=Network;Utility;|StartupNotify=true|StartupWMClass=$CLASE_WM"

if [ -f "$DESKTOP" ]; then
    actual_exec=$(sed -n 's/^Exec=//p' "$DESKTOP" | head -n1)
    primera=$(printf '%s\n' "$actual_exec" | awk '{ if (substr($0,1,1)=="\"") { sub(/^"/,""); sub(/".*/,""); print; exit } print $1 }')
    if [ -n "$primera" ] && [ -e "$primera" ]; then exec_vale=1; else exec_vale=0; fi
else
    exec_vale=0
fi

cat "$DESKTOP" 2>/dev/null | awk -v exec_nueva="Exec=$EXEC" -v exec_vale="$exec_vale" -v deseadas="$DESEADAS" '
function clave(l,  i){ i=index(l,"="); return i ? substr(l,1,i-1) : "" }
function valor(l,  i){ i=index(l,"="); return i ? substr(l,i+1) : "" }
BEGIN{
    n=split(deseadas, D, "|")
    for(i=1;i<=n;i++){ k=D[i]; sub(/=.*/,"",k); V[k]=D[i]; sub(/^[^=]*=/,"",V[k]) }
    ini=0
}
{ lineas[NR]=$0 }
END{
    for(i=1;i<=NR;i++) if(lineas[i]=="[Desktop Entry]"){ ini=i; break }
    if(!ini){
        print "[Desktop Entry]"
        for(i=1;i<=n;i++) print D[i]
        print exec_nueva
        for(i=1;i<=NR;i++) print lineas[i]
        exit
    }
    fin=NR
    for(i=ini+1;i<=NR;i++) if(substr(lineas[i],1,1)=="["){ fin=i-1; break }
    for(i=1;i<=ini;i++) print lineas[i]
    for(i=ini+1;i<=fin;i++){
        l=lineas[i]; k=clave(l)
        if(k=="Exec"){ S["Exec"]=1; if(exec_vale=="1") print l; else print exec_nueva; continue }
        if(k in V){
            S[k]=1
            if(valor(l)==""){ sub(/=.*/,"",l); print l"="V[k] } else print l
            continue
        }
        print l
    }
    for(i=1;i<=n;i++){ k=D[i]; sub(/=.*/,"",k); if(!(k in S)) print D[i] }
    if(!("Exec" in S)) print exec_nueva
    for(i=fin+1;i<=NR;i++) print lineas[i]
}' > "$DESKTOP.tmp.$$" 2>/dev/null || { rm -f "$DESKTOP.tmp.$$"; }
if [ -f "$DESKTOP.tmp.$$" ]; then mv -f "$DESKTOP.tmp.$$" "$DESKTOP"; fi
echo "[3/4] Lanzador: $DESKTOP"

# ── 4. Autostart: si ya existe uno de StarSeed sin icono, se lo añade ───────
if [ -d "$AUTOSTART" ]; then
    for f in "$AUTOSTART"/*.desktop; do
        [ -e "$f" ] || continue
        case "$(basename "$f")" in *[Ss]tar[Ss]eed*) ;; *) continue ;; esac
        if ! grep -q '^Icon=.' "$f"; then
            awk -v icono="$ID_ICONO" 'BEGIN{p=0} {print} /^\[Desktop Entry\]/{ if(!p){ print "Icon=" icono; p=1 } }' "$f" > "$f.tmp.$$" \
                && mv -f "$f.tmp.$$" "$f"
        fi
    done
    echo "[4/4] Autostart revisado"
else
    echo "[4/4] Sin autostart que revisar"
fi

if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$APPS" >/dev/null 2>&1 || true
fi
if [ -f "$ICONOS/index.theme" ] && command -v gtk-update-icon-cache >/dev/null 2>&1; then
    gtk-update-icon-cache -f -t "$ICONOS" >/dev/null 2>&1 || true
fi

echo "Listo. StarSeed OS ya tiene icono y lanzador en tu escritorio."
