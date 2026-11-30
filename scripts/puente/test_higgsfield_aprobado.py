#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de higgsfield_aprobado.py y de la guardia v2 (HGF1129B).
Un comando cambiado no hereda la aprobación; sin aprobación no se ejecuta; se avisa al 80 %
y se para al 100 % del proyecto y del mes; el gasto real manda; todo en directorios temporales.
Ninguna prueba usa el binario real de Higgsfield ni escribe en ~/.starseed.
"""
import json, os, subprocess, sys, tempfile
from datetime import datetime, timezone
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import higgsfield_aprobado as ha
AHORA = datetime(2026, 11, 13, 10, 0, tzinfo=timezone.utc); AHORA_TXT = AHORA.isoformat()
PROPUESTA = {"id": "h1", "proyecto": "demo", "pieza": "intro", "modelo": "seedance-2.0",
             "comando": ["higgsfield", "generate", "seedance_2_0", "--duration", "5"],
             "tomas": 1, "creditos_estimados": 10, "motivo": "pieza de prueba"}
GUARDIA = os.path.join(ha.RAIZ, "deploy", "nodo", "higgsfield-guardia.sh")
def _correr(**cambios):
    estado = {"llamadas": 0, "gastos": []}
    def lanzar(argv, entorno=None):
        estado.update(llamadas=estado["llamadas"] + 1, argv=argv, entorno=entorno)
        return {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""}
    datos = dict(propuestas=[PROPUESTA], aprobaciones={}, gastos=[], limites={"demo": 100}, lanzar=lanzar,
                 hay_cli=lambda _n: True, hay_sesion=lambda: True, anotar=estado["gastos"].append, ahora=AHORA,
                 base=tempfile.mkdtemp(prefix="hf-prueba-"))
    datos.update(cambios)
    return ha.ejecutar("h1", **datos), estado  # type: ignore[arg-type]
def _aprobada(**cambios):
    cambios.setdefault("aprobaciones", {"h1": ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA)})
    return _correr(**cambios)
def _guardia(tmp, *args, aprobacion=None, ident=None):
    base = os.path.join(tmp, "starseed_memory_root", "produccion", "higgsfield"); os.makedirs(base, exist_ok=True)
    if aprobacion is not None:
        with open(os.path.join(base, "aprobaciones.json"), "w", encoding="utf-8") as f: json.dump({aprobacion["id"]: aprobacion}, f)
    entorno = dict(os.environ, STARSEED_REPO=tmp, HIGGSFIELD_REAL="echo")
    if ident is not None: entorno["HIGGSFIELD_APROBACION"] = ident
    return subprocess.run(["bash", GUARDIA, *args], capture_output=True, text=True, env=entorno)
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
def test_al_cien_por_ciento_del_presupuesto_del_proyecto_se_para():
    r, e = _aprobada(gastos=[{"proyecto": "demo", "creditos": 100, "cuando": AHORA_TXT}])
    assert not r["ok"] and "presupuesto" in r["motivo"] and e["llamadas"] == 0
def test_al_ochenta_del_proyecto_avisa_y_ejecuta():
    r, e = _aprobada(gastos=[{"proyecto": "demo", "creditos": 80, "cuando": AHORA_TXT}])
    assert r["ok"] and "80" in r["aviso"] and e["llamadas"] == 1
def test_ejecuta_una_vez_anota_gasto_real_y_pasa_la_aprobacion():
    r, e = _aprobada()
    assert r["ok"] and r["creditos"] == 7.5 and r["reintentado"] is False and e["llamadas"] == 1
    assert e["gastos"] == [{"id": "h1", "proyecto": "demo", "pieza": "intro", "creditos": 7.5, "cuando": AHORA_TXT, "codigo": 0}]
    assert e["entorno"] == {"HIGGSFIELD_APROBACION": "h1"} and ha.hash_comando(e["argv"]) == ha.hash_comando(PROPUESTA["comando"])
def test_sin_cli_o_sin_sesion_devuelve_motivo_sin_fallar():
    r, e = _aprobada(hay_cli=lambda _n: None)
    assert not r["ok"] and "no está instalado" in r["motivo"] and e["llamadas"] == 0
    r, e = _aprobada(hay_sesion=lambda: False)
    assert not r["ok"] and "sesión" in r["motivo"] and e["llamadas"] == 0
def test_la_sesion_es_account_status_por_cli():
    r, _ = _aprobada(hay_sesion=None, transacciones=[], consultar=lambda: {"codigo": 0, "stdout": '{"credits": 100}', "stderr": ""})
    assert r["ok"]
    r, e = _aprobada(hay_sesion=None, transacciones=[], consultar=lambda: {"codigo": 1, "stdout": "", "stderr": "sin sesión"})
    assert not r["ok"] and "sesión" in r["motivo"] and e["llamadas"] == 0
def test_ejecutar_lee_y_escribe_en_disco():
    with tempfile.TemporaryDirectory() as base:
        with open(os.path.join(base, "propuestas.json"), "w", encoding="utf-8") as f: json.dump([PROPUESTA], f)
        ha.guardar_aprobacion(ha.aprobar(PROPUESTA, "Maggasukha", ahora=AHORA), base=base)
        with open(os.path.join(base, "presupuestos.json"), "w", encoding="utf-8") as f: json.dump({"proyectos": {"demo": {"creditos": 100}}}, f)
        r = ha.ejecutar("h1", base=base, hay_cli=lambda _n: True, hay_sesion=lambda: True, ahora=AHORA,
                        lanzar=lambda a: {"codigo": 0, "stdout": '{"credits": 7.5}', "stderr": ""})
        assert r["ok"]
        with open(os.path.join(base, "gasto.jsonl"), encoding="utf-8") as f: linea = json.loads(f.read().strip())
        assert (linea["creditos"], linea["proyecto"]) == (7.5, "demo")
def test_presupuesto_mensual_avisa_al_ochenta_y_para_al_cien():
    r, _ = _aprobada(cuenta={"creditos_mes": 100}, limites={"demo": 1000}, gastos=[{"proyecto": "demo", "creditos": 80, "cuando": AHORA_TXT}])
    assert r["ok"] and "mensual" in r["aviso"] and "80" in r["aviso"]
    r, e = _aprobada(cuenta={"creditos_mes": 100}, limites={"demo": 1000}, gastos=[{"proyecto": "demo", "creditos": 100, "cuando": AHORA_TXT}])
    assert not r["ok"] and "mensual" in r["motivo"] and e["llamadas"] == 0
def test_el_gasto_real_de_transactions_manda_y_avisa():
    r, _ = _aprobada(cuenta={"creditos_mes": 1000}, limites={"demo": 1000},
                     gastos=[{"proyecto": "demo", "creditos": 5, "cuando": AHORA_TXT}],
                     transacciones=[{"created_at": AHORA_TXT, "credits": -25}])
    assert r["ok"] and "no coincide" in r["aviso"] and "manda Higgsfield" in r["aviso"]
def test_guardia_sin_id_o_id_inexistente_bloquea():
    with tempfile.TemporaryDirectory() as tmp:
        assert _guardia(tmp, "generate", "create", "--prompt", "hola").returncode == 3
        assert _guardia(tmp, "generate", "create", ident="fantasma").returncode == 3
def test_guardia_orden_distinta_bloquea_y_la_misma_pasa():
    aprobacion = ha.aprobar(dict(PROPUESTA, comando=["higgsfield", "generate", "create", "--prompt", "hola"]), "Maggasukha", ahora=AHORA)
    with tempfile.TemporaryDirectory() as tmp:
        assert _guardia(tmp, "generate", "create", "--prompt", "otra", aprobacion=aprobacion, ident="h1").returncode == 3
        r = _guardia(tmp, "generate", "create", "--prompt", "hola", aprobacion=aprobacion, ident="h1")
        assert r.returncode == 0 and "create" in r.stdout
        assert _guardia(tmp, "assets", "delete", "x").returncode == 3
        assert _guardia(tmp, "account", "status", "--json").returncode == 0
if __name__ == "__main__":
    pruebas = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    fallos = 0
    for nombre, funcion in pruebas:
        try: funcion(); print("  ok   %s" % nombre)
        except Exception as error:
            fallos += 1; print("  ROJO %s: %s: %s" % (nombre, type(error).__name__, error))
    print("\n%d passed, %d failed" % (len(pruebas) - fallos, fallos))
    raise SystemExit(1 if fallos else 0)
