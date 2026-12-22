#!/usr/bin/env bash
# REP1222A · motores de IA de un nodo. Contrato: architecture/reparto-modelos-malla-1222.md
#
#   instalar-motores.sh               llama.cpp con reparto entre nodos (unos 60 MB en disco)
#   instalar-motores.sh --magnitude   además Magnitude (unos 165 MB de descarga y 350 MB en disco)
#   instalar-motores.sh --estado      qué hay puesto y qué cabe; no cambia nada
#   instalar-motores.sh --ayudar      presta la memoria de este nodo a otro nodo TUYO, hasta que lo cierres (Ctrl+C)
#
# Sin administrador y sin servicios de fondo: ~/.starseed/motores-ia, ~/.magnitude y enlaces en ~/.local/bin.
# Versiones fijadas con su sha256: los dos extremos del reparto tienen que llevar la MISMA versión de llama.cpp.
set -euo pipefail

LLAMA=b13597
MAGNITUDE=0.3.48
BASE="${STARSEED_MOTORES_IA:-$HOME/.starseed/motores-ia}"
BIN="${STARSEED_BIN:-$HOME/.local/bin}"
CASA_MAGNITUDE="$HOME/.magnitude/cli"
PUERTO_RPC=50052

di() { printf '%s\n' "$*"; }
fallo() { printf 'No se pudo: %s\n' "$*" >&2; exit 1; }
sha() { if command -v sha256sum >/dev/null; then sha256sum "$1"; else shasum -a 256 "$1"; fi | cut -d' ' -f1; }
libre_mb() { df -Pm "$1" | awk 'NR==2 {print $4}'; }

magnitude_sha=""
case "$(uname -s)-$(uname -m)" in
    Linux-x86_64)
        llama_archivo="llama-$LLAMA-bin-ubuntu-x64.tar.gz" llama_sha=293962eee48528f6db337469c03056ab02c59c910e8951a18ba9022d304470d5
        magnitude_id=linux-x64-gnu magnitude_sha=0ce9a33c6bb336f7e58f267577f5748bb493e33f73ab7917abd9f33675dad2eb ;;
    Linux-aarch64 | Linux-arm64)
        llama_archivo="llama-$LLAMA-bin-ubuntu-arm64.tar.gz" llama_sha=a4e8c22931fdd87fcc7b726be1a3a68105f482279c33df319bf70dbc49a8aa4a
        magnitude_id=linux-arm64-gnu magnitude_sha=64ed117b728bd17dfca728d8611268d2741ed5ad5584d51f44d5e50cff0086ae ;;
    Darwin-arm64)
        llama_archivo="llama-$LLAMA-bin-macos-arm64.tar.gz" llama_sha=3bbd1c19990ab24a46a4b1642ccaf8cb4aacd15b8ec00cf941d77dc30fb7d2d9
        magnitude_id=darwin-arm64 magnitude_sha=e9e27bfdada00ce9d359a1f1fafb2606829bbddf33f4014626e1bba644a93cae ;;
    *) fallo "este sistema ($(uname -s) $(uname -m)) no tiene motor propio: usa la IA de tus otros nodos por la malla." ;;
esac

# Por qué este nodo no admite Magnitude; vacío si lo admite.
pega_magnitude() {
    if [ "$(uname -s)" = Darwin ]; then
        [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 15 ] || di "pide macOS 15 o posterior"
        return 0
    fi
    local glibc
    glibc=$(getconf GNU_LIBC_VERSION 2>/dev/null | awk '{print $2}')
    if [ -z "$glibc" ] || [ "$(printf '2.35\n%s\n' "$glibc" | sort -V | head -1)" != 2.35 ]; then di "pide glibc 2.35 o posterior"; return 0; fi
    if [ "$(uname -m)" = x86_64 ] && ! { grep -qw sse4_2 /proc/cpuinfo && grep -qw popcnt /proc/cpuinfo; }; then di "pide un procesador x86-64-v2"; fi
}

