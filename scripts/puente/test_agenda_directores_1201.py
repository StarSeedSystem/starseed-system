#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para agenda_directores.py (DIR1201A).

Cubre:
- Tipos de directores con sus ritmos propios
- Disparadores por hechos (cola pendiente 0 en curso, error, servicio caído, etc.)
- Enfriamiento y un solo reactivador a la vez
- Reactivador completo periódico aunque no haya alarmas
- Historial de reparaciones con aprendizaje (misma causa → adelanta comprobación)
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import time
from pathlib import Path

import pytest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import agenda_directores as AD


# ── utilidades de prueba ────────────────────────────────────────────────────────

def _estado_limpio():
    """Estado base para pruebas."""
    return {
        "ahora": 1000000.0,
        "colas": {"pendientes": 5, "en_curso": 0},
        "servicios": {"director": True, "gobernador": True, "mando": True, "nodo-metagenesis": True},
        "errores": [],
        "ultima_compilacion": 0,
        "ultimo_encargo": 0,
        "latidos": {"director": 999900, "gobernador": 999950},
        "historial_reparaciones": [],
    }


# ── pruebas de decisiones puras ────────────────────────────────────────────────

def test_tipos_director_definidos():
    """Todos los tipos de director esperados están definidos con su ritmo."""
    tipos = AD.TIPOS_DIRECTOR
    esperados = {"presidente", "produccion", "pruebas", "verificacion", "diseno",
                 "optimizador", "capacidad", "supervisores", "restauradores", "protectores"}
    assert esperados.issubset(set(tipos.keys())), "Faltan tipos de director"
    for nombre, cfg in tipos.items():
        assert "ritmo_s" in cfg and cfg["ritmo_s"] > 0
        assert "disparadores" in cfg and isinstance(cfg["disparadores"], list)
        assert "enfriamiento_s" in cfg and cfg["enfriamiento_s"] >= 0


def test_schedule_devuelve_ok_para_director_desconocido():
    """schedule("no-existe") devuelve {"ok": True, "mensaje": ...} sin fallar."""
    r = AD.DirectorSchedule().schedule("no-existe", _estado_limpio())
    assert r["ok"] is True
    assert "mensaje" in r
    assert "desconocido" in r["mensaje"].lower()


def test_schedule_no_dispara_si_enfriamiento_activo():
    """Un director en enfriamiento no se dispara aunque cumpla condiciones."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["ahora"] = 1000000.0
    # Primera vez: se dispara (cola pendientes > 0 y en_curso == 0)
    r1 = sched.schedule("produccion", estado)
    assert r1["ok"] is True
    assert r1.get("disparar") is True
    # Ejecutar trigger para que se registre el último disparo
    sched.trigger("produccion", estado, lambda t, e: {"ok": True})
    # Segunda vez inmediata: enfriamiento activo
    r2 = sched.schedule("produccion", estado)
    assert r2["ok"] is True
    assert r2.get("disparar") is False
    assert "enfriamiento" in r2.get("motivo", "").lower()


def test_schedule_dispara_por_cola_pendiente_sin_en_curso():
    """Disparador: cola con pendientes y 0 en curso."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["colas"] = {"pendientes": 3, "en_curso": 0}
    r = sched.schedule("produccion", estado)
    assert r["ok"] is True
    assert r.get("disparar") is True
    assert "cola" in r.get("motivo", "").lower()


def test_schedule_no_dispara_si_hay_en_curso():
    """Si hay tareas en curso, no dispara por cola."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["colas"] = {"pendientes": 5, "en_curso": 2}
    r = sched.schedule("produccion", estado)
    assert r["ok"] is True
    assert r.get("disparar") is False


def test_schedule_dispara_por_error():
    """Disparador: error en el sistema."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["errores"] = [{"tipo": "verificacion", "mensaje": "revisión falló"}]
    estado["colas"] = {"pendientes": 5, "en_curso": 2}  # en_curso > 0 para que no dispare por cola
    r = sched.schedule("verificacion", estado)
    assert r["ok"] is True
    assert r.get("disparar") is True
    assert "error" in r.get("motivo", "").lower()


