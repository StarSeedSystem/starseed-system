"""Pruebas de interpretación Cloudroom: JSON simulado y ninguna llamada externa."""
import json
import os
from datetime import datetime, timezone
from unittest.mock import patch, mock_open

import medidor_cloudroom as M
import medidores_credito as mc

AHORA = datetime(2026, 10, 24, tzinfo=timezone.utc)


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
        "creado": creado or "2026-10-20T00:00:00Z",
        "harness": harness,
        "modelo": modelo,
    }
    if final is not None:
        base["final"] = final
    base.update(extra)
    return base


def test_cupo_publicado_y_hilos_nube_del_ciclo():
    estado = '{"account":{"name":"cuenta"},"plan":null,"planUsage":null}'
    hilos = [
        {"machine": "cloud", "createdAt": "2026-10-20T00:00:00Z", "harness": "codex", "model": "gpt-x"},
        {"machine": "cloud", "createdAt": "2026-10-22T00:00:00Z", "harness": "claude-code", "model": "sonnet"},
        {"machine": "local", "createdAt": "2026-10-22T00:00:00Z", "harness": "pi", "model": "local"},
        {"machine": "cloud", "createdAt": "2026-09-20T00:00:00Z", "harness": "pi", "model": "old"},
    ]
    medidor = M.interpretar(estado, '{"count":12}', hilos, AHORA)
    assert medidor["id"] == "cloudroom"
    assert medidor["plan"] == "gratis"
    assert medidor["ventanas"][0]["usado"] == 2
    assert medidor["ventanas"][0]["total"] == 100
    assert "sin dato de la API" in medidor["fuente"]
    assert medidor["ventanas"][1]["etiqueta"] == "Agentes locales: sin límite"
    assert medidor["extras"]["agentes"] == [
        {"harness": "codex", "modelo": "gpt-x"}, {"harness": "claude-code", "modelo": "sonnet"}]


def test_uso_de_plan_y_json_envuelto():
    medidor = M.interpretar(
        '{"data":{"account":"ok","plan":{"name":"Pro"},"planUsage":{"used":8,"total":500}}}',
        '{"data":{"count":31}}', '{"data":{"threads":[]}}', AHORA)
    assert medidor["plan"] == "Pro"
    assert medidor["ventanas"][0]["usado"] == 8
    assert medidor["ventanas"][0]["total"] == 500
    assert medidor["fuente"] == "API Cloudroom"
    assert medidor["extras"]["hilos_total"] == 31


def test_sin_estado_no_inventa_cupo():
    medidor = M.interpretar("no es JSON", "{}", "[]", AHORA)
    assert medidor["ok"] is False
    assert medidor["ventanas"] == [{"id": "local", "etiqueta": "Agentes locales: sin límite",
                                    "usado_pct": 0, "reinicia": None}]
    assert medidor["error"]


def test_crm1024h_nube_por_execution_target_en_ms_y_modelos_de_harnesses():
    """CRM1024H: hilos reales de room-cli (executionTarget, createdAt en ms) y modelos de cloud status."""
    ms = int(AHORA.timestamp() * 1000)
    hilos = {"threads": [
        {"executionTarget": "cloud", "machine": None, "createdAt": ms - 3600 * 1000},
        {"executionTarget": "cloud", "machine": None, "createdAt": ms - 2 * 86400 * 1000, "archived": True},
        {"executionTarget": "local", "createdAt": ms - 3600 * 1000},
        {"executionTarget": "cloud", "createdAt": ms - 40 * 86400 * 1000},
    ]}
    estado = {"ready": True, "account": {"id": "x"}, "plan": None, "planUsage": None,
              "harnesses": [{"id": "codex", "model": "gpt-6-astra",
                             "models": [{"model": "gpt-6-luna"}, {"model": "gpt-5.6-terra"}]}]}
    m = M.interpretar(estado, {"total": 98}, hilos, AHORA)
    assert m["ventanas"][0]["usado"] == 2 and m["ventanas"][0]["total"] == 100
    assert m["extras"]["agentes"][0] == {"harness": "codex", "modelo": "gpt-6-astra",
                                          "modelos": ["gpt-6-luna", "gpt-5.6-terra"]}


