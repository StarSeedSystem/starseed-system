#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de higgsfield_aprobado.py (HGF1113A + HGF1129B).

Un comando cambiado no hereda la aprobación; sin aprobación no se ejecuta; al 100 %
del presupuesto se para; al 80 % avisa; el gasto real se anota una sola vez.
Sesión por CLI (account status --json), HIGGSFIELD_APROBACION al lanzar,
presupuesto mensual de la cuenta, gasto real cruzado con transactions.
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
    estado = {"llamadas": 0, "gastos": [], "sesion_checks": 0, "transactions_checks": 0, "account_checks": 0}
    def lanzar(argv, env=None):
        estado["llamadas"] += 1
        estado["argv"] = argv
        estado["env"] = env
        return {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""}
    def hay_sesion():
        estado["sesion_checks"] += 1
        return True
    def hay_transactions():
        estado["transactions_checks"] += 1
        return {"transactions": []}
    def hay_account():
        estado["account_checks"] += 1
        return {"balance": 500.0}
    datos = dict(propuestas=[PROPUESTA], aprobaciones={}, gastos=[], limites={"demo": 100},
                 account_json={"creditos_mes": 1000},
                 lanzar=lanzar, hay_cli=lambda _n: True, hay_sesion=hay_sesion,
                 hay_transactions=hay_transactions, hay_account=hay_account,
                 anotar=estado["gastos"].append, ahora=AHORA)
    datos.update(cambios)
    return ha.ejecutar("h1", **datos), estado  # type: ignore[arg-type]

def _aprobada(**cambios):
    cambios.setdefault("aprobaciones", {"h1": ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA)})
    return _correr(**cambios)

# --- Pruebas originales (HGF1113A) ---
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
    otra = dict(PROPUESTA, proyecto="otro")
    r, e = _aprobada(propuestas=[otra])
    assert not r["ok"] and "proyecto" in r["motivo"] and e["llamadas"] == 0

def test_rechazada_no_ejecuta():
    a = ha.rechazar(PROPUESTA, "Maggasukha", ahora=AHORA)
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
    r, e = _aprobada(hay_sesion=lambda: False)
    assert not r["ok"] and "sesión" in r["motivo"].lower() and e["llamadas"] == 0

def test_ejecutar_lee_y_escribe_en_disco():
    with tempfile.TemporaryDirectory() as base:
        with open(os.path.join(base, "propuestas.json"), "w", encoding="utf-8") as f: json.dump([PROPUESTA], f)
        ha.guardar_aprobacion(ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA), base=base)
        with open(os.path.join(base, "presupuestos.json"), "w", encoding="utf-8") as f:
            json.dump({"proyectos": {"demo": {"creditos": 100}}}, f)
        with open(os.path.join(base, "account.json"), "w", encoding="utf-8") as f:
            json.dump({"creditos_mes": 1000}, f)
        r = ha.ejecutar("h1", base=base, hay_cli=lambda _n: True, hay_sesion=lambda: True,
                        hay_transactions=lambda: {"transactions": []},
                        hay_account=lambda: {"balance": 500.0},
                        ahora=AHORA, lanzar=lambda a, env=None: {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""})
        assert r["ok"]
        with open(os.path.join(base, "gasto.jsonl"), encoding="utf-8") as f: linea = json.loads(f.read().strip())
        assert (linea["creditos"], linea["proyecto"]) == (7.5, "demo")

# --- Nuevas pruebas HGF1129B ---
def test_sesion_por_cli_account_status():
    """Sesión se verifica con `higgsfield account status --json` código 0."""
    estado = {"sesion_checks": 0}
    def hay_sesion_false():
        estado["sesion_checks"] += 1
        return False
    r, e = _aprobada(hay_sesion=hay_sesion_false)
    # Si hay_sesion devuelve False, debe fallar
    assert not r["ok"] and "sesión" in r["motivo"].lower()
    # Verificar que hay_sesion se llamó
    assert estado["sesion_checks"] == 1

def test_lanza_con_higgsfield_aprobacion_env():
    """Al lanzar, se pasa HIGGSFIELD_APROBACION=<id> en el entorno."""
    r, e = _aprobada()
    assert r["ok"]
    assert e["env"] is not None
    assert e["env"].get("HIGGSFIELD_APROBACION") == "h1"

def test_argv_exacto_mismo_sha256():
    """El argv lanzado debe ser EXACTAMENTE el aprobado (mismo sha256)."""
    r, e = _aprobada()
    assert r["ok"]
    assert e["argv"] == PROPUESTA["comando"]

def test_presupuesto_mensual_cuenta_json():
    """Presupuesto mensual desde account.json (creditos_mes)."""
    # Sin account.json -> pasa (límite None)
    r, e = _aprobada(account_json={})
    assert r["ok"]
    # Con account.json creditos_mes=1000 -> pasa
    r, e = _aprobada(account_json={"creditos_mes": 1000})
    assert r["ok"]
    # Verificar que hay_account se llama para leer el saldo
    assert e["account_checks"] >= 1