def test_schedule_dispara_por_servicio_caido():
    """Disparador: servicio caído."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["servicios"] = {"director": False, "gobernador": True, "mando": True, "nodo-metagenesis": True}
    r = sched.schedule("restauradores", estado)
    assert r["ok"] is True
    assert r.get("disparar") is True
    assert "servicio" in r.get("motivo", "").lower() or "caid" in r.get("motivo", "").lower()


def test_schedule_dispara_por_compilacion_terminada():
    """Disparador: compilación terminada recientemente."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["ultima_compilacion"] = estado["ahora"] - 30  # hace 30s
    r = sched.schedule("optimizador", estado)
    assert r["ok"] is True
    assert r.get("disparar") is True
    assert "compil" in r.get("motivo", "").lower()


def test_schedule_dispara_por_encargo_integrado():
    """Disparador: encargo integrado recientemente."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["ultimo_encargo"] = estado["ahora"] - 60  # hace 1min
    r = sched.schedule("presidente", estado)
    assert r["ok"] is True
    assert r.get("disparar") is True
    assert "encargo" in r.get("motivo", "").lower() or "integr" in r.get("motivo", "").lower()


def test_schedule_dispara_por_latido_viejo():
    """Disparador: latido viejo (director no reporta)."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["latidos"] = {"director": estado["ahora"] - 500, "gobernador": estado["ahora"] - 10}
    r = sched.schedule("supervisores", estado)
    assert r["ok"] is True
    assert r.get("disparar") is True
    assert "latido" in r.get("motivo", "").lower() or "viejo" in r.get("motivo", "").lower()


def test_schedule_reactivador_completo_periodico():
    """El reactivador completo corre cada cierto tiempo aunque no haya alarmas."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["ahora"] = 1000000.0
    # Sin alarmas, pero pasó el tiempo del reactivador completo
    estado["ultimo_reactivador_completo"] = estado["ahora"] - AD.REACTIVADOR_COMPLETO_INTERVALO_S - 10
    r = sched.schedule("reactivador_completo", estado)
    assert r["ok"] is True
    assert r.get("disparar") is True
    assert "periodic" in r.get("motivo", "").lower() or "completo" in r.get("motivo", "").lower()


def test_schedule_no_dispara_reactivador_si_reciente():
    """Reactivador completo no dispara si fue reciente."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["ultimo_reactivador_completo"] = estado["ahora"] - 100
    r = sched.schedule("reactivador_completo", estado)
    assert r["ok"] is True
    assert r.get("disparar") is False


def test_un_solo_reactivador_a_la_vez():
    """Solo un reactivador puede estar en marcha a la vez (cerrojo)."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["colas"] = {"pendientes": 10, "en_curso": 0}
    # Primera llamada: dispara y marca en marcha
    r1 = sched.schedule("produccion", estado)
    assert r1.get("disparar") is True
    # Simular que el reactivador está en marcha
    estado["reactivador_en_marcha"] = True
    r2 = sched.schedule("verificacion", estado)
    assert r2.get("disparar") is False
    assert "ya hay" in r2.get("motivo", "").lower() or "en marcha" in r2.get("motivo", "").lower()


def test_historial_reparaciones_aprendizaje():
    """Cada reparación queda en historial con causa y arreglo; causa repetida adelanta comprobación."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["colas"] = {"pendientes": 5, "en_curso": 2}  # en_curso > 0 para que no dispare por cola
    estado["errores"] = [{"tipo": "build", "mensaje": "build falló"}]  # dispara error_build
    estado["historial_reparaciones"] = [
        {"causa": "cola_bloqueada", "arreglo": "reintentar_con_otro_proveedor", "t": 999000},
        {"causa": "cola_bloqueada", "arreglo": "reintentar_con_otro_proveedor", "t": 999500},
    ]
    # Misma causa repetida → adelanta comprobación (reduce ritmo efectivo)
    r = sched.schedule("produccion", estado)
    assert r["ok"] is True
    assert r.get("disparar") is True
    # Verificar que el ritmo efectivo se reduce (comprobación más frecuente)
    assert r.get("ritmo_efectivo", 0) < AD.TIPOS_DIRECTOR["produccion"]["ritmo_s"]
    # Y que se indica en el motivo o en el campo aprendizaje
    assert r.get("aprendizaje") is True or "adelant" in r.get("motivo", "").lower()


