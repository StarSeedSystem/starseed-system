# -*- coding: utf-8 -*-
"""PRU1128B · correcciones de la revisión: ids únicos por orden, buzón sin órdenes huérfanas, espera del espejo y
criterios de B4 medibles (sin dato ≠ fallo)."""
from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import generar_bateria_1128 as GEN  # noqa: E402
import pruebas_malla as PM  # noqa: E402
from test_pruebas_malla_pru1128b import (  # noqa: E402
    ID_BOX,
    ID_MAC,
    PRUEBA_B4,
    _ahora_iso,
    _Ejecutor,
    _EjecutorVivo,
    _orden_escrita,
    _preparar,
)


class _Reloj:
    """Sustituye al módulo `time` de pruebas_malla: el tiempo solo avanza al dormir (nada espera de verdad)."""

    def __init__(self, al_dormir=None):
        self.t = 0.0
        self.al_dormir = al_dormir
        self.llamadas = 0

    def monotonic(self) -> float:
        return self.t

    def time(self) -> float:
        return 1_800_000_000.0 + self.t

    def sleep(self, s: float) -> None:
        self.t += max(0.0, s)
        self.llamadas += 1
        if self.al_dormir:
            self.al_dormir(self)


def _log_mac(tmp_path) -> Path:
    return tmp_path / "maclogs" / "enlaces.log"


# ───────────────────────── (1) id único por ejecución ─────────────────────────
def test_id_de_orden_es_unico_por_ejecucion_y_valido(monkeypatch):
    monkeypatch.setattr(PM, "_IDS_USADOS", set())
    monkeypatch.setattr(PM, "_ahora_utc", lambda: datetime(2026, 11, 29, 4, 5, 6, tzinfo=timezone.utc))
    a, b = PM._id_orden("B4-MB-MX"), PM._id_orden("B4-MB-MX")  # mismo segundo: no se repite
    assert a == "B4-MB-MX-040506" and b != a and re.fullmatch(r"B4-MB-MX-\d{6}", b)
    seg = PM._id_orden("B4-MB-MX", 1)
    assert seg not in (a, b) and PM._RE_NOMBRE.match(seg) and len(seg) <= 64


