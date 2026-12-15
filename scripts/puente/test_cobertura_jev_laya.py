#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas unitarias para cobertura_jev_laya.py."""

import os
import sys
import pytest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import cobertura_jev_laya as cjl


def test_escanear_ignorar_no_py(tmp_path):
    """Archivos .md se ignoran."""
    f = tmp_path / "README.md"
    f.write_text("jev laya", encoding="utf-8")
    filas = cjl.escanear(str(tmp_path), patrones_sistema=("*.py",))
    assert len(filas) == 0


def test_escanear_con_tmp_path(tmp_path):
    # Crear tres archivos de ejemplo
    f1 = tmp_path / "director_jev_demo.py"
    f1.write_text("import jev_libreta\nprint('jev')", encoding="utf-8")

    f2 = tmp_path / "director_laya_demo.py"
    f2.write_text("import laya_a1\nprint('laya')", encoding="utf-8")

    f3 = tmp_path / "director_nada.py"
    f3.write_text("print('hola')", encoding="utf-8")

    # Archivo no python que debe ser ignorado (quedará fuera de patrones_sistema)
    f4 = tmp_path / "README.md"
    f4.write_text("jev laya", encoding="utf-8")

    filas = cjl.escanear(str(tmp_path), patrones_sistema=("director_*.py",))

    # Debe encontrar 3 archivos .py
    nombres = {row["sistema"] for row in filas}
    assert nombres == {"director_jev_demo.py", "director_laya_demo.py", "director_nada.py"}

    mapa = {row["sistema"]: row for row in filas}
    assert mapa["director_jev_demo.py"]["usa_jev"] is True
    assert mapa["director_jev_demo.py"]["usa_laya"] is False

    assert mapa["director_laya_demo.py"]["usa_jev"] is False
    assert mapa["director_laya_demo.py"]["usa_laya"] is True

    assert mapa["director_nada.py"]["usa_jev"] is False
    assert mapa["director_nada.py"]["usa_laya"] is False


def test_resumen_sin_ninguno(tmp_path):
    """resumen lista el tercero como 'sin ninguno'."""
    f1 = tmp_path / "director_jev_demo.py"
    f1.write_text("import jev_libreta\nprint('jev')", encoding="utf-8")

    f2 = tmp_path / "director_laya_demo.py"
    f2.write_text("import laya_a1\nprint('laya')", encoding="utf-8")

    f3 = tmp_path / "director_nada.py"
    f3.write_text("print('hola')", encoding="utf-8")

    filas = cjl.escanear(str(tmp_path), patrones_sistema=("director_*.py",))
    res = cjl.resumen(filas)
    assert res["total"] == 3
    assert res["con_jev"] == 1
    assert res["con_laya"] == 1
    assert "director_nada.py" in res["sin_ninguno"]


def test_markdown_sin_laya(tmp_path):
    """el Markdown contiene la línea 'Sin Laya:' con los nombres correctos."""
    f1 = tmp_path / "director_jev_demo.py"
    f1.write_text("import jev_libreta\nprint('jev')", encoding="utf-8")

    f2 = tmp_path / "director_laya_demo.py"
    f2.write_text("import laya_a1\nprint('laya')", encoding="utf-8")

    f3 = tmp_path / "director_nada.py"
    f3.write_text("print('hola')", encoding="utf-8")

    filas = cjl.escanear(str(tmp_path), patrones_sistema=("director_*.py",))
    md = cjl.a_markdown(filas)
    assert "Sin Laya:" in md
    assert "director_jev_demo.py" in md
    assert "director_laya_demo.py" not in md.split("Sin Laya:")[1].split("\n")[0]
