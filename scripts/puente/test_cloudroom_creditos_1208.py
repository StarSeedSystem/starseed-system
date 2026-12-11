import pytest
from cloudroom_creditos_1208 import leer_creditos


def test_forma_real():
    usage = {
        "plan": "free",
        "credits": 151,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
        "extra_credits": 0,
        "extra_credits_total": 0,
    }
    por_hilos = {
        **usage,
        "history": {
            "since": "2026-12-01T00:00:00.000Z",
            "credits": 0,
            "threads": 0,
            "top": [],
            "days": [],
            "last7": 0,
            "before7": 152,
            "categories": [],
            "idleBurn": 0,
        },
    }
    registro = []
    ahora = "2026-12-08T12:00:00.000Z"

    result = leer_creditos(usage, por_hilos, registro, ahora)

    assert result["ok"] is True
    assert result["plan"] == "free"
    assert result["usado"] == 151
    assert result["limite"] == 1000
    assert result["restante"] == 849
    assert result["pct"] == 15.1
    assert result["reinicia"] == "2026-12-24T00:00:00.000Z"
    assert result["extra"] == 0
    assert result["dias"] == []
    assert result["ultimos7"] == 0
    assert result["antes7"] == 152
    assert result["por_hilo"] == []
    assert result["fuente"] == "CLI Cloudroom · usage"
    assert result["error"] is None


def test_usage_vacio():
    usage = {}
    por_hilos = {}
    registro = []
    ahora = "2026-12-08T12:00:00.000Z"

    result = leer_creditos(usage, por_hilos, registro, ahora)

    assert result["ok"] is False
    assert result["error"] == "usage sin créditos"
    assert result["usado"] is None
    assert result["limite"] is None
    assert result["restante"] is None
    assert result["pct"] is None
    assert result["reinicia"] is None
    assert result["extra"] is None
    assert result["dias"] == []
    assert result["ultimos7"] is None
    assert result["antes7"] is None
    assert result["por_hilo"] == []


def test_top_con_hilo_que_coincide_con_registro():
    usage = {
        "plan": "free",
        "credits": 151,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
        "extra_credits": 0,
        "extra_credits_total": 0,
    }
    por_hilos = {
        **usage,
        "history": {
            "since": "2026-12-01T00:00:00.000Z",
            "credits": 10,
            "threads": 1,
            "top": [
                {
                    "threadId": "thread-123",
                    "credits": 10,
                    "title": "Tarea de prueba",
                }
            ],
        },
    }
    registro = [
        {
            "hilo": "thread-123",
            "tarea": "TG1 · puente Telegram",
            "ola": "ola/TG1",
            "harness": "cloudroom",
            "modelo": "nvidia/minimaxai/minimax-m3.1-flash",
            "resultado": "integrado",
        }
    ]
    ahora = "2026-12-08T12:00:00.000Z"

    result = leer_creditos(usage, por_hilos, registro, ahora)

    assert result["ok"] is True
    assert len(result["por_hilo"]) == 1
    hilo = result["por_hilo"][0]
    assert hilo["hilo"] == "thread-123"
    assert hilo["tarea"] == "TG1 · puente Telegram"
    assert hilo["ola"] == "ola/TG1"
    assert hilo["harness"] == "cloudroom"
    assert hilo["modelo"] == "nvidia/minimaxai/minimax-m3.1-flash"
    assert hilo["resultado"] == "integrado"
    assert hilo["creditos"] == 10


def test_top_con_campos_ausentes_no_lanza():
    usage = {
        "plan": "free",
        "credits": 151,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
        "extra_credits": 0,
        "extra_credits_total": 0,
    }
    por_hilos = {
        **usage,
        "history": {
            "since": "2026-12-01T00:00:00.000Z",
            "credits": 5,
            "threads": 1,
            "top": [
                {
                    "id": "thread-456",
                    "creditos": 5,
                    "titulo": "Otra tarea",
                }
            ],
        },
    }
    registro = []
    ahora = "2026-12-08T12:00:00.000Z"

    result = leer_creditos(usage, por_hilos, registro, ahora)

    assert result["ok"] is True
    assert len(result["por_hilo"]) == 1
    hilo = result["por_hilo"][0]
    assert hilo["hilo"] == "thread-456"
    assert hilo["tarea"] == ""
    assert hilo["ola"] == ""
    assert hilo["harness"] == ""
    assert hilo["modelo"] == ""
    assert hilo["resultado"] == ""
    assert hilo["creditos"] == 5


def test_usage_con_credits_bool_falso():
    usage = {
        "plan": "free",
        "credits": False,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
    }
    por_hilos = usage
    registro = []
    ahora = "2026-12-08T12:00:00.000Z"

    result = leer_creditos(usage, por_hilos, registro, ahora)

    assert result["ok"] is False
    assert result["error"] == "usage sin créditos"


def test_registro_no_es_lista():
    usage = {
        "plan": "free",
        "credits": 151,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
    }
    por_hilos = usage
    registro = "no es lista"
    ahora = "2026-12-08T12:00:00.000Z"

    result = leer_creditos(usage, por_hilos, registro, ahora)

    assert result["ok"] is True
    assert result["por_hilo"] == []


def test_history_days_y_last7_before7():
    usage = {
        "plan": "free",
        "credits": 151,
        "credits_limit": 1000,
        "resets_at": "2026-12-24T00:00:00.000Z",
        "extra_credits": 0,
        "extra_credits_total": 0,
    }
    por_hilos = {
        **usage,
        "history": {
            "since": "2026-12-01T00:00:00.000Z",
            "credits": 0,
            "threads": 0,
            "top": [],
            "days": [
                {"day": "2026-12-08", "credits": 10},
                {"day": "2026-12-07", "credits": 5},
                {"day": "2026-12-06", "credits": 0},
            ],
            "last7": 15,
            "before7": 136,
            "categories": [],
            "idleBurn": 0,
        },
    }
    registro = []
    ahora = "2026-12-08T12:00:00.000Z"

    result = leer_creditos(usage, por_hilos, registro, ahora)

    assert result["ok"] is True
    assert result["dias"] == [
        {"dia": "2026-12-08", "creditos": 10},
        {"dia": "2026-12-07", "creditos": 5},
        {"dia": "2026-12-06", "creditos": 0},
    ]
    assert result["ultimos7"] == 15
    assert result["antes7"] == 136


if __name__ == "__main__":
    pytest.main([__file__, "-v"])