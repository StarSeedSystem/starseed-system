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
                 lanzar=lanzar, hay_cli=lambda _n: True, hay_sesion=lambda: (True, {"credits": 500}),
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
        r = ha.ejecutar("h1", base=base, hay_cli=lambda _n: True, hay_sesion=lambda: (True, {"credits": 500}),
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
        r = ha.ejecutar("h1", base=base, hay_cli=lambda _n: True, hay_sesion=lambda: (True, {"credits": 500}),
                        ahora=AHORA, lanzar=lambda a: {"codigo": 0, "stdout": "{}", "stderr": ""})
        assert not r["ok"] and "mensual" in r["motivo"]

def test_cada_aprobacion_vale_para_una_sola_generacion():
    usado = [{"id": "h1", "proyecto": "demo", "creditos": 7.5, "cuando": AHORA_TXT}]
    r, e = _aprobada(gastos=usado)
    assert not r["ok"] and "ya se usó" in r["motivo"] and e["llamadas"] == 0
    despues = datetime(2026, 11, 13, 11, 0, tzinfo=timezone.utc)
    r, e = _correr(gastos=usado, ahora=despues, aprobaciones={"h1": ha.aprobar(PROPUESTA, "Maggasukha", ahora=despues)})
    assert r["ok"] and e["llamadas"] == 1

def test_sin_saldo_suficiente_o_desconocido_no_se_gasta():
    for sesion, motivo in (((True, {"credits": 9.99}), "no alcanza"), (True, "no dice el saldo")):
        r, e = _aprobada(hay_sesion=lambda: sesion)
        assert not r["ok"] and motivo in r["motivo"] and e["llamadas"] == 0
    # cuenta.json es una copia: no sirve para decir que hay saldo
    r, e = _aprobada(hay_sesion=lambda: True, cuenta={"creditos": 900})
    assert not r["ok"] and e["llamadas"] == 0

def test_sin_precio_cotizado_no_se_gasta():
    for valor in (None, 0, -5, "ocho"):
        p = dict(PROPUESTA, creditos_estimados=valor)
        r, e = _correr(propuestas=[p], aprobaciones={"h1": ha.aprobar(p, "Maggasukha", ahora=AHORA)})
        assert not r["ok"] and "cotizados" in r["motivo"] and e["llamadas"] == 0

def test_si_sube_el_precio_hay_que_volver_a_aprobar():
    r, e = _aprobada(propuestas=[dict(PROPUESTA, creditos_estimados=12)])
    assert not r["ok"] and "subió" in r["motivo"] and e["llamadas"] == 0
    antigua = ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA); antigua.pop("creditos")
    assert _correr(aprobaciones={"h1": antigua})[0]["ok"]

def test_recargas_y_devoluciones_no_cuentan_como_gasto():
    con_tipo = [{"credits": 1000, "type": "subscription_grant", "created_at": AHORA_TXT},
                {"credits": 40, "type": "generation", "created_at": AHORA_TXT}]
    con_signo = [{"amount": 1000, "created_at": AHORA_TXT}, {"amount": -40, "created_at": AHORA_TXT}]
    assert ha._gasto_real_mes(con_tipo, AHORA) == ha._gasto_real_mes(con_signo, AHORA) == 40

def test_una_linea_rota_no_borra_el_gasto_anotado():
    with tempfile.TemporaryDirectory() as base:
        with open(os.path.join(base, "gasto.jsonl"), "w", encoding="utf-8") as f:
            f.write('{"creditos": 5}\n{"credi\n{"creditos": 7}\n')
        assert [g["creditos"] for g in ha._gastos(base)] == [5, 7]

GPU = {"id": "g1", "tipo": "gpu", "proyecto": "demo", "pieza": "render",
       "gpu": "rtx-4090", "numero": 1, "horas_max": 4, "precio_hora_cotizado": 25.0,
       "creditos_tope": 100, "motivo": "render pesado de Blender profesional",
       "porque_no_basta_gratis": "la Mac de 8 GB no alcanza y la Maggabox no tiene GPU",
       "comando": ["higgsfield", "gpu", "job", "start", "--gpu", "rtx-4090"]}