def test_trigger_ejecuta_accion_y_actualiza_estado():
    """trigger() ejecuta la acción del director y actualiza último disparo y enfriamiento."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["colas"] = {"pendientes": 2, "en_curso": 0}
    acciones = []
    def accion_falsa(tipo, est):
        acciones.append(tipo)
        return {"ok": True, "hecho": f"{tipo} ejecutado"}
    r = sched.trigger("produccion", estado, accion_falsa)
    assert r["ok"] is True
    assert acciones == ["produccion"]
    assert "ultimo_disparo" in estado
    assert estado["ultimo_disparo"]["produccion"] == estado["ahora"]


def test_trigger_respeta_enfriamiento():
    """trigger() no ejecuta si hay enfriamiento activo."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["colas"] = {"pendientes": 2, "en_curso": 0}
    estado["ultimo_disparo"] = {"produccion": estado["ahora"] - 10}
    acciones = []
    def accion_falsa(tipo, est):
        acciones.append(tipo)
        return {"ok": True}
    r = sched.trigger("produccion", estado, accion_falsa)
    assert r["ok"] is False
    assert acciones == []


def test_generar_agenda_json():
    """El módulo puede generar agenda.json con la programación de todos los directores."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        AD.generar_agenda(str(ruta))
        assert ruta.exists()
        data = json.loads(ruta.read_text(encoding="utf-8"))
        assert "directores" in data
        assert "reactivador_completo_intervalo_s" in data
        assert "generado" in data
        for nombre in AD.TIPOS_DIRECTOR:
            assert nombre in data["directores"]
            d = data["directores"][nombre]
            assert "ritmo_s" in d
            assert "disparadores" in d
            assert "enfriamiento_s" in d


def test_schedule_devuelve_ritmo_efectivo():
    """schedule() devuelve el ritmo efectivo (considerando aprendizaje)."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["historial_reparaciones"] = [
        {"causa": "cola_bloqueada", "arreglo": "reintentar", "t": estado["ahora"] - 1000},
        {"causa": "cola_bloqueada", "arreglo": "reintentar", "t": estado["ahora"] - 500},
    ]
    r = sched.schedule("produccion", estado)
    assert "ritmo_efectivo" in r
    assert r["ritmo_efectivo"] <= AD.TIPOS_DIRECTOR["produccion"]["ritmo_s"]


# ── pruebas de parsing de ritmo ────────────────────────────────────────────────

def test_parsear_ritmo_segundos():
    """parsear_ritmo('30s') → 30."""
    assert AD.parsear_ritmo("30s") == 30
    assert AD.parsear_ritmo("60s") == 60


def test_parsear_ritmo_minutos():
    """parsear_ritmo('15min') → 900."""
    assert AD.parsear_ritmo("15min") == 15 * 60
    assert AD.parsear_ritmo("5min") == 5 * 60
    assert AD.parsear_ritmo("1min") == 60


def test_parsear_ritmo_horas():
    """parsear_ritmo('3h') → 10800."""
    assert AD.parsear_ritmo("3h") == 3 * 3600
    assert AD.parsear_ritmo("1h") == 3600
    assert AD.parsear_ritmo("24h") == 24 * 3600


def test_parsear_ritmo_dias():
    """parsear_ritmo('1d') → 86400."""
    assert AD.parsear_ritmo("1d") == 86400
    assert AD.parsear_ritmo("7d") == 7 * 86400


def test_parsear_ritmo_entero_es_segundos():
    """Si ya es entero, se devuelve tal cual (compatibilidad)."""
    assert AD.parsear_ritmo(300) == 300
    assert AD.parsear_ritmo(3600) == 3600


def test_parsear_ritmo_invalido_lanza():
    """Formato inválido lanza ValueError con mensaje claro."""
    try:
        AD.parsear_ritmo("invalido")
        assert False, "Debía lanzar ValueError"
    except ValueError as e:
        assert "ritmo" in str(e).lower()


