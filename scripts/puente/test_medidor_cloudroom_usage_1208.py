"""Pruebas de lectura de créditos reales Cloudroom (CLR1208B): usage y usage --threads."""
import json
from datetime import datetime, timezone
from unittest.mock import patch

import medidor_cloudroom as M
import cloudroom_creditos_1208 as CC

AHORA = datetime(2026, 12, 9, tzinfo=timezone.utc)


def _hilo_nube(hilo_id, created_at, harness="codex", modelo="gpt-4", execution_target="cloud", **extra):
    base = {
        "id": hilo_id,
        "executionTarget": execution_target,
        "machine": None,
        "createdAt": created_at,
        "harness": harness,
        "model": modelo,
    }
    base.update(extra)
    return base


def _registro_hilo(hilo_id, tarea="", creado=None, harness="codex", modelo="gpt-4", final=None, **extra):
    base = {
        "hilo": hilo_id,
        "tarea": tarea,
        "creado": creado or "2026-12-01T00:00:00Z",
        "harness": harness,
        "modelo": modelo,
    }
    if final is not None:
        base["final"] = final
    base.update(extra)
    return base


def test_usage_real_añade_ventana_creditos_cloud_y_extras_creditos(monkeypatch):
    """usage real -> ventana creditos_cloud 151/1000 y extras.creditos."""
    ms = int(AHORA.timestamp() * 1000)
    hilos_api = {"threads": [_hilo_nube("h1", ms - 1 * 86400 * 1000, "codex", "gpt-4")]}
    estado_api = {"account": {"id": "x"}, "plan": None, "planUsage": {"used": 1, "total": 100}}
    usage_json = json.dumps({"total": 1000, "used": 151, "reset": "2026-12-24T00:00:00.000Z",
                             "ultimos7": 50, "antes7": 101, "dias": [], "por_hilo": {}})
    por_hilos_json = json.dumps({"threads": [{"id": "h1", "credits": 10}]})

    ordenes = []
    monkeypatch.setattr(M, "ruta_cli", lambda *a, **k: "/fake/room-cli")
    monkeypatch.setattr(M, "_correr", lambda orden: ordenes.append(list(orden)) or (
        json.dumps(estado_api) if "status" in orden else
        json.dumps({"count": 1}) if "count" in orden else
        json.dumps(hilos_api) if "list" in orden else
        usage_json if "usage" in orden and "--threads" not in orden else
        por_hilos_json
    ))

    with patch("builtins.open", side_effect=FileNotFoundError):
        medidor = M.leer_medidor({}, AHORA)

    # Verificar que se llamó a usage y usage --threads
    usage_calls = [o for o in ordenes if "usage" in o]
    assert any(["usage" in o and "--threads" not in o for o in usage_calls])
    assert any(["usage" in o and "--threads" in o for o in usage_calls])

    # Verificar ventana creditos_cloud
    ventana_creditos = next((w for w in medidor["ventanas"] if w["id"] == "creditos_cloud"), None)
    assert ventana_creditos is not None
    assert ventana_creditos["usado"] == 151
    assert ventana_creditos["total"] == 1000
    assert ventana_creditos["usado_pct"] == 15.1
    assert ventana_creditos["reinicia"] == "2026-12-24T00:00:00.000Z"
    assert "151/1000" in ventana_creditos["etiqueta"]

    # Verificar extras.creditos
    assert "creditos" in medidor["extras"]
    creditos = medidor["extras"]["creditos"]
    assert creditos["total"] == 1000
    assert creditos["usado"] == 151
    assert creditos["reset"] == "2026-12-24T00:00:00.000Z"
    assert "ultimos7" in creditos
    assert "antes7" in creditos
    assert "dias" in creditos
    assert "por_hilo" in creditos

    # Verificar que cloudroom_30d se conserva
    ventana_30d = next((w for w in medidor["ventanas"] if w["id"] == "cloudroom_30d"), None)
    assert ventana_30d is not None
    assert "estimado" in ventana_30d["etiqueta"].lower()

    # Verificar que extras.resumen de CRD1209A sigue intacto
    assert "resumen" in medidor["extras"]
    resumen = medidor["extras"]["resumen"]
    assert "usados" in resumen
    assert "quedan" in resumen
    assert "entregados" in resumen
    assert "olvidados" in resumen
    assert "sin_registro" in resumen
    assert "por_harness" in resumen
    assert "por_modelo" in resumen


def test_usage_vacio_fuente_estimada_y_ventana_hilos(monkeypatch):
    """usage vacío -> fuente estimada y ventana de hilos (sin ventana creditos_cloud)."""
    ms = int(AHORA.timestamp() * 1000)
    hilos_api = {"threads": [_hilo_nube("h1", ms - 1 * 86400 * 1000, "codex", "gpt-4")]}
    estado_api = {"account": {"id": "x"}, "plan": None, "planUsage": None}

    ordenes = []
    monkeypatch.setattr(M, "ruta_cli", lambda *a, **k: "/fake/room-cli")
    monkeypatch.setattr(M, "_correr", lambda orden: ordenes.append(list(orden)) or (
        json.dumps(estado_api) if "status" in orden else
        json.dumps({"count": 1}) if "count" in orden else
        json.dumps(hilos_api) if "list" in orden else
        ""  # usage vacío
    ))

    with patch("builtins.open", side_effect=FileNotFoundError):
        medidor = M.leer_medidor({}, AHORA)

    # No debe haber ventana creditos_cloud
    ventana_creditos = next((w for w in medidor["ventanas"] if w["id"] == "creditos_cloud"), None)
    assert ventana_creditos is None

    # Fuente debe indicar estimado
    assert "estimado por hilos" in medidor["fuente"].lower()

    # cloudroom_30d debe seguir existiendo con etiqueta de estimado
    ventana_30d = next((w for w in medidor["ventanas"] if w["id"] == "cloudroom_30d"), None)
    assert ventana_30d is not None
    assert "estimado" in ventana_30d["etiqueta"].lower()