def test_gpu_sin_justificacion_del_gratis_no_pasa():
    ok, motivo = ha.validar_gpu(dict(GPU, porque_no_basta_gratis=""))
    assert not ok and "gratis" in motivo

def test_gpu_completa_pasa_y_cotiza_creditos_bajo_el_tope():
    assert ha.validar_gpu(GPU) == (True, "")
    assert ha.creditos_gpu(GPU) == 100.0
    assert ha.creditos_gpu(dict(GPU, creditos_tope=80)) == 80.0
    assert ha.creditos_gpu(dict(GPU, numero=2, creditos_tope=500)) == 200.0

def test_gpu_tope_por_encima_de_lo_cotizado_no_pasa():
    ok, motivo = ha.validar_gpu(dict(GPU, creditos_tope=500))
    assert not ok and "cotizado" in motivo

def test_gpu_sin_gpu_numero_horas_o_precio_no_pasa():
    assert not ha.validar_gpu(dict(GPU, gpu=""))[0]
    assert not ha.validar_gpu(dict(GPU, numero=0))[0]
    assert not ha.validar_gpu(dict(GPU, horas_max=0))[0]
    assert not ha.validar_gpu(dict(GPU, precio_hora_cotizado=0))[0]
    assert not ha.validar_gpu(dict(GPU, motivo=""))[0]
    assert not ha.validar_gpu(dict(GPU, tipo="video"))[0]

def test_propuesta_gpu_se_construye_y_exige_la_justificacion():
    p = ha.propuesta_gpu("g1", "demo", "render", "rtx-4090", 1, 4, 25.0, 100,
                         "render pesado", "la Mac no alcanza", comando=GPU["comando"])
    assert p["tipo"] == "gpu" and p["comando"] == GPU["comando"] and ha.validar_gpu(p)[0]
    try:
        ha.propuesta_gpu("g2", "demo", "render", "rtx-4090", 1, 4, 25.0, 100, "render", "")
    except ValueError as error:
        assert "gratis" in str(error)
    else:
        raise AssertionError("debería rechazar una GPU sin justificación")

def test_gpu_para_al_llegar_a_las_horas_maximas():
    assert ha.parada_gpu(GPU, 4, 10)[0] and "horas" in ha.parada_gpu(GPU, 4, 10)[1]
    assert ha.parada_gpu(GPU, 5, 10)[0]
    assert ha.parada_gpu(GPU, 2, 10) == (False, "", "")

def test_gpu_para_al_llegar_al_tope_y_avisa_al_ochenta():
    assert ha.parada_gpu(GPU, 1, 100)[0] and "tope" in ha.parada_gpu(GPU, 1, 100)[1]
    parar, motivo, aviso = ha.parada_gpu(GPU, 1, 80)
    assert not parar and "80" in aviso

def _ejecutar_gpu(propuesta=None, **cambios):
    propuesta = propuesta or GPU
    datos = dict(propuestas=[propuesta],
                 aprobaciones={str(propuesta["id"]): ha.aprobar(propuesta, "Maggasukha", ahora=AHORA)},
                 gastos=[], limites={}, cuenta={"creditos_mes": 1000}, lanzar=_cli(),
                 hay_cli=lambda _n: True, anotar=lambda _g: None, ahora=AHORA)
    datos.update(cambios)
    return ha.ejecutar(str(propuesta["id"]), **datos)  # type: ignore[arg-type]

def test_ejecutar_gpu_no_alquila_sin_aprobacion():
    r = _ejecutar_gpu(aprobaciones={})
    assert not r["ok"] and "sin aprobación" in r["motivo"]

def test_ejecutar_gpu_usa_el_tope_cotizado_para_el_presupuesto():
    r = _ejecutar_gpu(limites={"demo": 50})
    assert not r["ok"] and "presupuesto" in r["motivo"]

def test_ejecutar_gpu_sin_orden_exacta_no_lanza():
    r = _ejecutar_gpu(dict(GPU, comando=[]))
    assert not r["ok"] and "orden exacta" in r["motivo"]

def test_ejecutar_gpu_para_si_ya_se_consumieron_las_horas():
    agotada = dict(GPU, horas_consumidas=4)
    r = _ejecutar_gpu(agotada)
    assert not r["ok"] and "horas" in r["motivo"]

