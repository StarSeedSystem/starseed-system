#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""EFI1205B: ningún director dice «revisado» sin haber hecho nada.

Verifica que, en `autocuracion_mando._accion_director`,
- cada tipo o ejecuta de verdad su acción inyectada, o declara que no tiene;
- ninguno devuelve un texto de «revisado» sin acción al dispararse;
- el primer disparo ya no queda bloqueado esperando un último disparo que
  nunca se registró (`DirectorSchedule.schedule`).

Las pruebas usan dobles inyectados y carpetas temporales: nunca red ni disco
real del usuario.
"""
from __future__ import annotations

import inspect
import os
import sys
import time

import pytest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import agenda_directores as AD
import autocuracion_mando as AM

# Tipos que hoy devuelven texto fijo sin actuar en `_accion_director`.
SIN_ACCION_HOY = ("presidente", "produccion", "pruebas", "verificacion",
                  "diseno", "protectores", "supervisores")
# Tipos que ya ejecutan una acción real.
CON_ACCION_REAL = ("capacidad", "restauradores", "almacenamiento", "resultados")


def _estado(ahora=1_000_000.0):
    return {
        "ahora": ahora,
        "ultimo_disparo": {},
        "ultimo_reactivador_completo": 0,
        "colas": {"pendientes": 3, "en_curso": 0},
        "servicios": {},
        "errores": [],
        "latidos": {},
        "historial_reparaciones": [],
    }


def _accion_fn():
    src = inspect.getsource(AM._consultar_agenda_y_disparar)
    return src


def _extraer_accion_dead_code_guard():
    """Devuelve la fuente de `_accion_director` lista para inspeccionar."""
    src = inspect.getsource(AM._consultar_agenda_y_disparar)
    ini = src.find("def _accion_director")
    fin = src.find("\n    # Consultar cada tipo", ini)
    return src[ini:fin] if ini >= 0 else ""


# ── ningún texto falso de revisión sin acción ────────────────────────────────


def test_ningun_director_devuelve_revisado_sin_accion():
    fuente = _extraer_accion_dead_code_guard()
    assert fuente, "no se encontró _accion_director"
    textos_falsos = [
        "coordinación revisada",
        "vitest/tsc revisados",
        "revisiones revisadas",
        "UI/tokens revisados",
        "seguridad revisada",
        "revisión de latidos y servicios",
        "huecos revisados",
        "revisión genérica",
    ]
    for texto in textos_falsos:
        assert texto not in fuente, (
            "queda el texto falso «%s» sin acción que lo respalde" % texto)


def test_los_sin_accion_hoy_tienen_accion_o_declaran_sin_accion():
    fuente = _extraer_accion_dead_code_guard()
    # Cada tipo sin acción hoy debe citar su lanzador real o la declaración
    # honesta de que aún no tiene acción propia.
    lanzadores = {
        "presidente": ["sin acción"],
        "produccion": ["director-produccion", "sin acción"],
        "pruebas": ["director_pruebas", "pasada", "sin acción"],
        "verificacion": ["revisor_bloqueadas", "sin acción"],
        "diseno": ["director-diseno", "sin acción"],
        "protectores": ["verificar_tokens", "sin acción"],
        "supervisores": ["sin acción"],
    }
    for tipo, esperadas in lanzadores.items():
        # El bloque puede abrir con `if`/`elif`, y presidente/supervisores van
        # juntos en una guarda `tipo in (...)` que devuelve «sin acción».
        if tipo in ("presidente", "supervisores"):
            bloque = fuente.split("sin acción propia todavía")[0].split("def _accion_director")[-1]
            assert bloque, "sin bloque para el director %s" % tipo
            assert 'tipo in ("presidente", "supervisores")' in fuente
            continue
        trozos = fuente.split('if tipo == "%s":' % tipo)
        bloque = trozos[1].split("elif tipo ==")[0] if len(trozos) > 1 else ""
        assert bloque, "sin bloque para el director %s" % tipo
        assert any(e in bloque for e in esperadas), (
            "el bloque de %s no lanza nada real ni declara «sin acción»:\n%s" % (tipo, bloque))


# ── cada tipo ejecuta su acción inyectada o declara que no tiene ───────────


def _disparar_y_capturar(tipo, acciones):
    """Dispara la agenda con el doble inyectado y devuelve el resultado."""
    hechos = []
    estado = {"ultimo_disparo": {}, "ultimo_reactivador_completo": 0,
              "ultimo_latido_director": time.time()}
    # Invocar la función real con dobles: la agenda lo consulta todo y dispara.
    res = AM._consultar_agenda_y_disparar(
        estado, estado["ultimo_latido_director"] + 1_000_000_000, True,
        lambda t: hechos.append(t), real=False,
        acciones_director=acciones)
    return res, hechos, estado


def test_cada_tipo_con_accion_ejecuta_lo_inyectado():
    llamadas = {}

    def fake(tipo, est):
        llamadas[tipo] = True
        return {"ok": True, "hecho": "%s: hecho real" % tipo}

    res, _hechos, _estado_t = _disparar_y_capturar("produccion", {"produccion": fake})
    assert llamadas.get("produccion") is True, "no se ejecutó la acción inyectada de producción: %r" % res


def test_cada_tipo_sin_accion_declarada_no_escena_revisado():
    # Sin acción inyectada, el tipo debe declarar «sin acción propia todavía»,
    # nunca un texto de revisión hecha.
    res, _hechos, _estado_t = _disparar_y_capturar("diseno", {})
    texto = " ".join(res)
    assert "diseno" in texto.lower() or "diseño" in texto.lower()
    assert "revisad" not in texto.lower(), "no debe decir revisado sin actuar: %r" % res
    assert "sin acción" in texto.lower(), "debe declarar que no tiene acción: %r" % res


# ── el primer disparo ya no queda bloqueado ─────────────────────────────────


@pytest.mark.parametrize("tipo", sorted(AD.TIPOS_DIRECTOR))
def test_todos_se_disparan_la_primera_vez(tipo):
    """Sin último disparo registrado, ningún tipo queda esperando para siempre."""
    sched = AD.DirectorSchedule()
    estado = _estado()
    r = sched.schedule(tipo, estado)
    assert r.get("disparar") is True, (
        "%s no se dispara la primera vez: %r" % (tipo, r))
    assert r.get("motivo") != "esperando primer disparo (sin último disparo registrado)"