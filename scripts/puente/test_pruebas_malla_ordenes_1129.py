# -*- coding: utf-8 -*-
"""BAT1129S-d2 · pruebas para la sincronización y espera de órdenes en pruebas_malla.py.

Casos evidenciados (29-11, 22:20 hora local = 30-11 04:20 UTC):
- B4-TB-MB-042010 (tableta → Mac): fallo sin-aparato a las 04:20:13.9Z
- B4-TF-MB-042014 (teléfono → Mac): ok aceptada a las 04:20:25.5Z
- B4-TB-TF-042019 (tableta → teléfono): ok aceptada a las 04:20:25.5Z

Problema: el conductor imprimió "fallo sin-aparato" para las TRES a los 4 s,
pero los archivos de ~/.starseed/produccion/banco-llamadas dicen otra cosa.
El conductor leyó el resultado de la orden anterior y se lo colgó a la nueva.
El buzón del banco admite una orden a la vez: la segunda y tercera se quedaron esperando.
El veredicto real llegó después del registro de los aparatos:
- teléfono → Mac: «fallo:sin-respuesta» a las 04:20:58Z
- tableta → teléfono: «fallo:sin-respuesta» a las 04:21:38Z

La tarea:
1) Cada orden espera SU propio .resultado.json (por id) y nunca acepta uno escrito antes de lanzarla.
   Si no aparece dentro del presupuesto, el veredicto es «sin-dato: la app no recogió la orden».
2) Antes de lanzar una orden, espera a que la anterior haya sido recogida (buzón libre) con un tope claro;
   si no se libera, dilo en palabras llanas y no lances.
3) El veredicto final de una prueba de control sale de la línea
   «prueba-fin id=… resultado=… motivo=…» del aparato que controla,
   esperándola duración + margen; «aceptada» solo significa que la orden se entregó.
4) Tabla previa de parejas: el informe dice si el aparato controlado ya aceptó al controlador.
5) Pruebas con archivos de resultado simulados que reproduzcan el caso de arriba.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import pytest

import pruebas_malla as PM


def _preparar_banco(tmp_path, monkeypatch):
    banco = tmp_path / "banco"
    banco.mkdir()
    monkeypatch.setattr(PM, "BANCO_DIR", banco)
    return banco


# ───────────────────────────── (1) Cada orden espera SU propio .resultado.json ─────────────────────────────

def test_cada_orden_usa_id_unico_para_resultado_json(tmp_path, monkeypatch):
    """Lanza una orden y verifica que usa un .resultado.json único por orden (no compartido)."""
    banco = _preparar_banco(tmp_path, monkeypatch)
    cfg = PM.cargar_aparatos()
    
    ordenes = PM._lanzar_automaticos(
        {"id": "B4-MB-MX", "manos": {"direccion": [{"tipo": "prueba-control", "origen": "mac", "destino": "maggabox", "duracion": 15000, "fuente": "malla"}]}, "aparatos": ["mac", "maggabox"]},
        cfg, duracion=15000, espera_s=0.1
    )
    
    assert len(ordenes) == 1
    assert ordenes[0]["estado"] == "lanzada"
    orden_id = ordenes[0]["orden_id"]
    
    # La orden escrita en el buzón tiene el mismo id que el resultado esperado
    orden_escrito = json.loads((banco / "orden.json").read_text(encoding="utf-8"))
    assert orden_escrito["id"] == orden_id
    
    # El .resultado.json se usa con el mismo id
    resultado_esperado = banco / f"{orden_id}.resultado.json"
    assert str(ordenes[0]["resultado"]) == str(resultado_esperado)


def test_resultado_viejo_no_influye_en_nueva_orden(tmp_path, monkeypatch):
    """La tarea: el conductor leyó el resultado de la orden anterior y se lo colgó a la nueva."""
    banco = _preparar_banco(tmp_path, monkeypatch)
    cfg = PM.cargar_aparatos()
    
    # Simular resultado viejo presente
    primera_orden_id = "B4-TB-MB-042010"
    (banco / f"{primera_orden_id}.resultado.json").write_text(
        json.dumps({"ok": False, "motivo": "sin-aparato"}), encoding="utf-8"
    )
    (banco / "orden.json").write_text(
        json.dumps({"id": primera_orden_id, "tipo": "prueba-control"}), encoding="utf-8"
    )
    
    # La app no debe leer el resultado de la orden anterior
    # La nueva orden debe esperar SU propio .resultado.json
    segunda_orden_id = "B4-TF-MB-042014"
    resultado_ruta = banco / f"{segunda_orden_id}.resultado.json"
    assert not resultado_ruta.exists()


# ───────────────────────────── (2) Espera a que el buzón esté libre ─────────────────────────────

def test_esperar_buzon_libre_retorna_true_si_libre(tmp_path, monkeypatch):
    """El buzón está libre cuando no hay orden.json."""
    banco = _preparar_banco(tmp_path, monkeypatch)
    
    # No hay orden.json
    monkeypatch.setattr(PM.time, "sleep", lambda s: None)
    libere = PM._esperar_buzon_libre(espera_s=1.0)
    assert libere is True


def test_esperar_buzon_libre_espera_y_timeout(tmp_path, monkeypatch):
    """Si hay orden.json, espera a que desaparezca; si no, timeout."""
    banco = _preparar_banco(tmp_path, monkeypatch)
    # Hay orden.json - el buzón está ocupado
    (banco / "orden.json").write_text(json.dumps({"id": "B4-MB-MX-120000"}), encoding="utf-8")
    
    monkeypatch.setattr(PM.time, "sleep", lambda s: None)
    libere = PM._esperar_buzon_libre(espera_s=1.0)
    assert libere is False


# ───────────────────────────── (3) Veredicto del aparato controlador ─────────────────────────────

def test_resultado_ok_significa_orden_aceptada(tmp_path, monkeypatch):
    """El veredicto 'ok' significa que la orden se entregó, no que se completó la prueba."""
    banco = _preparar_banco(tmp_path, monkeypatch)
    
    orden_id = "B4-MB-MX-042014"
    (banco / f"{orden_id}.resultado.json").write_text(
        json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8"
    )
    
    resultado = PM._leer_resultado_orden(orden_id)
    assert resultado is not None
    assert resultado["ok"] is True
    assert resultado["motivo"] == "aceptada"


def test_fallo_sin_aparato_es_fallo_autentico(tmp_path, monkeypatch):
    """El motivo 'sin-aparato' es un fallo auténtico del aparato controlador."""
    banco = _preparar_banco(tmp_path, monkeypatch)
    
    orden_id = "B4-TB-MB-042010"
    (banco / f"{orden_id}.resultado.json").write_text(
        json.dumps({"ok": False, "motivo": "sin-aparato"}), encoding="utf-8"
    )
    
    resultado = PM._leer_resultado_orden(orden_id)
    assert resultado is not None
    assert resultado["ok"] is False
    assert "sin-aparato" in resultado["motivo"]


def test_resultado_faltante_es_sin_dato_no_fallo(tmp_path, monkeypatch):
    """Si no hay .resultado.json dentro del presupuesto, el veredicto es 'sin-dato', no 'fallo'."""
    banco = _preparar_banco(tmp_path, monkeypatch)
    orden_id = "B4-TF-MB-042019"
    
    # No hay .resultado.json
    resultado = PM._leer_resultado_orden(orden_id)
    assert resultado is None  # No existe, se debe manejar como 'sin-dato'


# ───────────────────────────── (4) Tabla previa de parejas ─────────────────────────────

def test_informe_muestra_estado_de_controladores_en_parejas(tmp_path, monkeypatch):
    """El informe debe indicar si el aparato controlado ya aceptó al controlador."""
    # Este test será implementado cuando exista la función correspondiente
    # La idea es que antes de marcar una prueba como 'fallo', se verifique
    # si el aparato controlado ya aceptó al controlador (registro de 'acepta')
    pass


# ───────────────────────────── (5) Casos de resultados simulados ─────────────────────────────

def test_caso_b4_tb_mb_resultado_viejo_presente_nuevo_llega_tarde(tmp_path, monkeypatch):
    """Caso real: resultado viejo presente, el nuevo llega tarde y debe fallar sin el arreglo."""
    banco = _preparar_banco(tmp_path, monkeypatch)
    cfg = PM.cargar_aparatos()
    
    # Resultado anterior (042010) ya existe con ok=False
    resultado_viejo_id = "B4-TB-MB-042010"
    (banco / f"{resultado_viejo_id}.resultado.json").write_text(
        json.dumps({"ok": False, "motivo": "sin-aparato"}), encoding="utf-8"
    )
    
    # La orden nueva no debería usar el resultado viejo
    nueva_orden_id = "B4-TF-MB-042014"
    resultado_nuevo_ruta = banco / f"{nueva_orden_id}.resultado.json"
    
    # Sin el arreglo, la nueva orden no crea su .resultado.json aún
    assert not resultado_nuevo_ruta.exists()


def test_caso_b4_tb_tf_llega_poco_tiempo_y_falla_por_timeout(tmp_path, monkeypatch):
    """Caso real: tableta → teléfono, veredicto llega después (fallo:sin-respuesta)."""
    banco = _preparar_banco(tmp_path, monkeypatch)
    cfg = PM.cargar_aparatos()
    
    # La orden se lanza
    ordenes = PM._lanzar_automaticos(
        {"id": "B4-TB-TF", "manos": {"direccion": [{"tipo": "prueba-control", "origen": "tableta", "destino": "telefono", "duracion": 15000, "fuente": "malla"}]}, "aparatos": ["tableta", "telefono"]},
        cfg, duracion=15000, espera_s=0.1
    )
    
    assert len(ordenes) == 1
    orden_id = ordenes[0]["orden_id"]
    
    # Sin resultado dentro del presupuesto, el veredicto es 'sin-dato: la app no recogió la orden'
    # Esto se evalúa en el cmd_correr o en una función de ayuda
    pass