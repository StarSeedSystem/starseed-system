# -*- coding: utf-8 -*-
"""MNT1128A: limpieza segura de fugas de temporales, con una carpeta de ensayo."""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import temporales_propios as TP  # noqa: E402

AHORA = 1_800_000_000.0
VIEJO = AHORA - 7 * 3600
RECIENTE = AHORA - 3600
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


def _limpiar(base, en_uso=lambda _p: False):
    return TP.limpiar_fugas(str(base), ahora=AHORA, en_uso=en_uso)


def test_borra_go_build_y_id_de_build_viejos(tmp_path):
    _carpeta(tmp_path, "go-build123", VIEJO)
    _carpeta(tmp_path, ID21, VIEJO, hijos=("web/abc123.js",))
    r = _limpiar(tmp_path)
    assert r["borradas"] == 2 and r["bytes"] == 2000
    assert os.listdir(tmp_path) == []


def test_respeta_lo_reciente_aunque_el_archivo_nuevo_este_dentro(tmp_path):
    _carpeta(tmp_path, "go-build9", RECIENTE)
    d = _carpeta(tmp_path, "go-build7", VIEJO, hijos=("a.o", "b.o"))
    os.utime(d / "b.o", (RECIENTE, RECIENTE))
    r = _limpiar(tmp_path)
    assert r["borradas"] == 0 and r["omitidas_recientes"] == 2


def test_respeta_lo_que_no_es_del_patron(tmp_path):
    _carpeta(tmp_path, "otra-cosa", VIEJO)
    _carpeta(tmp_path, "go-build", VIEJO)
    _carpeta(tmp_path, ID21, VIEJO, hijos=("web/a.js", "datos/b.db"))
    (tmp_path / "go-build-archivo").write_text("no es carpeta")
    assert _limpiar(tmp_path)["borradas"] == 0
    assert len(os.listdir(tmp_path)) == 4


def test_respeta_lo_que_tiene_un_proceso_vivo(tmp_path):
    _carpeta(tmp_path, "go-build5", VIEJO)
    r = _limpiar(tmp_path, en_uso=lambda _p: True)
    assert r["borradas"] == 0 and r["omitidas_en_uso"] == 1


def test_no_sigue_enlaces(tmp_path):
    destino = _carpeta(tmp_path / "fuera", "datos", VIEJO)
    base = tmp_path / "temp"
    base.mkdir()
    os.symlink(destino, base / "go-build1")
    assert _limpiar(base)["borradas"] == 0 and destino.exists()


def test_carpeta_propia_se_borra_tambien_si_falla(tmp_path):
    visto = []
    try:
        with TP.carpeta_propia("ensayo-", base=str(tmp_path)) as env:
            visto.append(env["TMPDIR"])
            assert env["GOTMPDIR"] == env["TMPDIR"] and os.path.isdir(env["TMPDIR"])
            raise RuntimeError("falla la herramienta")
    except RuntimeError:
        pass
    assert visto and not os.path.exists(visto[0])