def test_solo_conserva_los_otros_medidores():
    """(RTCRM1024H) Con --solo no se borran los demás medidores; main usa fusionar_solo."""
    import medidores_credito as MC
    previo = {"medidores": {"claude": {"id": "claude", "ok": True},
                            "codex": {"id": "codex", "ok": True},
                            "oracle": {"id": "oracle", "ok": True}},
              "historial": {"claude": [{"t": "x", "v": {}}]}}
    doc = MC.recoger([{"id": "cloudroom", "tipo": "t"}], previo, AHORA,
                     adaptadores={"t": lambda cfg, ahora: {"id": "cloudroom", "ok": True}})
    fusionado = MC.fusionar_solo(previo, doc, {"cloudroom"})
    assert set(fusionado["medidores"]) == {"cloudroom", "claude", "codex", "oracle"}
    assert fusionado["medidores"]["claude"]["ok"] is True
    assert fusionado["historial"]["claude"] == [{"t": "x", "v": {}}]
    assert fusionado["medidores"]["cloudroom"]["ok"] is True


def test_leer_medidor_resuelve_la_ruta_y_consulta_hilos_archivados(monkeypatch):
    """(RTCRM1024H) Al CLI se le pasa la ruta resuelta (no el nombre suelto) y la lista de
    hilos pide archivados y ocultos, que también gastaron cupo del ciclo. CLR1208B: también usage."""
    ordenes = []
    monkeypatch.setattr(M, "ruta_cli", lambda *a, **k: "/opt/falsa/room-cli")
    monkeypatch.setattr(M, "_correr", lambda orden: ordenes.append(list(orden)) or "{}")
    assert M.disponible() is True
    assert M.leer_medidor({}, AHORA)["id"] == "cloudroom"
    assert ordenes == [["/opt/falsa/room-cli", "cloud", "status", "--json"],
                       ["/opt/falsa/room-cli", "thread", "count", "--json"],
                       ["/opt/falsa/room-cli", "thread", "list", "--json",
                        "--include-archived", "--include-hidden"],
                       ["/opt/falsa/room-cli", "usage", "--json"],
                       ["/opt/falsa/room-cli", "usage", "--threads", "--json"]]


def test_crm1024h_ruta_de_la_cli_fuera_del_path():
    assert M.ruta_cli({"CLOUDROOM_CLI": "/x/room-cli"}, existe=lambda p: p == "/x/room-cli",
                      buscar=lambda n: None) == "/x/room-cli"
    assert M.ruta_cli({}, existe=lambda p: False, buscar=lambda n: None) is None


def test_crm1024h_ruta_de_launchd_cuando_la_cli_no_esta_en_el_path():
    """RTCRM1024Hb: launchd no trae room-cli en el PATH; se busca en ~/.local/bin."""
    local = os.path.expanduser("~/.local/bin/room-cli")
    assert M.ruta_cli({}, existe=lambda p: p == local, buscar=lambda n: None) == local


