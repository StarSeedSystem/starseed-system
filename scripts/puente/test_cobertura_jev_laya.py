#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del informe de cobertura de Jev y Laya."""
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

from cobertura_jev_laya import a_markdown, escanear, main, resumen  # noqa: E402


def _crear_ejemplos(tmp_path):
    ejemplos = {
        "director_con_jev.py": "from jev_libreta import leer\n",
        "director-con-laya.py": "from laya_a1 import unidad_systemd\n",
        "agenda_sin.py": "print('sin nada')\n",
    }
    for nombre, texto in ejemplos.items():
        (tmp_path / nombre).write_text(texto, encoding="utf-8")
    (tmp_path / "director_ignorado.txt").write_text(
        "import jev_libreta\n", encoding="utf-8"
    )
    return ejemplos


def test_escanear_detecta_jev_laya_e_ignora_otros_archivos(tmp_path):
    _crear_ejemplos(tmp_path)

    filas = escanear(tmp_path)

    assert [fila["sistema"] for fila in filas] == [
        "agenda_sin.py",
        "director-con-laya.py",
        "director_con_jev.py",
    ]
    por_sistema = {fila["sistema"]: fila for fila in filas}
    assert por_sistema["director_con_jev.py"]["usa_jev"] is True
    assert por_sistema["director_con_jev.py"]["usa_laya"] is False
    assert por_sistema["director-con-laya.py"]["usa_jev"] is False
    assert por_sistema["director-con-laya.py"]["usa_laya"] is True
    assert por_sistema["agenda_sin.py"]["usa_jev"] is False
    assert por_sistema["agenda_sin.py"]["usa_laya"] is False
    assert por_sistema["director_con_jev.py"]["lineas"] == 1


def test_resumen_cuenta_y_lista_los_sin_ninguno(tmp_path):
    _crear_ejemplos(tmp_path)

    resultado = resumen(escanear(tmp_path))

    assert resultado["usan_jev"] == 1
    assert resultado["usan_laya"] == 1
    assert resultado["sin_ninguno"] == ["agenda_sin.py"]


def test_markdown_tiene_tabla_ordenada_y_lista_sin_laya(tmp_path):
    _crear_ejemplos(tmp_path)

    markdown = a_markdown(escanear(tmp_path))

    assert "| Sistema | Jev | Laya |" in markdown
    assert markdown.index("agenda_sin.py") < markdown.index("director-con-laya.py")
    linea_sin_laya = next(linea for linea in markdown.splitlines() if linea.startswith("Sin Laya:"))
    assert "agenda_sin.py" in linea_sin_laya
    assert "director_con_jev.py" in linea_sin_laya
    assert "director-con-laya.py" not in linea_sin_laya


def test_main_acepta_json(tmp_path, capsys):
    _crear_ejemplos(tmp_path)

    resultado = main(["--raiz", str(tmp_path), "--json"])

    salida = capsys.readouterr().out
    assert resultado == 0
    assert '"sistemas"' in salida
    assert '"agenda_sin.py"' in salida