def test_ejecutar_gpu_para_si_ya_se_gasto_el_tope():
    r = _ejecutar_gpu(gastos=[{"id": "g1", "proyecto": "demo", "creditos": 100, "cuando": AHORA_TXT}])
    assert not r["ok"] and "tope" in r["motivo"]

def test_ejecutar_gpu_con_aprobacion_una_vez_y_anota_tipo():
    gastos = []
    p = dict(GPU, creditos_tope=80)
    r = _ejecutar_gpu(p, limites={"demo": 100}, anotar=gastos.append)
    assert r["ok"] and gastos and gastos[0]["tipo"] == "gpu" and gastos[0]["id"] == "g1"


GPU_LIST_RESPONSE = [
    {"nombre": "rtx-4090", "tipo": "nvidia", "vram_gb": 24, "disponible": True},
    {"nombre": "a100-80gb", "tipo": "nvidia", "vram_gb": 80, "disponible": True},
    {"nombre": "h100-80gb", "tipo": "nvidia", "vram_gb": 80, "disponible": False},
]


def _cli_con_gpus(lista_gpus=None, cotizacion=None, **kwargs):
    """CLI falso que responde a list/quote además de status/transacciones/comando."""
    lista_gpus = lista_gpus if lista_gpus is not None else GPU_LIST_RESPONSE
    cotizacion = cotizacion or {"precio_hora": 25.0, "gpu": "rtx-4090", "horas": 4, "numero": 1}
    def lanzar(argv, entorno=None):
        if argv[:3] == ["higgsfield", "account", "status"]:
            return {"codigo": 0, "stdout": '{"credits": 123.4}', "stderr": ""}
        if "transactions" in argv:
            return {"codigo": 0, "stdout": "[]", "stderr": ""}
        if argv[:3] == ["higgsfield", "gpu", "list"]:
            return {"codigo": 0, "stdout": json.dumps(lista_gpus), "stderr": ""}
        if argv[:4] == ["higgsfield", "gpu", "job", "quote"]:
            return {"codigo": 0, "stdout": json.dumps(cotizacion), "stderr": ""}
        return {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""}
    return lanzar


def test_listar_gpus_devuelve_catalogo():
    gpus = ha.listar_gpus(lanzar=_cli_con_gpus())
    assert isinstance(gpus, list) and len(gpus) == 3
    assert gpus[0]["nombre"] == "rtx-4090"
    assert gpus[2]["disponible"] is False


def test_listar_gpus_sin_cli_devuelve_lista_vacia():
    gpus = ha.listar_gpus(lanzar=lambda *a, **k: {"codigo": 1, "stdout": "", "stderr": "no cli"})
    assert gpus == []


def test_cotizar_gpu_devuelve_precio_hora():
    cot = ha.cotizar_gpu("rtx-4090", 4, 1, lanzar=_cli_con_gpus())
    assert cot["precio_hora"] == 25.0
    assert cot["gpu"] == "rtx-4090"
    assert cot["horas"] == 4
    assert cot["numero"] == 1


def test_cotizar_gpu_sin_cli_devuelve_none():
    cot = ha.cotizar_gpu("rtx-4090", 4, 1, lanzar=lambda *a, **k: {"codigo": 1, "stdout": "", "stderr": "no cli"})
    assert cot is None


def test_cotizar_gpu_pasa_argumentos_correctos():
    captura = {}
    def lanzar(argv, entorno=None):
        if argv[:4] == ["higgsfield", "gpu", "job", "quote"]:
            captura["argv"] = argv
            return {"codigo": 0, "stdout": '{"precio_hora": 30.0}', "stderr": ""}
        return {"codigo": 0, "stdout": "{}", "stderr": ""}
    ha.cotizar_gpu("a100-80gb", 8, 2, lanzar=lanzar)
    assert "--gpu" in captura["argv"] and "a100-80gb" in captura["argv"]
    assert "--horas" in captura["argv"] and "8" in captura["argv"]
    assert "--numero" in captura["argv"] and "2" in captura["argv"]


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