def test_generar_agenda_usa_strings_legibles():
    """generar_agenda escribe ritmos en formato legible (ej. '15min', '3h')."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        AD.generar_agenda(str(ruta))
        data = json.loads(ruta.read_text(encoding="utf-8"))
        # Verificar que los ritmos son strings legibles
        for nombre, cfg in data["directores"].items():
            ritmo = cfg["ritmo_s"]
            assert isinstance(ritmo, str), f"{nombre}: ritmo_s debería ser string, es {type(ritmo)}"
            # Debe ser parseable
            segundos = AD.parsear_ritmo(ritmo)
            assert isinstance(segundos, int) and segundos > 0


def test_director_schedule_lee_desde_agenda_json():
    """DirectorSchedule lee la configuración desde agenda.json, no desde TIPOS_DIRECTOR en memoria."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        # Generar agenda con ritmos personalizados
        agenda_personalizada = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 1800,
            "directores": {
                "produccion": {
                    "ritmo_s": "2min",  # 2 min en lugar de 5 min
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 60,
                    "descripcion": "Test",
                },
                "reactivador_completo": {
                    "ritmo_s": "10min",
                    "disparadores": ["periodico"],
                    "enfriamiento_s": 300,
                    "descripcion": "Test",
                },
            },
        }
        ruta.write_text(json.dumps(agenda_personalizada, ensure_ascii=False, indent=1), encoding="utf-8")

        # DirectorSchedule debe leer desde el archivo
        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))
        estado = _estado_limpio()
        estado["colas"] = {"pendientes": 1, "en_curso": 0}

        # Verificar que usa el ritmo del archivo (2 min = 120s) no el de memoria (5 min = 300s)
        r = sched.schedule("produccion", estado)
        assert r["ok"] is True
        assert r["ritmo_efectivo"] == 120, f"Esperado 120s (2min), got {r['ritmo_efectivo']}"


# ── pruebas para riesgos identificados en objeción ────────────────────────────────

def test_parsear_ritmo_no_fallback_silencioso_minutos():
    """parsear_ritmo('15min') NO debe hacer fallback silencioso a 60s; debe parsear 900s o lanzar."""
    # El bug reportado: int(info["ritmo"].split()[0].replace("s", "")) falla para "15min"
    # y captura ValueError forzando 60s. Nuestra implementación debe parsear correctamente.
    assert AD.parsear_ritmo("15min") == 900
    assert AD.parsear_ritmo("5min") == 300
    assert AD.parsear_ritmo("1min") == 60
    # Verificar que NO devuelve 60 (el fallback silencioso del bug)
    assert AD.parsear_ritmo("15min") != 60
    assert AD.parsear_ritmo("5min") != 60


def test_parsear_ritmo_no_fallback_silencioso_horas():
    """parsear_ritmo('3h') NO debe hacer fallback silencioso a 60s; debe parsear 10800s o lanzar."""
    assert AD.parsear_ritmo("3h") == 10800
    assert AD.parsear_ritmo("1h") == 3600
    assert AD.parsear_ritmo("24h") == 86400
    assert AD.parsear_ritmo("3h") != 60
    assert AD.parsear_ritmo("1h") != 60


def test_parsear_ritmo_no_fallback_silencioso_dias():
    """parsear_ritmo('1d') NO debe hacer fallback silencioso a 60s; debe parsear 86400s o lanzar."""
    assert AD.parsear_ritmo("1d") == 86400
    assert AD.parsear_ritmo("7d") == 7 * 86400
    assert AD.parsear_ritmo("1d") != 60


def test_parsear_ritmo_formato_invalido_lanza_no_fallback():
    """Formato inválido debe lanzar ValueError, NO hacer fallback silencioso a 60s."""
    try:
        AD.parsear_ritmo("invalido")
        assert False, "Debía lanzar ValueError"
    except ValueError as e:
        assert "ritmo" in str(e).lower()
    # Verificar que no devuelve 60 silenciosamente
    # (si no lanza, el test falla arriba)


