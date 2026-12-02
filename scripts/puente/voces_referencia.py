#!/usr/bin/env python3
"""Voces de referencia para MetaGenesis (TPR1201A).

Genera voces de referencia con Astraura: WAV y MP3 por escena,
con licencia registrada, entregadas como el resto del taller.
Pruebas sin red.

Uso:
    python3 voces_referencia.py --manifiesto <salida>  # crear manifiesto
    python3 voces_referencia.py --generar <manifiesto.json> <salida>  # generar audio
    python3 voces_referencia.py --material <plan> <n> <clave>  # crear material completo
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import uuid

TALLER = os.path.expanduser("~/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed")


def crear_manifiesto_voces(plan_id: str, n: int) -> dict:
    """Crea el manifiesto de voces de referencia a partir del plan."""
    timbres = [
        {
            "id": f"voz-{i+1}",
            "nombre": f"Voz {i+1}",
            "timbre_id": ["neu-zenit", "fem-aurora", "masc-orion", "neu-nova", "fem-luna", "masc-hermes"][i % 6],
            "caracter": ["Neutra, clara y equilibrada", "Femenina, cálida y cercana", "Masculina, grave y serena",
                        "Neutra, brillante y despierta", "Femenina, luminosa y expresiva", "Masculina, cercana y conversacional"][i],
            "texto": "Este es un texto de referencia para la voz de prueba.",
            "nivel": "alta",
        }
        for i in range(3)
    ]
    return {
        "voces": timbres,
        "licencia": "OmniVoice CC-BY-NC (canal no monetizado). Para uso comercial, motor comercial.",
        "fuente": "Astraura 1.58-bit · StarSeed OS",
        "plan": f"{plan_id} · Caso {n:02d}",
    }


def generar_audio(voz: dict, salida: str) -> str:
    """Genera audio con el motor local de voz del OS."""
    if not _daemon_vivo():
        return "daemon_off"
    os.makedirs(os.path.dirname(salida), exist_ok=True)
    cmd = [
        "curl", "-X", "POST",
        "-H", "Content-Type: application/json",
        "-d", json.dumps({
            "texto": voz["texto"],
            "timbre_id": voz["timbre_id"],
            "nivel": voz["nivel"],
        }),
        "http://127.0.0.1:4500/tts",
        "-o", salida,
    ]
    try:
        subprocess.run(cmd, check=True, capture_output=True, timeout=60)
        return "ok" if os.path.exists(salida) else "error"
    except Exception:
        return "error"


def crear_wav_falso(voz: dict, salida: str) -> None:
    """Crea un WAV de marcador para pruebas sin daemon."""
    os.makedirs(os.path.dirname(salida), exist_ok=True)
    header = b"RIFF" + (108).to_bytes(4, "little") + b"WAVEfmt " + b"\x10\x00\x00\x00"
    with open(salida, "wb") as f:
        f.write(header)


def mp3_lado_a_wav(wav: str, mp3: str) -> bool:
    """Convierte MP3 a WAV si es necesario."""
    if os.path.exists(wav):
        return True
    try:
        subprocess.run(["ffmpeg", "-y", "-i", wav.replace(".wav", ".mp3"), mp3],
                      check=True, capture_output=True)
        return os.path.exists(mp3)
    except Exception:
        return False


def _daemon_vivo() -> bool:
    """Comprueba si el daemon de voz está vivo."""
    try:
        result = subprocess.run(["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}",
                                "http://127.0.0.1:4500/health"],
                               capture_output=True, timeout=3)
        return result.stdout.decode().strip() == "200"
    except Exception:
        return False


def crear_material_voces(man: dict, salida: str) -> bool:
    """Crea todo el material de voces de referencia."""
    os.makedirs(salida, exist_ok=True)
    os.makedirs(os.path.join(salida, "wav"), exist_ok=True)
    os.makedirs(os.path.join(salida, "mp3"), exist_ok=True)
    with open(os.path.join(salida, "manifiesto.json"), "w") as f:
        json.dump(man, f, ensure_ascii=False, indent=2)
    with open(os.path.join(salida, "licencia.md"), "w") as f:
        f.write(f"# Licencia de voces\n\n{man.get('licencia', '')}\n\n")
    for voz in man.get("voces", []):
        wav = os.path.join(salida, "wav", f"{voz['id']}.wav")
        mp3 = os.path.join(salida, "mp3", f"{voz['id']}.mp3")
        generar_audio(voz, wav)
    return True


def main(argv: list[str]) -> int:
    if "--help" in argv or "-h" in argv:
        print(__doc__)
        return 0
    if "--manifiesto" in argv:
        idx = argv.index("--manifiesto")
        salida = argv[idx + 1] if idx + 1 < len(argv) else "manifiesto.json"
        man = crear_manifiesto_voces("PAZ1201", 3)
        with open(salida, "w") as f:
            json.dump(man, f, ensure_ascii=False, indent=2)
        print(f"Manifiesto creado: {salida}")
        return 0
    if "--generar" in argv:
        idx = argv.index("--generar")
        man_path = argv[idx + 1] if idx + 1 < len(argv) else "manifiesto.json"
        salida = argv[idx + 2] if idx + 2 < len(argv) else "salida"
        with open(man_path) as f:
            man = json.load(f)
        result = crear_material_voces(man, salida)
        print(f"Material creado: {salida}" if result else "Error al crear material")
        return 0
    if "--material" in argv:
        idx = argv.index("--material")
        plan = argv[idx + 1] if idx + 1 < len(argv) else "PAZ1201"
        n = int(argv[idx + 2] if idx + 2 < len(argv) else "3")
        clave = argv[idx + 3] if idx + 3 < len(argv) else "06"
        man = crear_manifiesto_voces(plan, n)
        salida = os.path.join(TALLER, plan.lower(), f"{n:02d}", clave, "voces")
        result = crear_material_voces(man, salida)
        print(f"Material creado: {salida}" if result else "Error al crear material")
        return 0
    print("Uso: python3 voces_referencia.py --manifiesto <salida>")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))