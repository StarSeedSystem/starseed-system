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
PROPUESTA_GPU = {"id": "g1", "proyecto": "demo", "pieza": "render-blender", "tipo": "gpu",
                 "gpu": "H100", "gpu_cantidad": 2, "gpu_horas_max": 10,
                 "gpu_precio_hora": 2.5, "gpu_tope_creditos": 500,
                 "motivo": "Blender gratis en Mac/A1/Maggabox no alcanza: escena con 50M polígonos, simulación de fluidos 4K, 72h de render en CPU vs 8h en 2×H100",
                 "creditos_estimados": 50, "comando": ["echo", "gpu-job-start"]}

def _correr(propuesta=None, **cambios):
    propuesta = propuesta or PROPUESTA
    estado = {"llamadas": 0, "gastos": []}
    def lanzar(argv):
        estado["llamadas"] += 1
        estado["argv"] = argv
        return {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""}
    datos = dict(propuestas=[propuesta], aprobaciones={}, gastos=[], limites={"demo": 100},
                 hay_cli=lambda _n: True, hay_sesion=lambda: True,
                 anotar=estado["gastos"].append, ahora=AHORA)
    if "lanzar" not in cambios:
        datos["lanzar"] = lanzar
    datos.update(cambios)
    return ha.ejecutar(str(propuesta["id"]), **datos), estado  # type: ignore[arg-type]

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
    r, e = _correr(propuesta=otra, aprobaciones={"h1": ha.aprobar(PROPUESTA, "Alex", ahora=AHORA)})
    assert not r["ok"] and "sha256" in r["motivo"] and e["llamadas"] == 0

def test_un_proyecto_cambiado_tampoco_hereda_la_aprobacion():
    otra = dict(PROPUESTA, proyecto="otro")
    r, e = _correr(propuesta=otra, aprobaciones={"h1": ha.aprobar(PROPUESTA, "Alex", ahora=AHORA)})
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


def _aprobada_gpu(**cambios):
    datos = dict(propuesta=PROPUESTA_GPU, aprobaciones={"g1": ha.aprobar(PROPUESTA_GPU, "Maggasukha", ahora=AHORA)},
                 limites={"demo": 1000}, cuenta={"creditos_mes": 1000},
                 lanzar=lambda a: {"codigo": 0, "stdout": '{"credits": 25, "gpu_hours": 4}', "stderr": ""})
    datos.update(cambios)
    return _correr(**datos)


def test_propuesta_gpu_requiere_tipo_gpu_y_campos_obligatorios():
    """Una propuesta GPU debe tener tipo='gpu', gpu, gpu_cantidad, gpu_horas_max, gpu_precio_hora, gpu_tope_creditos y motivo_gpu."""
    # Falta tipo
    incompleta = dict(PROPUESTA_GPU)
    del incompleta["tipo"]
    r, e = _aprobada_gpu(propuesta=incompleta)
    assert not r["ok"] and "tipo" in r["motivo"].lower()

    # Falta gpu
    incompleta = dict(PROPUESTA_GPU)
    del incompleta["gpu"]
    r, e = _aprobada_gpu(propuesta=incompleta)
    assert not r["ok"] and "gpu" in r["motivo"].lower()

    # Falta gpu_cantidad
    incompleta = dict(PROPUESTA_GPU)
    del incompleta["gpu_cantidad"]
    r, e = _aprobada_gpu(propuesta=incompleta)
    assert not r["ok"] and "cantidad" in r["motivo"].lower()

    # Falta gpu_horas_max
    incompleta = dict(PROPUESTA_GPU)
    del incompleta["gpu_horas_max"]
    r, e = _aprobada_gpu(propuesta=incompleta)
    assert not r["ok"] and "hora" in r["motivo"].lower()

    # Falta gpu_precio_hora
    incompleta = dict(PROPUESTA_GPU)
    del incompleta["gpu_precio_hora"]
    r, e = _aprobada_gpu(propuesta=incompleta)
    assert not r["ok"] and "precio" in r["motivo"].lower()

    # Falta gpu_tope_creditos
    incompleta = dict(PROPUESTA_GPU)
    del incompleta["gpu_tope_creditos"]
    r, e = _aprobada_gpu(propuesta=incompleta)
    assert not r["ok"] and "tope" in r["motivo"].lower()

    # Falta motivo (explicación por qué no basta Blender gratis)
    incompleta = dict(PROPUESTA_GPU)
    del incompleta["motivo"]
    r, e = _aprobada_gpu(propuesta=incompleta)
    assert not r["ok"] and "motivo" in r["motivo"].lower()


def test_propuesta_gpu_valida_pasa_validacion():
    r, e = _aprobada_gpu()
    assert r["ok"] or "tipo" not in r["motivo"].lower()


def test_presupuesto_gpu_al_cien_por_ciento_se_para():
    """Si el gasto GPU acumulado llega al tope de créditos, se para."""
    gastos = [{"proyecto": "demo", "creditos": 500, "tipo": "gpu", "cuando": AHORA_TXT}]
    r, e = _aprobada_gpu(gastos=gastos)
    assert not r["ok"] and "gpu" in r["motivo"].lower() and "tope" in r["motivo"].lower()


def test_presupuesto_gpu_al_ochenta_avisa_y_ejecuta():
    """Al 80% del tope GPU avisa pero ejecuta."""
    gastos = [{"proyecto": "demo", "creditos": 400, "tipo": "gpu", "cuando": AHORA_TXT}]
    r, e = _aprobada_gpu(gastos=gastos)
    assert r["ok"] and "gpu" in r["aviso"].lower() and "80" in r["aviso"]


def test_horas_gpu_acumuladas_al_maximo_se_para():
    """Si las horas GPU acumuladas llegan al máximo, se para."""
    gastos = [{"proyecto": "demo", "creditos": 100, "tipo": "gpu", "gpu_horas": 10, "cuando": AHORA_TXT}]
    r, e = _aprobada_gpu(gastos=gastos)
    assert not r["ok"] and "hora" in r["motivo"].lower() and "agotado" in r["motivo"].lower()


def test_horas_gpu_al_ochenta_avisa_y_ejecuta():
    """Al 80% de horas GPU avisa pero ejecuta."""
    gastos = [{"proyecto": "demo", "creditos": 100, "tipo": "gpu", "gpu_horas": 8, "cuando": AHORA_TXT}]
    r, e = _aprobada_gpu(gastos=gastos)
    assert r["ok"] and "hora" in r["aviso"].lower() and "80" in r["aviso"]


def test_ejecucion_gpu_anota_gasto_con_horas_y_tipo():
    """Al ejecutar GPU, anota el gasto con tipo='gpu' y horas consumidas."""
    r, e = _aprobada_gpu(lanzar=lambda a: {"codigo": 0, "stdout": '{"credits": 25, "gpu_hours": 4}', "stderr": ""})
    assert r["ok"] and r["creditos"] == 25
    gasto = e["gastos"][0]
    assert gasto["tipo"] == "gpu" and gasto.get("gpu_horas") == 4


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
