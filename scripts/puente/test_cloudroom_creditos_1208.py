# -*- coding: utf-8 -*-
"""Pruebas de créditos reales de Cloudroom (CLR1208A): usage, días e hilos.

Sin red: todo son datos medidos hoy (2026-12-08) pasados al módulo puro.
"""
from datetime import datetime, timezone

import cloudroom_creditos_1208 as CC

AHORA = datetime(2026, 12, 9, tzinfo=timezone.utc)

USAGE_REAL = {
    "plan": "free",
    "credits": 151,
    "credits_limit": 1000,
    "resets_at": "2026-12-24T00:00:00.000Z",
    "extra_credits": 0,
    "extra_credits_total": 0,
}

USAGE_DIAS = {
    **USAGE_REAL,
    "history": {
        "days": [{"day": "2026-12-08", "credits": 0}],
        "last7": 0,
        "before7": 152,
        "categories": [],
        "idleBurn": 0,
    },
}

REGISTRO = [
    {
        "hilo": "h1",
        "tarea": "CLR1208A",
        "ola": "cloudroom-1208",
        "harness": "codex",
        "modelo": "gpt-4",
        "resultado": "traida",
    }
]


def test_forma_real_da_saldo_y_ventana():
    hilos = {
        "plan": "free",
        "credits": 151,
        "credits_limit": 1000,
        "history": {"since": "2026-12-01T00:00:00.000Z", "credits": 0, "threads": 0, "top": []},
    }
    r = CC.leer_creditos(USAGE_DIAS, hilos, [], AHORA)
    assert r["ok"] is True
    assert r["error"] is None
    assert r["plan"] == "free"
    assert r["usado"] == 151
    assert r["limite"] == 1000
    assert r["restante"] == 849
    assert r["pct"] == 15.1
    assert r["reinicia"] == "2026-12-24T00:00:00.000Z"
    assert r["extra"] == 0
    assert r["ultimos7"] == 0
    assert r["antes7"] == 152
    assert r["dias"] == [{"dia": "2026-12-08", "creditos": 0}]
    assert r["fuente"] == "CLI Cloudroom · usage"


def test_usage_vacio_no_inventa_cifras():
    r = CC.leer_creditos({}, {}, [], AHORA)
    assert r["ok"] is False
    assert r["error"] == "usage sin créditos"
    assert r["usado"] is None
    assert r["limite"] is None
    assert r["restante"] is None
    assert r["pct"] is None
    assert r["extra"] is None
    assert CC.leer_creditos(None, None, None, AHORA)["ok"] is False


def test_top_cruzado_con_registro():
    hilos = {"history": {"top": [{"threadId": "h1", "credits": 10}]}}
    r = CC.leer_creditos(USAGE_REAL, hilos, REGISTRO, AHORA)
    assert len(r["por_hilo"]) == 1
    fila = r["por_hilo"][0]
    assert fila["hilo"] == "h1"
    assert fila["creditos"] == 10
    assert fila["tarea"] == "CLR1208A"
    assert fila["ola"] == "cloudroom-1208"
    assert fila["harness"] == "codex"
    assert fila["modelo"] == "gpt-4"
    assert fila["resultado"] == "traida"


def test_top_con_campos_ausentes_no_lanza():
    hilos = {"history": {"top": [{"title": "hilo suelto"}, {"id": "h2", "creditos": 3}]}}
    r = CC.leer_creditos(USAGE_REAL, hilos, None, AHORA)
    assert isinstance(r["por_hilo"], list)
    assert len(r["por_hilo"]) == 2
    suelto = r["por_hilo"][0]
    assert suelto["tarea"] == ""
    assert suelto["harness"] == ""
    assert suelto["creditos"] is None
