#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Servidor Bonsai en la A1 para la malla (SRV1201B · dirección 1201m · 2026-12-01).

Sirve Ternary Bonsai 2 9B (Q2_0, 2,56 GB) con `llama-server` en la A1 (ARM, CPU) como
«capa servidor» de la malla, con salud para MetaGenesis. Con ≥ 10 GB libres SUGIERE (nunca
hace) pasar a Ternary Bonsai 2.5 27B desde el almacén Maggabox. Reglas (metagenesis.md §8
y 💠): lo DECISIVO es puro y probado; los efectos (red, disco, systemd) viven en el lanzador
y la unidad de abajo, y `main` solo los enlaza. Las pruebas NUNCA tocan red, Hugging Face,
SSH, la A1, GitHub, Telegram ni credenciales. Modos: estado (por defecto), preparar,
arrancar, parar. Sin claves: solo nombres de variable.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.request
from typing import Any, Optional

USUARIO, CASA = "starseed", "/home/starseed"
DIR = CASA + "/herramientas/llama.cpp"
BIN = DIR + "/build/bin/llama-server"
REPO_LLAMA = "https://github.com/ggml-org/llama.cpp"
ALMACEN_27B = "~/StarSeed-almacen/modelos/bonsai-2.5-27b"
MODELO_27B, ARCHIVO_27B = "prism-ml/Ternary-Bonsai-2.5-27B-gguf", "Ternary-Bonsai-2.5-27B-Q2_0.gguf"
RUTA_MODELO = CASA + "/modelos/bonsai-9b.gguf"
LANZADOR = CASA + "/herramientas/bonsai-lanzar.sh"
UNIDAD = CASA + "/.config/systemd/user/starseed-bonsai.service"
PUERTO, SHA_9B, ACTUALIZADAS_DESDE = 8791, "3561df7ac7d26a71ffa991ac2db740b10841c3a350aa2676ccd3ff5d428b4e8b", "2026-11-04"
UMBRAL_ARRANQUE_GB, UMBRAL_SUGERIR_27B_GB = 3.5, 10.0

LANZADOR_SH = r"""#!/bin/bash
# StarSeed · servidor Bonsai de la malla en la A1 (lo escribe scripts/puente/a1_bonsai.py).
set -u
export HOME=/home/starseed
exec "${STARSEED_BONSAI_BIN:-__BIN__}" --model "${STARSEED_BONSAI_MODELO:-__MODELO__}" \
  --host 127.0.0.1 --port __PUERTO__ --ctx-size 4096 --parallel 1 --n-gpu-layers 0
"""

UNIDAD_TXT = """[Unit]
Description=StarSeed · servidor Bonsai de la malla (A1, solo 127.0.0.1:%d)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
ExecStart=/bin/bash %s
Restart=always
RestartSec=30
Nice=10
MemoryMax=3500M
MemoryHigh=3000M

[Install]
WantedBy=default.target
""" % (PUERTO, LANZADOR)


def paso(t: str) -> None:
    print("[a1-bonsai] " + t, flush=True)


def memoria_libre_gb(meminfo: str) -> float:
    """PURA. MemAvailable de /proc/meminfo en GB (0,0 si no está)."""
    m = re.search(r"^MemAvailable:\s+(\d+)\s*kB", str(meminfo or ""), re.M)
    return int(m.group(1)) / 1024 / 1024 if m else 0.0


def modelo_actualizado(version: str, desde: str = ACTUALIZADAS_DESDE) -> bool:
    """PURA. ¿La Bonsai 2 está actualizada (≥ `desde`)? Sin fecha legible, no (no se inventa)."""
    m = re.search(r"(\d{4}-\d{2}-\d{2})", str(version or ""))
    return bool(m) and m.group(1) >= desde


def sugerencia(ram_libre_gb: float) -> Optional[dict[str, Any]]:
    """PURA. Con ≥ 10 GB libres SUGIERE (no hace) pasar a 27B desde el almacén de la Maggabox."""
    if ram_libre_gb < UMBRAL_SUGERIR_27B_GB:
        return None
    return {"accion": "sugerir-27b", "modelo": MODELO_27B, "archivo": ARCHIVO_27B,
            "origen": ALMACEN_27B,
            "motivo": "%.1f GB libres ≥ %.0f GB" % (ram_libre_gb, UMBRAL_SUGERIR_27B_GB)}


def decidir(ram_libre_gb: float, modelo_ok: bool, bin_ok: bool) -> dict[str, Any]:
    """PURA. Qué haría el servidor con la RAM libre y si el modelo y el binario están listos."""
    if not bin_ok:
        return {"accion": "preparar", "motivo": "falta llama-server"}
    if not modelo_ok:
        return {"accion": "preparar", "motivo": "falta el modelo 9B"}
    if ram_libre_gb < UMBRAL_ARRANQUE_GB:
        return {"accion": "no-arranca",
                "motivo": "%.1f GB libres < %.1f GB" % (ram_libre_gb, UMBRAL_ARRANQUE_GB)}
    return {"accion": "arrancar",
            "motivo": "%.1f GB libres ≥ %.1f GB" % (ram_libre_gb, UMBRAL_ARRANQUE_GB)}


