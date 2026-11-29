# -*- coding: utf-8 -*-
"""MNT1128A: la limpieza segura de temporales de la guardia de disco, con una carpeta de ensayo."""
import importlib.util
import os
import time
from pathlib import Path

RUTA = Path(__file__).parent / "guardia_disco.py"
_spec = importlib.util.spec_from_file_location("guardia_disco_temp", RUTA)
GD = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(GD)

AHORA = 1_800_000_000.0
VIEJO = AHORA - 7 * 3600
RECIENTE = AHORA - 1 * 3600
ID21 = "a1B2c3D4e5F6g7H8i9J0k"


def _carpeta(base, nombre, mtime, hijos=("x.bin",)):
    d = base / nombre
    d.mkdir(parents=True)
    for h in hijos:
        p = d / h
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(b"0" * 1000)
        os.utime(p, (mtime, mtime))
    os.utime(d, (mtime, mtime))
    return d


def _limpiar(base, **kw):
    return GD.limpiar_temporales(str(base), ahora=AHORA, en_uso=kw.pop("en_uso", lambda _p: False), **kw)


def test_borra_go_build_y_id_de_build_viejos(tmp_path):
    # Subcarpeta de ensayo: el conftest deja el estado de la guardia en tmp_path/disco-hermetico, y la limpieza
    # escribe ahí cuánto liberó (SUP1129, al integrar MNT1128A).
    base = tmp_path / "temporal"
    _carpeta(base, "go-build123", VIEJO)
    _carpeta(base, ID21, VIEJO, hijos=("web/abc123.js",))
    r = _limpiar(base)
    assert r["borradas"] == 2 and r["bytes"] == 2000
    assert os.listdir(base) == []


def test_respeta_lo_reciente(tmp_path):
    _carpeta(tmp_path, "go-build9", RECIENTE)
    r = _limpiar(tmp_path)
    assert r["borradas"] == 0 and r["omitidas_recientes"] == 1
    assert (tmp_path / "go-build9").exists()


def test_un_archivo_reciente_dentro_protege_la_carpeta(tmp_path):
    d = _carpeta(tmp_path, "go-build7", VIEJO, hijos=("a.o", "b.o"))
    os.utime(d / "b.o", (RECIENTE, RECIENTE))
    assert _limpiar(tmp_path)["omitidas_recientes"] == 1
    assert d.exists()


def test_respeta_lo_que_no_es_del_patron(tmp_path):
    base = tmp_path / "temporal"  # el conftest puede dejar tmp_path/disco-hermetico al lado
    _carpeta(base, "otra-cosa", VIEJO)
    _carpeta(base, "go-build", VIEJO)  # sin sufijo: no es una fuga
    _carpeta(base, ID21, VIEJO, hijos=("web/a.js", "datos/b.db"))  # id con algo más que web
    _carpeta(base, "corta", VIEJO, hijos=("web/a.js",))
    (base / "go-build-archivo").write_text("no es carpeta")
    r = _limpiar(base)
    assert r["borradas"] == 0
    assert len(os.listdir(base)) == 5


def test_respeta_lo_que_tiene_un_proceso_vivo(tmp_path):
    _carpeta(tmp_path, "go-build5", VIEJO)
    r = _limpiar(tmp_path, en_uso=lambda _p: True)
    assert r["borradas"] == 0 and r["omitidas_en_uso"] == 1
    assert (tmp_path / "go-build5").exists()


def test_no_sigue_enlaces(tmp_path):
    destino = _carpeta(tmp_path / "fuera", "datos", VIEJO)
    base = tmp_path / "temp"
    base.mkdir()
    os.symlink(destino, base / "go-build1")
    assert _limpiar(base)["borradas"] == 0
    assert destino.exists()


def test_deja_escrito_cuanto_libero(tmp_path, monkeypatch):
    monkeypatch.setenv("STARSEED_DISCO_ESTADO", str(tmp_path / "estado.json"))
    base = tmp_path / "temp"
    base.mkdir()
    _carpeta(base, "go-build2", VIEJO)
    _limpiar(base)
    d = GD._leer_json(str(tmp_path / "estado.json"))
    assert d["ultima_limpieza_temporales"]["borradas"] == 1
    assert d["ultima_limpieza_temporales"]["liberado_mb"] >= 0


def test_el_freno_limpia_antes_de_retener(tmp_path, monkeypatch):
    base = tmp_path / "temp"
    base.mkdir()
    _carpeta(base, "go-build3", time.time() - 7 * 3600)
    monkeypatch.setenv("STARSEED_DISCO_TEMP", str(base))
    monkeypatch.setattr(GD, "_abierto_por_proceso", lambda _p: False)
    estados = iter([1 * 1024 ** 3, 50 * 1024 ** 3])  # antes: 1 GB; después de limpiar: 50 GB
    import collections
    U = collections.namedtuple("u", "total used free")
    monkeypatch.setattr(GD.shutil, "disk_usage", lambda *_a: U(100 * 1024 ** 3, 0, next(estados)))
    f = GD.FrenoDisco("/")
    assert f.consultar(None, ahora=1000.0) == "libre"
    assert not (base / "go-build3").exists()