def test_director_schedule_fuente_unica_agenda_json():
    """DirectorSchedule usa agenda.json como única fuente de verdad; no hay estado dual con TIPOS_DIRECTOR."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        # Agenda con SOLO 'produccion' y 'reactivador_completo' - sin 'verificacion'
        agenda_personalizada = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 1800,
            "directores": {
                "produccion": {
                    "ritmo_s": "2min",
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 60,
                    "descripcion": "Test",
                },
                "reactivador_completo": {
                    "ritmo_s": "10min",
                    "disparadores": ["periodico"],
                    "enfriamiento_s": 300,
                    "descripcion": "Test",
                },
            },
        }
        ruta.write_text(json.dumps(agenda_personalizada, ensure_ascii=False, indent=1), encoding="utf-8")

        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))

        # 'verificacion' NO está en agenda.json → debe ser desconocido (no caer a TIPOS_DIRECTOR por defecto)
        r = sched.schedule("verificacion", _estado_limpio())
        assert r["ok"] is True
        assert r["disparar"] is False
        assert "desconocido" in r.get("mensaje", "").lower() or "desconocido" in r.get("motivo", "").lower()

        # 'produccion' SÍ está en agenda.json → usa ritmo del archivo (120s)
        estado = _estado_limpio()
        estado["colas"] = {"pendientes": 1, "en_curso": 0}
        r = sched.schedule("produccion", estado)
        assert r["ritmo_efectivo"] == 120


def test_director_schedule_sin_archivo_usa_defectos():
    """Sin archivo de agenda, DirectorSchedule usa TIPOS_DIRECTOR por defecto (comportamiento legacy)."""
    sched = AD.DirectorSchedule(ruta_agenda="/ruta/que/no/existe/agenda.json")
    estado = _estado_limpio()
    estado["colas"] = {"pendientes": 1, "en_curso": 0}

    # 'produccion' debe usar ritmo por defecto (5 min = 300s)
    r = sched.schedule("produccion", estado)
    assert r["ritmo_efectivo"] == 300


def test_gobernador_consulta_agenda_cada_60s():
    """Interfaz para gobernador: schedule() se puede llamar cada 60s y devuelve decisiones consistentes."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["colas"] = {"pendientes": 3, "en_curso": 0}
    estado["ahora"] = 1000000.0

    # Primera llamada (t=1000000): debe disparar por cola pendiente
    r1 = sched.schedule("produccion", estado)
    assert r1["disparar"] is True
    assert "cola" in r1["motivo"].lower()

    # Simular trigger (ejecución real) - la acción procesa la cola
    def accion_procesa_cola(tipo, est):
        est["colas"]["pendientes"] = 0  # cola procesada
        est["colas"]["en_curso"] = 1    # una tarea en curso
        return {"ok": True, "procesadas": 3}

    sched.trigger("produccion", estado, accion_procesa_cola)

    # Segunda llamada inmediata (t=1000000): enfriamiento activo
    r2 = sched.schedule("produccion", estado)
    assert r2["disparar"] is False
    assert "enfriamiento" in r2["motivo"].lower()

    # Tercera llamada tras 4 min (t=1000240): enfriamiento 3 min = 180s, ya pasó
    # Pero cola ya no tiene pendientes (fue procesada), y hay 1 en_curso
    estado["ahora"] = 1000240.0
    r3 = sched.schedule("produccion", estado)
    assert r3["disparar"] is False
    assert "esperando" in r3["motivo"].lower() or "ritmo" in r3["motivo"].lower()

    # Cuarta llamada tras 6 min (t=1000360): ritmo periódico cumplido (5 min = 300s desde último disparo)
    # Pero aún hay 1 en_curso, así que no dispara por cola; solo por ritmo si ya no hay enfriamiento
    estado["ahora"] = 1000360.0
    r4 = sched.schedule("produccion", estado)
    # ritmo_efectivo = 300s, último disparo = 1000000, ahora = 1000360 → 360s ≥ 300s → dispara por ritmo
    assert r4["disparar"] is True
    assert "periódico" in r4["motivo"].lower() or "periodic" in r4["motivo"].lower()


