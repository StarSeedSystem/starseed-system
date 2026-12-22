#!/usr/bin/env python3
"""ALM1222: avisar antes del límite, proponer a dónde trasladar cada cosa y limpiar los temporales de verdad."""
from __future__ import annotations

import os
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

import agenda_directores as AD
import autocuracion_mando as A
import limpieza_caches as L
import revisor_almacenamiento as R

AHORA = 1_800_000_000.0
GB = 1024 ** 3
USB = {"clase": "usb", "nombre": "USB X", "ruta": "/Volumes/X", "libre_gb": 19.0}
BOX = {"clase": "maggabox", "nombre": "Maggabox", "ruta": "", "libre_gb": 206.0}


@pytest.mark.parametrize("libre,nivel", [(30, "bien"), (15, "bien"), (14.9, "cerca"), (9.9, "bajo"), (6.4, "parado"),
                                         (None, "bien")])
def test_niveles(libre, nivel):
    assert R.nivel_disco(libre) == nivel


def test_avisa_antes_de_parar_y_al_empeorar_sin_repetirse():
    assert R.toca_avisar_nivel("cerca", "bien", AHORA, 0)
    assert not R.toca_avisar_nivel("bien", "parado", AHORA, 0)
    assert not R.toca_avisar_nivel("cerca", "cerca", AHORA, AHORA - 3600)
    assert R.toca_avisar_nivel("bajo", "cerca", AHORA, AHORA - 3600)
    assert not R.toca_avisar_nivel("bajo", "cerca", AHORA, AHORA - 600)
    assert not R.toca_avisar_nivel("bajo", "parado", AHORA, AHORA - 3600)
    assert R.toca_avisar_nivel("parado", "parado", AHORA, AHORA - 3 * 3600)


def test_la_agenda_despierta_al_director_antes_de_los_diez_gb():
    assert "disco_cerca_del_limite" in AD.TIPOS_DIRECTOR["almacenamiento"]["disparadores"]


def test_destino_segun_tipo_y_sitio():
    assert R.elegir_destino("copia", 1, [USB, BOX])["clase"] == "maggabox"
    assert R.elegir_destino("medios", 1, [USB, BOX])["clase"] == "usb"
    assert R.elegir_destino("medios", 15, [USB, BOX])["clase"] == "maggabox"  # no deja 5 GB en la USB
    assert R.elegir_destino("copia", 1, [USB])["clase"] == "usb"
    assert R.elegir_destino("copia", 1, []) is None