def test_crm1024h_leer_medidor_pide_archivados_y_ocultos_en_milisegundos():
    """RTCRM1024Hb: el listado incluye archivados/ocultos y cuenta hilos de 30 días en ms."""
    ordenes = []
    ms = int(AHORA.timestamp() * 1000)
    original = (M.disponible, M.ruta_cli, M._correr)

    def correr(orden):
        ordenes.append(orden)
        if "status" in orden:
            return json.dumps({"account": {"id": "x"}, "plan": None, "planUsage": None})
        if "thread" in orden and "list" in orden:
            return json.dumps({"threads": [
                {"executionTarget": "cloud", "createdAt": ms - 3600 * 1000},
                {"executionTarget": "cloud", "createdAt": ms - 31 * 86400 * 1000},
                {"executionTarget": "local", "createdAt": ms - 3600 * 1000},
            ]})
        return ""

    M.disponible, M.ruta_cli, M._correr = (lambda: True), (lambda: "fake-room-cli"), correr
    try:
        medidor = M.leer_medidor({}, AHORA)
    finally:
        M.disponible, M.ruta_cli, M._correr = original
    lista = [o for o in ordenes if "thread" in o and "list" in o][0]
    assert "--include-archived" in lista and "--include-hidden" in lista
    assert medidor["ventanas"][0]["usado"] == 1


def test_crm1024h_catalogo_incluye_harness_sin_modelo_superior():
    """RTCRM1024Hb: un harness con models pero sin model propio igual se cataloga."""
    estado = {"account": {"id": "x"}, "harnesses": [
        {"id": "claude-code", "models": [{"model": "opus"}]}]}
    medidor = M.interpretar(estado, {}, {"threads": []}, AHORA)
    assert medidor["extras"]["agentes"] == [
        {"harness": "claude-code", "modelo": "sin modelo", "modelos": ["opus"]}]


def test_crm1024h_fusionar_solo_conserva_los_otros_medidores():
    """RTCRM1024Hb: `--solo` solo pisa los elegidos; los demás medidores e historial quedan."""
    previo = {"medidores": {"cloudroom": {"v": 1}, "claude": {"v": 2}},
              "historial": {"claude": [{"v": 2}]}}
    nuevo = {"medidores": {"cloudroom": {"v": 3}}, "historial": previo["historial"]}
    doc = mc.fusionar_solo(previo, nuevo, {"cloudroom"})
    assert doc["medidores"] == {"cloudroom": {"v": 3}, "claude": {"v": 2}}
    assert doc["historial"] == previo["historial"]


def test_libro_de_hilos_con_registro_y_progreso():
    """CRD1209A: interpretar devuelve libro de hilos ordenado (más nuevo primero) y limitado a 50."""
    ms = int(AHORA.timestamp() * 1000)
    hilos = [
        _hilo_nube("hilo-1", ms - 1 * 86400 * 1000, "codex", "gpt-4"),
        _hilo_nube("hilo-2", ms - 2 * 86400 * 1000, "claude-code", "sonnet"),
        _hilo_nube("hilo-3", ms - 3 * 86400 * 1000, "codex", "gpt-4"),
    ]
    registro = [
        _registro_hilo("hilo-1", "tarea-1", "2026-10-23T00:00:00Z", "codex", "gpt-4", final="traida"),
        _registro_hilo("hilo-2", "tarea-2", "2026-10-22T00:00:00Z", "claude-code", "sonnet", final="parche"),
        _registro_hilo("hilo-3", "tarea-3", "2026-10-21T00:00:00Z", "codex", "gpt-4", final=None),
    ]
    progreso = {"hilos": [{"id": "hilo-1", "estado": "completado"}, {"id": "hilo-3", "estado": "en_curso"}]}
    estado = {"account": {"id": "x"}, "plan": None, "planUsage": None}
    m = M.interpretar(estado, {}, {"threads": hilos}, AHORA, registro=registro, progreso=progreso)
    libro = m["extras"]["libro_hilos"]
    assert len(libro) == 3
    assert libro[0]["hilo"] == "hilo-1"
    assert libro[0]["tarea"] == "tarea-1"
    assert libro[0]["estado"] == "terminado"
    assert libro[0]["final"] == "traida"
    assert libro[0]["entrego"] is True
    assert libro[0]["de_metagenesis"] is True
    assert libro[0]["gasto"] == 1
    assert libro[1]["hilo"] == "hilo-2"
    assert libro[1]["estado"] == "terminado"
    assert libro[1]["final"] == "parche"
    assert libro[1]["entrego"] is True
    assert libro[2]["hilo"] == "hilo-3"
    assert libro[2]["estado"] == "vivo"
    assert libro[2]["final"] is None
    assert libro[2]["entrego"] is False