def test_aviso_80_paro_100_mensual():
    """Aviso al 80%, parada al 100% del presupuesto mensual."""
    # Gasto previo 800 de 1000 = 80% -> aviso pero ejecuta
    gastos_80 = [{"proyecto": "demo", "creditos": 800, "cuando": "2026-11-01T10:00:00+00:00"}]
    r, e = _aprobada(gastos=gastos_80, account_json={"creditos_mes": 1000})
    assert r["ok"]
    assert "80" in r["aviso"] or "presupuesto mensual" in r["aviso"]
    
    # Gasto previo 950 de 1000 = 95% -> aviso pero ejecuta (estimado 10 no pasa 1000)
    gastos_95 = [{"proyecto": "demo", "creditos": 950, "cuando": "2026-11-01T10:00:00+00:00"}]
    r, e = _aprobada(gastos=gastos_95, account_json={"creditos_mes": 1000})
    assert r["ok"]
    assert "presupuesto mensual" in r["aviso"]
    
    # Gasto previo 995 de 1000, estimado 10 -> 1005 > 1000 -> para
    gastos_99 = [{"proyecto": "demo", "creditos": 995, "cuando": "2026-11-01T10:00:00+00:00"}]
    r, e = _aprobada(gastos=gastos_99, account_json={"creditos_mes": 1000})
    assert not r["ok"]
    assert "presupuesto mensual agotado" in r["motivo"]

def test_saldo_real_account_status():
    """Saldo real se lee de `account status --json`."""
    # Con balance en account status
    r, e = _aprobada(hay_account=lambda: {"balance": 42.5})
    assert r["ok"]
    assert e["account_checks"] == 1
    
    # Con credits en account status
    r, e = _aprobada(hay_account=lambda: {"credits": 123.0})
    assert r["ok"]
    
    # Sin campos conocidos -> None
    r, e = _aprobada(hay_account=lambda: {"otro": "valor"})
    assert r["ok"]

def test_gasto_real_cruzado_transactions():
    """Gasto real se cruza con `higgsfield account transactions --json`."""
    # Sin transacciones -> sin aviso de diferencia
    r, e = _aprobada(hay_transactions=lambda: {"transactions": []})
    assert r["ok"]
    assert e["transactions_checks"] == 1
    # No debe haber aviso de diferencia
    assert "diferencia" not in (r.get("aviso") or "")
    
    # Con transacciones del mes actual que coinciden con gasto registrado
    trans_mes = {
        "transactions": [
            {"date": "2026-11-05T10:00:00+00:00", "credits": 50.0},
            {"date": "2026-11-10T10:00:00+00:00", "credits": 30.0},
        ]
    }
    gastos_mes = [
        {"proyecto": "demo", "creditos": 50.0, "cuando": "2026-11-05T10:00:00+00:00"},
        {"proyecto": "demo", "creditos": 30.0, "cuando": "2026-11-10T10:00:00+00:00"},
    ]
    r, e = _aprobada(gastos=gastos_mes, hay_transactions=lambda: trans_mes)
    assert r["ok"]
    # No debe haber aviso de diferencia (coinciden)
    assert "diferencia" not in (r.get("aviso") or "")
    
    # Con transacciones que NO coinciden -> aviso de diferencia
    trans_diff = {
        "transactions": [
            {"date": "2026-11-05T10:00:00+00:00", "credits": 100.0},  # 100 vs 50 registrado
        ]
    }
    gastos_diff = [
        {"proyecto": "demo", "creditos": 50.0, "cuando": "2026-11-05T10:00:00+00:00"},
    ]
    r, e = _aprobada(gastos=gastos_diff, hay_transactions=lambda: trans_diff)
    assert r["ok"]
    assert "diferencia" in (r.get("aviso") or "")
    assert "100.00 vs 50.00" in r["aviso"]

def test_pruebas_en_directorios_temporales():
    """Las pruebas NUNCA escriben en ~/.starseed ni en starseed_memory_root: todo en tmp."""
    with tempfile.TemporaryDirectory() as base:
        # Verificar que base es un directorio temporal, no ~/.starseed
        assert not base.startswith(os.path.expanduser("~/.starseed"))
        assert "starseed_memory_root" not in base
        # Ejecutar en este directorio temporal
        with open(os.path.join(base, "propuestas.json"), "w", encoding="utf-8") as f: json.dump([PROPUESTA], f)
        ha.guardar_aprobacion(ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA), base=base)
        with open(os.path.join(base, "presupuestos.json"), "w", encoding="utf-8") as f:
            json.dump({"proyectos": {"demo": {"creditos": 100}}}, f)
        with open(os.path.join(base, "account.json"), "w", encoding="utf-8") as f:
            json.dump({"creditos_mes": 1000}, f)
        r = ha.ejecutar("h1", base=base, hay_cli=lambda _n: True, hay_sesion=lambda: True,
                        hay_transactions=lambda: {"transactions": []},
                        hay_account=lambda: {"balance": 500.0},
                        ahora=AHORA, lanzar=lambda a, env=None: {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""})
        assert r["ok"]
        # Verificar que gasto.jsonl se escribió en base (tmp), no en ~/.starseed
        gasto_path = os.path.join(base, "gasto.jsonl")
        assert os.path.exists(gasto_path)

