#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de higgsfield_catalogo.py (HGF1129D).

Todo se hace con un CLI falso: no hay red, no se lanza ninguna generación y
no se gastan créditos. Las cotizaciones se simulan con `generate cost`.
"""
from __future__ import annotations

import json
from pathlib import Path

import higgsfield_catalogo as mod


# ---------------------------------------------------------------------------
# CLI falso
# ---------------------------------------------------------------------------

MODELOS_CLI = {
    "video": [
        {
            "id": "magi_2",
            "name": "MAGI-2",
            "resolutions": ["1080p"],
            "audio": True,
            "start_image": True,
            "end_image": True,
            "duration": [4, 30],
        },
        {
            "id": "seedance_2_0_mini",
            "name": "Seedance 2.0 Mini",
            "resolutions": ["720p"],
            "audio": False,
            "duration": [4, 15],
        },
    ],
    "imagen": [
        {"id": "flux_3_image", "name": "FLUX 3 Imagen", "resolutions": ["1080p"]},
    ],
    "audio": [
        {"id": "voz_starseed", "name": "Voz StarSeed"},
    ],
    "3d": [
        {"id": "trellis_3d", "name": "Trellis 3D"},
    ],
}

COSTES = {
    "magi_2": {"720p": 5.0, "1080p": 12.5},
    "seedance_2_0_mini": {"720p": 5.0},
    "flux_3_image": {"1080p": 1.0},
    "voz_starseed": {},
    "trellis_3d": {},
}


class RunnerFalso:
    """Ejecuta el CLI de mentira y anota cada llamada."""

    def __init__(self, fallar: bool = False):
        self.fallar = fallar
        self.llamadas: list[list[str]] = []

    def __call__(self, argv: list[str]) -> dict:
        self.llamadas.append(list(argv))
        if self.fallar:
            return {"codigo": 1, "stdout": "", "stderr": "CLI falso caído"}
        if argv[:3] == ["higgsfield", "model", "list"]:
            tipo = argv[argv.index("--type") + 1] if "--type" in argv else ""
            return {
                "codigo": 0,
                "stdout": json.dumps({"models": MODELOS_CLI.get(tipo, [])}),
                "stderr": "",
            }
        if argv[:3] == ["higgsfield", "generate", "cost"]:
            modelo = argv[3]
            res = argv[argv.index("--resolution") + 1] if "--resolution" in argv else ""
            creditos = COSTES.get(modelo, {}).get(res, 0.0)
            return {
                "codigo": 0,
                "stdout": json.dumps({"credits": creditos}),
                "stderr": "",
            }
        return {"codigo": 2, "stdout": "", "stderr": "orden no permitida"}


def semilla() -> dict:
    """Semilla mínima con la forma de cotizaciones-2026-11-29.json."""
    return {
        "modelos": {
            "magi_2": {
                "nombre": "MAGI-2",
                "categoria": "video",
                "resoluciones": ["1080p"],
                "audio": True,
                "start_frame": True,
                "end_frame": True,
                "duracion": [4, 30],
                "precios": {"5s@1080p": 12.5},
            }
        }
    }


def escribir_json(ruta: Path, datos: dict) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(datos, ensure_ascii=False), encoding="utf-8")


def catalogo_de_prueba() -> dict:
    """Catálogo con un modelo caro y otro barato que cumplen lo mismo."""
    return {
        "modelos": {
            "caro": {
                "id": "caro",
                "nombre": "Caro",
                "categoria": "video",
                "resoluciones": ["1080p"],
                "audio": True,
                "start_frame": True,
                "end_frame": True,
                "duracion": [4, 30],
                "precios": {"5s@1080p": 80.0},
            },
            "barato": {
                "id": "barato",
                "nombre": "Barato",
                "categoria": "video",
                "resoluciones": ["1080p"],
                "audio": True,
                "start_frame": True,
                "end_frame": True,
                "duracion": [4, 30],
                "precios": {"5s@1080p": 12.5},
            },
            "sin_frame": {
                "id": "sin_frame",
                "nombre": "Sin frame",
                "categoria": "video",
                "resoluciones": ["1080p"],
                "audio": True,
                "start_frame": False,
                "end_frame": False,
                "duracion": [4, 30],
                "precios": {"5s@1080p": 5.0},
            },
        }
    }


# ---------------------------------------------------------------------------
# Lectura del CLI
# ---------------------------------------------------------------------------

def test_parsear_creditos_acepta_json_y_coma_decimal():
    assert mod.parsear_creditos('{"credits": 12.5}') == 12.5
    assert mod.parsear_creditos("12,5 créditos") == 12.5
    assert mod.parsear_creditos("") is None
    assert mod.parsear_creditos("sin cifras") is None


def test_normalizar_modelo_extrae_capacidades():
    crudo = {
        "id": "magi_2",
        "name": "MAGI-2",
        "resolutions": ["1080p"],
        "audio": True,
        "start_image": True,
        "end_image": True,
        "duration": [4, 30],
    }
    modelo = mod.normalizar_modelo(crudo, "video")
    assert modelo["id"] == "magi_2"
    assert modelo["nombre"] == "MAGI-2"
    assert modelo["categoria"] == "video"
    assert modelo["resoluciones"] == ["1080p"]
    assert modelo["audio"] is True
    assert modelo["start_frame"] is True
    assert modelo["end_frame"] is True
    assert modelo["duracion"] == [4, 30]


def test_listar_modelos_pide_cada_tipo_al_cli():
    runner = RunnerFalso()
    modelos = mod.listar_modelos("video", runner)
    assert [m["id"] for m in modelos] == ["magi_2", "seedance_2_0_mini"]
    assert runner.llamadas[0][:3] == ["higgsfield", "model", "list"]
    assert runner.llamadas[0][runner.llamadas[0].index("--type") + 1] == "video"


def test_listar_modelos_con_cli_caido_devuelve_vacio():
    assert mod.listar_modelos("video", RunnerFalso(fallar=True)) == []


def test_cotizar_cotiza_720_y_1080_con_y_sin_audio():
    modelo = {
        "id": "magi_2",
        "resoluciones": ["720p", "1080p"],
        "audio": True,
    }
    precios = mod.cotizar(modelo, RunnerFalso())
    assert precios == {
        "5s@720p": 5.0,
        "5s@720p+audio": 5.0,
        "5s@1080p": 12.5,
        "5s@1080p+audio": 12.5,
    }


def test_cotizar_solo_resoluciones_que_existen():
    modelo = {
        "id": "magi_2",
        "resoluciones": ["1080p"],
        "audio": False,
    }
    precios = mod.cotizar(modelo, RunnerFalso())
    assert precios == {"5s@1080p": 12.5}
    assert "5s@720p" not in precios


# ---------------------------------------------------------------------------
# Diferencias entre semanas
# ---------------------------------------------------------------------------

def test_diferencias_modelo_nuevo_retirado_y_precio_cambiado():
    anterior = {
        "modelos": {
            "magi_2": {"precios": {"5s@1080p": 10.0}},
            "retirado": {"precios": {}},
        }
    }
    actual = {
        "modelos": {
            "magi_2": {"precios": {"5s@1080p": 12.5}},
            "nuevo": {"precios": {"5s@720p": 5.0}},
        }
    }
    cambios = mod.diferencias(actual, anterior)
    tipos = {c["tipo"] for c in cambios}
    assert tipos == {"modelo_nuevo", "modelo_retirado", "precio_cambiado"}
    precio = next(c for c in cambios if c["tipo"] == "precio_cambiado")
    assert precio["modelo"] == "magi_2"
    assert precio["antes"] == 10.0
    assert precio["ahora"] == 12.5


def test_diferencias_sin_cambios_devuelve_vacio():
    catalogo = {"modelos": {"magi_2": {"precios": {"5s@1080p": 12.5}}}}
    assert mod.diferencias(catalogo, catalogo) == []


# ---------------------------------------------------------------------------
# Actualización semanal
# ---------------------------------------------------------------------------

def test_actualizar_guarda_catalogo_y_anterior(tmp_path):
    escribir_json(tmp_path / "cotizaciones-2026-11-29.json", semilla())
    runner = RunnerFalso()

    catalogo = mod.actualizar(tmp_path, ejecutar=runner)

    assert (tmp_path / "catalogo.json").exists()
    assert (tmp_path / "catalogo_anterior.json").exists()
    assert catalogo["modelos"]["magi_2"]["precios"]["5s@1080p"] == 12.5
    assert "seedance_2_0_mini" in catalogo["modelos"]
    tipos = {c["tipo"] for c in catalogo["novedades"]}
    assert "modelo_nuevo" in tipos

    anterior = json.loads((tmp_path / "catalogo_anterior.json").read_text(encoding="utf-8"))
    assert "seedance_2_0_mini" not in anterior["modelos"]


def test_actualizar_no_genera_nunca(tmp_path):
    escribir_json(tmp_path / "cotizaciones-2026-11-29.json", semilla())
    runner = RunnerFalso()

    mod.actualizar(tmp_path, ejecutar=runner)

    prohibidas = [
        argv for argv in runner.llamadas
        if argv[:3] == ["higgsfield", "generate", "create"]
    ]
    assert prohibidas == []


def test_actualizar_con_cli_caido_conserva_la_semilla(tmp_path):
    escribir_json(tmp_path / "cotizaciones-2026-11-29.json", semilla())

    catalogo = mod.actualizar(tmp_path, ejecutar=RunnerFalso(fallar=True))

    assert catalogo["modelos"]["magi_2"]["precios"]["5s@1080p"] == 12.5
    assert (tmp_path / "catalogo.json").exists()


# ---------------------------------------------------------------------------
# Sugerencias por proyecto
# ---------------------------------------------------------------------------

def test_sugerencia_elige_el_mas_barato_que_cumple():
    escena = {
        "nombre": "plano de apertura",
        "resolucion": "1080p",
        "audio": True,
        "start_frame": True,
        "end_frame": True,
        "duracion": 5,
        "modelo_actual": "caro",
    }
    sugerencia = mod.sugerir_para_escena("mi proyecto", escena, catalogo_de_prueba())

    assert sugerencia["modelo"] == "barato"
    assert sugerencia["ahorro"] == 67.5
    assert sugerencia["texto"].startswith("para mi proyecto/plano de apertura conviene Barato porque")
    assert "ahorra" in sugerencia["texto"]


def test_sugerencia_respeta_los_fotogramas_de_inicio_y_fin():
    escena = {
        "nombre": "plano con fotogramas",
        "resolucion": "1080p",
        "audio": True,
        "start_frame": True,
        "end_frame": True,
        "duracion": 5,
    }
    catalogo = {
        "modelos": {
            "sin_frame": catalogo_de_prueba()["modelos"]["sin_frame"],
            "con_frame": catalogo_de_prueba()["modelos"]["barato"],
        }
    }
    sugerencia = mod.sugerir_para_escena("p", escena, catalogo)
    assert sugerencia["modelo"] == "con_frame"


def test_sugerencia_sin_modelo_que_cumpla_devuelve_none():
    escena = {
        "nombre": "imposible",
        "resolucion": "4k",
        "audio": True,
        "start_frame": True,
        "end_frame": True,
        "duracion": 5,
    }
    assert mod.sugerir_para_escena("p", escena, catalogo_de_prueba()) is None


def test_sugerencias_solo_de_proyectos_activos():
    proyectos = {
        "p1": {"nombre": "Proyecto Uno", "activo": True},
        "p2": {"nombre": "Proyecto Dos", "estado": "archivado"},
    }
    escena = {
        "nombre": "plano",
        "resolucion": "1080p",
        "audio": True,
        "start_frame": True,
        "end_frame": True,
        "duracion": 5,
        "modelo_actual": "caro",
    }
    paquetes = {
        "p1": {"escenas": [escena]},
        "p2": {"escenas": [dict(escena)]},
    }

    sugerencias = mod.sugerencias(proyectos, paquetes, catalogo_de_prueba())

    assert len(sugerencias) == 1
    assert sugerencias[0]["proyecto"] == "Proyecto Uno"


def test_sugerencias_usan_el_modelo_del_paquete_si_la_escena_no_lo_dice():
    proyectos = {"p1": {"nombre": "Proyecto Uno", "activo": True}}
    paquetes = {
        "p1": {
            "modelo_actual": "caro",
            "escenas": [{"nombre": "plano", "resolucion": "1080p", "duracion": 5}],
        }
    }
    sugerencias = mod.sugerencias(proyectos, paquetes, catalogo_de_prueba())
    assert sugerencias[0]["ahorro"] == 67.5


def test_lineas_de_sintesis_llevan_las_sugerencias():
    sugerencia = {
        "texto": "para P/E conviene Barato porque ahorra 1 crédito",
        "proyecto": "P",
        "escena": "E",
    }
    assert mod.lineas_sintesis([sugerencia]) == [sugerencia["texto"]]
