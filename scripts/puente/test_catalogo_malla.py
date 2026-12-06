# -*- coding: utf-8 -*-
"""CAT1205B · Tests del módulo catalogo_malla.py."""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalogo_malla as CM


@pytest.fixture
def catalogo_path(tmp_path, monkeypatch):
    """Ruta al catálogo (copia de prueba)."""
    src = Path("starseed_memory_root/pruebas/catalogo-malla-1130.json")
    dst = tmp_path / "catalogo-malla-1130.json"
    dst.write_text(src.read_text(), encoding="utf-8")
    monkeypatch.setattr(CM, "CATALO_PATH", dst)
    return dst


def test_resumen_por_familia_y_por_quien(catalogo_path, monkeypatch):
    resumen = CM.resumen()
    assert isinstance(resumen, dict)
    assert "por_familia" in resumen or "familias" in resumen
    assert "por_quien" in resumen or "quien" in resumen


def test_siguiente_prueba_disponible(catalogo_path, monkeypatch):
    siguiente = CM.siguiente()
    assert siguiente is not None
    assert "id" in siguiente
    assert "titulo" in siguiente
    assert "quien" in siguiente


def test_siguiente_no_devuelve_none_cuando_hay_neuronas_vivas(catalogo_path, tmp_path, monkeypatch):
    aparatos_json = tmp_path / "aparatos-1128.json"
    aparatos_json.write_text(json.dumps({
        "aparatos": {
            "mac": {"neurona": "test-mac-uuid"},
            "maggabox": {"neurona": "test-mx-uuid"}
        }
    }), encoding="utf-8")
    monkeypatch.setattr(CM, "APARATOS_JSON", aparatos_json)
    monkeypatch.setattr(CM, "EVIDENCIAS_DIR", tmp_path / "evidencias")

    siguiente = CM.siguiente()
    assert siguiente is not None


def test_anotar_resultado(catalogo_path, tmp_path, monkeypatch):
    evidencias_dir = tmp_path / "evidencias"
    evidencias_dir.mkdir()
    monkeypatch.setattr(CM, "EVIDENCIAS_DIR", evidencias_dir)

    resultado = CM.anotar("F1-MBMX-auto", estado="ok", nota="Prueba completada con éxito")
    assert resultado is not None
    assert "ruta" in resultado
    assert Path(resultado["ruta"]).exists()


def test_cargar_catalogo(catalogo_path):
    cat = CM.cargar()
    assert "pruebas" in cat
    assert len(cat["pruebas"]) > 0
    assert "id" in cat["pruebas"][0]


def test_filtrar_por_quien(catalogo_path):
    orden = CM.filtrar_por_quien("orden")
    assert all(p.get("quien") == "orden" for p in orden)


def test_filtrar_por_familia(catalogo_path):
    f1 = CM.filtrar_por_familia("F1")
    assert all(p.get("familia") == "F1" for p in f1)