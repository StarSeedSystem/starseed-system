#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de higgsfield_aprobado.py y de la guardia v2 (HGF1113A · HGF1129B).

Un comando cambiado no hereda la aprobación; sin aprobación no se ejecuta; al 100 %
del presupuesto se para; al 80 % avisa; el gasto real se anota una sola vez.
La sesión sale de `account status --json`, el gasto mensual se cruza con las
transacciones y la guardia solo deja generar con el argv exacto aprobado.
"""
import json, os, subprocess, sys, tempfile
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import higgsfield_aprobado as ha

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
GUARDIA = os.path.join(RAIZ, "deploy", "nodo", "higgsfield-guardia.sh")

AHORA = datetime(2026, 11, 13, 10, 0, tzinfo=timezone.utc)
AHORA_TXT = AHORA.isoformat()
PROPUESTA = {"id": "h1", "proyecto": "demo", "pieza": "intro", "modelo": "seedance-2.0",
             "comando": ["higgsfield", "generate", "seedance_2_0", "--duration", "5"],
             "tomas": 1, "creditos_estimados": 10, "motivo": "pieza de prueba"}

def _correr(**cambios):
    estado = {"llamadas": 0, "gastos": []}
    def lanzar(argv, env=None):
        estado["llamadas"] += 1
        estado["argv"] = argv
        estado["env"] = env
        return {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""}
    datos = dict(propuestas=[PROPUESTA], aprobaciones={}, gastos=[], limites={"demo": 100}, cuenta={},
                 lanzar=lanzar, hay_cli=lambda _n: True, hay_sesion=lambda: True,
                 anotar=estado["gastos"].append, ahora=AHORA)
    datos.update(cambios)
    return ha.ejecutar("h1", **datos), estado  # type: ignore[arg-type]

def _aprobada(**cambios):
    cambios.setdefault("aprobaciones", {"h1": ha.aprobar(PROPUESTA, "Alex", ahora=AHORA)})
    return _correr(**cambios)

def test_aprobar_guarda_sha_quien_y_cuando():
    a = ha.aprobar(PROPUESTA, "Alex", ahora=AHORA)
    assert a["sha256"] == ha.hash_comando(PROPUESTA["comando"])
    assert (a["por"], a["cuando"], a["estado"]) == ("Alex", AHORA_TXT, "aprobada")
    r = ha.rechazar(PROPUESTA, "Alex", ahora=AHORA, motivo="caro")
    assert (r["estado"], r["motivo"]) == ("rechazada", "caro")

def test_sin_aprobacion_no_hay_ejecucion():
    r, e = _correr()
    assert not r["ok"] and "sin aprobación" in r["motivo"] and e["llamadas"] == 0

def test_un_comando_cambiado_no_hereda_la_aprobacion():
    otra = dict(PROPUESTA, comando=PROPUESTA["comando"] + ["--resolution", "1080p"])
    r, e = _aprobada(propuestas=[otra])
    assert not r["ok"] and "sha256" in r["motivo"] and e["llamadas"] == 0

def test_un_proyecto_cambiado_tampoco_hereda_la_aprobacion():
    otra = dict(PROPUESTA, proyecto="otro")
    r, e = _aprobada(propuestas=[otra])
    assert not r["ok"] and "proyecto" in r["motivo"] and e["llamadas"] == 0

def test_rechazada_no_ejecuta():
    a = ha.rechazar(PROPUESTA, "Alex", ahora=AHORA)
    r, e = _correr(aprobaciones={"h1": a})
    assert not r["ok"] and e["llamadas"] == 0

def test_al_cien_por_ciento_del_presupuesto_se_para():
    r, e = _aprobada(gastos=[{"proyecto": "demo", "creditos": 100}])
    assert not r["ok"] and "presupuesto" in r["motivo"] and e["llamadas"] == 0

def test_al_ochenta_avisa_y_ejecuta():
    r, e = _aprobada(gastos=[{"proyecto": "demo", "creditos": 80}])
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
    r, e = _aprobada(estado_cuenta=lambda: {"codigo": 1, "stdout": ""})
    assert not r["ok"] and "sesión" in r["motivo"] and e["llamadas"] == 0

def test_la_sesion_sale_de_account_status_json():
    r, e = _aprobada(estado_cuenta=lambda: {"codigo": 0, "stdout": '{"credits": 900}'})
    assert r["ok"] and r["saldo"] == 900 and e["llamadas"] == 1
    r, e = _aprobada(estado_cuenta=lambda: {"codigo": 0, "stdout": '{"credits": 5}'})
    assert not r["ok"] and "saldo" in r["motivo"] and e["llamadas"] == 0

def test_lanza_exactamente_el_argv_aprobado_y_con_su_id():
    r, e = _aprobada()
    assert r["ok"] and e["argv"] == ha._argv(PROPUESTA["comando"])
    assert ha.hash_comando(e["argv"]) == ha.hash_comando(PROPUESTA["comando"])
    assert e["env"] == {"HIGGSFIELD_APROBACION": "h1"}

def test_lanzar_pasa_la_aprobacion_en_el_entorno():
    r = ha._lanzar([sys.executable, "-c", "import os; print(os.environ.get('HIGGSFIELD_APROBACION',''))"],
                   {"HIGGSFIELD_APROBACION": "h1"})
    assert r["codigo"] == 0 and r["stdout"].strip() == "h1"

def test_ejecutar_lee_y_escribe_en_disco():
    with tempfile.TemporaryDirectory() as base:
        with open(os.path.join(base, "propuestas.json"), "w", encoding="utf-8") as f: json.dump([PROPUESTA], f)
        ha.guardar_aprobacion(ha.aprobar(PROPUESTA, "Alex", ahora=AHORA), base=base)
        with open(os.path.join(base, "presupuestos.json"), "w", encoding="utf-8") as f:
            json.dump({"proyectos": {"demo": {"creditos": 100}}}, f)
        r = ha.ejecutar("h1", base=base, hay_cli=lambda _n: True, hay_sesion=lambda: True,
                        ahora=AHORA, lanzar=lambda a: {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""})
        assert r["ok"]
        with open(os.path.join(base, "gasto.jsonl"), encoding="utf-8") as f: linea = json.loads(f.read().strip())
        assert (linea["creditos"], linea["proyecto"]) == (7.5, "demo")

def test_el_presupuesto_mensual_se_lee_de_cuenta_json():
    with tempfile.TemporaryDirectory() as base:
        with open(os.path.join(base, "propuestas.json"), "w", encoding="utf-8") as f: json.dump([PROPUESTA], f)
        ha.guardar_aprobacion(ha.aprobar(PROPUESTA, "Alex", ahora=AHORA), base=base)
        with open(os.path.join(base, "cuenta.json"), "w", encoding="utf-8") as f: json.dump({"creditos_mes": 1000}, f)
        with open(os.path.join(base, "gasto.jsonl"), "w", encoding="utf-8") as f:
            f.write(json.dumps({"proyecto": "demo", "creditos": 800, "cuando": AHORA_TXT}) + "\n")
        r = ha.ejecutar("h1", base=base, hay_cli=lambda _n: True, hay_sesion=lambda: True, ahora=AHORA,
                        lanzar=lambda a: {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""})
        assert r["ok"] and "mensual" in r["aviso"]

def test_presupuesto_mensual_de_la_cuenta_al_cien_por_ciento_se_para():
    r, e = _aprobada(cuenta={"creditos_mes": 1000}, limites={"demo": 10000},
                     gastos=[{"proyecto": "demo", "creditos": 1000, "cuando": AHORA_TXT}])
    assert not r["ok"] and "mensual" in r["motivo"] and e["llamadas"] == 0

def test_presupuesto_mensual_de_la_cuenta_al_ochenta_avisa():
    r, e = _aprobada(cuenta={"creditos_mes": 1000}, limites={"demo": 10000},
                     gastos=[{"proyecto": "demo", "creditos": 800, "cuando": AHORA_TXT}])
    assert r["ok"] and "mensual" in r["aviso"] and e["llamadas"] == 1

def test_el_gasto_real_de_las_transacciones_manda_sobre_el_registro():
    r, e = _aprobada(cuenta={"creditos_mes": 1000}, limites={"demo": 10000},
                     gastos=[{"proyecto": "demo", "creditos": 10, "cuando": AHORA_TXT}],
                     transacciones=[{"credits": 900, "created_at": AHORA_TXT}])
    assert r["ok"] and "manda Higgsfield" in r["aviso"] and "900" in r["aviso"]

def test_las_transacciones_del_mes_pueden_parar_la_ejecucion():
    r, e = _aprobada(cuenta={"creditos_mes": 1000}, limites={"demo": 10000},
                     gastos=[{"proyecto": "demo", "creditos": 10, "cuando": AHORA_TXT}],
                     transacciones=[{"credits": 1000, "created_at": AHORA_TXT}])
    assert not r["ok"] and "mensual" in r["motivo"] and e["llamadas"] == 0

def _guardia(tmp, aprobaciones, *args, id_=None):
    base = os.path.join(tmp, "starseed_memory_root", "produccion", "higgsfield")
    os.makedirs(base, exist_ok=True)
    with open(os.path.join(base, "aprobaciones.json"), "w", encoding="utf-8") as f:
        json.dump(aprobaciones, f, ensure_ascii=False)
    env = dict(os.environ, STARSEED_REPO=tmp, HIGGSFIELD_REAL="echo")
    env.pop("HIGGSFIELD_APROBACION", None)
    if id_ is not None: env["HIGGSFIELD_APROBACION"] = id_
    return subprocess.run(["bash", GUARDIA, *args], capture_output=True, text=True, env=env)

def test_guardia_sin_id_no_genera():
    with tempfile.TemporaryDirectory() as tmp:
        r = _guardia(tmp, {}, "generate", "create", "magi_2")
        assert r.returncode == 3 and "APROBACION" in r.stderr

def test_guardia_con_id_inexistente_no_genera():
    with tempfile.TemporaryDirectory() as tmp:
        r = _guardia(tmp, {}, "generate", "create", "magi_2", id_="no-existe")
        assert r.returncode == 3

def test_guardia_con_orden_distinta_no_genera():
    propuesta = {"id": "g1", "proyecto": "demo", "comando": ["higgsfield", "generate", "create", "magi_2"]}
    aprobacion = ha.aprobar(propuesta, "Maggasukha", ahora=AHORA)
    with tempfile.TemporaryDirectory() as tmp:
        r = _guardia(tmp, {"g1": aprobacion}, "generate", "create", "magi_2", "--duration", "5", id_="g1")
        assert r.returncode == 3 and "sha256" in r.stderr

def test_guardia_con_la_misma_orden_pasa_sin_tocar_el_binario_real():
    propuesta = {"id": "g1", "proyecto": "demo", "comando": ["higgsfield", "generate", "create", "magi_2"]}
    aprobacion = ha.aprobar(propuesta, "Maggasukha", ahora=AHORA)
    with tempfile.TemporaryDirectory() as tmp:
        r = _guardia(tmp, {"g1": aprobacion}, *propuesta["comando"][1:], id_="g1")
        assert r.returncode == 0 and "generate" in r.stdout

def test_guardia_deja_pasar_lo_que_no_gasta_sin_aprobacion():
    with tempfile.TemporaryDirectory() as tmp:
        r = _guardia(tmp, {}, "generate", "cost", "magi_2")
        assert r.returncode == 0 and "cost" in r.stdout

if __name__ == "__main__":
    pruebas = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    fallos = 0
    for nombre, funcion in pruebas:
        try: funcion(); print("  ok   %s" % nombre)
        except Exception as error:
            fallos += 1
            print("  ROJO %s: %s: %s" % (nombre, type(error).__name__, error))
    print("\n%d passed, %d failed" % (len(pruebas) - fallos, fallos))
    raise SystemExit(1 if fallos else 0)