def test_propone_lo_viejo_conserva_lo_nuevo_y_no_toca_lo_reciente():
    base = "/H/Documents/starseed-os-main/starseed_memory_root/archivo/ramas-nube-%s.bundle"
    fechas = {base % "a": AHORA - 9 * 86400, base % "b": AHORA - 5 * 86400, base % "c": AHORA - 3 * 86400,
              "/H/Documents/hand-tracking-cursor": AHORA - 86400,
              "/H/Documents/StarSeed-Nexus": AHORA - 90 * 86400}

    def globo(p):
        import fnmatch
        return [r for r in fechas if fnmatch.fnmatch(r, p)]

    res = R.proponer_traslados("/H", AHORA, [USB, BOX], globo, lambda r: GB // 2, fechas.__getitem__, lambda r: False)
    assert {r["ruta"] for r in res} == {base % "a", base % "b", "/H/Documents/StarSeed-Nexus"}
    assert all(r["accion"] == "trasladar:maggabox" for r in res)
    assert USB["libre_gb"] == 19.0 and BOX["libre_gb"] == 206.0


def test_catalogo_es_cerrado():
    assert R.en_catalogo("/H/Documents/StarSeed-Nexus", "/H")
    for mala in ("/H/Documents/starseed-os-main", "/H/.ssh", "/H/Documents/StarSeed-Nexus/../x",
                 "/H/Downloads/a/b.zip", "/H/.hermes/state.db", "/H/Documents/IA 1.58 bit"):
        assert not R.en_catalogo(mala, "/H")


def test_el_aviso_dice_cuanto_queda_a_donde_y_que_se_queda():
    traslado = {"gb": 0.5, "ruta": "/H/x.bundle", "destino": "Maggabox", "porque": "copia vieja"}
    t = R.texto_aviso("cerca", 12.0, 5.5, [], [traslado], [USB, BOX])
    assert "12.0 GB libres" in t and "unas 24 horas" in t and "x.bundle → Maggabox" in t
    assert "USB X 19 GB" in t and "Se quedan en la Mac" in t and "sin la aprobación" in t


def test_nombre_claro():
    assert R.nombre_claro("/H/.codex/sessions/2026/09") == ".codex/sessions/2026/09"
    assert R.nombre_claro("/H/Documents/StarSeed-Nexus") == "StarSeed-Nexus"


def test_proponer_por_nivel_avisa_una_vez():
    guardado, avisos = {}, []

    def correr(ahora, libre):
        return R.proponer(ahora, "/H", "/H/r", "/H/m", lambda r: False, lambda r: 0, lambda r: 0, lambda r: [],
                          guardado.get, guardado.__setitem__, avisos.append,
                          disco={"libre_gb": libre, "crecimiento_gb": 1.0},
                          traslados_fn=lambda q: [USB] if q == "destinos" else [])

    assert correr(AHORA, 20)["avisado"] is False
    assert correr(AHORA + 60, 14)["avisado"] is True
    assert correr(AHORA + 7200, 14)["avisado"] is False
    assert correr(AHORA + 7300, 9)["avisado"] is True
    assert len(avisos) == 2


def test_un_empeoramiento_callado_por_el_plazo_se_avisa_despues():
    guardado, avisos = {}, []

    def correr(ahora, libre):
        return R.proponer(ahora, "/H", "/H/r", "/H/m", lambda r: False, lambda r: 0, lambda r: 0, lambda r: [],
                          guardado.get, guardado.__setitem__, avisos.append,
                          disco={"libre_gb": libre, "crecimiento_gb": 0}, traslados_fn=lambda q: [])

    assert correr(AHORA, 14)["avisado"]
    assert not correr(AHORA + 600, 6)["avisado"]
    assert correr(AHORA + 3700, 6)["avisado"]


def test_mover_a_usb_comprueba_y_solo_entonces_quita(tmp_path, monkeypatch):
    casa, usb = tmp_path / "casa", tmp_path / "usb"
    (casa / "Documents/p/sub").mkdir(parents=True)
    usb.mkdir()
    (casa / "Documents/p/sub/a.txt").write_text("hola")
    os.symlink("sub/a.txt", casa / "Documents/p/enlace")
    origen = str(casa / "Documents/p")
    assert R.mover_a_usb(origen, str(usb), str(casa))["verificado"] is False  # no es un volumen montado
    assert os.path.isdir(origen)
    monkeypatch.setattr(R.os.path, "ismount", lambda r: True)
    original = R._huellas
    monkeypatch.setattr(R, "_huellas", lambda r: {"": r})  # copia que no coincide
    assert R.mover_a_usb(origen, str(usb), str(casa))["verificado"] is False
    assert os.path.isdir(origen)
    monkeypatch.setattr(R, "_huellas", original)
    assert R.mover_a_usb(origen, str(usb), str(casa))["verificado"] is False  # ya existe: no pisa
    R.shutil.rmtree(usb / "desde-mac")
    assert R.mover_a_usb(origen, str(usb), str(casa))["verificado"] is True
    assert not os.path.exists(origen)
    assert (usb / "desde-mac/Documents/p/sub/a.txt").read_text() == "hola"


def test_mover_a_maggabox_comprueba_huellas_y_deja_los_secretos(tmp_path, monkeypatch):
    casa, nodo = tmp_path / "casa", tmp_path / "nodo con espacio"
    p = casa / "Documents/p ñ"
    (p / ".git/refs/tags").mkdir(parents=True)
    (p / "a.txt").write_text("hola")
    (p / ".env.local").write_text("prueba")
    os.symlink("a.txt", p / "enlace")
    mover = lambda: R.mover_a_maggabox(str(p), str(casa), ["bash", "-c"], str(nodo))
    copia = nodo / "pesados/desde-mac/Documents/p ñ"
    monkeypatch.setattr(R.json, "loads", lambda t: {"a.txt": "otra"})
    assert mover()["verificado"] is False and (p / "a.txt").exists()  # huella distinta: no quita nada
    monkeypatch.undo()
    assert mover()["verificado"] is False and (p / "a.txt").exists()  # ya existe: no pisa
    R.shutil.rmtree(copia)
    res = mover()
    assert res["verificado"] is True and "1 con pinta de clave" in res["estado"]
    assert (copia / "a.txt").read_text() == "hola" and os.readlink(copia / "enlace") == "a.txt"
    assert (copia / ".git/refs/tags").is_dir() and not (copia / ".env.local").exists()
    assert [str(x.relative_to(p)) for x in p.rglob("*")] == [".env.local"]
    assert R.mover_a_maggabox("/otra/cosa", str(casa), ["bash", "-c"], str(nodo))["verificado"] is False


def test_un_traslado_nunca_acaba_en_borrado():
    ficha = {"id": "a", "ruta": "/H/Documents/StarSeed-Nexus", "accion": "trasladar:otra", "regenerable": True,
             "otra_copia": "x"}
    datos = {R.RUTA_PROPUESTA: {"candidatos": [ficha]}, R.RUTA_APROBADAS: [{"id": "a", "aprobado_por": "alex"}]}
    borrados = []
    res = R.aplicar("a", AHORA, "/H", "/H/r", "/H/m", datos.get, lambda *a: None, borrados.append, lambda r: {})
    assert res["aplicado"] is False and borrados == []


def test_bibliotecas_de_opencode_solo_las_viejas_y_con_ese_nombre():
    T = "/private/var/folders/n7/abc/T/"
    vieja, nueva, otra = T + ".b9ffb3bfeffe5bc2-00000000.dylib", T + ".a9ffb3bfeffe5bc2-00000000.dylib", T + "otra.dylib"
    fechas = {vieja: AHORA - 7 * 3600, nueva: AHORA - 3600, otra: 0}
    res = L.bibliotecas_de_opencode(list(fechas), fechas.__getitem__, AHORA, lambda r: 4.6)
    assert [a["ruta"] for a in res] == [vieja]
    assert A.ruta_en_lista_blanca(vieja) and not A.ruta_en_lista_blanca(otra)
    assert A.ruta_en_lista_blanca("/private/tmp/tmpwg8xwcpr") and A.ruta_en_lista_blanca(T + "tmpwg8xwcpr")
    for mala in ("/private/tmp/npm-x", "/private/tmp/tmpwg8xwcpr/dentro", "/Users/a/tmpwg8xwcpr", T + "x/tmpwg8xwcpr"):
        assert not A.ruta_en_lista_blanca(mala)


def test_plan_encuentra_los_temporales_con_ruta_absoluta(tmp_path, monkeypatch):
    raiz = Path(os.path.realpath(tmp_path))
    vieja, con_datos = raiz / "tmpabcdefgh", raiz / "tmpijklmnop"
    vieja.mkdir()
    con_datos.mkdir()
    (con_datos / "importante.txt").write_text("datos")
    dylib = raiz / ".b9ffb3bfeffe5bc2-00000000.dylib"
    dylib.write_bytes(b"x")
    for r in (vieja, con_datos, dylib):
        os.utime(r, (time.time() - 90000,) * 2)
    monkeypatch.setattr(L, "carpetas_temporales", lambda *a: [str(raiz)])
    plan = L.plan(50.0, lambda p: [], lambda r: 1.0, lambda t: False, lambda e: None)
    assert {a["ruta"] for a in plan} == {str(vieja), str(dylib)}