def test_reactivador_mando_integracion_interfaz():
    """Interfaz para reactivar_mando.py: puede invocar schedule/trigger para reactivador_completo."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["ahora"] = 1000000.0
    estado["ultimo_reactivador_completo"] = 1000000.0 - 31 * 60  # hace 31 min (> 30 min intervalo)

    # reactivar_mando.py llamaría a schedule("reactivador_completo", estado)
    r = sched.schedule("reactivador_completo", estado)
    assert r["ok"] is True
    assert r["disparar"] is True
    assert "periodic" in r["motivo"].lower() or "completo" in r["motivo"].lower()

    # Y luego a trigger para ejecutar
    ejecutado = []
    def accion_reactivador(tipo, est):
        ejecutado.append(tipo)
        return {"ok": True, "revisados": ["produccion", "verificacion"]}

    r_trigger = sched.trigger("reactivador_completo", estado, accion_reactivador)
    assert r_trigger["ok"] is True
    assert ejecutado == ["reactivador_completo"]
    assert estado["ultimo_reactivador_completo"] == 1000000.0
    assert estado["reactivador_en_marcha"] is True


def test_autocuracion_mando_integracion_interfaz():
    """Interfaz para autocuracion_mando.py: puede consultar directores de reparación (restauradores, supervisores)."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["ahora"] = 1000000.0
    estado["servicios"] = {"director": False, "gobernador": True, "mando": True, "nodo-metagenesis": True}

    # autocuracion_mando.py detecta servicio caído y consulta restauradores
    r = sched.schedule("restauradores", estado)
    assert r["ok"] is True
    assert r["disparar"] is True
    assert "servicio" in r["motivo"].lower() or "caid" in r["motivo"].lower()

    # Y también supervisores por latido viejo
    estado["latidos"] = {"director": 999000, "gobernador": 999950}  # director hace 1000s
    r2 = sched.schedule("supervisores", estado)
    assert r2["ok"] is True
    assert r2["disparar"] is True
    assert "latido" in r2["motivo"].lower() or "viejo" in r2["motivo"].lower()


def test_agenda_json_generado_es_fuente_unica_para_directorschedule():
    """agenda.json generado por generar_agenda() es la MISMA que lee DirectorSchedule (no dual)."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"

        # Generar agenda
        agenda_generada = AD.generar_agenda(str(ruta))

        # Leer con DirectorSchedule
        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))

        # Verificar que cada director en agenda.json coincide con lo que usa DirectorSchedule
        for nombre, cfg_archivo in agenda_generada["directores"].items():
            cfg_sched = sched._tipos_director.get(nombre)
            assert cfg_sched is not None, f"Director {nombre} no cargado en DirectorSchedule"

            # ritmo_s en archivo es string legible ("5min"), en schedule es int segundos (300)
            ritmo_archivo_seg = AD.parsear_ritmo(cfg_archivo["ritmo_s"])
            assert cfg_sched["ritmo_s"] == ritmo_archivo_seg, \
                f"{nombre}: archivo={ritmo_archivo_seg}s, schedule={cfg_sched['ritmo_s']}s"

            assert cfg_sched["disparadores"] == cfg_archivo["disparadores"]
            assert cfg_sched["enfriamiento_s"] == cfg_archivo["enfriamiento_s"]
            assert cfg_sched["descripcion"] == cfg_archivo["descripcion"]


def test_no_duplicidad_estado_agenda_json_y_memoria():
    """Modificar agenda.json y recargar DirectorSchedule refleja cambios (no estado stale en memoria)."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"

        # Agenda inicial: produccion cada 5min
        agenda_v1 = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 1800,
            "directores": {
                "produccion": {
                    "ritmo_s": "5min",
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 180,
                    "descripcion": "v1",
                },
            },
        }
        ruta.write_text(json.dumps(agenda_v1), encoding="utf-8")

        sched1 = AD.DirectorSchedule(ruta_agenda=str(ruta))
        estado = _estado_limpio()
        estado["colas"] = {"pendientes": 1, "en_curso": 0}
        r1 = sched1.schedule("produccion", estado)
        assert r1["ritmo_efectivo"] == 300  # 5min = 300s

        # Modificar agenda.json: produccion cada 2min
        agenda_v2 = dict(agenda_v1)
        agenda_v2["directores"]["produccion"]["ritmo_s"] = "2min"
        agenda_v2["generado"] = "2026-01-01 00:05:00"
        ruta.write_text(json.dumps(agenda_v2), encoding="utf-8")

        # Nueva instancia debe leer la v2
        sched2 = AD.DirectorSchedule(ruta_agenda=str(ruta))
        r2 = sched2.schedule("produccion", estado)
        assert r2["ritmo_efectivo"] == 120  # 2min = 120s

        # La instancia vieja (sched1) NO debe afectar a la nueva (aislamiento)
        # (cada instancia carga su propia copia al inicializarse)


if __name__ == "__main__":
    pytest.main([__file__, "-v"])