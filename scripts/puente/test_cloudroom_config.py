# -*- coding: utf-8 -*-
"""Ola CAP1119 · Pruebas para cloudroom_config.py."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_config as CC  # noqa: E402


def test_leer_config_por_defecto():
    cfg = CC.cargar_config()
    assert isinstance(cfg, dict)
    assert "tope_dia" in cfg or "activo" in cfg


def test_guardar_y_leer_config(tmp_path):
    f = tmp_path / "cloudroom_config.json"
    CC.GUARDADO = str(f)
    CC.guardar_config({"activo": True, "tope_dia": 5})
    c2 = CC.cargar_config()
    assert c2["activo"] is True
    assert c2["tope_dia"] == 5