def test_extras_resumen_crd1209a_intacto(monkeypatch):
    """extras.resumen de CRD1209A sigue intacto tras añadir créditos."""
    ms = int(AHORA.timestamp() * 1000)
    hilos_api = {"threads": [
        _hilo_nube("h1", ms - 1 * 86400 * 1000, "codex", "gpt-4"),
        _hilo_nube("h2", ms - 2 * 86400 * 1000, "codex", "gpt-4"),
        _hilo_nube("h3", ms - 3 * 86400 * 1000, "claude-code", "sonnet"),
    ]}
    estado_api = {"account": {"id": "x"}, "plan": None, "planUsage": {"used": 3, "total": 100}}
    usage_json = json.dumps({"total": 1000, "used": 151, "reset": "2026-12-24T00:00:00.000Z",
                             "ultimos7": 50, "antes7": 101, "dias": [], "por_hilo": {}})
    por_hilos_json = json.dumps({"threads": [{"id": "h1", "credits": 10}]})

    ordenes = []
    monkeypatch.setattr(M, "ruta_cli", lambda *a, **k: "/fake/room-cli")
    monkeypatch.setattr(M, "_correr", lambda orden: ordenes.append(list(orden)) or (
        json.dumps(estado_api) if "status" in orden else
        json.dumps({"count": 3}) if "count" in orden else
        json.dumps(hilos_api) if "list" in orden else
        usage_json if "usage" in orden and "--threads" not in orden else
        por_hilos_json
    ))

    registro = [
        _registro_hilo("h1", "t1", "2026-12-08T00:00:00Z", "codex", "gpt-4", final="traida"),
        _registro_hilo("h2", "t2", "2026-12-07T00:00:00Z", "codex", "gpt-4", final="parche"),
        _registro_hilo("h3", "t3", "2026-12-06T00:00:00Z", "claude-code", "sonnet", final="olvidada"),
    ]
    registro_json = json.dumps(registro)

    with patch("builtins.open", mock_open(read_data=registro_json)) as m_open:
        with patch("os.path.expanduser", lambda p: p.replace("~", "/home/test")):
            with patch("os.path.exists", lambda p: True):
                with patch("scripts.puente.medidor_cloudroom.os.path.exists", lambda p: True):
                    with patch("scripts.puente.medidor_cloudroom.open", mock_open(read_data="{}")):
                        medidor = M.leer_medidor({}, AHORA)

    resumen = medidor["extras"]["resumen"]
    assert resumen["usados"] == 3
    assert resumen["quedan"] == 97
    assert resumen["entregados"] == 2
    assert resumen["olvidados"] == 1
    assert resumen["sin_registro"] == 0
    assert resumen["por_harness"] == {"codex": 2, "claude-code": 1}
    assert resumen["por_modelo"] == {"gpt-4": 2, "sonnet": 1}


def test_interpretar_con_planusage_sigue_dando_api_cloudroom(monkeypatch):
    """interpretar con planUsage sigue dando 'API Cloudroom' como fuente cuando usage funciona."""
    ms = int(AHORA.timestamp() * 1000)
    hilos = [_hilo_nube("h1", ms - 1 * 86400 * 1000, "codex", "gpt-4")]
    estado = {"account": {"id": "x"}, "plan": "Pro", "planUsage": {"used": 8, "total": 500}}
    usage_json = json.dumps({"total": 1000, "used": 151, "reset": "2026-12-24T00:00:00.000Z",
                             "ultimos7": 50, "antes7": 101, "dias": [], "por_hilo": {}})
    por_hilos_json = json.dumps({"threads": []})

    # Esta prueba verifica el comportamiento de interpretar() cuando se llama desde leer_medidor
    # con planUsage presente y usage funcionando
    ordenes = []
    monkeypatch.setattr(M, "ruta_cli", lambda *a, **k: "/fake/room-cli")
    monkeypatch.setattr(M, "_correr", lambda orden: ordenes.append(list(orden)) or (
        json.dumps(estado) if "status" in orden else
        json.dumps({"count": 1}) if "count" in orden else
        json.dumps({"threads": hilos}) if "list" in orden else
        usage_json if "usage" in orden and "--threads" not in orden else
        por_hilos_json
    ))

    with patch("builtins.open", side_effect=FileNotFoundError):
        medidor = M.leer_medidor({}, AHORA)

    # La fuente debe seguir siendo "API Cloudroom" (del planUsage)
    assert medidor["fuente"] == "API Cloudroom"


# Helper para mock_open
from unittest.mock import mock_open