def salud(datos: Optional[dict[str, Any]]) -> dict[str, Any]:
    """PURA. La salud que expone MetaGenesis: tokens/s, RAM y versión del servidor."""
    d = datos or {}
    return {"tokens_s": d.get("tokens_s"), "ram_mb": d.get("ram_mb"),
            "version": d.get("version"), "vivo": bool(d.get("vivo"))}


def args_llanta_server(modelo: str, binario: str = BIN, puerto: int = PUERTO) -> list[str]:
    """PURA. Los argumentos de `llama-server` como LISTA (nunca shell): solo 127.0.0.1."""
    return [binario, "--model", modelo, "--host", "127.0.0.1", "--port", str(puerto),
            "--ctx-size", "4096", "--parallel", "1", "--n-gpu-layers", "0"]


def como_starseed(orden: str, cwd: Optional[str] = None, timeout: int = 3600) -> tuple[int, str]:
    r = subprocess.run(["runuser", "-u", USUARIO, "--", "env", "HOME=" + CASA, "bash", "-lc", orden],
                       cwd=cwd, capture_output=True, text=True, timeout=timeout)
    return r.returncode, ((r.stdout or "") + (r.stderr or ""))[-600:]


def escribir(ruta: str, texto: str, modo: int, dueno: bool = True) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        f.write(texto)
    os.chmod(ruta + ".tmp", modo)
    if dueno:
        subprocess.run(["chown", "%s:%s" % (USUARIO, USUARIO), ruta + ".tmp"])
    os.replace(ruta + ".tmp", ruta)


def _leer_meminfo() -> str:
    try:
        with open("/proc/meminfo", encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


def _salud_remota() -> dict[str, Any]:
    """Mira la salud del servidor local (127.0.0.1); no expone nada hacia fuera."""
    try:
        with urllib.request.urlopen("http://127.0.0.1:%d/health" % PUERTO, timeout=5) as r:
            return json.loads(r.read().decode("utf-8", "replace"))
    except Exception:  # noqa: BLE001 — aún no responde
        return {}


def estado() -> dict[str, Any]:
    """El estado para MetaGenesis y la capa «servidor»: decisión, sugerencia y salud."""
    libre = memoria_libre_gb(_leer_meminfo())
    d = decidir(libre, os.path.exists(RUTA_MODELO), os.path.exists(BIN))
    return {"accion": d["accion"], "motivo": d["motivo"], "ram_libre_gb": round(libre, 2),
            "sugerencia": sugerencia(libre), "salud": salud(_salud_remota())}


def preparar() -> int:
    """Prepara llama.cpp; deja el lanzador y la unidad de usuario listos. Solo se llama en la A1."""
    os.makedirs(CASA + "/herramientas", exist_ok=True)
    subprocess.run(["chown", "%s:%s" % (USUARIO, USUARIO), CASA + "/herramientas"])
    if not os.path.isdir(DIR + "/.git"):
        rc, s = como_starseed("git clone -q %s %s" % (REPO_LLAMA, DIR), timeout=900)
        paso("clonado llama.cpp" if rc == 0 else "no pude clonar: " + s)
        if rc != 0:
            return 1
    rc, s = como_starseed("cmake -B build -DGGML_NATIVE=ON -DLLAMA_BUILD_TESTS=OFF && "
                          "cmake --build build -j2", cwd=DIR, timeout=3600)
    if rc != 0:
        paso("build de llama.cpp falló: " + s)
        return 1
    paso("llama.cpp listo en " + BIN)
    escribir(LANZADOR, LANZADOR_SH.replace("__MODELO__", RUTA_MODELO).replace("__BIN__", BIN)
             .replace("__PUERTO__", str(PUERTO)), 0o700)
    escribir(UNIDAD, UNIDAD_TXT, 0o644, dueno=False)
    subprocess.run(["systemctl", "--user", "daemon-reload"])
    subprocess.run(["systemctl", "--user", "enable", "-q", "starseed-bonsai"])
    paso("unidad de usuario starseed-bonsai lista (arrancar la pone en marcha)")
    return 0


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Servidor Bonsai en la A1 para la malla")
    parser.add_argument("modo", nargs="?", default="estado",
                        choices=["estado", "preparar", "arrancar", "parar"])
    args = parser.parse_args(argv)
    if args.modo == "estado":
        print(json.dumps(estado(), ensure_ascii=False))
        return 0
    if args.modo == "preparar":
        return preparar()
    accion = "restart" if args.modo == "arrancar" else "stop"
    subprocess.run(["systemctl", "--user", accion, "starseed-bonsai"])
    paso("servicio starseed-bonsai " + ("(re)arrancado" if args.modo == "arrancar" else "parado"))
    return 0


if __name__ == "__main__":
    sys.exit(main())