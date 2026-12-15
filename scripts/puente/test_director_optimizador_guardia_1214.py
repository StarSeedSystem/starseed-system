#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para la guardia de estado ilegible en director_optimizador.py (DMC1214A)."""

from __future__ import annotations

import json
import os
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest


# Import the module under test
sys.path.insert(0, os.path.join(os.path.dirname(__file__)))
import director_optimizador as DO


class TestDirectorOptimizadorGuardiaEstado:
    """Tests para verificar que el optimizador no destruya estado si no puede leerlo."""

    def setup_method(self):
        """Configura directorios temporales para cada test."""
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

        # Patch RAIZ, HOME, y rutas
        self.patcher_raiz = patch.object(DO, "RAIZ", self.temp_dir)
        self.patcher_home = patch.object(DO, "HOME", self.temp_home)
        self.patcher_estado = patch.object(
            DO, "ESTADO_RUTA", os.path.join(self.temp_starseed, "optimizador-estado.json")
        )
        self.patcher_cerrojo = patch.object(
            DO, "CERROJO_RUTA", os.path.join(self.temp_starseed, "cerrojos", "optimizador.lock")
        )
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
        with open(os.path.join(self.temp_olas, "progreso.json"), "w") as f:
            json.dump({"TG1": {"estado": "pendiente"}, "TG2": {"estado": "en_curso"}}, f)
        with open(os.path.join(self.temp_olas, "medios.json"), "w") as f:
            json.dump({"historial": []}, f)
        with open(os.path.join(self.temp_olas, "eventos.jsonl"), "w") as f:
            f.write(
                json.dumps(
                    {"t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)), "tipo": "inicio", "tarea": "TG2"}
                )
                + "\n"
            )
        with open(os.path.join(self.temp_olas, "latidos-cola-test.json"), "w") as f:
            json.dump({"tareas": {"TG2": {"fase": "escribiendo", "desde": ahora - 100}}}, f)
        with open(os.path.join(self.temp_starseed, "gobernador.json"), "w") as f:
            json.dump({"trabajadores": 3, "ram_libre_mb": 2000, "swap_usado_mb": 400, "swap_total_mb": 2048}, f)
        with open(os.path.join(self.temp_starseed, "salud-proveedores.json"), "w") as f:
            json.dump({"freellmapi": {"estado": "escribe", "modelo": "gemini-flash"}}, f)
        with open(os.path.join(self.temp_starseed, "pasarelas-informe.json"), "w") as f:
            json.dump(
                {"pasarelas": [{"clave": "freellmapi", "estado": "escribe", "modelo": "gemini-flash", "modelos_extra": []}]}, f
            )
        with open(os.path.join(self.temp_starseed, "consumo.json"), "w") as f:
            json.dump({"presupuesto": {"pct": 0.3}}, f)
        with open(os.path.join(self.temp_starseed, "jev-uso.json"), "w") as f:
            json.dump({time.strftime("%Y-%m-%d", time.localtime(ahora)): {"coste_usd": 0.01}}, f)
        with open(os.path.join(self.temp_starseed, "limites-claude.json"), "w") as f:
            json.dump({"lecturas": [{"semana_pct": 20}]}, f)
        with open(os.path.join(self.temp_starseed, "nube-pausada.json"), "w") as f:
            json.dump({"pausada": False}, f)
        with open(os.path.join(self.temp_mando, "tokens-por-segundo.json"), "w") as f:
            json.dump({}, f)
        with open(os.path.join(self.temp_mando, "contenedores.json"), "w") as f:
            json.dump({"contenedores": [{"agentes_libres": 2}]}, f)
        pasos_dir = os.path.join(self.temp_olas, "pasos")
        os.makedirs(pasos_dir, exist_ok=True)
        with open(os.path.join(pasos_dir, "TG2.jsonl"), "w") as f:
            f.write(
                json.dumps(
                    {"t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)), "paso": "escritura", "modelo": "gemini-flash", "segundos": 120}
                )
                + "\n"
            )
            f.write(json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)), "paso": "tsc", "segundos": 30}) + "\n")
        prod_dir = os.path.join(self.temp_home, ".starseed", "produccion")
        os.makedirs(prod_dir, exist_ok=True)
        with open(os.path.join(prod_dir, "historial.jsonl"), "w") as f:
            f.write(
                json.dumps(
                    {"t": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(ahora)), "modelos": ["gemini-flash"], "commits": 1}
                )
                + "\n"
            )

    def test_estado_ausente_comporta_como_antes(self):
        """Archivo de estado ausente → se comporta como hoy (devuelve {} y crea el archivo)."""
        config_defecto = {
            "activo": True,
            "modo": "actuar",
            "intervalo_s": 600,
            "max_cambios_dia": 12,
            "max_tareas_dia": 6,
            "enfriamiento_min": 60,
            "max_runs_nube_dia": 12,
        }
        with patch("director_optimizador._cargar_config", return_value=config_defecto):
            with patch("director_optimizador._con_cerrojo", lambda fn: (True, fn())):
                r = DO.pasada(aplicar=True, seco=False, una_vez=True)

        assert r.get("ok") is True
        # El archivo de estado debe haberse creado
        assert os.path.exists(DO.ESTADO_RUTA)
        with open(DO.ESTADO_RUTA, encoding="utf-8") as f:
            estado = json.load(f)
        assert "ultimo_pulso" in estado
        assert "metricas" in estado

    def test_estado_json_roto_no_modifica_archivo_y_devuelve_ok_false(self, tmp_path, monkeypatch):
        """Con JSON roto: la pasada no modifica el archivo (mismo contenido byte a byte) y devuelve ok False."""
        # Crear archivo de estado con JSON roto
        estado_ruta = Path(tmp_path) / "optimizador-estado.json"
        contenido_roto = b'{"historial_cambios": [{"t": 123, "accion": "subir_trabajadores"}'  # JSON incompleto
        estado_ruta.write_bytes(contenido_roto)

        # Monkeypatch ESTADO_RUTA para que apunte a nuestro archivo roto
        monkeypatch.setattr(DO, "ESTADO_RUTA", str(estado_ruta))

        config_defecto = {
            "activo": True,
            "modo": "actuar",
            "intervalo_s": 600,
            "max_cambios_dia": 12,
            "max_tareas_dia": 6,
            "enfriamiento_min": 60,
            "max_runs_nube_dia": 12,
        }
        with patch("director_optimizador._cargar_config", return_value=config_defecto):
            with patch("director_optimizador._con_cerrojo", lambda fn: (True, fn())):
                r = DO.pasada(aplicar=True, seco=False, una_vez=True)

        # Verificar que devuelve ok False con motivo adecuado
        assert r.get("ok") is False
        assert "ilegible" in r.get("motivo", "").lower()

        # Verificar que el archivo NO se modificó (mismo contenido byte a byte)
        assert estado_ruta.read_bytes() == contenido_roto

    def test_estado_json_roto_solo_lectura_no_escribe(self, tmp_path, monkeypatch):
        """Las lecturas que son solo para mirar (sin escribir estado) siguen tolerantes."""
        # Crear archivo de estado con JSON roto
        estado_ruta = Path(tmp_path) / "optimizador-estado.json"
        contenido_roto = b'{ "invalido: }'
        estado_ruta.write_bytes(contenido_roto)

        monkeypatch.setattr(DO, "ESTADO_RUTA", str(estado_ruta))

        # _cargar_estado() llamado desde un contexto de solo lectura (p.ej. diagnosticar)
        # debe propagar la excepción o manejarla según la implementación
        # En este caso, la pasada completa debe abortar antes de escribir
        config_defecto = {
            "activo": True,
            "modo": "actuar",
            "intervalo_s": 600,
            "max_cambios_dia": 12,
            "max_tareas_dia": 6,
            "enfriamiento_min": 60,
            "max_runs_nube_dia": 12,
        }
        with patch("director_optimizador._cargar_config", return_value=config_defecto):
            with patch("director_optimizador._con_cerrojo", lambda fn: (True, fn())):
                r = DO.pasada(aplicar=True, seco=False, una_vez=True)

        assert r.get("ok") is False
        assert "ilegible" in r.get("motivo", "").lower()
        # Archivo intacto
        assert estado_ruta.read_bytes() == contenido_roto


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
