"""Pruebas para cloudroom_creditos_1208.py - módulo puro de créditos Cloudroom."""
import pytest
from datetime import datetime, timezone

import cloudroom_creditos_1208 as CC

AHORA = datetime(2026, 12, 9, tzinfo=timezone.utc)

USAGE_DAYS = {
    "plan": "free", "credits": 151, "credits_limit": 1000,
    "resets_at": "2026-12-24T00:00:00.000Z",
    "extra_credits": 0, "extra_credits_total": 0,
    "history": {
        "days": [
            {"day": "2026-12-08", "credits": 0},
            {"day": "2026-12-07", "credits": 5},
            {"day": "2026-12-06", "credits": 10},
        ],
        "last7": 15, "before7": 152, "categories": [], "idleBurn": 0,
    },
}

USAGE_THREADS = {
    "plan": "free", "credits": 151, "credits_limit": 1000,
    "resets_at": "2026-12-24T00:00:00.000Z",
    "extra_credits": 0, "extra_credits_total": 0,
    "history": {
        "top": [
            {"threadId": "hilo-1", "credits": 10, "title": "Tarea A"},
            {"thread_id": "hilo-2", "creditos": 5, "titulo": "Tarea B"},
            {"id": "hilo-3", "credits": 3},
        ],
    },
}

REGISTRO = [
    {"hilo": "hilo-1", "tarea": "TG1", "ola": "ola-1", "harness": "codex", "modelo": "gpt-4", "resultado": "ok"},
    {"hilo": "hilo-2", "tarea": "TG2", "ola": "ola-1", "harness": "claude", "modelo": "sonnet", "resultado": "parcial"},
]


def test_forma_real():
    res = CC.leer_creditos(USAGE_DAYS, USAGE_THREADS, REGISTRO, AHORA)
    assert res["ok"] and res["error"] is None and res["fuente"] == "CLI Cloudroom · usage"
    assert res["plan"] == "free" and res["usado"] == 151 and res["limite"] == 1000
    assert res["restante"] == 849 and res["pct"] == 15.1
    assert res["reinicia"] == "2026-12-24T00:00:00.000Z" and res["extra"] == 0
    assert res["ultimos7"] == 15 and res["antes7"] == 152
    assert res["dias"] == [
        {"dia": "2026-12-08", "creditos": 0},
        {"dia": "2026-12-07", "creditos": 5},
        {"dia": "2026-12-06", "creditos": 10},
    ]


def test_usage_vacio():
    res = CC.leer_creditos({}, USAGE_THREADS, REGISTRO, AHORA)
    assert not res["ok"] and res["error"] == "usage sin créditos"
    for k in ("plan", "usado", "limite", "restante", "pct", "reinicia", "extra", "ultimos7", "antes7"):
        assert res[k] in (None, "", [])
    assert res["dias"] == [] and res["por_hilo"] == []


def test_top_cruza_registro():
    res = CC.leer_creditos(USAGE_DAYS, USAGE_THREADS, REGISTRO, AHORA)
    ph = {h["hilo"]: h for h in res["por_hilo"]}
    assert len(ph) == 3
    assert ph["hilo-1"]["tarea"] == "TG1" and ph["hilo-1"]["creditos"] == 10
    assert ph["hilo-2"]["tarea"] == "TG2" and ph["hilo-2"]["creditos"] == 5
    assert ph["hilo-3"]["tarea"] == "" and ph["hilo-3"]["creditos"] == 3


def test_top_campos_ausentes():
    uso = {**USAGE_DAYS, "history": {"top": [{"threadId": "hilo-x"}, {"credits": 7}, {}, "x"]}}
    res = CC.leer_creditos(uso, uso, REGISTRO, AHORA)
    assert res["ok"] and len(res["por_hilo"]) == 1 and res["por_hilo"][0]["hilo"] == "hilo-x"


def test_registro_no_lista():
    res = CC.leer_creditos(USAGE_DAYS, USAGE_THREADS, "x", AHORA)
    assert res["ok"] and all(h["tarea"] == "" for h in res["por_hilo"])


def test_usage_sin_credits():
    for u in ({"credits": True}, {"plan": "free"}, {"credits": "151"}):
        res = CC.leer_creditos(u, {}, [], AHORA)
        assert not res["ok"] and res["error"] == "usage sin créditos"


def test_dias_max_7():
    uso = {**USAGE_DAYS, "history": {"days": [{"day": f"2026-12-{i:02d}", "credits": i} for i in range(1, 11)], "last7": 100, "before7": 50}}
    res = CC.leer_creditos(uso, USAGE_THREADS, REGISTRO, AHORA)
    assert len(res["dias"]) == 7


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
