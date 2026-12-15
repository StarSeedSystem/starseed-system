#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para compuerta_evidencia.py — pieza U de automejora (BAP1127U)."""
import sys
sys.path.insert(0, "scripts/puente")

import libro_firmas
from compuerta_evidencia import evaluar_compuerta


def _firmador_falso(datos: bytes) -> str:
    return "firma_falsa"


def _verificador_falso(datos: bytes, firma: str, rol: str) -> bool:
    return firma == "firma_falsa"


def _libro_valido(sha: str = "abc123", version: str = "1.0.0") -> list[dict]:
    libro = []
    for rol in libro_firmas.ROLES:
        libro = libro_firmas.agregar(
            libro, version, sha, rol, "a" * 64, 1000, _firmador_falso
        )
    return libro


def test_todo_en_orden_devuelve_lista_para_aprobar():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": True, "total": 10, "fallos": 0},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": True, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "lista-para-aprobar"
    assert resultado["faltas"] == []
    assert resultado["puede_aprobar_el_sistema"] is False


def test_bateria_no_verde_bloquea():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": False, "total": 10, "fallos": 0},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": True, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "bloqueada"
    assert "La batería de pruebas no está en verde." in resultado["faltas"]
    assert resultado["puede_aprobar_el_sistema"] is False


def test_bateria_con_fallos_bloquea():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": True, "total": 10, "fallos": 2},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": True, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "bloqueada"
    assert "La batería de pruebas no está en verde." in resultado["faltas"]


def test_falta_plataforma_mac_bloquea():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": True, "total": 10, "fallos": 0},
        "plataformas": [
            {"id": "linux", "ok": True, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "bloqueada"
    assert "Falta confirmar en mac." in resultado["faltas"]


def test_plataforma_ok_falso_bloquea():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": True, "total": 10, "fallos": 0},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": False, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "bloqueada"
    assert "Falta confirmar en linux." in resultado["faltas"]


def test_fps_bajo_15_bloquea():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": True, "total": 10, "fallos": 0},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": True, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 10.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "bloqueada"
    assert "android rinde 10.0 fps; el mínimo es 15." in resultado["faltas"]


def test_fps_nulo_no_penaliza():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": True, "total": 10, "fallos": 0},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": None},
            {"id": "linux", "ok": True, "fps": None},
            {"id": "android", "ok": True, "fps": None},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "lista-para-aprobar"
    assert resultado["faltas"] == []


def test_falta_firma_rol_requerido_bloquea():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": True, "total": 10, "fallos": 0},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": True, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    # Libro sin firma de supervisor (requerido por defecto)
    libro = []
    for rol in ("pruebas", "malla", "produccion"):  # falta supervisor
        libro = libro_firmas.agregar(libro, "1.0.0", "abc123", rol, "a" * 64, 1000, _firmador_falso)

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "bloqueada"
    assert "Falta la firma de supervisor." in resultado["faltas"]


def test_libro_roto_bloquea():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": True, "total": 10, "fallos": 0},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": True, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()
    # Romper la cadena modificando una entrada
    libro[1]["prev"] = "hash_incorrecto"

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "bloqueada"
    assert any("El libro de firmas está roto en la entrada 1" in f for f in resultado["faltas"])


def test_campos_faltantes_en_version_bloquea():
    version = {"sha": "abc123"}  # falta version
    evidencia = {
        "bateria": {"verde": True, "total": 10, "fallos": 0},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": True, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "bloqueada"
    assert any("version" in f.lower() or "campo" in f.lower() for f in resultado["faltas"])


def test_campos_faltantes_en_evidencia_bloquea():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": True, "total": 10},  # falta fallos
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": True, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "bloqueada"
    assert any("fallos" in f.lower() or "campo" in f.lower() for f in resultado["faltas"])


def test_dos_faltas_aparecen_ambas():
    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": False, "total": 10, "fallos": 1},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": False, "fps": 55.0},  # ok falso
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_falso)

    assert resultado["estado"] == "bloqueada"
    assert "La batería de pruebas no está en verde." in resultado["faltas"]
    assert "Falta confirmar en linux." in resultado["faltas"]
    assert len(resultado["faltas"]) >= 2


def test_verificador_firma_falso_bloquea():
    def _verificador_siempre_falso(datos: bytes, firma: str, rol: str) -> bool:
        return False

    version = {"sha": "abc123", "version": "1.0.0"}
    evidencia = {
        "bateria": {"verde": True, "total": 10, "fallos": 0},
        "plataformas": [
            {"id": "mac", "ok": True, "fps": 60.0},
            {"id": "linux", "ok": True, "fps": 55.0},
            {"id": "android", "ok": True, "fps": 30.0},
        ],
        "tiempo_s": 120.5,
    }
    libro = _libro_valido()

    resultado = evaluar_compuerta(version, evidencia, libro, _verificador_siempre_falso)

    assert resultado["estado"] == "bloqueada"
    # La verificación de cadena falla en la primera entrada (firma inválida)
    assert "El libro de firmas está roto en la entrada 0." in resultado["faltas"]


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])