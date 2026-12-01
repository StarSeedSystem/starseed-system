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
    r, e = _aprobada(hay_sesion=lambda: False)
    assert not r["ok"] and "HIGGSFIELD_API_KEY" in r["motivo"] and e["llamadas"] == 0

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

def _cli(estado=None, principal=None, captura=None):
    """CLI falso: contesta a `account status`, al comando aprobado y a transacciones."""
    estado = estado if estado is not None else {"codigo": 0, "stdout": '{"credits": 123.4}', "stderr": ""}
    principal = principal or {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""}
    def lanzar(argv, entorno=None):
        if argv[:3] == ["higgsfield", "account", "status"]:
            return estado
        if "transactions" in argv:
            return {"codigo": 0, "stdout": "[]", "stderr": ""}
        if captura is not None:
            captura["argv"], captura["entorno"] = argv, entorno
        return principal
    return lanzar

def _ejecutar(propuesta=None, **cambios):
    """Ejecuta en memoria: nunca escribe en el repo ni en ~/.starseed."""
    propuesta = propuesta or PROPUESTA
    datos = dict(propuestas=[propuesta], aprobaciones={str(propuesta["id"]): ha.aprobar(propuesta, "Maggasukha", ahora=AHORA)},
                 gastos=[], limites={}, cuenta={"creditos_mes": 1000},
                 lanzar=_cli(), hay_cli=lambda _n: True, anotar=lambda _g: None, ahora=AHORA)
    datos.update(cambios)
    return ha.ejecutar(str(propuesta["id"]), **datos)  # type: ignore[arg-type]

def test_sesion_por_cli_cuenta_status_y_saldo_real():
    r = _ejecutar()
    assert r["ok"] and r["saldo"] == 123.4 and r["reintentado"] is False

def test_sin_sesion_cli_no_lanza_el_comando():
    captura = {}
    r = _ejecutar(lanzar=_cli(estado={"codigo": 1, "stdout": "{}", "stderr": "sin sesión"}, captura=captura))
    assert not r["ok"] and "sesión" in r["motivo"] and "argv" not in captura

def test_lanza_con_id_de_aprobacion_y_argv_exacto():
    captura = {}
    r = _ejecutar(lanzar=_cli(captura=captura))
    assert r["ok"] and captura["argv"] == PROPUESTA["comando"]
    assert captura["entorno"]["HIGGSFIELD_APROBACION"] == "h1"
    assert ha.hash_comando(captura["argv"]) == ha.hash_comando(PROPUESTA["comando"])

def test_presupuesto_mensual_al_cien_por_ciento_se_para():
    r = _ejecutar(gastos=[{"proyecto": "demo", "creditos": 1000, "cuando": AHORA_TXT}])
    assert not r["ok"] and "mensual" in r["motivo"]

def test_presupuesto_mensual_al_ochenta_avisa_y_ejecuta():
    captura = {}
    r = _ejecutar(gastos=[{"proyecto": "demo", "creditos": 800, "cuando": AHORA_TXT}], lanzar=_cli(captura=captura))
    assert r["ok"] and "mensual" in r["aviso"] and "80" in r["aviso"] and "argv" in captura

def test_gasto_real_de_transacciones_manda_sobre_el_registro():
    r = _ejecutar(transacciones=[{"credits": 950, "created_at": AHORA_TXT}])
    assert r["ok"] and "difiere" in r["aviso"] and "950" in r["aviso"]

def test_gasto_real_al_cien_por_ciento_para_aunque_el_registro_calle():
    r = _ejecutar(transacciones=[{"credits": 1000, "created_at": AHORA_TXT}])
    assert not r["ok"] and "mensual" in r["motivo"] and "difiere" in r["aviso"]

def test_transacciones_de_otro_mes_no_cuentan():
    r = _ejecutar(transacciones=[{"credits": 500, "created_at": "2026-10-31T23:59:00+00:00"}])
    assert r["ok"] and "difiere" not in r["aviso"]

