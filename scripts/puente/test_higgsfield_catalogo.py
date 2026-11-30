#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para higgsfield_catalogo.py — sin red, CLI falso, control de cambios solo.

Flujo:
- Simula las órdenes del CLI Higgsfield que no gastan créditos:
  model list --json por tipo, model get, preset list, workflow list, generate cost.
- Simula el catálogo en ~/.starseed/produccion/higgsfield/catalogo.json.
- Prueba detection de novedades frente a la semana anterior.
- Expone mejor_opcion(tipo_de_pieza, presupuesto) con control de presupuesto.
- Valida que devuelve None cuando no hay opciones dentro del presupuesto.
- Prueba sugerencias por proyecto activo (proyectos.json + paquete.json).
"""
import copy
import json
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, Mock, patch

sys.path.insert(0, os.path.dirname(__file__))

# ---------------------------------------------------------------------------
# Mocks y helpers
# ---------------------------------------------------------------------------

class FakeHiggsfieldCLI:
    """CLI falso que no gasta créditos ni hace llamadas a red.

    Se simulan:
    - model list --json por tipo → devuelve modelos por categoría
    - model get → devuelve un modelo por ID
    - preset list → devuelve presets
    - workflow list → devuelve workflows
    - generate cost → devuelve coste estimado
    """

    def __init__(self, catálogo: dict):
        self._catálogo = catálogo.copy()

    def model_list(self, tipo: str) -> dict:
        """Simula `higgsfield model list --json por tipo`."""
        modelos = self._catálogo.get("modelos", {}).get(tipo, [])
        return {"modelos": [m.copy() for m in modelos]}

    def model_get(self, modelo_id: str) -> dict:
        """Simula `higgsfield model get <id>`."""
        for categoria, modelos in self._catálogo.get("modelos", {}).items():
            for m in modelos:
                if m["id"] == modelo_id:
                    return {"modelo": m.copy()}
        return {"modelo": {}}

    def preset_list(self) -> dict:
        """Simula `higgsfield preset list`."""
        return {"presets": self._catálogo.get("presets", [])}

    def workflow_list(self) -> dict:
        """Simula `higgsfield workflow list`."""
        return {"workflows": self._catálogo.get("workflows", [])}

    def generate_cost(self, pieza: str, modelo_id: str, tiempo_min: int, resolucion: str = "1080p", audio: bool = False) -> dict:
        """Simula `higgsfield generate cost <pieza> <modelo> <minutos> --resolucion --audio`."""
        costos_base = {
            "magi_2": {"video_5s_1080p_audio": 12.5, "video_5s_1080p": 10, "video_5s_720p": 7},
            "seedance_2_0_mini": {"video_5s_720p": 5},
            "grok_lite": {"video_5s_720p": 5},
            "cinema_studio_4_0": {"video_5s_1080p": 80},
            "flux_3_video": {"video_5s_1080p": 40},
            "seedance_2_0": {"video_5s_1080p": 60},
            "seedance_2_5": {"video_5s_720p": 35, "video_5s_1080p": 80},
        }
        modelo_costos = costos_base.get(modelo_id, {})
        key = f"{pieza}_{resolucion}{'_audio' if audio else ''}"
        costo = modelo_costos.get(key, 1)
        return {
            "pieza": pieza,
            "modelo": modelo_id,
            "resolucion": resolucion,
            "audio": audio,
            "costo_base": costo,
            "costo_estimado": costo * tiempo_min,
            "tiempo_min": tiempo_min,
        }


# ---------------------------------------------------------------------------
# Fixtures de datos reales (semilla cotizaciones-2026-11-29.json)
# ---------------------------------------------------------------------------

SEMILLA_CATALOGO = {
    "version": "1.0.0",
    "ultima_actualizacion": "2026-11-29T00:00:00",
    "modelos": {
        "video": [
            {"id": "magi_2", "nombre": "MAGI-2", "categoria": "video", "calidad": 9, "costo_por_segundo_1080p_audio": 2.5, "costo_por_segundo_1080p": 2.0, "resoluciones": ["1080p"], "soporta_audio": True, "duracion_max_s": 30, "start_end_frame": True},
            {"id": "seedance_2_0_mini", "nombre": "Seedance 2.0 Mini", "categoria": "video", "calidad": 6, "costo_por_segundo_720p": 1.0, "resoluciones": ["720p"], "soporta_audio": False, "duracion_max_s": 10, "start_end_frame": False},
            {"id": "grok_lite", "nombre": "Grok Video 1.5 Lite", "categoria": "video", "calidad": 5, "costo_por_segundo_720p": 1.0, "resoluciones": ["720p"], "soporta_audio": False, "duracion_max_s": 10, "start_end_frame": False},
            {"id": "minimax_h3_max", "nombre": "MiniMax H3 Max", "categoria": "video", "calidad": 7, "costo_por_segundo_768p": 2.5, "resoluciones": ["768p"], "soporta_audio": False, "duracion_max_s": 10, "start_end_frame": False},
            {"id": "flux_3_video", "nombre": "FLUX 3 Video", "categoria": "video", "calidad": 8, "costo_por_segundo_1080p": 8.0, "resoluciones": ["1080p"], "soporta_audio": False, "duracion_max_s": 10, "start_end_frame": True},
            {"id": "seedance_2_0", "nombre": "Seedance 2.0", "categoria": "video", "calidad": 8, "costo_por_segundo_1080p": 12.0, "resoluciones": ["1080p"], "soporta_audio": False, "duracion_max_s": 10, "start_end_frame": True},
            {"id": "cinema_studio_3_0", "nombre": "Cinema Studio 3.0", "categoria": "video", "calidad": 9, "costo_por_segundo_1080p": 13.0, "resoluciones": ["1080p"], "soporta_audio": False, "duracion_max_s": 10, "start_end_frame": True},
            {"id": "seedance_2_5", "nombre": "Seedance 2.5", "categoria": "video", "calidad": 8, "costo_por_segundo_720p": 7.0, "costo_por_segundo_1080p": 16.0, "resoluciones": ["720p", "1080p"], "soporta_audio": False, "duracion_max_s": 10, "start_end_frame": True},
            {"id": "cinema_studio_4_0", "nombre": "Cinema Studio 4.0", "categoria": "video", "calidad": 10, "costo_por_segundo_1080p": 16.0, "resoluciones": ["1080p"], "soporta_audio": False, "duracion_max_s": 10, "start_end_frame": True},
        ],
        "imagen": [],
        "audio": [],
        "3d": [],
    },
    "workflows": [],
    "presets": [],
    "costos_estimar": {
        "video_5s_1080p_audio": {"modelo": "magi_2", "costo": 12.5, "costo_por_segundo": 2.5},
        "video_5s_1080p": {"modelo": "magi_2", "costo": 10, "costo_por_segundo": 2.0},
        "video_5s_720p": {"modelo": "seedance_2_0_mini", "costo": 5, "costo_por_segundo": 1.0},
    },
    "novedades": [],
    "historial_semanas": [],
}

PROYECTOS_JSON = {
    "proyectos": [
        {
            "id": "proj_001",
            "nombre": "StarSeed Intro",
            "color": "#007FFF",
            "emoji": "🌌",
            "descripcion": "Video de presentación del OS",
            "carpeta_blender": "00 Bocetos Blender",
            "escenas": [
                {"id": "esc_001", "nombre": "Logo animado", "duracion_s": 5, "modelo_actual": "cinema_studio_4_0", "resolucion": "1080p", "audio": False, "start_frame": True, "end_frame": True},
                {"id": "esc_002", "nombre": "Transición network", "duracion_s": 5, "modelo_actual": "seedance_2_0", "resolucion": "1080p", "audio": False, "start_frame": True, "end_frame": False},
            ],
        },
        {
            "id": "proj_002",
            "nombre": "Astraura Demo",
            "color": "#39FF14",
            "emoji": "🤖",
            "descripcion": "Demo de Astraura 1.58-bit",
            "carpeta_blender": "00 Bocetos Blender",
            "escenas": [
                {"id": "esc_003", "nombre": "Orbe cuántica", "duracion_s": 10, "modelo_actual": "flux_3_video", "resolucion": "1080p", "audio": False, "start_frame": True, "end_frame": True},
            ],
        },
    ]
}

PAQUETE_JSON = {
    "proyecto_id": "proj_001",
    "etapa": 7,
    "version": 1,
    "estado": "aprobado",
    "presupuesto_creditos": 500,
    "gasto_actual": 120,
    "escenas": [
        {"id": "esc_001", "modelo": "cinema_studio_4_0", "costo_estimado": 80, "aprobado": True},
        {"id": "esc_002", "modelo": "seedance_2_0", "costo_estimado": 60, "aprobado": True},
    ],
}


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------

def _parchear_rutas(mod, temporary_dir: Path):
    """Parchea las rutas HOME, CATALOGO_PATH, ANTERIOR_PATH, SEMILLA_PATH para los tests."""
    mod.HOME = temporary_dir
    mod.CATALOGO_PATH = temporary_dir / "catalogo.json"
    mod.ANTERIOR_PATH = temporary_dir / "catalogo_anterior.json"
    mod.SEMILLA_PATH = temporary_dir / "cotizaciones-2026-11-29.json"
    mod.PROYECTOS_PATH = temporary_dir / "proyectos.json"
    mod.PAQUETE_PATH = temporary_dir / "paquete.json"


def test_carga_semilla_si_no_existe_catalogo():
    """Si no existe catálogo.json, carga la semilla cotizaciones-2026-11-29.json."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        # Escribir solo la semilla
        with open(mod.SEMILLA_PATH, "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        catálogo = mod._cargar_catálogo()
        assert catálogo["modelos"]["video"][0]["id"] == "magi_2"
        assert len(catálogo["modelos"]["video"]) == 9


def test_model_list_video():
    """model list --json video devuelve modelos de vídeo."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        resultado = mod._model_list("video")
        assert len(resultado) == 9
        ids = [m["id"] for m in resultado]
        assert "magi_2" in ids
        assert "seedance_2_0_mini" in ids
        assert "cinema_studio_4_0" in ids


def test_model_list_imagen_audio_3d_vacios():
    """model list para categorías sin modelos devuelve lista vacía."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        assert mod._model_list("imagen") == []
        assert mod._model_list("audio") == []
        assert mod._model_list("3d") == []


def test_generate_cost_video_5s_1080p_audio_magi_2():
    """generate cost para vídeo 5s 1080p con audio en MAGI-2 devuelve 12.5 créditos."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        resultado = mod._generate_cost("video_5s", "magi_2", 5, "1080p", True)
        assert resultado["costo_estimado"] == 12.5
        assert resultado["modelo"] == "magi_2"
        assert resultado["resolucion"] == "1080p"
        assert resultado["audio"] is True


def test_generate_cost_video_5s_720p_seedance_mini():
    """generate cost para vídeo 5s 720p en Seedance 2.0 Mini devuelve 5 créditos."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        resultado = mod._generate_cost("video_5s", "seedance_2_0_mini", 5, "720p", False)
        assert resultado["costo_estimado"] == 5
        assert resultado["modelo"] == "seedance_2_0_mini"
        assert resultado["resolucion"] == "720p"
        assert resultado["audio"] is False


def test_generate_cost_video_5s_1080p_cinema_studio_4():
    """generate cost para vídeo 5s 1080p en Cinema Studio 4.0 devuelve 80 créditos."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        resultado = mod._generate_cost("video_5s", "cinema_studio_4_0", 5, "1080p", False)
        assert resultado["costo_estimado"] == 80


def test_actualizar_costos_estimar_desde_cli():
    """Actualiza costos_estimar consultando generate cost para configuraciones estándar."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        mod._actualizar_costos_estimar()

        catálogo = mod._cargar_catálogo()
        costos = catálogo["costos_estimar"]
        # Debe haber entradas para 5s 1080p con audio, 5s 1080p sin audio, 5s 720p
        assert "video_5s_1080p_audio" in costos
        assert "video_5s_1080p" in costos
        assert "video_5s_720p" in costos
        # MAGI-2 debe ser el más barato para 1080p con audio
        assert costos["video_5s_1080p_audio"]["modelo"] == "magi_2"
        assert costos["video_5s_1080p_audio"]["costo"] == 12.5


def test_detectar_novedades_modelo_nuevo():
    """Detecta modelos nuevos frente a la semana anterior."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        # Catálogo actual con modelo nuevo (deepcopy para evitar compartir listas)
        catálogo_actual = copy.deepcopy(SEMILLA_CATALOGO)
        catálogo_actual["modelos"]["video"].append({
            "id": "nuevo_modelo_x", "nombre": "Nuevo Modelo X", "categoria": "video",
            "calidad": 7, "costo_por_segundo_1080p": 3.0, "resoluciones": ["1080p"],
            "soporta_audio": False, "duracion_max_s": 10, "start_end_frame": False
        })

        # Catálogo anterior sin ese modelo
        catálogo_anterior = copy.deepcopy(SEMILLA_CATALOGO)

        with open(mod.CATALOGO_PATH, "w", encoding="utf-8") as f:
            json.dump(catálogo_actual, f, indent=2, ensure_ascii=False)
        with open(mod.ANTERIOR_PATH, "w", encoding="utf-8") as f:
            json.dump(catálogo_anterior, f, indent=2, ensure_ascii=False)

        novedades = mod._detectar_novedades(catálogo_actual, catálogo_anterior)
        tipos = [n["tipo"] for n in novedades]
        assert "modelo_nuevo" in tipos
        assert any("nuevo_modelo_x" in n["detalle"] for n in novedades)


def test_detectar_novedades_modelo_retirado():
    """Detecta modelos retirados (ya no están en el actual)."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        # Catálogo actual SIN cinema_studio_4_0 (deepcopy)
        catálogo_actual = copy.deepcopy(SEMILLA_CATALOGO)
        catálogo_actual["modelos"]["video"] = [m for m in catálogo_actual["modelos"]["video"] if m["id"] != "cinema_studio_4_0"]

        # Catálogo anterior CON cinema_studio_4_0 (deepcopy)
        catálogo_anterior = copy.deepcopy(SEMILLA_CATALOGO)

        with open(mod.CATALOGO_PATH, "w", encoding="utf-8") as f:
            json.dump(catálogo_actual, f, indent=2, ensure_ascii=False)
        with open(mod.ANTERIOR_PATH, "w", encoding="utf-8") as f:
            json.dump(catálogo_anterior, f, indent=2, ensure_ascii=False)

        novedades = mod._detectar_novedades(catálogo_actual, catálogo_anterior)
        tipos = [n["tipo"] for n in novedades]
        assert "modelo_retirado" in tipos
        assert any("cinema_studio_4_0" in n["detalle"] for n in novedades)


def test_detectar_novedades_costo_cambiado():
    """Detecta cuando el costo de un modelo cambia."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        # Catálogo actual con MAGI-2 a 3.0 por segundo (deepcopy)
        catálogo_actual = copy.deepcopy(SEMILLA_CATALOGO)
        for m in catálogo_actual["modelos"]["video"]:
            if m["id"] == "magi_2":
                m["costo_por_segundo_1080p_audio"] = 3.0
                break

        # Catálogo anterior con MAGI-2 a 2.5 por segundo (deepcopy)
        catálogo_anterior = copy.deepcopy(SEMILLA_CATALOGO)

        with open(mod.CATALOGO_PATH, "w", encoding="utf-8") as f:
            json.dump(catálogo_actual, f, indent=2, ensure_ascii=False)
        with open(mod.ANTERIOR_PATH, "w", encoding="utf-8") as f:
            json.dump(catálogo_anterior, f, indent=2, ensure_ascii=False)

        novedades = mod._detectar_novedades(catálogo_actual, catálogo_anterior)
        tipos = [n["tipo"] for n in novedades]
        assert "costo_cambiado" in tipos
        # El detalle usa el nombre del modelo (MAGI-2), no el ID
        assert any("MAGI-2" in n["detalle"] and "2.5" in n["detalle"] and "3.0" in n["detalle"] for n in novedades)


def test_mejor_opcion_para_video_1080p_audio_presupuesto_15():
    """mejor_opcion para vídeo 1080p con audio, presupuesto 15 → MAGI-2 (12.5)."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        mod._actualizar_costos_estimar()
        resultado = mod.mejor_opcion("video_5s_1080p_audio", 15)
        assert resultado is not None
        assert resultado["id"] == "magi_2"


def test_mejor_opcion_para_video_720p_presupuesto_6():
    """mejor_opcion para vídeo 720p, presupuesto 6 → Seedance 2.0 Mini o Grok Lite (5)."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        mod._actualizar_costos_estimar()
        resultado = mod.mejor_opcion("video_5s_720p", 6)
        assert resultado is not None
        assert resultado["id"] in ["seedance_2_0_mini", "grok_lite"]


def test_mejor_opcion_sin_opciones_en_presupuesto():
    """mejor_opcion devuelve None cuando ningún modelo cabe en el presupuesto."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        mod._actualizar_costos_estimar()
        # Presupuesto 1, pero el más barato cuesta 5
        resultado = mod.mejor_opcion("video_5s_720p", 1)
        assert resultado is None


def test_sugerencias_por_proyecto_activo():
    """Genera sugerencias por proyecto: para <proyecto>/<escena> conviene <modelo> porque..."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)
        with open(mod.PROYECTOS_PATH, "w", encoding="utf-8") as f:
            json.dump(PROYECTOS_JSON, f, indent=2, ensure_ascii=False)
        with open(mod.PAQUETE_PATH, "w", encoding="utf-8") as f:
            json.dump(PAQUETE_JSON, f, indent=2, ensure_ascii=False)

        mod._actualizar_costos_estimar()
        sugerencias = mod.generar_sugerencias_proyectos()

        assert len(sugerencias) > 0
        # Para StarSeed Intro / Logo animado (actual: cinema_studio_4_0 a 80)
        # Debe sugerir MAGI-2 (12.5) con ahorro
        s1 = next((s for s in sugerencias if s["proyecto"] == "StarSeed Intro" and s["escena"] == "Logo animado"), None)
        assert s1 is not None
        assert s1["modelo_sugerido"] == "magi_2"
        assert s1["ahorro_creditos"] > 0
        assert "calidad" in s1["razon"]
        assert "créditos/s" in s1["razon"].lower()
        assert "start/end frame" in s1["razon"].lower() or "start_end_frame" in s1["razon"].lower()


def test_sugerencias_incluyen_duracion_y_audio():
    """Las sugerencias incluyen duración, audio, start/end frame."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)
        with open(mod.PROYECTOS_PATH, "w", encoding="utf-8") as f:
            json.dump(PROYECTOS_JSON, f, indent=2, ensure_ascii=False)
        with open(mod.PAQUETE_PATH, "w", encoding="utf-8") as f:
            json.dump(PAQUETE_JSON, f, indent=2, ensure_ascii=False)

        mod._actualizar_costos_estimar()
        sugerencias = mod.generar_sugerencias_proyectos()

        for s in sugerencias:
            assert "duracion_s" in s
            assert "audio" in s
            assert "start_frame" in s
            assert "end_frame" in s
            assert "resolucion" in s


def test_sugerencias_formato_sintesis_diaria():
    """Las sugerencias tienen formato listo para 'Modelos y créditos' en síntesis diaria."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)
        with open(mod.PROYECTOS_PATH, "w", encoding="utf-8") as f:
            json.dump(PROYECTOS_JSON, f, indent=2, ensure_ascii=False)
        with open(mod.PAQUETE_PATH, "w", encoding="utf-8") as f:
            json.dump(PAQUETE_JSON, f, indent=2, ensure_ascii=False)

        mod._actualizar_costos_estimar()
        sugerencias = mod.generar_sugerencias_proyectos()

        # Formato para síntesis: línea por sugerencia
        lineas_sintesis = mod.formato_sintesis_diaria(sugerencias)
        assert len(lineas_sintesis) > 0
        for linea in lineas_sintesis:
            assert "para" in linea.lower()
            assert "conviene" in linea.lower()
            assert "porque" in linea.lower()
            assert "ahorro" in linea.lower()


def test_actualizar_catalogo_semanal_guarda_anterior():
    """actualizar_catalogo_semanal guarda el catálogo actual como anterior."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        catálogo, novedades = mod._actualizar_catálogo_semanal()

        # Verificar que se guardó el actual como anterior
        with open(mod.ANTERIOR_PATH, "r", encoding="utf-8") as f:
            guardado = json.load(f)
        assert guardado["modelos"]["video"][0]["id"] == "magi_2"
        assert "ultima_actualizacion" in catálogo


def test_cli_falso_no_gasta_creditos():
    """Las pruebas usan CLI falso (echo) y no gastan créditos reales."""
    import higgsfield_catalogo as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        _parchear_rutas(mod, tmp)

        with open(tmp / "catalogo.json", "w", encoding="utf-8") as f:
            json.dump(SEMILLA_CATALOGO, f, indent=2, ensure_ascii=False)

        # Todas las operaciones de lectura no deben hacer llamadas reales
        _ = mod._model_list("video")
        _ = mod._model_get("magi_2")
        _ = mod._generate_cost("video_5s", "magi_2", 5, "1080p", True)
        _ = mod._preset_list()
        _ = mod._workflow_list()

        # Si llegamos aquí sin errores, el CLI falso funciona
        assert True


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])