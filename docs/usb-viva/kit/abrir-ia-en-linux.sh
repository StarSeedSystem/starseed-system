#!/bin/sh
# Abre el modelo ligero en Linux. Solo se escucha dentro de la propia computadora.
cd "$(dirname "$0")" || exit 1
case "$(uname -m)" in aarch64|arm64) MOTOR=linux-arm ;; *) MOTOR=linux ;; esac
MODELO="${1:-Modelos-de-IA/Qwen3.5-2B-Q4_K_M.gguf}"
# Muchas distribuciones no dejan ejecutar programas desde una USB: se copia el motor a una carpeta temporal.
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
cp -R "Motor-de-IA/$MOTOR/." "$TMP/"; chmod +x "$TMP"/llama-*
echo "Cuando diga «listening», abre http://127.0.0.1:4729 en el navegador. Para terminar: Ctrl+C."
LD_LIBRARY_PATH="$TMP" "$TMP/llama-server" -m "$MODELO" --host 127.0.0.1 --port 4729 -c 4096 --reasoning-budget 0