def test_libro_de_hilos_sin_registro_marca_sin_registro():
    """CRD1209A: hilos de nube sin fila local tienen tarea vacía y sin_registro true."""
    ms = int(AHORA.timestamp() * 1000)
    hilos = [_hilo_nube("hilo-x", ms - 1 * 86400 * 1000, "codex", "gpt-4")]
    registro = []
    m = M.interpretar({}, {}, {"threads": hilos}, AHORA, registro=registro, progreso={})
    libro = m["extras"]["libro_hilos"]
    assert len(libro) == 1
    assert libro[0]["hilo"] == "hilo-x"
    assert libro[0]["tarea"] == ""
    assert libro[0]["de_metagenesis"] is False
    assert libro[0]["sin_registro"] is True
    assert libro[0]["estado"] == "vivo"


def test_libro_de_hilos_estado_olvidado():
    """CRD1209A: hilo con final='olvidada' en registro tiene estado 'olvidado'."""
    ms = int(AHORA.timestamp() * 1000)
    hilos = [_hilo_nube("hilo-o", ms - 1 * 86400 * 1000, "codex", "gpt-4")]
    registro = [_registro_hilo("hilo-o", "tarea-o", "2026-10-20T00:00:00Z", "codex", "gpt-4", final="olvidada")]
    m = M.interpretar({}, {}, {"threads": hilos}, AHORA, registro=registro, progreso={})
    libro = m["extras"]["libro_hilos"]
    assert libro[0]["estado"] == "olvidado"
    assert libro[0]["final"] == "olvidada"
    assert libro[0]["entrego"] is False


def test_libro_de_hilos_limite_50():
    """CRD1209A: libro de hilos limitado a 50 filas (más nuevas primero)."""
    ms = int(AHORA.timestamp() * 1000)
    hilos = [_hilo_nube(f"hilo-{i}", ms - i * 3600 * 1000) for i in range(60)]
    m = M.interpretar({}, {}, {"threads": hilos}, AHORA, registro=[], progreso={})
    libro = m["extras"]["libro_hilos"]
    assert len(libro) == 50
    assert libro[0]["hilo"] == "hilo-0"
    assert libro[-1]["hilo"] == "hilo-49"


def test_resumen_en_extras():
    """CRD1209A: extras.resumen con usados, quedan, entregados, olvidados, sin_registro, por_harness, por_modelo."""
    ms = int(AHORA.timestamp() * 1000)
    hilos = [
        _hilo_nube("h1", ms - 1 * 86400 * 1000, "codex", "gpt-4"),
        _hilo_nube("h2", ms - 2 * 86400 * 1000, "codex", "gpt-4"),
        _hilo_nube("h3", ms - 3 * 86400 * 1000, "claude-code", "sonnet"),
        _hilo_nube("h4", ms - 4 * 86400 * 1000, "codex", "gpt-4"),
    ]
    registro = [
        _registro_hilo("h1", "t1", "2026-10-23T00:00:00Z", "codex", "gpt-4", final="traida"),
        _registro_hilo("h2", "t2", "2026-10-22T00:00:00Z", "codex", "gpt-4", final="parche"),
        _registro_hilo("h3", "t3", "2026-10-21T00:00:00Z", "claude-code", "sonnet", final="olvidada"),
    ]
    estado = {"account": {"id": "x"}, "plan": None, "planUsage": {"used": 4, "total": 100}}
    m = M.interpretar(estado, {}, {"threads": hilos}, AHORA, registro=registro, progreso={})
    resumen = m["extras"]["resumen"]
    assert resumen["usados"] == 4
    assert resumen["quedan"] == 96
    assert resumen["entregados"] == 2
    assert resumen["olvidados"] == 1
    assert resumen["sin_registro"] == 1
    assert resumen["por_harness"] == {"codex": 3, "claude-code": 1}
    assert resumen["por_modelo"] == {"gpt-4": 3, "sonnet": 1}


