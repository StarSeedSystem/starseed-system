#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Registro único de directores (DIR1212F).

Este módulo proporciona acceso al registro de directores y utilidades para validarlo.
El registro vive en scripts/puente/directores.json y contiene:
- nombre: nombre legible del director
- guion: ruta relativa al guion en scripts/puente/
- servicio: etiqueta launchd (com.starseed.*)
- intervalo: frecuencia de ejecución (segundos como int, o string descriptivo)
- archivos: lista de archivos compartidos que escribe el director
"""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any


DIRECTORIO = Path(__file__).parent
RAIZ = DIRECTORIO.parent.parent
REGISTRO_PATH = DIRECTORIO / "directores.json"


def cargar_registro() -> list[dict[str, Any]]:
    """Carga el registro de directores desde directores.json."""
    with open(REGISTRO_PATH, encoding="utf-8") as f:
        return json.load(f)


def guardar_registro(registro: list[dict[str, Any]]) -> None:
    """Guarda el registro de directores en directores.json (atómico)."""
    import tempfile
    fd, tmp = tempfile.mkstemp(dir=REGISTRO_PATH.parent, prefix=".tmp_")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(registro, f, ensure_ascii=False, indent=1)
            f.write("\n")
        os.replace(tmp, REGISTRO_PATH)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def validar_registro(registro: list[dict[str, Any]]) -> list[str]:
    """Valida el registro y devuelve lista de errores (vacía si todo OK)."""
    errores = []
    if not isinstance(registro, list):
        errores.append("El registro debe ser una lista")
        return errores

    servicios_vistos = set()
    for i, entrada in enumerate(registro):
        if not isinstance(entrada, dict):
            errores.append(f"Entrada {i}: debe ser un objeto")
            continue

        # Campos obligatorios
        for campo in ("nombre", "guion", "servicio", "intervalo", "archivos"):
            if campo not in entrada:
                errores.append(f"Entrada {i} ({entrada.get('nombre', '?')}): falta '{campo}'")

        if "servicio" in entrada:
            servicio = entrada["servicio"]
            if servicio in servicios_vistos:
                errores.append(f"Servicio duplicado: {servicio}")
            servicios_vistos.add(servicio)

        if "intervalo" in entrada:
            intervalo = entrada["intervalo"]
            if not (isinstance(intervalo, int) or isinstance(intervalo, str)):
                errores.append(f"Entrada {i}: intervalo debe ser int o string")

        if "archivos" in entrada:
            archivos = entrada["archivos"]
            if not isinstance(archivos, list):
                errores.append(f"Entrada {i}: archivos debe ser una lista")
            else:
                for j, a in enumerate(archivos):
                    if not isinstance(a, str):
                        errores.append(f"Entrada {i}, archivo {j}: debe ser string")

    return errores


# ─── Registro canónico de directores ──────────────────────────────────────
# Cada entrada: nombre, guion, servicio, intervalo, archivos
# intervalo: segundos (int) para KeepAlive/StartInterval, o string descriptivo para CalendarInterval
# archivos: rutas relativas a RAIZ o ~/.starseed que el director escribe

REGISTRO_CANONICO = [
    {
        "nombre": "Vigilante del enjambre",
        "guion": "vigilante-enjambre.py",
        "servicio": "com.starseed.vigilante",
        "intervalo": 90,
        "archivos": [
            "starseed_memory_root/olas/progreso.json",
            "starseed_memory_root/olas/progreso-correcciones.json",
            "starseed_memory_root/olas/eventos.jsonl",
            "starseed_memory_root/olas/latidos-externo-vigilante-enjambre.json",
            "tmp/enjambre.log",
        ],
    },
    {
        "nombre": "Director de orquestación",
        "guion": "director-orquestacion.py",
        "servicio": "com.starseed.director",
        "intervalo": 180,
        "archivos": [
            "starseed_memory_root/olas/progreso.json",
            "starseed_memory_root/olas/progreso-correcciones.json",
            "starseed_memory_root/mando/medidores.json",
            "starseed_memory_root/mando/publicacion-estado.json",
            "tmp/starseed-director.log",
        ],
    },
    {
        "nombre": "Director de flujo",
        "guion": "director_flujo.py",
        "servicio": "com.starseed.flujo",
        "intervalo": 300,
        "archivos": [
            "starseed_memory_root/olas/progreso.json",
            "starseed_memory_root/olas/eventos.jsonl",
            ".starseed/flujo-libro.jsonl",
            ".starseed/flujo-estado.json",
            ".starseed/buscar-capacidad.json",
            ".starseed/renovaciones-directores.json",
            ".starseed/renovaciones-directores.log",
            "tmp/starseed-flujo.launchd.log",
        ],
    },
    {
        "nombre": "Guardián de memoria",
        "guion": "guardia-memoria.py",
        "servicio": "com.starseed.guardia",
        "intervalo": 60,
        "archivos": [
            "starseed_memory_root/olas/progreso.json",
            ".starseed/cerrojos/progreso.lock",
        ],
    },
    {
        "nombre": "Tokens por segundo",
        "guion": "tokens_por_segundo.py",
        "servicio": "com.starseed.tokens",
        "intervalo": 5,
        "archivos": [
            "starseed_memory_root/mando/tokens-por-segundo.json",
            "tmp/starseed-tokens.log",
        ],
    },
    {
        "nombre": "Eco del enjambre",
        "guion": "eco-enjambre.py",
        "servicio": "com.starseed.eco",
        "intervalo": 10,
        "archivos": [
            "starseed_memory_root/mando/chat.jsonl",
            "tmp/enjambre.log",
            "tmp/starseed-eco.log",
        ],
    },
    {
        "nombre": "Puente Telegram",
        "guion": "telegram-puente.py",
        "servicio": "com.starseed.telegram",
        "intervalo": 30,
        "archivos": [
            "starseed_memory_root/mando/chat.jsonl",
            "tmp/starseed-telegram.log",
        ],
    },
    {
        "nombre": "Genesis (Mando)",
        "guion": "next start",
        "servicio": "com.starseed.mando",
        "intervalo": "KeepAlive",
        "archivos": [
            "tmp/starseed-mando.log",
        ],
    },
    {
        "nombre": "Reconstructor de Mando",
        "guion": "reconstruir_mando.py",
        "servicio": "com.starseed.reconstruir",
        "intervalo": 60,
        "archivos": [
            "starseed_memory_root/mando/reconstruir-estado.json",
            "tmp/starseed-reconstruir.log",
        ],
    },
    {
        "nombre": "Vigía de medidores",
        "guion": "vigia_medidores.py",
        "servicio": "com.starseed.vigia",
        "intervalo": 120,
        "archivos": [
            "starseed_memory_root/mando/vigia-medidores.json",
            "starseed_memory_root/olas/progreso.json",
            "starseed_memory_root/olas/progreso-correcciones.json",
            "tmp/starseed-vigia.log",
        ],
    },
    {
        "nombre": "Director de producción",
        "guion": "autopublicar.py",
        "servicio": "com.starseed.produccion",
        "intervalo": 300,
        "archivos": [
            ".starseed/produccion/autopublicar.json",
            ".starseed/produccion/autopublicar-estado.json",
            ".starseed/produccion/autopublicar-peticion.json",
            ".starseed/produccion/puerta-estado.json",
            ".starseed/cerrojos/autopublicar.lock",
            "tmp/starseed-produccion.log",
        ],
    },
    {
        "nombre": "Director de pruebas",
        "guion": "director_pruebas.py",
        "servicio": "com.starseed.pruebas",
        "intervalo": 60,
        "archivos": [
            ".starseed/produccion/pruebas-director-estado.json",
            ".starseed/produccion/pruebas-peticiones/",
            ".starseed/produccion/pruebas-banco.json",
            ".starseed/produccion/pruebas-director.pausa",
            "tmp/starseed-pruebas.log",
        ],
    },
    {
        "nombre": "Revisor de bloqueadas",
        "guion": "revisor_bloqueadas.py",
        "servicio": "com.starseed.revisor",
        "intervalo": 300,
        "archivos": [
            "starseed_memory_root/olas/progreso.json",
            "starseed_memory_root/olas/progreso-correcciones.json",
            "starseed_memory_root/olas/eventos.jsonl",
            "starseed_memory_root/olas/revisor-bloqueadas.json",
            ".starseed/cerrojos/progreso.lock",
            ".starseed/cerrojos/revisor-bloqueadas.lock",
            "tmp/starseed-revisor-bloqueadas.log",
        ],
    },
    {
        "nombre": "Director de diseño",
        "guion": "director-diseno.py",
        "servicio": "com.starseed.diseno",
        "intervalo": 120,
        "archivos": [
            ".starseed/diseno/estado.json",
            ".starseed/diseno/pesos-modelos.json",
            ".starseed/diseno/recomendacion-rotacion.json",
            "memory/diseno/aprendizajes.md",
            "memory/diseno/tendencias.md",
            "starseed_memory_root/olas/cola-diseno.json",
            "starseed_memory_root/diseno/capturas/",
            "starseed_memory_root/olas/latidos-externo-director-diseno.json",
            "tmp/starseed-diseno.log",
        ],
    },
    {
        "nombre": "Pantalla siempre encendida",
        "guion": "mantener_pantalla.py",
        "servicio": "com.starseed.pantalla",
        "intervalo": 50,
        "archivos": [
            ".starseed/pantalla.json",
            "tmp/starseed-pantalla.log",
        ],
    },
    {
        "nombre": "Cartero del Chat Director",
        "guion": "cartero_director.py",
        "servicio": "com.starseed.cartero",
        "intervalo": 5,
        "archivos": [
            "starseed_memory_root/mando/director/chat.jsonl",
            "starseed_memory_root/mando/director/bandeja/",
            "starseed_memory_root/mando/director/cartero-estado.json",
            "tmp/starseed-cartero.log",
        ],
    },
    {
        "nombre": "Voz en tiempo real (Astraura)",
        "guion": "native/astraura-voice/conversacion/voz_rt.py",
        "servicio": "com.starseed.voz-rt",
        "intervalo": "KeepAlive",
        "archivos": [
            "tmp/starseed-voz-rt.log",
        ],
    },
    {
        "nombre": "Laya (codificador de terceros)",
        "guion": "native/laya/servidor-laya.mjs",
        "servicio": "com.starseed.laya",
        "intervalo": "KeepAlive",
        "archivos": [
            "tmp/starseed-laya.log",
        ],
    },
    {
        "nombre": "HyperFrames",
        "guion": "servicios/hyperframes/src/servidor.mjs",
        "servicio": "com.starseed.hyperframes",
        "intervalo": "KeepAlive",
        "archivos": [
            "tmp/starseed-hyperframes.log",
        ],
    },
    {
        "nombre": "Servicio de flujos",
        "guion": "flujos/servicio.py",
        "servicio": "com.starseed.flujos",
        "intervalo": "KeepAlive",
        "archivos": [
            "tmp/starseed-flujos.log",
        ],
    },
    {
        "nombre": "Túnel MetaGenesis",
        "guion": "tunel_metagenesis.py",
        "servicio": "com.starseed.tunel-metagenesis",
        "intervalo": 300,
        "archivos": [
            ".starseed/tunel-metagenesis.json",
            "tmp/starseed-tunel-metagenesis.log",
        ],
    },
    {
        "nombre": "Vigía de modelos",
        "guion": "vigia_modelos.py",
        "servicio": "com.starseed.vigia-modelos",
        "intervalo": "CalendarInterval 04:10",
        "archivos": [
            ".starseed/vigia-modelos.json",
            "tmp/starseed-vigia-modelos.log",
        ],
    },
    {
        "nombre": "Explorador de imágenes",
        "guion": "imagenes/explorador_modelos.py",
        "servicio": "com.starseed.explorador-imagenes",
        "intervalo": "CalendarInterval 03:00",
        "archivos": [
            "tmp/starseed-explorador-imagenes.log",
        ],
    },
    {
        "nombre": "Director de autodesarrollo",
        "guion": "director_autodesarrollo.py",
        "servicio": "com.starseed.autodesarrollo",
        "intervalo": 900,
        "archivos": [
            "starseed_memory_root/olas/cola-autodesarrollo.json",
            "starseed_memory_root/mando/contenedores.json",
            ".starseed/gobernador.json",
            ".starseed/salud-proveedores.json",
            "tmp/starseed-autodesarrollo.log",
        ],
    },
    {
        "nombre": "Respaldo a Maggabox",
        "guion": "respaldo_maggabox.py",
        "servicio": "com.starseed.respaldo-maggabox",
        "intervalo": 21600,
        "archivos": [
            "tmp/respaldo-maggabox.log",
            "tmp/respaldo-maggabox.err",
        ],
    },
    {
        "nombre": "Alivio de disco Maggabox",
        "guion": "respaldo_maggabox.py",
        "servicio": "com.starseed.alivio-maggabox",
        "intervalo": 3600,
        "archivos": [
            "tmp/alivio-maggabox.log",
            "tmp/alivio-maggabox.err",
        ],
    },
    {
        "nombre": "Alta capacidad nube",
        "guion": "alta-capacidad-nube.py",
        "servicio": "com.starseed.alta-nube",
        "intervalo": 900,
        "archivos": [
            ".starseed/nube-lanzamientos.json",
            ".starseed/cloudroom-hilos.json",
            ".starseed/cloudroom-uso.json",
            "tmp/starseed-alta-nube.log",
        ],
    },
    {
        "nombre": "Medidores de contenedores",
        "guion": "medidores_contenedores.py",
        "servicio": "com.starseed.medidores",
        "intervalo": 600,
        "archivos": [
            "starseed_memory_root/mando/contenedores.json",
            ".starseed/limites-claude.json",
            "tmp/starseed-medidores.log",
        ],
    },
    {
        "nombre": "Director de nube (GitHub Actions)",
        "guion": "director-nube.py",
        "servicio": "com.starseed.director-nube",
        "intervalo": 240,
        "archivos": [
            ".starseed/nube-lanzamientos.json",
            "tmp/starseed-director-nube.log",
        ],
    },
    {
        "nombre": "Salud de directores",
        "guion": "salud_directores.py",
        "servicio": "com.starseed.salud-directores",
        "intervalo": 300,
        "archivos": [
            "starseed_memory_root/salud/directores.json",
            "starseed_memory_root/olas/cola-auto-salud-*.json",
            "tmp/starseed-salud-directores.log",
        ],
    },
    {
        "nombre": "Directores por especialidad",
        "guion": "directores_especialidad.py",
        "servicio": "com.starseed.directores-especialidad",
        "intervalo": 300,
        "archivos": [
            "starseed_memory_root/olas/cola-auto-*.json",
            "memory/diseno/aprendizajes.md",
            "tmp/starseed-directores-especialidad.log",
        ],
    },
    {
        "nombre": "Director presidente (Chat Director)",
        "guion": "director_presidente.py",
        "servicio": "com.starseed.director-presidente",
        "intervalo": 120,
        "archivos": [
            "starseed_memory_root/mando/director/chat.jsonl",
            "starseed_memory_root/mando/director/bandeja/",
            "tmp/starseed-director-presidente.log",
        ],
    },
    {
        "nombre": "FreeLLMAPI",
        "guion": "freellmapi-lanzar.sh",
        "servicio": "com.starseed.freellmapi",
        "intervalo": "KeepAlive",
        "archivos": [
            ".starseed/freellmapi.log",
        ],
    },
    {
        "nombre": "Chatterbox TTS",
        "guion": "native/astraura-voice/chatterbox/servidor.py",
        "servicio": "com.starseed.chatterbox",
        "intervalo": "KeepAlive",
        "archivos": [
            "tmp/starseed-chatterbox.log",
        ],
    },
    {
        "nombre": "Túnel Genesis (Cloudflare)",
        "guion": "tunel-mando.sh",
        "servicio": "com.starseed.mando.tunel",
        "intervalo": "KeepAlive",
        "archivos": [
            ".starseed/tunel-mando.json",
            ".starseed/tunel-mando.log",
        ],
    },
    {
        "nombre": "Túnel Astraura (externo)",
        "guion": "tunnel_monitor.sh",
        "servicio": "com.starseed.astraura.tunnel",
        "intervalo": "KeepAlive",
        "archivos": [
            "tmp/astraura_tunnel.log",
        ],
    },
]


def main() -> int:
    """Punto de entrada: valida y opcionalmente regenera el registro."""
    import sys

    if len(sys.argv) > 1 and sys.argv[1] == "--regenerar":
        guardar_registro(REGISTRO_CANONICO)
        print(f"Registro regenerado en {REGISTRO_PATH}")
        return 0

    registro = cargar_registro()
    errores = validar_registro(registro)
    if errores:
        print("ERRORES en el registro:")
        for e in errores:
            print(f"  - {e}")
        return 1

    print(f"Registro válido: {len(registro)} directores")
    return 0


if __name__ == "__main__":
    sys.exit(main())