# bajar <url> <sha256> <destino> <MB que necesita> <niveles que se quitan>
bajar() {
    local url=$1 firma=$2 destino=$3 mb=$4 quitar=$5 tmp
    mkdir -p "$(dirname "$destino")"
    [ "$(libre_mb "$(dirname "$destino")")" -ge "$mb" ] || fallo "hacen falta $mb MB libres y hay $(libre_mb "$(dirname "$destino")")."
    tmp=$(mktemp -d "$(dirname "$destino")/.bajando.XXXXXX")
    # shellcheck disable=SC2064
    trap "rm -rf '$tmp'" EXIT
    curl -fsSL --retry 3 -o "$tmp/archivo.tar.gz" "$url" || fallo "la descarga de $url"
    [ "$(sha "$tmp/archivo.tar.gz")" = "$firma" ] || fallo "la huella de $url no es la esperada: no se instala."
    mkdir "$tmp/dentro"
    tar -xzf "$tmp/archivo.tar.gz" -C "$tmp/dentro" --strip-components="$quitar" --no-same-owner
    mv "$tmp/dentro" "$destino"
    rm -rf "$tmp"
    trap - EXIT
}

enlazar() { mkdir -p "$BIN"; ln -sfn "$1" "$BIN/$(basename "$1")"; }

poner_llama() {
    local destino="$BASE/llama.cpp/$LLAMA"
    if [ ! -x "$destino/llama-server" ]; then
        bajar "https://github.com/ggml-org/llama.cpp/releases/download/$LLAMA/$llama_archivo" "$llama_sha" "$destino" 300 1
    fi
    "$destino/llama-server" --version >/dev/null 2>&1 || fallo "llama.cpp está puesto en $destino pero no arranca en este equipo."
    enlazar "$destino/llama-server"
    enlazar "$destino/ggml-rpc-server"
    di "llama.cpp $LLAMA listo."
}

# Magnitude solo arranca desde su propia carpeta (~/.magnitude/cli/<versión>, con «current»): es donde la deja su instalador.
poner_magnitude() {
    local destino="$CASA_MAGNITUDE/$MAGNITUDE" pega
    pega=$(pega_magnitude)
    [ -z "$pega" ] || fallo "Magnitude $pega. llama.cpp sí queda puesto."
    if [ ! -x "$destino/magnitude" ]; then
        bajar "https://github.com/magnitudedev/magnitude/releases/download/%40magnitudedev/cli%40$MAGNITUDE/magnitude-cli-only-$magnitude_id.tar.gz" "$magnitude_sha" "$destino" 900 0
    fi
    "$destino/magnitude" --version >/dev/null 2>&1 || fallo "Magnitude está puesto en $destino pero no arranca en este equipo."
    ln -sfn "$MAGNITUDE" "$CASA_MAGNITUDE/current"
    enlazar "$CASA_MAGNITUDE/current/magnitude"
    di "Magnitude $MAGNITUDE listo. Para usarlo: magnitude serve (se cierra con Ctrl+C)."
}

estado() {
    local pega
    if [ -x "$BASE/llama.cpp/$LLAMA/llama-server" ]; then di "llama.cpp $LLAMA: puesto"; else di "llama.cpp $LLAMA: falta"; fi
    pega=$(pega_magnitude)
    if [ -x "$CASA_MAGNITUDE/current/magnitude" ]; then di "Magnitude $MAGNITUDE: puesto"
    elif [ -n "$pega" ]; then di "Magnitude $MAGNITUDE: no corre aquí ($pega)"
    else di "Magnitude $MAGNITUDE: falta"; fi
    di "Disco libre: $(libre_mb "$HOME") MB"
}

case "${1:-}" in
    "") poner_llama ;;
    --magnitude) poner_llama; poner_magnitude ;;
    --estado) estado ;;
    --ayudar)
        poner_llama
        di "Este nodo presta su memoria en 127.0.0.1:$PUERTO_RPC. No se abre a la red: el otro nodo llega por un túnel."
        di "En el nodo principal:  ssh -N -L 50152:127.0.0.1:$PUERTO_RPC <este-nodo>"
        di "                       llama-server -m modelo.gguf --rpc 127.0.0.1:50152 --host 127.0.0.1 --port 8796 -c 4096"
        exec "$BASE/llama.cpp/$LLAMA/ggml-rpc-server" -H 127.0.0.1 -p "$PUERTO_RPC" ;;
    *) fallo "no conozco «$1» (vale: --magnitude, --estado, --ayudar)." ;;
esac
