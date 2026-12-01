#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de produccion_estructura.py (PRO1130A).

Verifica la taxonomía, categorías, proyectos, etapas y rutas de la Maggabox.
"""
import json
import os
import sys
from pathlib import Path
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import produccion_estructura as pe


def test_estructura_tiene_categorias_y_proyectos():
    est = pe.obtener_estructura()
    assert est["version"] == 1
    assert "categorias" in est
    assert "etapas" in est
    assert "rutas_maggabox" in est
    cats = est["categorias"]
    assert set(cats.keys()) == {"0", "1", "2", "3", "4", "5", "6"}
    # Verificar proyectos en cada categoría
    assert "3" in cats["1"]["proyectos"]
    assert "10" in cats["5"]["proyectos"]
    assert cats["5"].get("es_alcance") is True
    assert cats["6"].get("es_banco") is True


def test_etapas_estandar_tienen_10_etapas():
    assert len(pe.ETAPAS_ESTANDAR) == 10
    numeros = [n for n, _ in pe.ETAPAS_ESTANDAR]
    assert numeros == ["00", "01", "02", "03", "04", "05", "06", "07", "08", "09"]
    assert pe.ETAPAS_ESTANDAR[0][1] == "Ficha y plan"
    assert pe.ETAPAS_ESTANDAR[9][1] == "Publicación y difusión"


def test_etapas_alcance_tienen_4_etapas():
    assert len(pe.ETAPAS_ALCANCE) == 4
    numeros = [n for n, _ in pe.ETAPAS_ALCANCE]
    assert numeros == ["00", "01", "02", "03"]
    assert pe.ETAPAS_ALCANCE[1][1] == "Investigación del canal"


def test_obtener_etapas_para_proyecto_estandar():
    etapas = pe.obtener_etapas_para_proyecto("3")
    assert len(etapas) == 10
    assert etapas[0] == ("00", "Ficha y plan")


def test_obtener_etapas_para_proyecto_alcance():
    etapas = pe.obtener_etapas_para_proyecto("10")
    assert len(etapas) == 4
    assert etapas[1] == ("01", "Investigación del canal")


def test_obtener_categoria_para_proyecto():
    assert pe.obtener_categoria_para_proyecto("3") == "1"
    assert pe.obtener_categoria_para_proyecto("10") == "5"
    assert pe.obtener_categoria_para_proyecto("1") == "4"
    assert pe.obtener_categoria_para_proyecto("999") is None


def test_obtener_nombre_proyecto():
    nombre = pe.obtener_nombre_proyecto("3")
    assert nombre.startswith("#3")
    assert "Película" in nombre or "Ensayo" in nombre

    nombre10 = pe.obtener_nombre_proyecto("10")
    assert nombre10.startswith("#10")
    assert "Alcance" in nombre10


def test_obtener_ruta_maggabox_proyecto():
    with patch("pathlib.Path.home", return_value=Path("/home/test")):
        ruta = pe.obtener_ruta_maggabox_proyecto("3")
        assert "capas_privadas/maggasukha/produccion-starseed" in str(ruta)
        assert "Películas y ensayos" in str(ruta)
        assert "#3" in str(ruta)


def test_migrar_estructura_json_crea_archivo(tmp_path):
    with patch("pathlib.Path.home", return_value=tmp_path):
        # Simular que no existe nada
        resultado = pe.migrar_estructura_json()
        assert resultado["ok"]
        assert (tmp_path / ".starseed" / "produccion" / "estructura.json").exists()


def test_migrar_estructura_json_usa_existente(tmp_path):
    with patch("pathlib.Path.home", return_value=tmp_path):
        # Crear archivo existente en la nueva ruta
        nueva = tmp_path / ".starseed" / "produccion" / "estructura.json"
        nueva.parent.mkdir(parents=True)
        nueva.write_text(json.dumps({"version": 1, "custom": "data"}), encoding="utf-8")

        resultado = pe.migrar_estructura_json()
        assert resultado["ok"]
        # Debe usar el existente, no sobrescribir
        datos = json.loads(nueva.read_text(encoding="utf-8"))
        assert datos.get("custom") == "data"


def test_mover_almacen_viejo_a_nuevo_sin_archivos():
    with patch("pathlib.Path.home", return_value=Path("/home/test")):
        resultado = pe.mover_almacen_viejo_a_nuevo("999")
        assert resultado["ok"]
        assert "No hay archivos" in resultado["mensaje"]


def test_main_migrar(capsys, tmp_path):
    with patch("pathlib.Path.home", return_value=tmp_path):
        pe.main(["migrar"])
    out = capsys.readouterr().out
    assert "ok" in out.lower()
    # Verificar que se creó el archivo
    assert (tmp_path / ".starseed" / "produccion" / "estructura.json").exists()


def test_main_estructura(capsys):
    pe.main(["estructura"])
    out = capsys.readouterr().out
    data = json.loads(out)
    assert data["version"] == 1
    assert "categorias" in data


def test_main_etapas(capsys):
    pe.main(["etapas", "3"])
    out = capsys.readouterr().out
    data = json.loads(out)
    assert len(data) == 10
    assert data[0]["numero"] == "00"


def test_main_categoria(capsys):
    pe.main(["categoria", "10"])
    out = capsys.readouterr().out
    data = json.loads(out)
    assert data["categoria"] == "5"
    assert "Alcance" in data["nombre"]


def test_main_ruta(capsys):
    with patch("pathlib.Path.home", return_value=Path("/home/test")):
        pe.main(["ruta", "3"])
    out = capsys.readouterr().out
    data = json.loads(out)
    assert "capas_privadas" in data["ruta"]


def test_main_nombre(capsys):
    pe.main(["nombre", "1"])
    out = capsys.readouterr().out
    data = json.loads(out)
    assert data["nombre"].startswith("#1")


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])