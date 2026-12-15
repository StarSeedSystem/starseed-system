"""hoja_sonidos_intro · hoja de sonidos de la intro por tipo de animación (AUD1214B)."""
from __future__ import annotations

import csv
import io

MAPEZA_SEÑALES = {
    "fluido": {
        "señal": "agua cristalina continua",
        "descripcion": "Sonido fluido continuo y armónico",
        "volumen_db": -18,
    },
    "fusion": {
        "señal": "barrido ascendente",
        "descripcion": "Barrido sónico ascendente de fusión",
        "volumen_db": -14,
    },
    "transformacion": {
        "señal": "pulso con cola",
        "descripcion": "Pulso rítmico con cola expansiva",
        "volumen_db": -12,
    },
    "simbolo": {
        "señal": "06 Semilla estelar",
        "descripcion": "Señal aprobada para el símbolo estelar",
        "volumen_db": -10,
    },
    "entrada": {
        "señal": "aparición suave",
        "descripcion": "Sonido envolvente de entrada",
        "volumen_db": -20,
    },
    "salida": {
        "señal": "caída lenta",
        "descripcion": "Disolución sónica de salida",
        "volumen_db": -20,
    },
}

_TIPOS_VOLATELES = {"fluido", "fusion", "transformacion", "simbolo"}


def _señal_para(tipo: str) -> dict | None:
    return MAPEZA_SEÑALES.get(tipo)


def hoja_de_sonidos(animaciones: list[dict]) -> list[dict]:
    filas = []
    for a in sorted(animaciones, key=lambda x: x["inicio_s"]):
        señal = _señal_para(a["tipo"])
        if señal is None:
            continue
        filas.append({
            "inicio_s": a["inicio_s"],
            "duracion_s": a["duracion_s"],
            "señal": señal["señal"],
            "descripcion": señal["descripcion"],
            "volumen_db": señal["volumen_db"],
        })
    for i in range(len(filas) - 1):
        if filas[i]["volumen_db"] > -14 and filas[i + 1]["volumen_db"] > -14:
            if filas[i + 1]["inicio_s"] - filas[i]["inicio_s"] < 0.5:
                filas[i + 1]["volumen_db"] -= 3
    return filas


def con_avisos(animaciones: list[dict]) -> tuple[list[dict], list[str]]:
    filas, avisos = [], []
    para = hoja_de_sonidos(animaciones)
    filas.extend(para)
    for a in animaciones:
        if a["tipo"] not in MAPEZA_SEÑALES:
            avisos.append(f"Tipo desconocido '{a['tipo']}': omitido")
    return filas, avisos


def a_csv(filas: list[dict]) -> str:
    if not filas:
        return "inicio_s,duracion_s,señal,descripcion,volumen_db"
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=["inicio_s", "duracion_s", "señal", "descripcion", "volumen_db"])
    writer.writeheader()
    writer.writerows(filas)
    return output.getvalue().strip()