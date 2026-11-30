#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de higgsfield_aprobado.py (HGF1113A).

Un comando cambiado no hereda la aprobación; sin aprobación no se ejecuta; al 100 %
del presupuesto se para; al 80 % avisa; el gasto real se anota una sola vez.
"""
import json, os, sys, tempfile
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import higgsfield_aprobado as ha

AHORA = datetime(2026, 11, 13, 10, 0, tzinfo=timezone.utc)
AHORA_TXT = AHORA.isoformat()
PROPUESTA = {"id": "h1", "proyecto": "demo", "pieza": "intro", "modelo": "seedance-2.0",
             "comando": ["higgsfield", "generate", "seedance_2_0", "--duration", "5"],
             "tomas": 1, "creditos_estimados": 10, "motivo": "pieza de prueba"}

def _correr(**cambios):
    estado = {"llamadas": 0, "gastos": []}
    def lanzar(argv):
        estado["llamadas"] += 1
        estado["argv"] = argv
        return {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""}
    datos = dict(propuestas=[PROPUESTA], aprobaciones={}, gastos=[], limites={"demo": 100},
                 lanzar=lanzar, hay_cli=lambda _n: True, hay_sesion=lambda: True,
                 anotar=estado["gastos"].append, ahora=AHORA)
    datos.update(cambios)
    return ha.ejecutar("h1", **datos), estado  # type: ignore[arg-type]

def _aprobada(**cambios):
    cambios.setdefault("aprobaciones", {"h1": ha.aprobar(PROPUESTA, "Alex", ahora=AHORA)})
    return _correr(**cambios)

def _consultar_falso(status=None, transacciones=None):
    """CLI falso: responde a `account status` y `account transactions`."""
    def consultar(argv):
        if "status" in argv:
            return {"codigo": 0, "stdout": json.dumps(status or {}), "stderr": ""}
        if "transactions" in argv:
            return {"codigo": 0, "stdout": json.dumps(transacciones or []), "stderr": ""}
        return {"codigo": 1, "stdout": "", "stderr": ""}
    return consultar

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

def test_sin_cli_devuelve_motivo_sin_fallar():
    r, e = _aprobada(hay_cli=lambda _n: None)
    assert not r["ok"] and "no está instalado" in r["motivo"] and e["llamadas"] == 0

def test_sin_sesion_no_ejecuta_y_lo_explica():
    r, e = _aprobada(hay_sesion=lambda: False)
    assert not r["ok"] and "account status" in r["motivo"] and e["llamadas"] == 0

def test_la_sesion_es_account_status_con_codigo_cero():
    aprobada = {"h1": ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA)}
    r, e = _correr(aprobaciones=aprobada, hay_sesion=None,
                   consultar=_consultar_falso(status={"credits": 999}))
    assert r["ok"] and e["llamadas"] == 1 and r["saldo"] == 999.0

def test_un_account_status_que_falla_no_hay_sesion():
    aprobada = {"h1": ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA)}
    def consultar(argv):
        return {"codigo": 2, "stdout": "", "stderr": "sin sesión"}
    r, e = _correr(aprobaciones=aprobada, hay_sesion=None, consultar=consultar)
    assert not r["ok"] and "account status" in r["motivo"] and e["llamadas"] == 0

def test_el_argv_lanzado_es_exactamente_el_aprobado():
    r, e = _aprobada()
    assert r["ok"]
    assert e["argv"] == PROPUESTA["comando"]
    assert ha.hash_comando(e["argv"]) == ha.hash_comando(PROPUESTA["comando"])

def test_el_entorno_lleva_el_id_de_la_propuesta():
    entorno = ha.entorno_lanzamiento("h1", {"OTRA": "x"})
    assert entorno["HIGGSFIELD_APROBACION"] == "h1" and entorno["OTRA"] == "x"

def test_presupuesto_mensual_avisa_al_ochenta():
    r, e = _aprobada(cuenta={"creditos_mes": 100}, limites={"demo": 10000}, gastos=[{"proyecto": "demo", "creditos": 80,
                                                              "cuando": "2026-11-02T10:00:00+00:00"}])
    assert r["ok"] and "mensual" in r["aviso"] and e["llamadas"] == 1

def test_presupuesto_mensual_para_al_cien():
    r, e = _aprobada(cuenta={"creditos_mes": 100}, limites={"demo": 10000}, gastos=[{"proyecto": "demo", "creditos": 100,
                                                              "cuando": "2026-11-02T10:00:00+00:00"}])
    assert not r["ok"] and "mensual" in r["motivo"] and e["llamadas"] == 0

def test_el_gasto_de_otro_mes_no_cuenta():
    r, e = _aprobada(cuenta={"creditos_mes": 100}, limites={"demo": 10000}, gastos=[{"proyecto": "demo", "creditos": 500,
                                                              "cuando": "2026-10-31T23:00:00+00:00"}])
    assert r["ok"] and e["llamadas"] == 1 and "mensual" not in r["aviso"]

def test_las_transacciones_reales_mandan_sobre_el_registro():
    aprobada = {"h1": ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA)}
    r, e = _correr(aprobaciones=aprobada, hay_sesion=None, cuenta={"creditos_mes": 1000},
                   gastos=[{"proyecto": "demo", "creditos": 5, "cuando": "2026-11-01T10:00:00+00:00"}],
                   consultar=_consultar_falso(status={"credits": 900},
                                              transacciones=[{"credits": 1000, "created_at": "2026-11-02T10:00:00Z"}]))
    assert not r["ok"] and "mensual" in r["motivo"] and "manda Higgsfield" in r["aviso"] and e["llamadas"] == 0

def test_el_saldo_real_frena_si_no_alcanza():
    aprobada = {"h1": ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA)}
    r, e = _correr(aprobaciones=aprobada, hay_sesion=None,
                   consultar=_consultar_falso(status={"credits": 3}, transacciones=[]))
    assert not r["ok"] and "saldo real" in r["motivo"] and e["llamadas"] == 0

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
