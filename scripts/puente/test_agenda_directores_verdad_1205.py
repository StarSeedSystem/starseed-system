# -*- coding: utf-8 -*-
"""EFI1205B · ningún director dice «revisado» sin haber hecho nada.

Todo con dobles inyectados y carpetas temporales: no toca GitHub, Telegram, Drive,
Supabase, credenciales, la red ni las carpetas reales de Maggasukha.
"""
from __future__ import annotations

import os
import sys
import tempfile

import pytest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import agenda_directores as AD
import autocuracion_mando as AC

AHORA = 1_800_000_000.0

#: Los tipos que antes devolvían un texto fijo de «revisado» sin hacer nada.
TIPOS_SIN_TEXTO_FIJO = (
    "presidente", "produccion", "pruebas", "verificacion", "diseno", "protectores", "supervisores",
)


def _estado_limpio(ahora: float = AHORA) -> dict:
    return {
        "ahora": ahora,
        "colas": {"pendientes": 0, "en_curso": 0},
        "servicios": {"director": True, "gobernador": True, "mando": True, "nodo-metagenesis": True},
        "errores": [],
        "ultima_compilacion": 0,
        "ultimo_encargo": 0,
        "latidos": {"director": ahora, "gobernador": ahora},
        "historial_reparaciones": [],
    }


@pytest.fixture
def sched():
    """Agenda hermética: no lee la agenda real de la Mac."""
    with tempfile.TemporaryDirectory() as tmp:
        yield AD.DirectorSchedule(ruta_agenda=os.path.join(tmp, "agenda-inexistente.json"))


@pytest.mark.parametrize("tipo", TIPOS_SIN_TEXTO_FIJO)
def test_cada_director_se_dispara_la_primera_vez(sched, tipo):
    """Antes quedaban en «esperando primer disparo» y nunca arrancaban."""
    r = sched.schedule(tipo, _estado_limpio())
    assert r["ok"] is True
    assert r["disparar"] is True, (tipo, r)
    assert "primer disparo" in r["motivo"].lower()


@pytest.mark.parametrize("tipo", TIPOS_SIN_TEXTO_FIJO)
def test_cada_tipo_ejecuta_su_accion_inyectada(tipo):
    llamadas = []

    def lanzar(t, _est):
        llamadas.append(t)
        return True

    r = AC.accion_director(tipo, _estado_limpio(), real=False, lanzar_fn=lanzar)
    assert llamadas == [tipo]
    assert r["ok"] is True
    assert r["lanzado"] is True
    assert "revisad" not in str(r.get("hecho", "")).lower()


@pytest.mark.parametrize("tipo", TIPOS_SIN_TEXTO_FIJO)
def test_ninguno_finge_una_revision_sin_accion(tipo):
    """Sin lanzador y sin tocar el mundo: o no se lanza o se declara sin acción, jamás «revisado»."""
    r = AC.accion_director(tipo, _estado_limpio(), real=False)
    texto = str(r.get("hecho", "")).lower()
    assert "revisad" not in texto
    if r.get("sin_accion"):
        assert "sin acción propia todavía" in texto
    else:
        assert r.get("lanzado") is False
        assert "no lanzada" in texto or "sin lanzar" in texto or "no pude" in texto


def test_un_director_sin_comprobacion_lo_dice_y_no_lo_cuenta_como_hecho():
    r = AC.accion_director("tipo-que-no-existe", _estado_limpio(), real=False)
    assert r.get("sin_accion") is True
    assert "sin acción propia todavía" in r["hecho"]
    lineas = AC.linea_de_hecho("tipo-que-no-existe", "primer_disparo", r)
    assert lineas == ["agenda: tipo-que-no-existe: sin acción propia todavía"]
    assert all("disparado" not in linea for linea in lineas)


def test_la_accion_inyectada_lee_su_pulso():
    r = AC.accion_director("pruebas", _estado_limpio(), real=False,
                           lanzar_fn=lambda t, _est: True,
                           pulso_fn=lambda t: "pasada 42")
    assert r["lanzado"] is True
    assert "pasada 42" in r["hecho"]


def test_produccion_no_arranca_encima_de_trabajo_en_curso(sched):
    estado = _estado_limpio()
    estado["colas"] = {"pendientes": 5, "en_curso": 2}
    r = sched.schedule("produccion", estado)
    assert r.get("disparar") is False


def test_tras_el_primer_disparo_respeta_el_enfriamiento(sched):
    estado = _estado_limpio()
    sched.trigger("pruebas", estado, lambda t, _est: {"ok": True})
    r = sched.schedule("pruebas", estado)
    assert r.get("disparar") is False
    assert "enfriamiento" in r.get("motivo", "").lower()
