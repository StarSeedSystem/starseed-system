"""BKL1214: el aprobador automático no borra el estado si no pudo leerlo."""
from __future__ import annotations

import json
import os
import sys

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import aprobador_automatico as AA


def _decision(tid="T1"):
    return {
        "tid": tid,
        "accion": "reservar_alex",
        "estado": "esperando_aprobacion",
        "motivo": "revisar el cambio",
        "contexto": {},
    }


def test_estado_ilegible_no_se_reescribe(tmp_path, monkeypatch):
    estado = tmp_path / "aprobador-automatico.json"
    original = b'{historial roto\n'
    estado.write_bytes(original)
    monkeypatch.setattr(AA, "ESTADO", str(estado))

    resultado = AA.aplicar([_decision()])

    assert resultado == ["error: estado ilegible; no se escribe"]
    assert estado.read_bytes() == original


def test_estado_valido_aplica_la_decision_y_conserva_el_historial(tmp_path, monkeypatch):
    estado = tmp_path / "aprobador-automatico.json"
    estado.write_text(
        json.dumps({"reservadas_avisadas": {"T0": "motivo previo"}}),
        encoding="utf-8",
    )
    monkeypatch.setattr(AA, "ESTADO", str(estado))

    resultado = AA.aplicar([_decision("T1")])

    guardado = json.loads(estado.read_text(encoding="utf-8"))
    assert resultado == ["T1 espera a Maggasukha — revisar el cambio"]
    assert guardado["reservadas_avisadas"] == {
        "T0": "motivo previo",
        "T1": "revisar el cambio",
    }


def test_estado_ausente_empieza_vacio(tmp_path, monkeypatch):
    estado = tmp_path / "aprobador-automatico.json"
    monkeypatch.setattr(AA, "ESTADO", str(estado))

    resultado = AA.aplicar([_decision("T1")])

    guardado = json.loads(estado.read_text(encoding="utf-8"))
    assert resultado == ["T1 espera a Maggasukha — revisar el cambio"]
    assert guardado["reservadas_avisadas"] == {"T1": "revisar el cambio"}
