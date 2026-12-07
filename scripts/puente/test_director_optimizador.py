#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests for director_optimizador.py"""

from __future__ import annotations

import json
import os
import tempfile
import time
from unittest.mock import MagicMock, patch

import pytest

# Import the module under test
import sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "puente"))

import director_optimizador as DO


class TestDirectorOptimizador:
    """Tests for the director optimizador main functions."""

    def setup_method(self):
        """Set up temp directories for each test."""
        self.temp_dir = tempfile.mkdtemp()
        self.temp_home = tempfile.mkdtemp()
        self.temp_starseed = os.path.join(self.temp_home, ".starseed")
        self.temp_olas = os.path.join(self.temp_dir, "starseed_memory_root", "olas")
        self.temp_mando = os.path.join(self.temp_dir, "starseed_memory_root", "mando")
        os.makedirs(self.temp_starseed, exist_ok=True)
        os.makedirs(self.temp_olas, exist_ok=True)
        os.makedirs(self.temp_mando, exist_ok=True)
        os.makedirs(os.path.join(self.temp_starseed, "cerrojos"), exist_ok=True)
        os.makedirs(os.path.join(self.temp_starseed, "optimizador"), exist_ok=True)

        # Patch RAIZ, HOME, and paths
        self.patcher_raiz = patch.object(DO, "RAIZ", self.temp_dir)
        self.patcher_home = patch.object(DO, "HOME", self.temp_home)
        self.patcher_estado = patch.object(DO, "ESTADO_RUTA", os.path.join(self.temp_starseed, "optimizador-estado.json"))
        self.patcher_cerrojo = patch.object(DO, "CERROJO_RUTA", os.path.join(self.temp_starseed, "cerrojos", "optimizador.lock"))
        self.patcher_raiz.start()
        self.patcher_home.start()
        self.patcher_estado.start()
        self.patcher_cerrojo.start()

    def teardown_method(self):
        self.patcher_raiz.stop()
        self.patcher_home.stop()
        self.patcher_estado.stop()
        self.patcher_cerrojo.stop()

    def _crear_fuentes_minimas(self, ahora: float):
        """Crea los archivos mínimos para que cargar_fuentes no falle."""
        # progreso.json
        with open(os.path.join(self.temp_olas, "progreso.json"), "w") as f:
            json.dump({"TG1": {"estado": "pendiente"}, "TG2": {"estado": "en_curso"}}, f)
        # medios.json
        with open(os.path.join(self.temp_olas, "medios.json"), "w") as f:
            json.dump({"historial": []}, f)
        # eventos.jsonl (últimas 24h)
        with open(os.path.join(self.temp_olas, "eventos.jsonl"), "w") as f:
            f.write(json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)), "tipo": "inicio", "tarea": "TG2"}) + "\n")
        # latidos
        with open(os.path.join(self.temp_olas, "latidos-cola-test.json"), "w") as f:
            json.dump({"tareas": {"TG2": {"fase": "escribiendo", "desde": ahora - 100}}}, f)
        # gobernador.json
        with open(os.path.join(self.temp_starseed, "gobernador.json"), "w") as f:
            json.dump({"trabajadores": 3, "ram_libre_mb": 2000, "swap_usado_mb": 400, "swap_total_mb": 2048}, f)
        # salud-proveedores.json
        with open(os.path.join(self.temp_starseed, "salud-proveedores.json"), "w") as f:
            json.dump({"freellmapi": {"estado": "escribe", "modelo": "gemini-flash"}}, f)
        # pasarelas-informe.json
        with open(os.path.join(self.temp_starseed, "pasarelas-informe.json"), "w") as f:
            json.dump({"pasarelas": [{"clave": "freellmapi", "estado": "escribe", "modelo": "gemini-flash", "modelos_extra": []}]}, f)
        # consumo.json
        with open(os.path.join(self.temp_starseed, "consumo.json"), "w") as f:
            json.dump({"presupuesto": {"pct": 0.3}}, f)
        # jev-uso.json
        with open(os.path.join(self.temp_starseed, "jev-uso.json"), "w") as f:
            json.dump({"dias": {time.strftime("%Y-%m-%d", time.localtime(ahora)): {"coste_usd": 0.01}}}, f)
        # limites-claude.json
        with open(os.path.join(self.temp_starseed, "limites-claude.json"), "w") as f:
            json.dump({"lecturas": [{"semana_pct": 20}]}, f)
        # nube-pausada.json
        with open(os.path.join(self.temp_starseed, "nube-pausada.json"), "w") as f:
            json.dump({"pausada": False}, f)
        # tokens-por-segundo.json
        with open(os.path.join(self.temp_mando, "tokens-por-segundo.json"), "w") as f:
            json.dump({}, f)
        # contenedores.json
        with open(os.path.join(self.temp_mando, "contenedores.json"), "w") as f:
            json.dump({"contenedores": [{"agentes_libres": 2}]}, f)
        # pasos/
        pasos_dir = os.path.join(self.temp_olas, "pasos")
        os.makedirs(pasos_dir, exist_ok=True)
        with open(os.path.join(pasos_dir, "TG2.jsonl"), "w") as f:
            f.write(json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)), "paso": "escritura", "modelo": "gemini-flash", "segundos": 120}) + "\n")
            f.write(json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)), "paso": "tsc", "segundos": 30}) + "\n")
        # produccion/historial.jsonl
        prod_dir = os.path.join(self.temp_home, ".starseed", "produccion")
        os.makedirs(prod_dir, exist_ok=True)
        with open(os.path.join(prod_dir, "historial.jsonl"), "w") as f:
            f.write(json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)), "modelos": ["gemini-flash"], "commits": 1}) + "\n")

    def test_pasada_seco_devuelve_resultado(self):
        """Una pasada en modo --seco (sin aplicar) devuelve métricas, hallazgos y pulso."""
        ahora = time.time()
        self._crear_fuentes_minimas(ahora)

        config_defecto = {
            "activo": True, "modo": "actuar", "intervalo_s": 600,
            "max_cambios_dia": 12, "max_tareas_dia": 6,
            "enfriamiento_min": 60, "max_runs_nube_dia": 12
        }
        with patch("director_optimizador._cargar_config", return_value=config_defecto):
            with patch("director_optimizador._con_cerrojo", lambda fn: (True, fn())):
                r = DO.pasada(aplicar=False, seco=True, una_vez=True)

        assert r.get("ok") is True
        assert "metricas" in r
        assert "hallazgos" in r
        assert "pulso" in r
        assert isinstance(r["pulso"], str)
        assert "Optimizador:" in r["pulso"]

    def test_pasada_agenda_modo_devuelve_pulso_anterior(self):
        """En modo agenda (sin --una-vez) devuelve el pulso anterior y lanza en fondo."""
        ahora = time.time()
        self._crear_fuentes_minimas(ahora)

        # Estado previo con pulso
        estado_previo = {"ultimo_pulso": "Pulso anterior de prueba", "t": "2026-01-01 12:00:00"}
        DO._guardar_estado(estado_previo)

        config_defecto = {
            "activo": True, "modo": "actuar", "intervalo_s": 600,
            "max_cambios_dia": 12, "max_tareas_dia": 6,
            "enfriamiento_min": 60, "max_runs_nube_dia": 12
        }
        with patch("director_optimizador._cargar_config", return_value=config_defecto):
            with patch("director_optimizador._lanzar_en_fondo", return_value=True) as mock_lanzar:
                r = DO.pasada(aplicar=True, seco=False, una_vez=False)

        assert r.get("ok") is True
        assert r.get("modo") == "agenda"
        assert r.get("pulso") == "Pulso anterior de prueba"
        assert r.get("lanzado") is True
        mock_lanzar.assert_called_once()

    def test_pasada_inactivo_devuelve_error(self):
        """Si el optimizador está inactivo en config, devuelve error."""
        with patch("director_optimizador._cargar_config", return_value={"activo": False}):
            r = DO.pasada(aplicar=False, seco=True, una_vez=True)

        assert r.get("ok") is False
        assert "inactivo" in r.get("motivo", "")

    def test_generar_pulso_formato(self):
        """El pulso tiene el formato esperado."""
        metricas = {
            "integradas_h": 2.5,
            "fracción_escribiendo": 0.4,
            "trabajadores": {"tope_gobernador": 3, "vivos": 2, "escribiendo": 1},
            "modelos": {"m1": {"tasa": 0.5}, "m2": {"tasa": 0.1}},
        }
        hallazgos = [{"texto": "Capacidad ociosa detectada"}]
        exp_cerrados = []
        tareas = 2

        pulso = DO._generar_pulso(metricas, hallazgos, exp_cerrados, tareas)

        assert "Optimizador:" in pulso
        assert "2.5" in pulso  # integradas_h
        assert "40%" in pulso or "0.4" in pulso  # fracción
        assert "3/2/1" in pulso or "tope" in pulso  # trabajadores
        assert "m1(0.50)" in pulso  # mejor
        assert "m2(0.10)" in pulso  # peor
        assert "exp: 0" in pulso
        assert "tareas: 2" in pulso

    def test_con_cerrojo_evita_concurrencia(self):
        """El cerrojo evita que dos pasadas corran simultáneamente."""
        lock_held = {"held": False}
        lock_file = DO.CERROJO_RUTA

        def fn_mantiene_cerrojo():
            lock_held["held"] = True
            time.sleep(0.2)
            lock_held["held"] = False
            return "ok"

        # Primera llamada obtiene el cerrojo y lo mantiene
        import threading
        resultado = {}

        def llamada_lenta():
            ok, res = DO._con_cerrojo(fn_mantiene_cerrojo)
            resultado["ok1"] = ok
            resultado["res1"] = res

        t = threading.Thread(target=llamada_lenta)
        t.start()

        # Esperar a que la primera llamada tenga el cerrojo
        time.sleep(0.05)
        while not lock_held["held"]:
            time.sleep(0.01)

        # Segunda llamada inmediata debería fallar (cerrojo ocupado)
        ok2, res2 = DO._con_cerrojo(lambda: "nunca se ejecuta")
        assert ok2 is False
        assert "otra pasada en marcha" in res2

        t.join()
        assert resultado["ok1"] is True
        assert resultado["res1"] == "ok"

    def test_cerrar_experimentos_evaluacion(self):
        """Los experimentos vencidos se evalúan y cierran correctamente."""
        ahora = time.time()
        ruta_exp = os.path.join(self.temp_starseed, "optimizador", "experimentos.jsonl")
        os.makedirs(os.path.dirname(ruta_exp), exist_ok=True)

        # Crear experimento abierto hace 3 horas (ventana = 120 min = 2h)
        exp = DO.OE.abrir("subir_trabajadores", "trabajadores", 2, 3, "integradas_h", 2.0, "jev-123", ahora - 3 * 3600)
        DO.OE.anotar(ruta_exp, exp)

        metricas = {"integradas_h": 3.0}  # mejoró de 2.0 a 3.0 (+50%)
        estado = {}

        import decidir as D
        with patch.object(D, "confirmar", return_value={"ok": True}) as mock_confirmar:
            lineas = DO._cerrar_experimentos(estado, metricas, ahora, {})

        assert any("confirmado" in l for l in lineas)
        mock_confirmar.assert_called_once_with("jev-123", "si")

    def test_cerrar_experimentos_deshace_si_empeora(self):
        """Si la métrica empeora, el experimento se deshace."""
        ahora = time.time()
        ruta_exp = os.path.join(self.temp_starseed, "optimizador", "experimentos.jsonl")
        os.makedirs(os.path.dirname(ruta_exp), exist_ok=True)

        exp = DO.OE.abrir("subir_trabajadores", "trabajadores", 2, 3, "integradas_h", 3.0, "jev-456", ahora - 3 * 3600)
        DO.OE.anotar(ruta_exp, exp)

        metricas = {"integradas_h": 2.0}  # empeoró de 3.0 a 2.0 (-33%)
        estado = {}

        import decidir as D
        with patch("director_optimizador._revertir_perilla", return_value=True) as mock_revertir:
            with patch.object(D, "confirmar", return_value={"ok": True}) as mock_confirmar:
                lineas = DO._cerrar_experimentos(estado, metricas, ahora, {})

        assert any("deshecho" in l for l in lineas)
        mock_revertir.assert_called_once()
        mock_confirmar.assert_called_once_with("jev-456", "no")

    def test_extraer_metrica_base_tasa(self):
        """_extraer_metrica_base calcula la tasa media correctamente."""
        metricas = {
            "modelos": {
                "m1": {"tasa": 0.5},
                "m2": {"tasa": 0.3},
                "m3": {"tasa": None},
            }
        }
        base = DO._extraer_metrica_base(metricas, "subir_en_rotacion")  # usa "tasa"
        assert base == 0.4  # (0.5 + 0.3) / 2

    def test_extraer_metrica_base_integradas_h(self):
        """_extraer_metrica_base devuelve integradas_h directamente."""
        metricas = {"integradas_h": 2.5}
        base = DO._extraer_metrica_base(metricas, "subir_trabajadores")
        assert base == 2.5

    def test_es_accion_permitida_enfriamiento(self):
        """Una acción en enfriamiento no está permitida."""
        ahora = int(time.time())
        historial = [{"t": ahora - 1000, "accion": "subir_trabajadores", "perilla": "trabajadores"}]
        config = {"enfriamiento_min": 60, "max_cambios_dia": 12}

        assert DO._es_accion_permitida("subir_trabajadores", historial, ahora, config) is False

    def test_es_accion_permitida_tope_diario(self):
        """Si se alcanzó el tope diario, no se permite más acciones."""
        ahora = int(time.time())
        historial = [{"t": ahora - 1000, "accion": f"accion{i}", "perilla": "x"} for i in range(12)]
        config = {"enfriamiento_min": 60, "max_cambios_dia": 12}

        assert DO._es_accion_permitida("nueva_accion", historial, ahora, config) is False

    def test_anotar_cambio_guarda_en_estado(self):
        """_anotar_cambio guarda el cambio en el historial del estado."""
        ahora = time.time()
        estado = {"historial_cambios": []}

        DO._anotar_cambio(estado, "subir_trabajadores", "trabajadores", ahora)

        assert len(estado["historial_cambios"]) == 1
        c = estado["historial_cambios"][0]
        assert c["accion"] == "subir_trabajadores"
        assert c["perilla"] == "trabajadores"
        assert abs(c["t"] - ahora) < 1


if __name__ == "__main__":
    pytest.main([__file__, "-v"])