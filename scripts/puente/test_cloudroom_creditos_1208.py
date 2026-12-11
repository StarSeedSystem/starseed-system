"""Pruebas de cloudroom_creditos_1208.py (CLR1208A).

Interpreta la salida real de `room-cli usage`:
- usage --json -> {"plan":"free","credits":151,"credits_limit":1000,"resets_at":"2026-12-24T00:00:00.000Z","extra_credits":0,"extra_credits_total":0}
- usage --threads --json -> lo mismo + {"history":{"since":"...","credits":0,"threads":0,"top":[]}}
- usage --days --json -> + {"history":{"days":[{"day":"2026-12-08","credits":0}],"last7":0,"before7":152,"categories":[],"idleBurn":0}}

Las pruebas NO tocan red, disco, reloj ni subprocess.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cloudroom_creditos_1208 as CC  # noqa: E402

AHORA = 1_765_123_456.0
BASE = {"plan": "free", "credits": 151, "credits_limit": 1000, "resets_at": "2026-12-24T00:00:00.000Z",
        "extra_credits": 0, "extra_credits_total": 0}


def test_forma_real():
    usage = {**BASE, "history": {"days": [{"day": "2026-12-08", "credits": 0}], "last7": 0, "before7": 152, "categories": [], "idleBurn": 0}}
    r = CC.leer_creditos(usage, False, [], AHORA)
    assert r["ok"] and r["error"] is None and r["fuente"] == "CLI Cloudroom · usage"
    assert r["plan"] == "free" and r["usado"] == 151 and r["limite"] == 1000 and r["restante"] == 849
    assert r["pct"] == 15.1 and r["reinicia"] == "2026-12-24T00:00:00.000Z" and r["extra"] == 0
    assert r["dias"] == [{"dia": "2026-12-08", "creditos": 0}] and r["ultimos7"] == 0 and r["antes7"] == 152
    assert r["por_hilo"] == []


def test_usage_vacio():
    r = CC.leer_creditos({}, False, [], AHORA)
    assert r["ok"] is False and r["error"] == "usage sin créditos"
    assert r["usado"] is None and r["limite"] is None and r["pct"] is None and r["dias"] == []


def test_top_con_match_registro():
    usage = {**BASE, "history": {"top": [{"threadId": "h-1", "credits": 42}, {"thread_id": "h-2", "creditos": 10}], "days": [], "last7": 0, "before7": 0}}
    registro = [{"hilo": "h-1", "tarea": "TG1", "ola": "1208A", "harness": "pi", "modelo": "m1", "resultado": "ok"},
                {"hilo": "h-2", "tarea": "TG2", "ola": "1208B", "harness": "ssh", "modelo": "m2", "resultado": "error"}]
    r = CC.leer_creditos(usage, True, registro, AHORA)
    assert r["ok"] and len(r["por_hilo"]) == 2
    assert r["por_hilo"][0] == {"hilo": "h-1", "tarea": "TG1", "ola": "1208A", "harness": "pi", "modelo": "m1", "creditos": 42, "resultado": "ok"}
    assert r["por_hilo"][1] == {"hilo": "h-2", "tarea": "TG2", "ola": "1208B", "harness": "ssh", "modelo": "m2", "creditos": 10, "resultado": "error"}


def test_top_campos_ausentes():
    usage = {**BASE, "history": {"top": [{"id": "h-3", "creditos": 5}, {"threadId": "h-4"}, {}], "days": [], "last7": 0, "before7": 0}}
    r = CC.leer_creditos(usage, True, [], AHORA)
    assert r["ok"] and len(r["por_hilo"]) == 3
    assert r["por_hilo"][0]["hilo"] == "h-3" and r["por_hilo"][0]["creditos"] == 5 and r["por_hilo"][0]["tarea"] == ""
    assert r["por_hilo"][1]["hilo"] == "h-4" and r["por_hilo"][1]["creditos"] == 0
    assert r["por_hilo"][2]["hilo"] == "" and r["por_hilo"][2]["creditos"] == 0


def test_registro_no_lista():
    usage = {**BASE, "history": {"top": [{"threadId": "h-1", "credits": 10}], "days": [], "last7": 0, "before7": 0}}
    r = CC.leer_creditos(usage, True, "no-es-lista", AHORA)
    assert r["ok"] and len(r["por_hilo"]) == 1 and r["por_hilo"][0]["tarea"] == ""


def test_usage_no_dict():
    r = CC.leer_creditos("no-es-dict", False, [], AHORA)
    assert r["ok"] is False and r["error"] == "usage sin créditos"


def test_credits_booleano():
    r = CC.leer_creditos({**BASE, "credits": True}, False, [], AHORA)
    assert r["ok"] is False and r["error"] == "usage sin créditos"


def test_credits_none():
    r = CC.leer_creditos({**BASE, "credits": None}, False, [], AHORA)
    assert r["ok"] is False and r["error"] == "usage sin créditos"


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
