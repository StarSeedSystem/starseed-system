# -*- coding: utf-8 -*-
"""BAT1129S · la batería espera el resultado de SU orden, respeta el buzón y decide con el aparato.

Caso real que motivó el arreglo: tres pruebas seguidas, un resultado viejo presente y el nuevo
llegando tarde. El conductor le colgó a una orden el resultado de la anterior y dio «fallo».
"""
from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pruebas_malla as PM  # noqa: E402

UUID_MAC = "62d50afc-6354-414c-9835-028f525b9d4a"
UUID_BOX = "9a543488-7ba5-4a78-aba4-932b0c2aab5f"
UUID_TAB = "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7"
NOMBRES = {"mac": "MaggaBook", "maggabox": "Maggabox", "tableta": "Maggaboard", "telefono": "Maggaphone"}


def _cfg() -> dict:
    return {
        "mac": {"nombre": "MaggaBook", "neurona": UUID_MAC},
        "maggabox": {"nombre": "Maggabox", "neurona": UUID_BOX},
        "tableta": {"nombre": "Maggaboard", "neurona": UUID_TAB},
        "telefono": {"nombre": "Maggaphone", "neurona": None},
    }


class _Reloj:
    """Sustituye a `time` en pruebas_malla: solo avanza al dormir y llama al actor."""

    def __init__(self, al_dormir=None):
        self.t = 0.0
        self.al_dormir = al_dormir

    def monotonic(self) -> float:
        return self.t

    def time(self) -> float:
        return 1_800_000_000.0 + self.t

    def sleep(self, s: float) -> None:
        self.t += max(0.0, s)
        if self.al_dormir:
            self.al_dormir(self)