def test_resumen_sin_plan_usa_cupo_gratis():
    """CRD1209A: resumen usa cupo gratis (100) cuando no hay planUsage."""
    ms = int(AHORA.timestamp() * 1000)
    hilos = [_hilo_nube(f"h{i}", ms - i * 86400 * 1000) for i in range(21)]
    estado = {"account": {"id": "x"}, "plan": None, "planUsage": None}
    m = M.interpretar(estado, {}, {"threads": hilos}, AHORA, registro=[], progreso={})
    resumen = m["extras"]["resumen"]
    assert resumen["usados"] == 21
    assert resumen["quedan"] == 79


def test_leer_medidor_lee_registro_y_progreso(monkeypatch):
    """CRD1209A: leer_medidor lee ~/.starseed/cloudroom-hilos.json y progreso.json y los pasa a interpretar."""
    ms = int(AHORA.timestamp() * 1000)
    hilos_api = {"threads": [_hilo_nube("h1", ms - 1 * 86400 * 1000, "codex", "gpt-4")]}
    estado_api = {"account": {"id": "x"}, "plan": None, "planUsage": {"used": 1, "total": 100}}
    registro_json = json.dumps([_registro_hilo("h1", "tarea-1", "2026-10-23T00:00:00Z", "codex", "gpt-4", final="traida")])
    progreso_json = json.dumps({"hilos": [{"id": "h1", "estado": "completado"}]})
    ordenes = []
    monkeypatch.setattr(M, "ruta_cli", lambda *a, **k: "/fake/room-cli")
    monkeypatch.setattr(M, "_correr", lambda orden: ordenes.append(list(orden)) or (
        json.dumps(estado_api) if "status" in orden else
        json.dumps({"count": 1}) if "count" in orden else
        json.dumps(hilos_api)
    ))
    with patch("builtins.open", mock_open(read_data=registro_json)) as m_open:
        with patch("os.path.expanduser", lambda p: p.replace("~", "/home/test")):
            with patch("os.path.exists", lambda p: True):
                with patch("scripts.puente.medidor_cloudroom.os.path.exists", lambda p: True):
                    with patch("scripts.puente.medidor_cloudroom.open", mock_open(read_data=progreso_json)) as m_progreso:
                        medidor = M.leer_medidor({}, AHORA)
    assert medidor["extras"]["libro_hilos"][0]["tarea"] == "tarea-1"
    assert medidor["extras"]["resumen"]["entregados"] == 1


def test_leer_medidor_sin_archivos_no_falla(monkeypatch):
    """CRD1209A: leer_medidor sigue funcionando si no puede leer los archivos (pasa None)."""
    ms = int(AHORA.timestamp() * 1000)
    hilos_api = {"threads": [_hilo_nube("h1", ms - 1 * 86400 * 1000, "codex", "gpt-4")]}
    estado_api = {"account": {"id": "x"}, "plan": None, "planUsage": {"used": 1, "total": 100}}
    ordenes = []
    monkeypatch.setattr(M, "ruta_cli", lambda *a, **k: "/fake/room-cli")
    monkeypatch.setattr(M, "_correr", lambda orden: ordenes.append(list(orden)) or (
        json.dumps(estado_api) if "status" in orden else
        json.dumps({"count": 1}) if "count" in orden else
        json.dumps(hilos_api)
    ))
    with patch("builtins.open", side_effect=FileNotFoundError):
        medidor = M.leer_medidor({}, AHORA)
    assert medidor["ok"] is True
    assert medidor["extras"]["libro_hilos"][0]["sin_registro"] is True
    assert medidor["extras"]["resumen"]["sin_registro"] == 1