def test_dos_rondas_de_la_misma_prueba_lanzan_ordenes_con_ids_distintos(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    monkeypatch.setattr(PM, "_IDS_USADOS", set())
    monkeypatch.setattr(PM, "ESPERA_BUZON_LIBRE_S", 0.2)  # BAT1129S: tope corto en ensayo
    assert PM.main(["empezar", "B4-MB-MX"]) == 0
    primera = _orden_escrita()["id"]
    # la app de mentira recoge la primera (deja su resultado): buzón libre
    (PM.BANCO_DIR / f"{primera}.resultado.json").write_text(json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8")
    assert PM.main(["empezar", "B4-MB-MX"]) == 0
    segunda = _orden_escrita()["id"]
    assert primera != segunda  # el actor de la app no repite un id ya visto: con el mismo la 2.ª ronda no se ejecutaba
    assert all(re.fullmatch(r"B4-MB-MX-\d{6}", i) for i in (primera, segunda))


def test_la_orden_caduca_a_la_espera_mas_el_margen_no_a_los_300_s(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    PM._lanzar_automaticos(PRUEBA_B4, PM.cargar_aparatos(), espera_s=5.0)
    resta_ms = _orden_escrita()["caduca_ms"] - __import__("time").time() * 1000
    assert 20_000 < resta_ms <= (5 + PM.MARGEN_CADUCIDAD_S) * 1000 + 2_000


# ───────────────────────── (2) sin órdenes huérfanas ─────────────────────────
def test_retirar_orden_solo_borra_la_propia(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch)
    PM.BANCO_DIR.mkdir(parents=True)
    (PM.BANCO_DIR / "orden.json").write_text(json.dumps({"id": "otra-orden"}), encoding="utf-8")
    assert PM._retirar_orden("la-mia") is False and (PM.BANCO_DIR / "orden.json").exists()
    assert PM._retirar_orden("otra-orden") is True and not (PM.BANCO_DIR / "orden.json").exists()
    assert PM._retirar_orden("otra-orden") is False  # buzón ya vacío


def test_correr_con_la_app_sin_responder_deja_el_buzon_vacio(tmp_path, monkeypatch, capsys):
    pruebas = _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    monkeypatch.setattr(PM, "EJECUTOR_SSH", _Ejecutor("", 255, "no route"))
    reloj = _Reloj()
    monkeypatch.setattr(PM, "time", reloj)
    PM.main(["correr", "B4-MB-MX", "--espera", "3"])
    salida = capsys.readouterr().out
    assert "sin respuesta de la app de dirección" in salida and "orden retirada del buzón" in salida
    assert not (PM.BANCO_DIR / "orden.json").exists()  # si la app se despierta luego, no ejecuta un control con la prueba cerrada
    fin = [json.loads(x) for x in (pruebas / "registro.jsonl").read_text(encoding="utf-8").splitlines() if '"fin"' in x]
    assert "sin respuesta (retirada)" in fin[0]["nota"]
    assert fin[0]["resultado"] == "sin-dato" and "Resultado global: sin dato" in salida  # no se probó nada: no es fallo
    assert reloj.t < 10  # sin respuesta no se espera además el cierre ni el espejo


def test_lanzar_sin_respuesta_retira_la_orden(tmp_path, monkeypatch, capsys):
    _preparar(tmp_path, monkeypatch)
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 0.3)
    rc = PM.main(["lanzar", "ORD-1", "--origen", ID_MAC, "--destino", ID_BOX, "--duracion", "10000"])
    assert rc == 2 and "orden retirada del buzón" in capsys.readouterr().out
    assert not (PM.BANCO_DIR / "orden.json").exists()


# ───────────────────────── (4) espera del espejo ─────────────────────────
def test_el_margen_por_defecto_cubre_el_retraso_del_espejo_y_cabe_en_el_puente():
    assert PM.ESPERA_ESPEJO_S >= 25.0  # el espejo de la tableta llega a la Mac con unos 20 s de retraso
    assert PM.PRESUPUESTO_CORRER_S < 90.0


def _actor_que_acepta(tmp_path, visto: list[str], cierre_en: int | None):
    """La app de la Mac: acepta la orden al primer sueño y, si `cierre_en`, escribe el prueba-fin espejo en ese sueño."""

    def actor(reloj):
        if (PM.BANCO_DIR / "orden.json").exists() and not visto:
            oid = _orden_escrita()["id"]
            visto.append(oid)
            (PM.BANCO_DIR / f"{oid}.resultado.json").write_text(json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8")
            with _log_mac(tmp_path).open("a", encoding="utf-8") as f:
                f.write(f"{_ahora_iso()} web x · llamada · banco prueba-control fin id={oid} ok=true motivo=aceptada\n")
            reloj.hito = reloj.llamadas
        elif cierre_en is not None and visto and reloj.llamadas == reloj.hito + cierre_en:
            ahora = _ahora_iso()
            with _log_mac(tmp_path).open("a", encoding="utf-8") as f:
                f.write(f"{ahora} web (Maggaboard) {ahora} · web · llamada · banco prueba-fin id=abc12345 resultado=ok "
                        "motivo=ok destino=9a543488 dur=15 cuadros=120 latencia=80 informe=15000\n")

    return actor


def test_correr_espera_a_que_aparezca_el_cierre_en_el_registro_de_la_mac(tmp_path, monkeypatch, capsys):
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    monkeypatch.setattr(PM, "EJECUTOR_SSH", _EjecutorVivo())
    visto: list[str] = []
    reloj = _Reloj(_actor_que_acepta(tmp_path, visto, cierre_en=4))  # ~8 s después de aceptar llega el cierre espejo
    monkeypatch.setattr(PM, "time", reloj)
    PM.main(["correr", "B4-MB-MX", "--espera", "5"])
    salida = capsys.readouterr().out
    assert "cierre de la prueba visto en el registro de la Mac" in salida
    assert 6 < reloj.t < 25  # esperó al cierre, no el margen entero


def test_correr_sin_cierre_se_para_en_el_presupuesto_y_recoge_igual(tmp_path, monkeypatch, capsys):
    pruebas = _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    monkeypatch.setattr(PM, "EJECUTOR_SSH", _EjecutorVivo())
    visto: list[str] = []
    reloj = _Reloj(_actor_que_acepta(tmp_path, visto, cierre_en=None))
    monkeypatch.setattr(PM, "time", reloj)
    PM.main(["correr", "B4-MB-MX", "--espera", "5"])
    salida = capsys.readouterr().out
    assert "sin línea «prueba-fin»" in salida and "Resultado global" in salida
    assert reloj.t < 90  # ≤ duración 15 s + margen 25 s, y nunca más que el presupuesto del puente
    fin = [json.loads(x) for x in (pruebas / "registro.jsonl").read_text(encoding="utf-8").splitlines() if '"fin"' in x]
    assert "sin prueba-fin" in fin[0]["nota"]


# ───────────────────────── (3) criterios de B4 medibles ─────────────────────────
def _criterios(pid: str) -> dict:
    return next(p for p in GEN.construir()["pruebas"] if p["id"] == pid)["criterios"]


# Formas REALES (enlaces.log de la Mac y control-neuronas.log), con el id de origen sustituido por 8 'a'.
AVISO_TEL = ("2026-11-29T04:12:13.790Z web (Maggaphone) 2026-11-29T04:11:39.514Z · web · llamada · banco control-aviso de=aaaaaaaa "
             "tipo=abrir-sesion estado=abierta nivel=controlar alcance=total dentro=si centro=si sistema=no:ya-lo-dice-la-notificacion-nat")
SESION_TEL = ("2026-11-29T04:12:13.790Z web (Maggaphone) 2026-11-29T04:11:39.454Z · nativa · control-sesion · inicio de=aaaaaaaa "
              "nivel=controlar alcance=total")
CIERRE_ACTOR = "2026-11-29T04:12:30.000Z web 2026-11-29T04:12:29.900Z · llamada · banco prueba-control fin id=B4-MB-TF-041200 ok=true motivo=aceptada"
CIERRE_EJECUTOR = ("2026-11-29T04:12:31.000Z web (Maggaboard) 2026-11-29T04:12:30.800Z · web · llamada · banco prueba-control fin "
                   "id=p1 destino=9a543488 dur=15 resultado=ok")
JSON_SESION = '{"ant":"x","detalle":"de=aaaaaaaa nivel=controlar alcance=total","ev":"sesion-abierta","h":"y","t":"2026-11-29T04:12:13.000Z"}'


def _eval(pid, lineas, fuentes):
    crit = _criterios(pid)
    return PM.evaluar_prueba(crit, lineas, fuentes, nombres={"mac": "MaggaBook", "tableta": "Maggaboard", "telefono": "Maggaphone", "maggabox": "Maggabox"})


def test_b4_mac_a_telefono_se_mide_con_lo_que_si_queda_registrado():
    ev = _eval("B4-MB-TF", {"mac": [CIERRE_ACTOR], "telefono": [AVISO_TEL, SESION_TEL]}, {"mac": "local", "telefono": "espejo-mac"})
    assert ev["global"] == "ok" and ev["aparatos"]["telefono"]["estado"] == "ok"


def test_b4_origen_remoto_se_mide_por_su_cierre_en_el_espejo():
    ev = _eval("B4-TB-MB", {"tableta": [CIERRE_EJECUTOR], "mac": [JSON_SESION]}, {"tableta": "espejo-mac", "mac": "local"})
    assert ev["aparatos"]["tableta"]["estado"] == "ok" and ev["aparatos"]["mac"]["estado"] == "ok" and ev["global"] == "ok"


def test_b4_destino_mac_con_fuente_espejo_es_sin_dato_con_motivo_y_nunca_fallo():
    ev = _eval("B4-TB-MB", {"tableta": [CIERRE_EJECUTOR], "mac": [CIERRE_ACTOR]}, {"tableta": "espejo-mac", "mac": "espejo"})
    mac = ev["aparatos"]["mac"]
    assert mac["estado"] == "sin-dato" and "control-neuronas.log" in mac["motivo"] and mac["no_medido"]
    assert ev["global"] != "fallo" and any("control-neuronas.log" in f for f in ev["faltas"])


def test_b4_destino_mac_con_control_neuronas_y_sin_sesion_si_es_fallo():
    otra = '{"detalle":"leer-estado de=aaaaaaaa resultado=rechazo:parada-nativa","ev":"orden","t":"2026-11-29T04:12:13.000Z"}'
    ev = _eval("B4-TB-MB", {"tableta": [CIERRE_EJECUTOR], "mac": [otra]}, {"tableta": "espejo-mac", "mac": "local"})
    assert ev["aparatos"]["mac"]["estado"] == "fallo"  # aquí SÍ se podía medir y la sesión no se abrió


def test_b4_destino_tableta_sin_lineas_es_sin_dato_no_fallo():
    ev = _eval("B4-MB-TB", {"mac": [CIERRE_ACTOR], "tableta": []}, {"mac": "local", "tableta": "sin-acceso"})
    assert ev["aparatos"]["tableta"]["estado"] == "sin-dato" and ev["global"] == "parcial"


def test_b4_no_exige_lo_que_ninguna_fuente_trae():
    texto = json.dumps([_criterios(p["id"]) for p in GEN.construir()["pruebas"] if p["bloque"] == "B4"], ensure_ascii=False)
    assert "control-sesion.*inicio de=" not in texto  # el lado que controla no escribe esa línea
    assert '"orden"' not in texto.replace('\\"', '"')  # los "ev":"orden" solo salen en el control-neuronas.log del propio aparato
    for p in GEN.construir()["pruebas"]:
        if p["bloque"] != "B4":
            continue
        d = p["manos"]["direccion"][0]["destino"]
        crit = p["criterios"][d]
        if d in GEN.ANDROID:  # solo llegan por el espejo de la Mac: nada del control-neuronas.log del aparato
            assert "debe_nativo" not in crit and not any("sesion-abierta" in x for x in crit["debe"])
        else:  # Mac y Maggabox: sesion-abierta solo donde hay control-neuronas.log (local o ssh)
            assert crit["debe"] == [] and any("sesion-abierta" in x for x in crit["debe_nativo"])
        for pats in crit.values():
            for x in pats:
                re.compile(x)


def test_la_bateria_en_disco_sigue_al_dia_con_el_generador():
    actual = json.loads(GEN.SALIDA.read_text(encoding="utf-8"))
    assert actual == GEN.construir()
