#!/usr/bin/env python3
"""Catálogo de capacidades de los modelos de IA de StarSeed OS (MDL1201).

Python puro: sin red, sin claves, sin dependencias externas. Imprime a
stdout un JSON con nombre, tamaño aproximado en GB y dispositivo objetivo
de cada modelo. Fuentes: metagenesis.md y memory/orquestacion-economica.md.
"""

import json

# Tamaños: los locales están medidos (BitNet ~0,5 GB en llama-server;
# Needle 3: 22-127 MB; Laya cuantizado). Los de nube son aproximaciones de
# sus pesos públicos; None = modelo cerrado que no publica pesos.
# Dispositivo: "mac" (CPU local de 8 GB), "esp32" o "nube" (NIM y demás).
CATALOGO = [
    # Capa de reflejo y decisión en local (trinidad: Needle → Jev → BitNet).
    {"nombre": "needle-3", "tamano_gb": 0.13, "dispositivo": "mac"},
    {"nombre": "bitnet-b1.58-2b", "tamano_gb": 0.5, "dispositivo": "mac"},
    {"nombre": "laya", "tamano_gb": 0.2, "dispositivo": "mac"},
    {"nombre": "needle-2", "tamano_gb": 0.03, "dispositivo": "esp32"},
    # Escritores de nube verificados en el enjambre (starseed-enjambre.py).
    {"nombre": "nvidia/nvidia/nemotron-3-ultra-550b-a55b", "tamano_gb": 550.0, "dispositivo": "nube"},
    {"nombre": "nvidia/minimaxai/minimax-m3.1-flash", "tamano_gb": 230.0, "dispositivo": "nube"},
    {"nombre": "nvidia/nvidia/nemotron-3-super-120b-a12b", "tamano_gb": 120.0, "dispositivo": "nube"},
    {"nombre": "nvidia/z-ai/glm-5.3", "tamano_gb": 355.0, "dispositivo": "nube"},
    {"nombre": "nvidia/moonshotai/kimi-k3", "tamano_gb": 600.0, "dispositivo": "nube"},
    {"nombre": "openai/gpt-oss-20b", "tamano_gb": 13.0, "dispositivo": "nube"},
    {"nombre": "openai/gpt-oss-120b", "tamano_gb": 65.0, "dispositivo": "nube"},
    {"nombre": "xkiro/qwen/qwen3-coder-plus:free", "tamano_gb": None, "dispositivo": "nube"},
    {"nombre": "llm7/minimax-m2.7", "tamano_gb": None, "dispositivo": "nube"},
    # Dirección, revisión y decisión tipada (Antigravity, OpenRouter con techo).
    {"nombre": "google/gemini-3.6-flash", "tamano_gb": None, "dispositivo": "nube"},
    {"nombre": "google/gemini-3.8-flash-low", "tamano_gb": None, "dispositivo": "nube"},
    {"nombre": "claude/sonnet", "tamano_gb": None, "dispositivo": "nube"},
    {"nombre": "claude/opus", "tamano_gb": None, "dispositivo": "nube"},
    {"nombre": "~typesafe/jev-latest", "tamano_gb": None, "dispositivo": "nube"},
]


def main() -> None:
    """Escribe el catálogo completo como JSON en stdout."""
    print(json.dumps(CATALOGO, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