# ───────────────── (1) cada orden espera SU resultado y nunca hereda el anterior ─────────────────
def test_resultado_escrito_antes_de_lanzar_no_vale(tmp_path):
    ruta = tmp_path / "p1.resultado.json"
    ruta.write_text(json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8")
    os.utime(ruta, (1000, 1000))
    assert PM.resultado_vigente(ruta, no_antes_de=2000.0) is None  # escrito ANTES: no se hereda
    vigente = PM.resultado_vigente(ruta, no_antes_de=500.0)
    assert vigente is not None and vigente["motivo"] == "aceptada"


def test_espera_ignora_el_viejo_y_acepta_el_nuevo_cuando_llega_tarde(tmp_path, monkeypatch):
    ruta = tmp_path / "p1.resultado.json"
    ruta.write_text(json.dumps({"ok": False, "motivo": "sin-aparato"}), encoding="utf-8")
    os.utime(ruta, (1000, 1000))
    intentos = {"n": 0}

    def actor(_reloj):
        intentos["n"] += 1
        if intentos["n"] == 1:  # el resultado bueno llega en el primer sueño, tarde
            ruta.write_text(json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8")
            ahora = datetime.now(timezone.utc).timestamp()
            os.utime(ruta, (ahora, ahora))

    monkeypatch.setattr(PM, "time", _Reloj(actor))
    datos = PM._esperar_resultado(ruta, 5.0, no_antes_de=2000.0)
    assert datos == {"ok": True, "motivo": "aceptada"}


# ───────────────── (2) antes de lanzar se espera a que el buzón quede libre ─────────────────
def test_buzon_ocupado_se_dice_y_no_se_lanza(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path)
    anterior = {"v": 1, "tipo": PM.ORDEN_PRUEBA_CONTROL, "id": "anterior"}
    (tmp_path / "orden.json").write_text(json.dumps(anterior), encoding="utf-8")
    libre, ocupante = PM.esperar_buzon_libre(0)
    assert not libre and ocupante == "anterior"
    rc = PM.main(["lanzar", "p1", "--origen", "neu", "--destino", "a" * 64])
    assert rc == 2
    assert "buzón sigue ocupado" in capsys.readouterr().out
    assert json.loads((tmp_path / "orden.json").read_text(encoding="utf-8"))["id"] == "anterior"


def test_buzon_libre_cuando_la_app_ya_recogio(tmp_path, monkeypatch):
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path)
    assert PM.esperar_buzon_libre(0) == (True, None)


# ───────────────── (3) el veredicto final sale de la línea del aparato ─────────────────
def test_aceptada_solo_significa_entregada():
    estado, texto = PM.veredicto_control(None, True, "", NOMBRES, "mac", "maggabox")
    assert estado == "aceptada" and "no llegó la línea final" in texto


def test_linea_final_ok_es_ok():
    linea = "2026-11-30T04:20:58.000Z web · banco prueba-fin id=p1 resultado=ok motivo=ok"
    assert PM.veredicto_control(linea, True, "", NOMBRES, "mac", "maggabox")[0] == "ok"


def test_linea_final_fallo_sin_respuesta_es_fallo():
    linea = "2026-11-30T04:21:38.000Z web · banco prueba-fin id=p1 resultado=fallo motivo=fallo:sin-respuesta"
    estado, texto = PM.veredicto_control(linea, True, "", NOMBRES, "tableta", "telefono")
    assert estado == "fallo" and "sin-respuesta" in texto and "Maggaphone" in texto


def test_sin_resultado_no_se_hereda_ningun_motivo():
    estado, texto = PM.veredicto_control(None, False, "sin-aparato", NOMBRES, "mac", "maggabox")
    assert estado == "pendiente-persona" and "acepta MaggaBook en Maggabox" in texto
    estado, texto = PM.veredicto_control(None, False, "", NOMBRES, "mac", "maggabox")
    assert estado == "sin-dato" and "la app no recogió la orden" in texto


# ───────────────── (4) tabla previa de parejas ─────────────────
def test_parejas_aceptadas_desde_el_registro_del_aparato_controlado():
    lineas = {"maggabox": [f'{{"ev":"sesion-abierta","detalle":"de={UUID_MAC[:8]} nivel=controlar"}}']}
    pares = PM.parejas_aceptadas_de_lineas(lineas, _cfg())
    assert ("mac", "maggabox") in pares
    md = PM.formatear_tabla_parejas_previas([("mac", "maggabox"), ("tableta", "telefono")], pares, NOMBRES)
    assert "Maggabox ya aceptó a MaggaBook como controlador" in md
    assert "pendiente de la persona: acepta Maggaboard en Maggaphone con su código" in md


def test_aviso_previo_si_la_pareja_aun_no_consta(tmp_path, monkeypatch):
    monkeypatch.setattr(PM, "MAC_LOGS", tmp_path)
    monkeypatch.setattr(PM, "DATOS_APP", tmp_path)
    assert "no consta todavía" in (PM.aviso_pareja("mac", "maggabox", _cfg()) or "")
    (tmp_path / "control-neuronas.log").write_text(
        f'{{"ev":"sesion-abierta","detalle":"de={UUID_BOX[:8]} nivel=controlar"}}', encoding="utf-8"
    )
    assert PM.aviso_pareja("maggabox", "mac", _cfg()) is None


# ───────────────── caso real: sin resultado, «sin dato» y no un motivo heredado ─────────────────
def _preparar(tmp_path, monkeypatch):
    pruebas = tmp_path / "pruebas"
    pruebas.mkdir()
    (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [{
        "id": "B4-MB-MB", "bloque": "B4", "ronda": 4, "titulo": "Control MaggaBook",
        "aparatos": ["mac"], "antena": "malla", "par": "mac→mac", "pasos": ["x"],
        "manos": {"persona": [], "direccion": [
            {"tipo": "prueba-control", "origen": "mac", "destino": "mac", "duracion": 15000, "fuente": "malla"}]},
        "criterios": {"mac": {"debe": ["hola"], "no_debe": []}},
    }]}), encoding="utf-8")
    (tmp_path / "datos").mkdir()
    (tmp_path / "maclogs").mkdir()
    monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
    monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
    monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
    monkeypatch.setattr(PM, "APARATOS_JSON", pruebas / "aparatos.json")
    monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
    monkeypatch.setattr(PM, "MAC_LOGS", tmp_path / "maclogs")
    monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
    monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: adb no disponible"])
    return pruebas


def test_correr_sin_resultado_cierra_sin_dato_y_lo_dice(tmp_path, monkeypatch, capsys):
    pruebas = _preparar(tmp_path, monkeypatch)
    rc = PM.main(["correr", "B4-MB-MB", "--espera", "0", "--margen", "0", "--sin-cerrar"])
    assert rc == 2
    assert "sin-dato: la app no recogió la orden" in capsys.readouterr().out
    assert not (pruebas / "registro.jsonl").read_text(encoding="utf-8").count('"tipo":"fin"')
