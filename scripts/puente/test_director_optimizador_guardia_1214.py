from __future__ import annotations

import json
import os
import sys

import pytest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import director_optimizador as DO


def test_estado_ilegible_no_se_reescribe(tmp_path, monkeypatch):
    estado = tmp_path / "optimizador-estado.json"
    original = b"{historial roto\n"
    estado.write_bytes(original)
    monkeypatch.setattr(DO, "ESTADO_RUTA", str(estado))

    resultado = DO.pasada(aplicar=True, seco=False, una_vez=True)

    assert resultado.get("ok") is False
    assert resultado.get("motivo") == "estado ilegible; no se escribe"
    assert estado.read_bytes() == original


def test_estado_ausente_funciona_y_lo_crea(tmp_path, monkeypatch):
    estado = tmp_path / "optimizador-estado.json"
    monkeypatch.setattr(DO, "ESTADO_RUTA", str(estado))

    monkeypatch.setattr(DO, "_cargar_config", lambda: {"activo": True, "modo": "actuar", "intervalo_s": 600, "max_cambios_dia": 12, "max_tareas_dia": 6, "enfriamiento_min": 60})

    resultado = DO.pasada(aplicar=True, seco=True, una_vez=True)

    assert resultado.get("ok") is True
    assert estado.exists()
