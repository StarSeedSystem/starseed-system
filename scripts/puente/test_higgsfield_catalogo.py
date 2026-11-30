#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de higgsfield_catalogo.py con un CLI falso y directorios temporales.

Nunca se llama a la red ni se gastan créditos: el lanzador simulado solo
responde a `model list --json` y `generate cost`; ninguna prueba permite
`generate create`. Las rutas viven en un directorio temporal, nunca en el HOME
real.
"""
import json
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.dirname(__file__))

import higgsfield_catalogo as cat


# ---------------------------------------------------------------------------
# CLI falso: respuestas conocidas, sin red y sin créditos
# ---------------------------------------------------------------------------

MODELOS_CLI = {
    "video": [
        {"id": "magi_2", "name": "MAGI-2", "resolutions": ["1080p"],
         "audio": True, "start_image": True, "end_image": True, "max_duration": 30},
        {"id": "seedance_2_0_mini", "name": "Seedance 2.0 Mini", "resolutions": ["720p"],
         "audio": False, "start_image": False, "end_image": False, "max_duration": 15},
        {"id": "grok_video_1_5_lite", "name": "Grok Video 1.5 Lite", "resolutions": ["720p"],
         "audio": False, "start_image": False, "end_image": False, "max_duration": 15},
        {"id": "seedance_2_0", "name": "Seedance 2.0", "resolutions": ["720p", "1080p"],
         "audio": True, "start_image": True, "end_image": True, "max_duration": 15},
        {"id": "cinema_studio_4_0", "name": "Cinema Studio 4.0", "resolutions": ["1080p"],
         "audio": False, "start_image": True, "end_image": True, "max_duration": 10},
    ],
    "image": [{"id": "flux_image", "name": "FLUX Image", "resolutions": ["1080p"], "audio": False}],
    "audio": [{"id": "eleven_v3", "name": "ElevenLabs v3", "resolutions": [], "audio": True}],
    "3d": [{"id": "hunyuan_3d", "name": "Hunyuan 3D", "resolutions": [], "audio": False}],
}

PRECIOS = {
    ("magi_2", "1080p", True): 12.5,
    ("magi_2", "1080p", False): 10.0,
    ("seedance_2_0_mini", "720p", False): 5.0,
    ("grok_video_1_5_lite", "720p", False): 5.0,
    ("seedance_2_0", "720p", False): 20.0,
    ("seedance_2_0", "1080p", False): 60.0,
    ("seedance_2_0", "1080p", True): 65.0,
    ("cinema_studio_4_0", "1080p", False): 80.0,
}


class LanzadorFalso:
    """Responde como el CLI real sin red; registra cada orden para auditar."""

    def __init__(self, modelos=None, fallar_lista=False, fallar_todo=False):
        self.modelos = modelos or MODELOS_CLI
        self.fallar_lista = fallar_lista
        self.fallar_todo = fallar_todo
        self.llamadas = []

    def __call__(self, argv):
        self.llamadas.append(list(argv))
        if self.fallar_todo:
            return {"codigo": 1, "stdout": "", "stderr": "sin sesión"}
        if "model" in argv and "list" in argv:
            if self.fallar_lista:
                return {"codigo": 1, "stdout": "", "stderr": "sin sesión"}
            tipo = argv[argv.index("--type") + 1] if "--type" in argv else "video"
            return {"codigo": 0, "stdout": json.dumps({"models": self.modelos.get(tipo, [])}), "stderr": ""}
        if "generate" in argv and "cost" in argv:
            modelo = argv[3]
            res = argv[argv.index("--resolution") + 1]
            con_audio = "--generate-audio" in argv
            creditos = PRECIOS.get((modelo, res, con_audio), PRECIOS.get((modelo, res, False), 1.0))
            return {"codigo": 0, "stdout": json.dumps({"credits": creditos}), "stderr": ""}
        return {"codigo": 2, "stdout": "", "stderr": "orden no permitida"}


def _modelos_normalizados():
    return {categoria: cat.normalizar_modelos({"models": modelos}, categoria)
            for categoria, modelos in MODELOS_CLI.items()}


def _catalogo_base(lanzador=None):
    return cat.construir_catalogo(_modelos_normalizados(), lanzador or LanzadorFalso(),
                                  ahora="2026-11-30T00:00:00")


# ---------------------------------------------------------------------------
# 1. Catálogo: modelos, configuraciones y cotizaciones
# ---------------------------------------------------------------------------

def test_normalizar_modelos_acepta_varios_formatos():
    """Acepta listas, {'models': [...]}, {'data': [...]} y normaliza campos."""
    desde_lista = cat.normalizar_modelos([{"id": "x", "name": "X", "resolutions": ["720p"]}], "video")
    assert desde_lista[0]["id"] == "x"
    assert desde_lista[0]["nombre"] == "X"
    assert desde_lista[0]["resoluciones"] == ["720p"]
    desde_data = cat.normalizar_modelos({"data": [{"slug": "y", "title": "Y"}]}, "image")
    assert desde_data[0]["id"] == "y"
    assert desde_data[0]["nombre"] == "Y"
    assert desde_data[0]["categoria"] == "image"


def test_configuraciones_estandar_5s_720_1080_con_y_sin_audio():
    """Cotiza 5 s en cada resolución disponible, con y sin audio si lo soporta."""
    configs = cat.configuraciones_estandar({"resoluciones": ["720p", "1080p"], "audio": True})
    pares = {(c["resolucion"], c["audio"]) for c in configs}
    assert pares == {("720p", True), ("720p", False), ("1080p", True), ("1080p", False)}
    assert all(c["duracion_s"] == 5 for c in configs)

    solo_720 = cat.configuraciones_estandar({"resoluciones": ["720p"], "audio": False})
    assert {(c["resolucion"], c["audio"]) for c in solo_720} == {("720p", False)}


def test_cotizar_modelo_usa_generate_cost_y_calcula_por_segundo():
    """`generate cost` fija los créditos y de ahí sale el coste por segundo."""
    modelo = cat.normalizar_modelos({"models": MODELOS_CLI["video"]}, "video")[0]
    lanzador = LanzadorFalso()
    cotizado = cat.cotizar_modelo(modelo, lanzador)
    por_audio = {c["audio"]: c["por_segundo"] for c in cotizado["cotizaciones"]}
    assert por_audio[True] == 2.5
    assert por_audio[False] == 2.0
    assert all("generate" in a and "cost" in a for a in lanzador.llamadas)
    assert not any("create" in a for a in lanzador.llamadas)


def test_construir_catalogo_incluye_video_imagen_audio_y_3d():
    """El catálogo guarda las cuatro categorías y las cotizaciones del vídeo."""
    catalogo = _catalogo_base()
    assert set(catalogo["modelos"]) == {"video", "image", "audio", "3d"}
    magi = next(m for m in catalogo["modelos"]["video"] if m["id"] == "magi_2")
    assert any(c["creditos"] == 12.5 for c in magi["cotizaciones"])
    assert catalogo["ultima_actualizacion"] == "2026-11-30T00:00:00"
    assert catalogo["novedades"] == []


# ---------------------------------------------------------------------------
# 2. Diferencias semanales: nuevo, retirado y precio cambiado
# ---------------------------------------------------------------------------

def _modelo(id_, nombre, creditos, resolucion="1080p"):
    return {"id": id_, "nombre": nombre, "categoria": "video", "resoluciones": [resolucion],
            "audio": False, "start_image": True, "end_image": True,
            "cotizaciones": [{"duracion_s": 5, "resolucion": resolucion, "audio": False,
                              "creditos": creditos, "por_segundo": creditos / 5}]}


def test_detectar_diferencias_nuevo_retirado_y_precio():
    """Distingue modelo nuevo, modelo retirado y precio cambiado."""
    anterior = {"modelos": {"video": [_modelo("magi_2", "MAGI-2", 10.0),
                                      _modelo("viejo", "Modelo Viejo", 5.0)]}}
    actual = {"modelos": {"video": [_modelo("magi_2", "MAGI-2", 12.5),
                                    _modelo("nuevo", "Modelo Nuevo", 7.0)]}}
    diferencias = cat.detectar_diferencias(actual, anterior)
    tipos = {(d["tipo"], d.get("modelo")) for d in diferencias}
    assert ("precio_cambiado", "magi_2") in tipos
    assert ("modelo_nuevo", "nuevo") in tipos
    assert ("modelo_retirado", "viejo") in tipos
    precio = next(d for d in diferencias if d["tipo"] == "precio_cambiado")
    assert precio["antes"] == 10.0 and precio["ahora"] == 12.5


def test_detectar_diferencias_sin_cambios():
    """Sin cambios no inventa novedades."""
    catalogo = _catalogo_base()
    assert cat.detectar_diferencias(catalogo, catalogo) == []


# ---------------------------------------------------------------------------
# 3. Sugerencias por proyecto activo
# ---------------------------------------------------------------------------

def test_sugerencia_final_prefiere_magi2_y_calcula_ahorro():
    """Un plano final con start frame elige MAGI-2 y ahorra frente a Seedance 2.0."""
    catalogo = _catalogo_base()
    paquete = {"escenas": [{"nombre": "Plano final", "duracion_s": 5, "resolucion": "1080p",
                            "audio": False, "start_image": True, "modelo_actual": "seedance_2_0"}]}
    sugerencia = cat.sugerencia_proyecto("Manifiesto", paquete, catalogo)
    assert sugerencia["modelo"] == "magi_2"
    assert sugerencia["ahorro_creditos"] == 47.5
    assert "para Manifiesto/Plano final conviene MAGI-2" in sugerencia["texto"]
    assert "start/end frame sí" in sugerencia["texto"]
    assert "audio no" in sugerencia["texto"]
    assert "2.5 créditos/s" in sugerencia["texto"]


def test_sugerencia_borrador_elige_barato_720p():
    """Un borrador a 720p sin frames elige el modelo barato, no MAGI-2."""
    catalogo = _catalogo_base()
    paquete = {"escenas": [{"nombre": "Borrador de movimiento", "duracion_s": 5,
                            "resolucion": "720p", "audio": False, "start_image": False,
                            "modelo_actual": "seedance_2_0"}]}
    sugerencia = cat.sugerencia_proyecto("Recorrido", paquete, catalogo)
    assert sugerencia["modelo"] in {"seedance_2_0_mini", "grok_video_1_5_lite"}
    assert sugerencia["coste_por_segundo"] == 1.0
    assert sugerencia["ahorro_creditos"] == 15.0


def test_sugerencias_por_proyecto_ignora_inactivos():
    """Solo los proyectos activos reciben sugerencia."""
    catalogo = _catalogo_base()
    paquete = {"escenas": [{"nombre": "Plano", "duracion_s": 5, "resolucion": "1080p",
                            "start_image": True}]}
    proyectos = {"Activo": {"estado": "activo"}, "Viejo": {"estado": "archivado"}}
    paquetes = {"Activo": paquete, "Viejo": paquete}
    sugerencias = cat.sugerencias_por_proyecto(proyectos, paquetes, catalogo)
    assert [s["proyecto"] for s in sugerencias] == ["Activo"]


def test_formatear_modelos_y_creditos():
    """El bloque para la síntesis y el Mando lleva el título y los cambios."""
    catalogo = _catalogo_base()
    paquete = {"escenas": [{"nombre": "Plano", "duracion_s": 5, "resolucion": "1080p",
                            "start_image": True}]}
    sugerencias = cat.sugerencias_por_proyecto({"Manifiesto": {"estado": "activo"}},
                                               {"Manifiesto": paquete}, catalogo)
    texto = cat.formatear_modelos_y_creditos(sugerencias, [{"detalle": "Modelo nuevo: X"}])
    assert texto.startswith("Modelos y créditos")
    assert "para Manifiesto/Plano conviene" in texto
    assert "Modelo nuevo: X" in texto


# ---------------------------------------------------------------------------
# 4. Actualización semanal: catálogo actual, anterior y semilla
# ---------------------------------------------------------------------------

def test_actualizar_catalogo_escribe_actual_y_anterior():
    """Guarda el nuevo catálogo y deja el anterior en catalogo_anterior.json."""
    with tempfile.TemporaryDirectory() as tmpdir:
        base = Path(tmpdir)
        anterior = {"version": "2.0.0", "modelos": {"video": [_modelo("magi_2", "MAGI-2", 10.0)]}}
        with open(base / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(anterior, f, ensure_ascii=False)
        nuevo, diferencias = cat.actualizar_catalogo(lanzar=LanzadorFalso(), base=base,
                                                     ahora="2026-11-30T00:00:00")
        assert (base / "catalogo.json").exists()
        assert (base / "catalogo_anterior.json").exists()
        with open(base / "catalogo_anterior.json", encoding="utf-8") as f:
            guardado = json.load(f)
        assert guardado["modelos"]["video"][0]["id"] == "magi_2"
        assert any(d["tipo"] == "precio_cambiado" for d in diferencias)
        assert nuevo["novedades"] == diferencias


def test_semilla_rellena_cuando_el_cli_falla():
    """Si el CLI no responde, el catálogo usa la semilla de cotizaciones."""
    with tempfile.TemporaryDirectory() as tmpdir:
        base = Path(tmpdir)
        semilla = {"modelos": {"video": [_modelo("magi_2", "MAGI-2", 12.5),
                                         _modelo("seedance_2_0_mini", "Seedance 2.0 Mini", 5.0, "720p")]}}
        with open(base / "cotizaciones-2026-11-29.json", "w", encoding="utf-8") as f:
            json.dump(semilla, f, ensure_ascii=False)
        catalogo = cat.refrescar_catalogo(lanzar=LanzadorFalso(fallar_todo=True), base=base)
        magi = next(m for m in catalogo["modelos"]["video"] if m["id"] == "magi_2")
        assert magi["cotizaciones"][0]["creditos"] == 12.5


def test_nunca_lanza_generate_create():
    """La actualización solo consulta modelos y costes; jamás genera."""
    lanzador = LanzadorFalso()
    cat.actualizar_catalogo(lanzar=lanzador, base=Path(tempfile.mkdtemp()))
    for argv in lanzador.llamadas:
        assert "create" not in argv
        assert ("model" in argv and "list" in argv) or ("generate" in argv and "cost" in argv)


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
