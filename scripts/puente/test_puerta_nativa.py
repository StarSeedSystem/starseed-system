import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).parent))
import puerta_nativa as pn  # noqa: E402

RS = "native/src-tauri/src/lib.rs"
JSON = "native/src-tauri/tauri.conf.json"


def falso(rc=0, out="", err="", llamadas=None):
    def ejecutar(orden, **kw):
        if llamadas is not None:
            llamadas.append((orden, kw))
        return SimpleNamespace(returncode=rc, stdout=out, stderr=err)
    return ejecutar


def test_no_toca_nativo_sin_ordenes():
    assert pn.toca_nativo(["src/a.ts"]) is False
    assert pn.ordenes(["src/a.ts"], hay_rustfmt=True) == []


def test_rs_incluye_rustfmt():
    o = pn.ordenes([RS], hay_rustfmt=True)
    assert o[0] == ["npx", "vitest", "run", "src/lib/nativa/__tests__"]
    assert o[1][0] == "rustfmt" and "--emit" in o[1]


def test_solo_json_solo_vitest():
    assert pn.ordenes([JSON], hay_rustfmt=True) == [["npx", "vitest", "run", pn.PRUEBAS_NATIVAS]]


def test_rustfmt_ausente_no_se_pide():
    assert all(o[0] != "rustfmt" for o in pn.ordenes([RS], hay_rustfmt=False))


def test_todo_verde():
    r = pn.comprobar([RS], "/x", falso(), hay_rustfmt=True)
    assert r == {"ok": True, "fallos": []}


def test_fallo_vitest_salida_corta():
    r = pn.comprobar([JSON], "/x", falso(rc=1, out="x" * 5000), hay_rustfmt=False)
    assert r["ok"] is False
    assert r["fallos"][0]["orden"][1] == "vitest"
    assert len(r["fallos"][0]["salida_corta"]) <= pn.TOPE_SALIDA


def test_rustfmt_deja_lineas_error():
    r = pn.comprobar([RS], "/x", falso(rc=1, err="ruido\nerror: unexpected closing delimiter\nmás"), hay_rustfmt=True)
    assert "unexpected closing delimiter" in r["fallos"][0]["salida_corta"]
    assert "ruido" not in r["fallos"][0]["salida_corta"]


def test_tope_de_tiempo_y_cwd():
    llamadas = []
    pn.comprobar([RS], "/raiz", falso(llamadas=llamadas), hay_rustfmt=True)
    assert all(kw["timeout"] == 240 and kw["cwd"] == "/raiz" for _, kw in llamadas)

    def lento(orden, **kw):
        raise subprocess.TimeoutExpired(orden, 240)
    r = pn.comprobar([JSON], "/x", lento, hay_rustfmt=False)
    assert r["ok"] is False and "240" in r["fallos"][0]["salida_corta"]


def test_ejecutable_ausente_es_fallo():
    def nada(orden, **kw):
        raise FileNotFoundError("npx")
    assert pn.comprobar([JSON], "/x", nada, hay_rustfmt=False)["ok"] is False