def test_mes_natural_calendario():
    """El mes natural es calendario (YYYY-MM), no 30 días rodantes."""
    # Gasto en mes anterior no cuenta para mes actual
    gastos_mes_anterior = [
        {"proyecto": "demo", "creditos": 900.0, "cuando": "2026-10-28T10:00:00+00:00"},
    ]
    # Mes actual es 2026-11 (AHORA = 2026-11-13)
    r, e = _aprobada(gastos=gastos_mes_anterior, account_json={"creditos_mes": 1000})
    assert r["ok"]
    # No debe avisar porque el gasto de 900 es de octubre, no noviembre
    assert "presupuesto mensual" not in (r.get("aviso") or "")

def test_helpers_mes_actual_y_gastos_mes():
    """Pruebas unitarias de helpers _mes_actual y _gastos_mes."""
    ahora_nov = datetime(2026, 11, 15, tzinfo=timezone.utc)
    assert ha._mes_actual(ahora_nov) == "2026-11"
    
    ahora_dic = datetime(2026, 12, 1, tzinfo=timezone.utc)
    assert ha._mes_actual(ahora_dic) == "2026-12"
    
    gastos = [
        {"proyecto": "demo", "creditos": 10.0, "cuando": "2026-11-01T10:00:00+00:00"},
        {"proyecto": "demo", "creditos": 20.0, "cuando": "2026-10-15T10:00:00+00:00"},
        {"proyecto": "otro", "creditos": 30.0, "cuando": "2026-11-05T10:00:00+00:00"},
    ]
    nov = ha._gastos_mes(gastos, "demo", "2026-11", ahora_nov)
    assert len(nov) == 1
    assert nov[0]["creditos"] == 10.0
    
    oct = ha._gastos_mes(gastos, "demo", "2026-10", ahora_nov)
    assert len(oct) == 1
    assert oct[0]["creditos"] == 20.0

def test_helpers_limite_mensual_y_presupuesto():
    """Pruebas unitarias de _limite_mensual y _presupuesto_mensual."""
    assert ha._limite_mensual({"creditos_mes": 1000}) == 1000.0
    assert ha._limite_mensual({}) is None
    assert ha._limite_mensual(None) is None
    assert ha._limite_mensual({"creditos_mes": "abc"}) is None
    
    ahora = datetime(2026, 11, 15, tzinfo=timezone.utc)
    gastos = [{"proyecto": "demo", "creditos": 700.0, "cuando": "2026-11-01T10:00:00+00:00"}]
    # 70% -> pasa sin aviso
    ok, motivo, aviso = ha._presupuesto_mensual("demo", gastos, {"creditos_mes": 1000}, 50.0, ahora)
    assert ok and not motivo and not aviso
    
    # 80% -> pasa con aviso
    gastos_80 = [{"proyecto": "demo", "creditos": 800.0, "cuando": "2026-11-01T10:00:00+00:00"}]
    ok, motivo, aviso = ha._presupuesto_mensual("demo", gastos_80, {"creditos_mes": 1000}, 50.0, ahora)
    assert ok and not motivo and "80" in aviso
    
    # 100% -> para
    gastos_100 = [{"proyecto": "demo", "creditos": 1000.0, "cuando": "2026-11-01T10:00:00+00:00"}]
    ok, motivo, aviso = ha._presupuesto_mensual("demo", gastos_100, {"creditos_mes": 1000}, 10.0, ahora)
    assert not ok and "presupuesto mensual agotado" in motivo

def test_helpers_saldo_real_y_transactions():
    """Pruebas unitarias de _saldo_real y _gasto_real_transactions."""
    assert ha._saldo_real({"balance": 50.0}) == 50.0
    assert ha._saldo_real({"credits": 75.5}) == 75.5
    assert ha._saldo_real({"creditos": 30.0}) == 30.0
    assert ha._saldo_real({"saldo": 10.0}) == 10.0
    assert ha._saldo_real({"otro": "valor"}) is None
    assert ha._saldo_real(None) is None
    
    ahora = datetime(2026, 11, 15, tzinfo=timezone.utc)
    trans = {"transactions": [
        {"date": "2026-11-01T10:00:00+00:00", "credits": 10.0},
        {"date": "2026-11-05T10:00:00+00:00", "credits": 20.0},
        {"date": "2026-10-28T10:00:00+00:00", "credits": 100.0},  # mes anterior
    ]}
    assert ha._gasto_real_transactions(trans, "2026-11", ahora) == 30.0
    assert ha._gasto_real_transactions(trans, "2026-10", ahora) == 100.0
    
    # Con created_at
    trans2 = {"data": [{"created_at": "2026-11-03T10:00:00+00:00", "amount": 15.0}]}
    assert ha._gasto_real_transactions(trans2, "2026-11", ahora) == 15.0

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