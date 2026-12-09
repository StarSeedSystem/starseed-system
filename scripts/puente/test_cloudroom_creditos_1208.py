import pytest
from scripts.puente.cloudroom_creditos_1208 import leer_creditos

def test_leer_creditos_forma_real():
    usage = {
        "plan": "free",
        "credits": 151,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
        "extra_credits": 0,
        "extra_credits_total": 0,
        "history": {
            "since": "2026-12-01T00:00:00.000Z",
            "credits": 0,
            "threads": 0,
            "top": [],
            "days": [{"day": "2026-12-08", "credits": 0}],
            "last7": 0,
            "before7": 152
        }
    }
    res = leer_creditos(usage, [], "2026-12-08T12:00:00Z")
    assert res["ok"] is True
    assert res["plan"] == "free"
    assert res["usado"] == 151
    assert res["limite"] == 1000
    assert res["restante"] == 849
    assert res["pct"] == 15.1
    assert res["reinicia"] == "2026-12-24T00:00:00.000Z"
    assert res["extra"] == 0
    assert len(res["dias"]) == 1
    assert res["dias"][0]["dia"] == "2026-12-08"
    assert res["antes7"] == 152
    assert res["ultimos7"] == 0

def test_leer_creditos_vacio():
    res = leer_creditos({}, [], "2026-12-08T12:00:00Z")
    assert res["ok"] is False
    assert res["error"] == "usage sin créditos"
    assert res["usado"] is None

def test_leer_creditos_con_hilo():
    usage = {
        "credits": 50,
        "credits_limit": 100,
        "history": {
            "top": [
                {"threadId": "thread_123", "credits": 25, "title": "Mi Tarea"}
            ]
        }
    }
    registro = [
        {"hilo": "thread_123", "tarea": "CLR1208A", "ola": "1208", "harness": "cli", "modelo": "gpt", "resultado": "ok"}
    ]
    res = leer_creditos(usage, registro, "2026-12-08T12:00:00Z")
    assert res["ok"] is True
    assert len(res["por_hilo"]) == 1
    h = res["por_hilo"][0]
    assert h["hilo"] == "thread_123"
    assert h["tarea"] == "CLR1208A"
    assert h["creditos"] == 25

def test_leer_creditos_campos_ausentes():
    usage = {
        "credits": 10,
        "history": {
            "top": [
                {"desconocido": 123}
            ]
        }
    }
    res = leer_creditos(usage, [], "2026-12-08T12:00:00Z")
    assert res["ok"] is True
    assert len(res["por_hilo"]) == 1
    h = res["por_hilo"][0]
    assert h["hilo"] == ""
    assert h["creditos"] == 0
