#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para cloudroom_creditos_1208.py (CLR1208A)."""
from __future__ import annotations

from datetime import datetime, timezone

from cloudroom_creditos_1208 import leer_creditos


AHORA = datetime(2026, 12, 8, 12, 0, 0, tzinfo=timezone.utc)
BASE_USAGE = {
    "plan": "free", "credits": 151, "credits_limit": 1000,
    "resets_at": "2026-12-24T00:00:00.000Z", "extra_credits": 0, "extra_credits_total": 0,
}
BASE_HILOS = {"history": {"since": "2026-11-24T00:00:00.000Z", "credits": 0, "threads": 0, "top": [], "last7": 0, "before7": 152}}


def test_forma_real():
    r = leer_creditos(BASE_USAGE, BASE_HILOS, [], AHORA)
    assert r["ok"] and r["error"] is None
    assert r["plan"] == "free" and r["usado"] == 151 and r["limite"] == 1000
    assert r["restante"] == 849 and r["pct"] == 15.1
    assert r["reinicia"] == "2026-12-24T00:00:00.000Z" and r["extra"] == 0
    assert r["dias"] == [] and r["ultimos7"] == 0 and r["antes7"] == 152
    assert r["por_hilo"] == [] and r["fuente"] == "CLI Cloudroom · usage"


def test_usage_vacio():
    r = leer_creditos({}, {}, [], AHORA)
    assert not r["ok"] and r["error"] == "usage sin créditos"
    for k in ("plan", "usado", "limite", "restante", "pct", "reinicia", "extra", "ultimos7", "antes7"):
        assert r[k] in ("", None)
    assert r["dias"] == [] and r["por_hilo"] == []


def test_usage_no_dict():
    r = leer_creditos("x", {}, [], AHORA)
    assert not r["ok"] and r["error"] == "usage sin créditos"


def test_usage_credits_bool():
    r = leer_creditos({"credits": True}, {}, [], AHORA)
    assert not r["ok"] and r["error"] == "usage sin créditos"


def test_top_match_registro():
    u = BASE_USAGE.copy()
    h = {"history": {"top": [{"threadId": "t-1", "credits": 10}], "last7": 0, "before7": 0}}
    reg = [{"hilo": "t-1", "tarea": "TG1", "ola": "o1", "harness": "h1", "modelo": "m1", "resultado": "ok"}]
    r = leer_creditos(u, h, reg, AHORA)
    assert r["ok"] and len(r["por_hilo"]) == 1
    hi = r["por_hilo"][0]
    assert hi["hilo"] == "t-1" and hi["tarea"] == "TG1" and hi["ola"] == "o1"
    assert hi["harness"] == "h1" and hi["modelo"] == "m1" and hi["creditos"] == 10 and hi["resultado"] == "ok"


def test_top_campos_variados():
    u = BASE_USAGE.copy()
    h = {"history": {"top": [{"thread_id": "t-2", "creditos": 5}], "last7": 0, "before7": 0}}
    r = leer_creditos(u, h, [], AHORA)
    assert r["ok"] and len(r["por_hilo"]) == 1
    hi = r["por_hilo"][0]
    assert hi["hilo"] == "t-2" and hi["creditos"] == 5
    assert all(hi[k] == "" for k in ("tarea", "ola", "harness", "modelo", "resultado"))


def test_top_sin_creditos():
    u = BASE_USAGE.copy()
    h = {"history": {"top": [{"threadId": "t-3", "title": "x"}], "last7": 0, "before7": 0}}
    r = leer_creditos(u, h, [], AHORA)
    assert r["ok"] and r["por_hilo"] == []


def test_registro_no_lista():
    u = BASE_USAGE.copy()
    h = {"history": {"top": [{"threadId": "t-1", "credits": 10}], "last7": 0, "before7": 0}}
    r = leer_creditos(u, h, "no-lista", AHORA)
    assert r["ok"] and len(r["por_hilo"]) == 1 and r["por_hilo"][0]["tarea"] == ""


def test_history_days():
    u = BASE_USAGE.copy()
    h = {"history": {"days": [{"day": "2026-12-08", "credits": 10}, {"day": "2026-12-07", "credits": 5}], "last7": 15, "before7": 152}}
    r = leer_creditos(u, h, [], AHORA)
    assert r["ok"]
    assert r["dias"] == [{"dia": "2026-12-08", "creditos": 10}, {"dia": "2026-12-07", "creditos": 5}]
    assert r["ultimos7"] == 15 and r["antes7"] == 152


def test_extra_credits():
    u = {**BASE_USAGE, "plan": "pro", "credits": 500, "extra_credits": 200}
    h = {"history": {"top": [], "last7": 0, "before7": 0}}
    r = leer_creditos(u, h, [], AHORA)
    assert r["ok"] and r["plan"] == "pro" and r["extra"] == 200 and r["restante"] == 500
