import pytest
from datetime import datetime, timezone
from scripts.puente.cloudroom_creditos_1208 import leer_creditos

def test_forma_real():
    usage = {
        "plan": "free",
        "credits": 151,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
        "extra_credits": 0,
        "extra_credits_total": 0,
        "history": {
            "days": [{"day": "2026-12-08", "credits": 0}],
            "last7": 0,
            "before7": 152
        }
    }
    ahora = datetime(2026, 12, 8, tzinfo=timezone.utc)
    resultado = leer_creditos(usage, False, [], ahora)
    assert resultado["ok"] is True
    assert resultado["plan"] == "free"
    assert resultado["usado"] == 151
    assert resultado["limite"] == 1000
    assert resultado["pct"] == 15.1
    assert resultado["reinicia"] == "2026-12-24T00:00:00.000Z"
    assert resultado["antes7"] == 152

def test_usage_vacio():
    ahora = datetime(2026, 12, 8, tzinfo=timezone.utc)
    resultado = leer_creditos(None, False, [], ahora)
    assert resultado["ok"] is False
    assert resultado["error"] == "usage sin créditos"

def test_hilo_coincide():
    usage = {
        "credits": 100,
        "credits_limit": 1000,
        "history": {
            "top": [{"threadId": "t1", "credits": 50}]
        }
    }
    registro = [{"hilo": "t1", "tarea": "T1", "ola": "O1", "harness": "H1", "modelo": "M1", "resultado": "R1"}]
    ahora = datetime(2026, 12, 8, tzinfo=timezone.utc)
    resultado = leer_creditos(usage, True, registro, ahora)
    assert len(resultado["por_hilo"]) == 1
    assert resultado["por_hilo"][0]["tarea"] == "T1"
    assert resultado["por_hilo"][0]["creditos"] == 50

def test_campos_ausentes():
    usage = {
        "credits": 100,
        "credits_limit": 1000,
        "history": {
            "top": [{"credits": 50}]
        }
    }
    ahora = datetime(2026, 12, 8, tzinfo=timezone.utc)
    resultado = leer_creditos(usage, True, [], ahora)
    assert len(resultado["por_hilo"]) == 1
    assert resultado["por_hilo"][0]["hilo"] is None
    assert resultado["por_hilo"][0]["creditos"] == 50
