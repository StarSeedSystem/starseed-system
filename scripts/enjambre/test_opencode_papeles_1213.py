# -*- coding: utf-8 -*-
"""Pruebas sin red de entorno_papel y --generar-papeles (LIB1213E4).

HOME se apunta a tmp_path, de modo que ~/.starseed/opencode-papeles/ nunca es la
carpeta personal real y no se toca la configuracion global de opencode.
"""

import importlib.util
import json
import os
import sys
from pathlib import Path

_ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
_spec = importlib.util.spec_from_file_location("starseed_enjambre_1213", _ruta)
E = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(E)

entorno_papel = E.entorno_papel

_ruta_mcp = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "puente", "mcp_por_rol.py")
_spec_mcp = importlib.util.spec_from_file_location("mcp_por_rol_1213", _ruta_mcp)
M = importlib.util.module_from_spec(_spec_mcp)
_spec_mcp.loader.exec_module(M)

PAPELES = M.PAPELES
cargar_papeles = M.cargar_papeles
generar_papeles = M.generar_papeles
main = M.main
validar = M.validar


def test_entorno_papel_sin_archivo_no_pone_opencode_config_y_no_toca_original(monkeypatch, tmp_path):
    monkeypatch.setenv("HOME", str(tmp_path))
    original = {"PATH": "/usr/bin", "OTRA": "x"}
    copia = entorno_papel(original, "escritor")
    assert copia is not original
    assert copia == original
    assert "OPENCODE_CONFIG" not in copia
    assert original == {"PATH": "/usr/bin", "OTRA": "x"}


def test_entorno_papel_con_archivo_pone_opencode_config(monkeypatch, tmp_path):
    monkeypatch.setenv("HOME", str(tmp_path))
    papeles = tmp_path / ".starseed" / "opencode-papeles"
    papeles.mkdir(parents=True)
    (papeles / "escritor.json").write_text("{}", encoding="utf-8")
    original = {"PATH": "/usr/bin"}
    copia = entorno_papel(original, "escritor")
    assert copia["OPENCODE_CONFIG"] == str(papeles / "escritor.json")
    assert "OPENCODE_CONFIG" not in original


def test_entorno_papel_solo_para_papel_con_archivo(monkeypatch, tmp_path):
    monkeypatch.setenv("HOME", str(tmp_path))
    papeles = tmp_path / ".starseed" / "opencode-papeles"
    papeles.mkdir(parents=True)
    (papeles / "revisor.json").write_text("{}", encoding="utf-8")
    assert "OPENCODE_CONFIG" not in entorno_papel({}, "escritor")
    assert entorno_papel({}, "revisor")["OPENCODE_CONFIG"].endswith("revisor.json")


def test_generar_papeles_seco_no_escribe(monkeypatch, tmp_path):
    monkeypatch.setenv("HOME", str(tmp_path))
    cfg = cargar_papeles()
    assert validar(cfg) == []
    carpeta = tmp_path / "papeles"
    resultados = generar_papeles(cfg, carpeta, aplicar=False)
    assert [r[0] for r in resultados] == list(PAPELES)
    assert all(not r[2] for r in resultados)
    assert not carpeta.exists()


def test_generar_papeles_aplicar_escribe_un_archivo_por_papel(monkeypatch, tmp_path):
    monkeypatch.setenv("HOME", str(tmp_path))
    cfg = cargar_papeles()
    assert validar(cfg) == []
    carpeta = tmp_path / "opencode-papeles"
    resultados = generar_papeles(cfg, carpeta, aplicar=True)
    assert all(r[2] for r in resultados)
    assert sorted(Path(r[1]).name for r in resultados) == sorted(p + ".json" for p in PAPELES)
    for papel in PAPELES:
        datos = json.loads((carpeta / (papel + ".json")).read_text(encoding="utf-8"))
        assert datos["$schema"] == "https://opencode.ai/config.json"
        mcp = datos["mcp"]
        for nombre, conf in mcp.items():
            assert conf["type"] in ("remote", "local"), (papel, nombre)
            if conf["type"] == "local":
                assert isinstance(conf["command"], list), (papel, nombre)
                assert "args" not in conf, (papel, nombre)
        for prohibido in ("supabase", "stripe/ai", "claude-context", "code-graph-rag"):
            assert prohibido not in mcp, f"{papel} trae MCP prohibido {prohibido}"


def test_main_generar_papeles_cli_escribe_y_no_toca_global(monkeypatch, tmp_path):
    monkeypatch.setenv("HOME", str(tmp_path))
    cfg = cargar_papeles()
    assert validar(cfg) == []
    carpeta = tmp_path / "papeles"
    test_args = ["mcp_por_rol.py", "--generar-papeles", "--carpeta", str(carpeta), "--aplicar"]
    monkeypatch.setattr(sys, "argv", test_args)
    assert main() == 0
    assert sorted(p.name for p in carpeta.iterdir()) == sorted(p + ".json" for p in PAPELES)
