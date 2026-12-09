"""Pruebas puras de cloudroom_creditos_1208; nunca ejecuta room-cli."""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from cloudroom_creditos_1208 import leer_creditos


def test_forma_real_creditos_y_porcentajes():
    """Forma real medida hoy -> 151/1000, pct 15.1, reinicia 2026-12-24, antes7 152."""
    usage = {
        "plan": "free",
        "credits": 151,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
        "extra_credits": 0,
        "extra_credits_total": 0,
    }
        por_hilos = {
            "plan": "free",
            "credits": 151,
            "credits_limit": 1000,
            "resets_at": "2026-12-24T00:00:00.000Z",
            "extra_credits": 0,
            "extra_credits_total": 0,
            "history": {
                "since": "2026-11-24T00:00:00.000Z",
                "credits": 0,
                "threads": 0,
                "top": [],
                "last7": 0,
                "before7": 152,
            },
        }
    registro = []
    ahora = "2026-12-08T12:00:00.000Z"
    r = leer_creditos(usage, por_hilos, registro, ahora)
    assert r["ok"] is True
    assert r["plan"] == "free"
    assert r["usado"] == 151
    assert r["limite"] == 1000
    assert r["restante"] == 849
    assert r["pct"] == 15.1
    assert r["reinicia"] == "2026-12-24T00:00:00.000Z"
    assert r["extra"] == 0
    assert r["dias"] == []
    assert r["ultimos7"] == 0
    assert r["antes7"] == 152
    assert r["por_hilo"] == []
    assert r["fuente"] == "CLI Cloudroom · usage"
    assert r["error"] is None


def test_usage_vacio_ok_false_sin_cifras():
    """usage vacío o sin créditos numéricos -> ok False y sin inventar cifras."""
    for usage in (None, {}, {"plan": "free"}, {"credits": "muchos"}, {"credits": True}):
        r = leer_creditos(usage, {}, [], "2026-12-08T12:00:00.000Z")
        assert r["ok"] is False
        assert r["error"] == "usage sin créditos"
        assert r["usado"] is None
        assert r["limite"] is None
        assert r["restante"] is None
        assert r["pct"] is None
        assert r["reinicia"] is None
        assert r["extra"] is None
        assert r["dias"] == []
        assert r["ultimos7"] is None
        assert r["antes7"] is None
        assert r["por_hilo"] == []


def test_top_con_hilo_que_coincide_con_registro():
    """top con hilo que coincide con registro -> tarea/ola/harness correctos."""
    usage = {
        "plan": "free",
        "credits": 10,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
        "extra_credits": 0,
        "extra_credits_total": 0,
    }
    por_hilos = {
        "plan": "free",
        "credits": 10,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
        "extra_credits": 0,
        "extra_credits_total": 0,
        "history": {
            "since": "2026-11-24T00:00:00.000Z",
            "credits": 10,
            "threads": 1,
            "top": [
                {"threadId": "hilo-123", "credits": 10, "title": "Tarea de prueba"},
            ],
        },
    }
    registro = [
        {"hilo": "hilo-123", "tarea": "TG1", "ola": "ola-1", "harness": "cloudroom", "modelo": "gpt-4o", "resultado": "ok"},
    ]
    r = leer_creditos(usage, por_hilos, registro, "2026-12-08T12:00:00.000Z")
    assert r["ok"] is True
    assert len(r["por_hilo"]) == 1
    ph = r["por_hilo"][0]
    assert ph["hilo"] == "hilo-123"
    assert ph["tarea"] == "TG1"
    assert ph["ola"] == "ola-1"
    assert ph["harness"] == "cloudroom"
    assert ph["modelo"] == "gpt-4o"
    assert ph["resultado"] == "ok"
    assert ph["creditos"] == 10


def test_top_con_campos_ausentes_no_lanza():
    """top con campos variables (thread_id, creditos, titulo) -> no lanza, rellena vacíos."""
    usage = {"plan": "free", "credits": 5, "credits_limit": 1000, "resets_at": "2026-12-24T00:00:00.000Z", "extra_credits": 0, "extra_credits_total": 0}
    por_hilos = {
        "history": {
            "top": [
                {"thread_id": "hilo-abc", "creditos": 3, "titulo": "Otra tarea"},
                {"id": "hilo-def", "credits": 2},
                {},  # elemento vacío
            ]
        }
    }
    registro = []
    r = leer_creditos(usage, por_hilos, registro, "2026-12-08T12:00:00.000Z")
    assert r["ok"] is True
    assert len(r["por_hilo"]) == 3
    # primer elemento con thread_id, creditos, titulo
    assert r["por_hilo"][0]["hilo"] == "hilo-abc"
    assert r["por_hilo"][0]["creditos"] == 3
    assert r["por_hilo"][0]["tarea"] == "Otra tarea"
    # segundo con id, credits
    assert r["por_hilo"][1]["hilo"] == "hilo-def"
    assert r["por_hilo"][1]["creditos"] == 2
    # tercero vacío
    assert r["por_hilo"][2]["hilo"] == ""
    assert r["por_hilo"][2]["creditos"] == 0


def test_history_days_y_totales():
    """history.days, last7, before7 se leen correctamente."""
    usage = {"plan": "free", "credits": 10, "credits_limit": 1000, "resets_at": "2026-12-24T00:00:00.000Z", "extra_credits": 0, "extra_credits_total": 0}
    por_hilos = {
        "history": {
            "days": [
                {"day": "2026-12-02", "credits": 3},
                {"day": "2026-12-03", "credits": 2},
                {"day": "2026-12-04", "credits": 0},
            ],
            "last7": 15,
            "before7": 152,
            "categories": [],
            "idleBurn": 0,
        }
    }
    r = leer_creditos(usage, por_hilos, [], "2026-12-08T12:00:00.000Z")
    assert r["ok"] is True
    assert len(r["dias"]) == 3
    assert r["dias"][0] == {"dia": "2026-12-02", "creditos": 3}
    assert r["dias"][1] == {"dia": "2026-12-03", "creditos": 2}
    assert r["dias"][2] == {"dia": "2026-12-04", "creditos": 0}
    assert r["ultimos7"] == 15
    assert r["antes7"] == 152


def test_registro_no_lista_se_trata_como_vacio():
    """registro no es lista -> se trata como lista vacía."""
    usage = {"plan": "free", "credits": 10, "credits_limit": 1000, "resets_at": "2026-12-24T00:00:00.000Z", "extra_credits": 0, "extra_credits_total": 0}
    por_hilos = {"history": {"top": [{"threadId": "h1", "credits": 5}]}}
    r = leer_creditos(usage, por_hilos, "no-es-lista", "2026-12-08T12:00:00.000Z")
    assert r["ok"] is True
    assert r["por_hilo"][0]["tarea"] == ""


def test_por_hilos_none_o_sin_history():
    """por_hilos None o sin history -> por_hilo vacío, sin error."""
    usage = {"plan": "free", "credits": 10, "credits_limit": 1000, "resets_at": "2026-12-24T00:00:00.000Z", "extra_credits": 0, "extra_credits_total": 0}
    for ph in (None, {}, {"history": {}}, {"history": {"top": None}}):
        r = leer_creditos(usage, ph, [], "2026-12-08T12:00:00.000Z")
        assert r["ok"] is True
        assert r["por_hilo"] == []


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
