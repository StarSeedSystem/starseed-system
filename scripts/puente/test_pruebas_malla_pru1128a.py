#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PRU1128A · test (iv) pytest end-to-end: cmd_lanzar contra carpeta temporal con actor de ensayo que deja .resultado.json → devuelve 0."""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pruebas_malla as PM  # noqa: E402

HUELLA = "a" * 64


def _preparar(tmp_path, monkeypatch):
    pruebas = tmp_path / "pruebas"
    pruebas.mkdir()
    (pruebas / "bateria.json").write_text(
        json.dumps({"pruebas": [{"id": "B1-MT-A1", "titulo": "Uno"}]}),
        encoding="utf-8",
    )
    monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
    monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
    monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
    monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
    monkeypatch.setattr(PM, "MAC_LOGS", tmp_path / "maclogs")
    (tmp_path / "datos").mkdir()
    (tmp_path / "banco").mkdir()
    return pruebas


def test_lanzar_punta_a_punta_con_actor_de_ensayo_devuelve_cero(tmp_path, monkeypatch, capsys):
    """
    Ensayo de punta a punta:
    - cmd_lanzar escribe orden.json en el buzón del banco
    - Un 'actor de ensayo' (simulado) lee la orden, procesa y escribe <id>.resultado.json
    - cmd_lanzar espera y lee el resultado, devuelve 0 si ok=true
    """
    _preparar(tmp_path, monkeypatch)
    # Reducir tiempo de espera para que el test sea rápido
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 5.0)

    # Simular el actor de ensayo: cuando se escribe orden.json, crea el .resultado.json
    # Lo hacemos monkeypatchando time.sleep para que ejecute el actor de ensayo
    original_sleep = time.sleep

    def sleep_con_actor(segundos: float) -> None:
        # Verificar si existe orden.json y aún no existe resultado
        orden_path = tmp_path / "banco" / "orden.json"
        resultado_path = tmp_path / "banco" / "p1.resultado.json"
        if orden_path.exists() and not resultado_path.exists():
            try:
                orden = json.loads(orden_path.read_text(encoding="utf-8"))
                if orden.get("tipo") == "prueba-control" and orden.get("id") == "p1":
                    # Actor de ensayo: escribe el resultado
                    resultado_path.write_text(
                        json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8"
                    )
            except Exception:
                pass
        original_sleep(segundos)

    monkeypatch.setattr(time, "sleep", sleep_con_actor)

    # Ejecutar cmd_lanzar
    resultado = PM.main([
        "lanzar", "p1",
        "--origen", "neurona-test",
        "--destino", HUELLA,
        "--duracion", "60000",
        "--fuente", "auto",
    ])

    assert resultado == 0, f"Se esperaba código 0, se obtuvo {resultado}"
    out = capsys.readouterr().out
    assert "ok: aceptada" in out, f"Salida esperada no encontrada: {out}"


def test_lanzar_punta_a_punta_con_actor_rechazado_devuelve_uno(tmp_path, monkeypatch, capsys):
    """
    Ensayo de punta a punta con resultado rechazado:
    - El actor de ensayo escribe ok=false
    - cmd_lanzar debe devolver 1
    """
    _preparar(tmp_path, monkeypatch)
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 5.0)

    original_sleep = time.sleep

    def sleep_con_actor_rechazado(segundos: float) -> None:
        orden_path = tmp_path / "banco" / "orden.json"
        resultado_path = tmp_path / "banco" / "p2.resultado.json"
        if orden_path.exists() and not resultado_path.exists():
            try:
                orden = json.loads(orden_path.read_text(encoding="utf-8"))
                if orden.get("tipo") == "prueba-control" and orden.get("id") == "p2":
                    resultado_path.write_text(
                        json.dumps({"ok": False, "motivo": "sin-permiso"}), encoding="utf-8"
                    )
            except Exception:
                pass
        original_sleep(segundos)

    monkeypatch.setattr(time, "sleep", sleep_con_actor_rechazado)

    resultado = PM.main([
        "lanzar", "p2",
        "--origen", "neurona-test",
        "--destino", HUELLA,
        "--duracion", "60000",
        "--fuente", "auto",
    ])

    assert resultado == 1, f"Se esperaba código 1, se obtuvo {resultado}"
    out = capsys.readouterr().out
    assert "fallo: sin-permiso" in out, f"Salida esperada no encontrada: {out}"


def test_lanzar_valida_argumentos(tmp_path, monkeypatch):
    """Valida que cmd_lanzar rechaza argumentos inválidos antes de escribir orden.json."""
    _preparar(tmp_path, monkeypatch)

    # id inválido (con espacio)
    assert PM.main(["lanzar", "con espacio", "--origen", "neu", "--destino", HUELLA]) == 1
    assert not (tmp_path / "banco" / "orden.json").exists()

    # origen inválido
    assert PM.main(["lanzar", "p1", "--origen", "con/barra", "--destino", HUELLA]) == 1
    assert not (tmp_path / "banco" / "orden.json").exists()

    # destino inválido (no 64 hex)
    assert PM.main(["lanzar", "p1", "--origen", "neu", "--destino", "corto"]) == 1
    assert not (tmp_path / "banco" / "orden.json").exists()

    # duración fuera de rango
    assert PM.main(["lanzar", "p1", "--origen", "neu", "--destino", HUELLA, "--duracion", "5000"]) == 1
    assert not (tmp_path / "banco" / "orden.json").exists()
    assert PM.main(["lanzar", "p1", "--origen", "neu", "--destino", HUELLA, "--duracion", "130000"]) == 1
    assert not (tmp_path / "banco" / "orden.json").exists()

    # fuente inválida
    assert PM.main(["lanzar", "p1", "--origen", "neu", "--destino", HUELLA, "--fuente", "invalida"]) == 1
    assert not (tmp_path / "banco" / "orden.json").exists()


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])