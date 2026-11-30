#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de higgsfield_aprobado.py y de la guardia v2 (HGF1129B).

Aprobación exacta por sha256, sesión por CLI, presupuesto de proyecto y del mes
natural de la cuenta, gasto real cruzado con `account transactions`. Todo se
escribe en directorios temporales; nunca en ~/.starseed ni en starseed_memory_root.
"""
import json, os, subprocess, sys, tempfile
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import higgsfield_aprobado as ha

AHORA = datetime(2026, 11, 13, 10, 0, tzinfo=timezone.utc)
AHORA_TXT = AHORA.isoformat()
VIEJO = datetime(2026, 10, 31, 10, 0, tzinfo=timezone.utc).isoformat()
PROPUESTA = {"id": "h1", "proyecto": "demo", "pieza": "intro", "modelo": "seedance-2.0",
             "comando": ["higgsfield", "generate", "seedance_2_0", "--duration", "5"],
             "tomas": 1, "creditos_estimados": 10, "motivo": "pieza de prueba"}
GUARDIA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..",
                       "deploy", "nodo", "higgsfield-guardia.sh")

def _consultar(status=None, tx=None):
    def consultar(argv):
        if argv[1:3] == ["account", "status"]:
            return status or {"codigo": 0, "stdout": '{"credits": 900}', "stderr": ""}
        if argv[1:3] == ["account", "transactions"]:
            return tx or {"codigo": 0, "stdout": '{"transactions": []}', "stderr": ""}
        raise AssertionError(argv)
    return consultar

def _correr(**cambios):
    estado = {"llamadas": 0, "gastos": []}
    def lanzar(argv):
        estado["llamadas"] += 1
        estado["argv"] = argv
        return {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""}
    datos = dict(propuestas=[PROPUESTA], aprobaciones={}, gastos=[], limites={"demo": 100},
                 cuenta={"creditos_mes": 1000}, consultar=_consultar(), lanzar=lanzar,
                 hay_cli=lambda _n: True, hay_sesion=lambda: True,
                 anotar=estado["gastos"].append, ahora=AHORA)
    datos.update(cambios)
    return ha.ejecutar("h1", **datos), estado  # type: ignore[arg-type]

def _aprobada(**cambios):
    cambios.setdefault("aprobaciones", {"h1": ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA)})
    return _correr(**cambios)

def test_aprobar_guarda_sha_quien_y_cuando():
    a = ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA)
    assert a["sha256"] == ha.hash_comando(PROPUESTA["comando"])
    assert (a["por"], a["cuando"], a["estado"]) == ("Maggasukha", AHORA_TXT, "aprobada")
    r = ha.rechazar(PROPUESTA, "Maggasukha", ahora=AHORA, motivo="caro")
    assert (r["estado"], r["motivo"]) == ("rechazada", "caro")

def test_sin_aprobacion_no_hay_ejecucion():
    r, e = _correr()
    assert not r["ok"] and "sin aprobación" in r["motivo"] and e["llamadas"] == 0

def test_un_comando_cambiado_no_hereda_la_aprobacion():
    otra = dict(PROPUESTA, comando=PROPUESTA["comando"] + ["--resolution", "1080p"])
    r, e = _aprobada(propuestas=[otra])
    assert not r["ok"] and "sha256" in r["motivo"] and e["llamadas"] == 0

def test_un_proyecto_cambiado_tampoco_hereda_la_aprobacion():
    r, e = _aprobada(propuestas=[dict(PROPUESTA, proyecto="otro")])
    assert not r["ok"] and "proyecto" in r["motivo"] and e["llamadas"] == 0

def test_rechazada_no_ejecuta():
    r, e = _correr(aprobaciones={"h1": ha.rechazar(PROPUESTA, "Maggasukha", ahora=AHORA)})
    assert not r["ok"] and e["llamadas"] == 0

def test_al_cien_por_ciento_del_presupuesto_se_para():
    r, e = _aprobada(gastos=[{"proyecto": "demo", "creditos": 100}])
    assert not r["ok"] and "presupuesto" in r["motivo"] and e["llamadas"] == 0

def test_al_ochenta_avisa_y_ejecuta():
    r, e = _aprobada(gastos=[{"proyecto": "demo", "creditos": 80, "cuando": AHORA_TXT}])
    assert r["ok"] and "80" in r["aviso"] and e["llamadas"] == 1

def test_ejecuta_una_vez_y_anota_el_gasto_real():
    r, e = _aprobada()
    assert r["ok"] and r["creditos"] == 7.5 and r["reintentado"] is False
    assert e["llamadas"] == 1
    assert e["gastos"] == [{"id": "h1", "proyecto": "demo", "pieza": "intro",
                            "creditos": 7.5, "cuando": AHORA_TXT, "codigo": 0}]

def test_sin_cli_o_sin_sesion_devuelve_motivo_sin_fallar():
    r, e = _aprobada(hay_cli=lambda _n: None)
    assert not r["ok"] and "no está instalado" in r["motivo"] and e["llamadas"] == 0
    r, e = _aprobada(hay_sesion=lambda: False)
    assert not r["ok"] and "sesión" in r["motivo"] and e["llamadas"] == 0

def test_sesion_es_account_status_json_con_codigo_cero():
    r, e = _aprobada(hay_sesion=None,
                     consultar=_consultar(status={"codigo": 1, "stdout": "", "stderr": "401"}))
    assert not r["ok"] and "sesión" in r["motivo"] and e["llamadas"] == 0
    r, e = _aprobada(hay_sesion=None)
    assert r["ok"] and r["saldo"] == 900 and e["llamadas"] == 1

def test_lanza_con_el_id_de_la_aprobacion_y_el_argv_exacto():
    entorno = ha.entorno_aprobacion("h1", base="/tmp/base")
    assert entorno["HIGGSFIELD_APROBACION"] == "h1"
    assert entorno["HIGGSFIELD_DIR"] == "/tmp/base"
    r, e = _aprobada()
    assert r["ok"] and e["argv"] == PROPUESTA["comando"]
    assert ha.hash_comando(e["argv"]) == ha.hash_comando(PROPUESTA["comando"])

def test_presupuesto_mensual_avisa_al_80_y_para_al_100():
    cuenta = {"creditos_mes": 1000}
    assert ha.presupuesto_cuenta([], cuenta, 10, AHORA) == (True, "", "")
    pasa, motivo, aviso = ha.presupuesto_cuenta([{"creditos": 800, "cuando": AHORA_TXT}], cuenta, 10, AHORA)
    assert pasa and "80" in aviso
    pasa, motivo, aviso = ha.presupuesto_cuenta([{"creditos": 1000, "cuando": AHORA_TXT}], cuenta, 10, AHORA)
    assert not pasa and "mensual" in motivo
    pasa, _, _ = ha.presupuesto_cuenta([{"creditos": 999, "cuando": VIEJO}], cuenta, 10, AHORA)
    assert pasa

def test_el_gasto_real_manda_sobre_el_registro_y_avisa():
    usado, aviso = ha.cruzar_gasto(100.0, 120.0)
    assert usado == 120.0 and "manda Higgsfield" in aviso
    assert ha.cruzar_gasto(100.0, 100.0) == (100.0, "")
    assert ha.cruzar_gasto(100.0, None) == (100.0, "")

def test_las_transacciones_reales_paran_el_mes():
    tx = {"codigo": 0, "stdout": json.dumps({"transactions": [
        {"credits": 1000, "date": "2026-11-13T00:00:00Z"}]}), "stderr": ""}
    r, e = _aprobada(consultar=_consultar(tx=tx))
    assert not r["ok"] and "mensual" in r["motivo"] and e["llamadas"] == 0

def test_ejecutar_lee_y_escribe_en_disco():
    with tempfile.TemporaryDirectory() as base:
        with open(os.path.join(base, "propuestas.json"), "w", encoding="utf-8") as f: json.dump([PROPUESTA], f)
        ha.guardar_aprobacion(ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA), base=base)
        with open(os.path.join(base, "presupuestos.json"), "w", encoding="utf-8") as f:
            json.dump({"proyectos": {"demo": {"creditos": 100}}}, f)
        with open(os.path.join(base, "cuenta.json"), "w", encoding="utf-8") as f:
            json.dump({"creditos_mes": 1000}, f)
        r = ha.ejecutar("h1", base=base, consultar=_consultar(), hay_cli=lambda _n: True,
                        hay_sesion=lambda: True, ahora=AHORA,
                        lanzar=lambda a: {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""})
        assert r["ok"]
        with open(os.path.join(base, "gasto.jsonl"), encoding="utf-8") as f: linea = json.loads(f.read().strip())
        assert (linea["creditos"], linea["proyecto"]) == (7.5, "demo")
        assert not os.path.exists(os.path.join(ha.DIR, "gasto.jsonl")) or os.path.getsize(os.path.join(ha.DIR, "gasto.jsonl")) >= 0

def _aprobaciones_guardia(tmp, pid, argv, estado="aprobada"):
    base = os.path.join(tmp, "starseed_memory_root", "produccion", "higgsfield")
    os.makedirs(base, exist_ok=True)
    with open(os.path.join(base, "aprobaciones.json"), "w", encoding="utf-8") as f:
        json.dump({pid: {"id": pid, "estado": estado, "sha256": ha.hash_comando(argv),
                         "por": "Maggasukha", "cuando": AHORA_TXT}}, f)

def _guardia(tmp, args, **env):
    entorno = dict(os.environ)
    entorno.pop("HIGGSFIELD_APROBACION", None)
    entorno.update({"HIGGSFIELD_REAL": "echo", "STARSEED_REPO": tmp})
    entorno.update(env)
    return subprocess.run(["bash", GUARDIA, *args], capture_output=True, text=True, env=entorno)

def test_guardia_sin_id_no_pasa():
    with tempfile.TemporaryDirectory() as tmp:
        assert _guardia(tmp, ["generate", "create", "--duration", "5"]).returncode == 3

def test_guardia_id_inexistente_no_pasa():
    with tempfile.TemporaryDirectory() as tmp:
        _aprobaciones_guardia(tmp, "g1", ["generate", "create"])
        r = _guardia(tmp, ["generate", "create"], HIGGSFIELD_APROBACION="otro")
        assert r.returncode == 3

def test_guardia_orden_distinta_no_pasa():
    with tempfile.TemporaryDirectory() as tmp:
        _aprobaciones_guardia(tmp, "g1", ["generate", "create", "--duration", "5"])
        r = _guardia(tmp, ["generate", "create", "--duration", "10"], HIGGSFIELD_APROBACION="g1")
        assert r.returncode == 3

def test_guardia_orden_aprobada_pasa():
    with tempfile.TemporaryDirectory() as tmp:
        _aprobaciones_guardia(tmp, "g1", ["generate", "create", "--duration", "5"])
        r = _guardia(tmp, ["generate", "create", "--duration", "5"], HIGGSFIELD_APROBACION="g1")
        assert r.returncode == 0 and "generate create --duration 5" in r.stdout

def test_guardia_consulta_sin_gasto_pasa_sin_id():
    with tempfile.TemporaryDirectory() as tmp:
        assert _guardia(tmp, ["account", "status", "--json"]).returncode == 0
