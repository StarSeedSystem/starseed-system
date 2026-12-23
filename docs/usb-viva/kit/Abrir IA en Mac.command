#!/bin/zsh
# Abre el modelo ligero en esta Mac. Solo se escucha dentro de la propia computadora.
cd "${0:A:h}" || exit 1
MODELO="${1:-Modelos-de-IA/Qwen3.5-2B-Q4_K_M.gguf}"
echo "Abriendo $MODELO. La primera vez tarda uno o dos minutos."
echo "Para terminar, cierra esta ventana."
(for i in {1..180}; do curl -sf http://127.0.0.1:4729/health >/dev/null && { open http://127.0.0.1:4729; break; }; sleep 1; done) &
exec ./Motor-de-IA/mac/llama-server -m "$MODELO" --host 127.0.0.1 --port 4729 -c 4096 --reasoning-budget 0