def test_presupuesto_mensual_desde_cuenta_json_en_tmp():
    with tempfile.TemporaryDirectory() as base:
        with open(os.path.join(base, "propuestas.json"), "w", encoding="utf-8") as f: json.dump([PROPUESTA], f)
        ha.guardar_aprobacion(ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA), base=base)
        with open(os.path.join(base, "cuenta.json"), "w", encoding="utf-8") as f: json.dump({"creditos_mes": 5}, f)
        with open(os.path.join(base, "gasto.jsonl"), "w", encoding="utf-8") as f:
            f.write(json.dumps({"proyecto": "demo", "creditos": 5, "cuando": AHORA_TXT}) + "\n")
        r = ha.ejecutar("h1", base=base, hay_cli=lambda _n: True, hay_sesion=lambda: True,
                        ahora=AHORA, lanzar=lambda a: {"codigo": 0, "stdout": "{}", "stderr": ""})
        assert not r["ok"] and "mensual" in r["motivo"]

PROPUESTA_GPU = {"id": "g1", "proyecto": "demo", "pieza": "render final", "tipo": "gpu",
                 "gpu": "rtx-4090", "gpus": 1, "motivo": "render Cycles 4K de 120 planos",
                 "motivo_local": "la Mac de 8 GB y la Maggabox de 3 GB no caben; el A1 no tiene GPU",
                 "horas_maximas": 4, "precio_hora_cotizado": 12.5, "tope_creditos": 60,
                 "comando": ["higgsfield", "gpu", "job"], "creditos_estimados": 50}


def test_propuesta_gpu_es_valida_y_cotiza_su_tope():
    ok, motivo = ha.validar_gpu(PROPUESTA_GPU)
    assert ok and motivo == ""
    assert ha.es_gpu(PROPUESTA_GPU) and not ha.es_gpu(PROPUESTA)
    assert ha.creditos_maximos_gpu(PROPUESTA_GPU) == 50.0


def test_propuesta_gpu_sin_motivo_local_no_pasa():
    sin_local = {k: v for k, v in PROPUESTA_GPU.items() if k != "motivo_local"}
    ok, motivo = ha.validar_gpu(sin_local)
    assert not ok and "Blender" in motivo


def test_propuesta_gpu_sin_horas_precio_o_tope_no_pasa():
    for campo in ("horas_maximas", "precio_hora_cotizado", "tope_creditos", "gpu", "motivo"):
        sin_campo = {k: v for k, v in PROPUESTA_GPU.items() if k != campo}
        ok, _motivo = ha.validar_gpu(sin_campo)
        assert not ok, campo


def test_parada_automatica_por_horas_y_por_tope():
    parar, motivo = ha.gpu_debe_parar(PROPUESTA_GPU, horas_usadas=4, creditos_usados=10)
    assert parar and "horas" in motivo
    parar, motivo = ha.gpu_debe_parar(PROPUESTA_GPU, horas_usadas=1, creditos_usados=60)
    assert parar and "tope" in motivo
    parar, _motivo = ha.gpu_debe_parar(PROPUESTA_GPU, horas_usadas=2, creditos_usados=25)
    assert not parar


def test_parada_automatica_al_llegar_a_los_creditos_cotizados():
    caro = dict(PROPUESTA_GPU, precio_hora_cotizado=20, tope_creditos=100)
    assert ha.creditos_maximos_gpu(caro) == 80.0
    parar, motivo = ha.gpu_debe_parar(caro, horas_usadas=2, creditos_usados=80)
    assert parar and "créditos" in motivo


def test_propuesta_gpu_solo_propone_y_queda_pendiente():
    p = ha.propuesta_gpu(proyecto="demo", pieza="render final", gpu="rtx-4090", gpus=1,
                         horas_maximas=4, precio_hora_cotizado=12.5, tope_creditos=60,
                         motivo="render pesado", motivo_local="no cabe en la Mac ni en la Maggabox",
                         comando=["higgsfield", "gpu", "job"], id="g2", ahora=AHORA)
    assert p["tipo"] == "gpu" and p["estado"] == "pendiente"
    assert p["creditos_estimados"] == 50.0 and p["id"] == "g2"


def test_gpu_sin_motivo_local_no_se_ejecuta_aunque_este_aprobada():
    captura = {}
    sin_local = {k: v for k, v in PROPUESTA_GPU.items() if k != "motivo_local"}
    r = _ejecutar(propuesta=sin_local, lanzar=_cli(captura=captura))
    assert not r["ok"] and "Blender" in r["motivo"] and "argv" not in captura


def test_gpu_valida_usa_su_cotizacion_para_el_presupuesto_mensual():
    r = _ejecutar(propuesta=PROPUESTA_GPU)
    assert r["ok"]
    r = _ejecutar(propuesta=PROPUESTA_GPU, cuenta={"creditos_mes": 30})
    assert not r["ok"] and "mensual" in r["motivo"]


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
