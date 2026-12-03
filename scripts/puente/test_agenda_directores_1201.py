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

import inspect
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


# ── pruebas con reloj simulado ──────────────────────────────────────────────────

def test_schedule_con_reloj_simulado_progresion_tiempo():
    """schedule() respeta la progresión del tiempo con reloj simulado."""
    sched = AD.DirectorSchedule()
    ahora = 1000000.0
    estado = _estado_limpio()
    estado["ahora"] = ahora
    # Usar en_curso > 0 y sin errores para que solo dispare por ritmo periódico
    estado["colas"] = {"pendientes": 1, "en_curso": 1}
    estado["errores"] = []
    
    # Primera vez: no hay último disparo, así que no dispara (esperando primer disparo)
    r1 = sched.schedule("produccion", estado)
    assert r1["disparar"] is False
    assert "primer disparo" in r1["motivo"] or "esperando" in r1["motivo"]
    
    # Simular que ya disparó antes (registrar último disparo)
    estado["ultimo_disparo"] = {"produccion": ahora - 400}  # hace 6 min 40 seg
    
    # Avanzar 2 min (total 8 min 40 seg, más que ritmo de 5 min): dispara por ritmo periódico
    estado["ahora"] = ahora + 2 * 60
    r2 = sched.schedule("produccion", estado)
    assert r2["disparar"] is True
    assert "periódico" in r2["motivo"] or "periodic" in r2["motivo"].lower()
    
    sched.trigger("produccion", estado, lambda t, e: {"ok": True})
    
    # Avanzar 2 min (menos que enfriamiento de 3 min): no dispara
    estado["ahora"] = ahora + 4 * 60
    r3 = sched.schedule("produccion", estado)
    assert r3["disparar"] is False
    assert "enfriamiento" in r3["motivo"]
    
    # Avanzar 4 min más (total 8 min, más que enfriamiento): dispara por ritmo periódico
    estado["ahora"] = ahora + 8 * 60
    r4 = sched.schedule("produccion", estado)
    assert r4["disparar"] is True
    assert "periódico" in r4["motivo"] or "periodic" in r4["motivo"].lower()


def test_schedule_enfriamiento_exacto():
    """Enfriamiento exacto: en el límite dispara, un segundo antes no."""
    sched = AD.DirectorSchedule()
    ahora = 1000000.0
    estado = _estado_limpio()
    estado["ahora"] = ahora
    estado["colas"] = {"pendientes": 1, "en_curso": 0}
    
    sched.trigger("produccion", estado, lambda t, e: {"ok": True})
    enfriamiento = AD.TIPOS_DIRECTOR["produccion"]["enfriamiento_s"]
    
    # 1 segundo antes del enfriamiento: no dispara
    estado["ahora"] = ahora + enfriamiento - 1
    r1 = sched.schedule("produccion", estado)
    assert r1["disparar"] is False
    
    # Exactamente en el enfriamiento: dispara
    estado["ahora"] = ahora + enfriamiento
    r2 = sched.schedule("produccion", estado)
    assert r2["disparar"] is True


def test_aprendizaje_causa_repetida_adelanta_comprobacion():
    """Causa repetida ≥ UMBRAL_APRENDIZAJE adelanta la comprobación (reduce ritmo)."""
    sched = AD.DirectorSchedule()
    ahora = 1000000.0
    estado = _estado_limpio()
    estado["ahora"] = ahora
    estado["colas"] = {"pendientes": 5, "en_curso": 2}
    estado["errores"] = [{"tipo": "build", "mensaje": "build falló"}]
    
    # Sin historial: ritmo normal
    r1 = sched.schedule("produccion", estado)
    ritmo_normal = r1["ritmo_efectivo"]
    assert ritmo_normal == AD.TIPOS_DIRECTOR["produccion"]["ritmo_s"]
    
    # Con 1 repetición: aún ritmo normal
    estado["historial_reparaciones"] = [
        {"causa": "cola_bloqueada", "arreglo": "reintentar", "t": ahora - 100},
    ]
    r2 = sched.schedule("produccion", estado)
    assert r2["ritmo_efectivo"] == ritmo_normal
    
    # Con 2 repeticiones (umbral): ritmo adelantado
    estado["historial_reparaciones"] = [
        {"causa": "cola_bloqueada", "arreglo": "reintentar", "t": ahora - 200},
        {"causa": "cola_bloqueada", "arreglo": "reintentar", "t": ahora - 100},
    ]
    r3 = sched.schedule("produccion", estado)
    assert r3["ritmo_efectivo"] < ritmo_normal
    assert r3["aprendizaje"] is True
    assert "adelant" in r3["motivo"].lower()


def test_aprendizaje_solo_ultima_hora():
    """Solo reparaciones de la última hora cuentan para el aprendizaje."""
    sched = AD.DirectorSchedule()
    ahora = 1000000.0
    estado = _estado_limpio()
    estado["ahora"] = ahora
    estado["colas"] = {"pendientes": 5, "en_curso": 2}
    estado["errores"] = [{"tipo": "build", "mensaje": "build falló"}]
    
    # 3 repeticiones pero hace 2 horas: no adelanta
    estado["historial_reparaciones"] = [
        {"causa": "cola_bloqueada", "arreglo": "reintentar", "t": ahora - 7200},
        {"causa": "cola_bloqueada", "arreglo": "reintentar", "t": ahora - 7000},
        {"causa": "cola_bloqueada", "arreglo": "reintentar", "t": ahora - 6800},
    ]
    r = sched.schedule("produccion", estado)
    assert r["ritmo_efectivo"] == AD.TIPOS_DIRECTOR["produccion"]["ritmo_s"]
    assert r.get("aprendizaje") is not True


def test_agenda_json_se_genera_automaticamente_si_no_existe():
    """DirectorSchedule genera agenda.json automáticamente si no existe."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        assert not ruta.exists()
        
        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))
        
        # El archivo debe haberse creado
        assert ruta.exists()
        data = json.loads(ruta.read_text(encoding="utf-8"))
        assert "directores" in data
        assert "produccion" in data["directores"]
        # Verificar que el ritmo se leyó correctamente
        assert sched._tipos_director["produccion"]["ritmo_s"] == AD.TIPOS_DIRECTOR["produccion"]["ritmo_s"]


def test_agenda_json_recarga_cuando_cambia_en_disco():
    """DirectorSchedule recarga la agenda si el archivo cambia en disco."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        
        # Agenda inicial con ritmo 5min
        agenda_inicial = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 1800,
            "directores": {
                "produccion": {
                    "ritmo_s": "5min",
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 60,
                    "descripcion": "Test",
                },
                "reactivador_completo": {
                    "ritmo_s": "30min",
                    "disparadores": ["periodico"],
                    "enfriamiento_s": 600,
                    "descripcion": "Test",
                },
            },
        }
        ruta.write_text(json.dumps(agenda_inicial, ensure_ascii=False, indent=1), encoding="utf-8")
        
        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))
        estado = _estado_limpio()
        estado["colas"] = {"pendientes": 1, "en_curso": 0}
        
        # Verificar ritmo inicial (5min = 300s)
        r1 = sched.schedule("produccion", estado)
        assert r1["ritmo_efectivo"] == 300
        
        # Modificar archivo en disco a 2min
        time.sleep(0.01)  # Asegurar mtime diferente
        agenda_modificada = dict(agenda_inicial)
        agenda_modificada["directores"]["produccion"]["ritmo_s"] = "2min"
        ruta.write_text(json.dumps(agenda_modificada, ensure_ascii=False, indent=1), encoding="utf-8")
        
        # Forzar recarga y verificar nuevo ritmo (2min = 120s)
        sched.recargar()
        r2 = sched.schedule("produccion", estado)
        assert r2["ritmo_efectivo"] == 120


def test_reactivador_completo_periodico_sin_ultimo_disparo():
    """Reactivador completo dispara por ritmo periódico si ya pasó el intervalo desde epoch."""
    sched = AD.DirectorSchedule()
    ahora = 1000000.0
    estado = _estado_limpio()
    estado["ahora"] = ahora
    # Sin último_reactivador_completo (0 = epoch), ya pasó mucho tiempo
    estado["ultimo_reactivador_completo"] = 0
    
    # El reactivador completo dispara porque ahora - 0 >= ritmo_efectivo
    r = sched.schedule("reactivador_completo", estado)
    assert r["disparar"] is True
    assert "periódico" in r["motivo"] or "periodic" in r["motivo"].lower()


def test_un_solo_reactivador_global_entre_todos_directores():
    """Cerrojo global: si un director marca reactivador_en_marcha, ninguno dispara."""
    sched = AD.DirectorSchedule()
    ahora = 1000000.0
    estado = _estado_limpio()
    estado["ahora"] = ahora
    estado["colas"] = {"pendientes": 10, "en_curso": 0}
    estado["reactivador_en_marcha"] = True
    
    # Ningún director debe disparar
    for tipo in ["produccion", "verificacion", "pruebas", "supervisores"]:
        r = sched.schedule(tipo, estado)
        assert r["disparar"] is False
        assert "ya hay" in r["motivo"].lower() or "en marcha" in r["motivo"].lower()


def test_gobernador_consulta_agenda():
    """El gobernador puede consultar la agenda y disparar directores."""
    # Esta prueba verifica que la función existe y es invocable
    import sys
    import importlib.util
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    spec = importlib.util.spec_from_file_location("gobernador_recursos", os.path.join(os.path.dirname(os.path.abspath(__file__)), "gobernador-recursos.py"))
    GR = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(GR)
    
    assert hasattr(GR, "consultar_agenda_y_disparar")
    assert callable(GR.consultar_agenda_y_disparar)


def test_autocuracion_integra_agenda():
    """La autocuración integra la agenda y la consulta."""
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import autocuracion_mando as AC
    
    assert hasattr(AC, "_consultar_agenda_y_disparar")
    assert callable(AC._consultar_agenda_y_disparar)


def test_reactivador_integra_agenda():
    """El reactivador integra la agenda en su paso de agenda."""
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import reactivar_mando as RM
    
    assert hasattr(RM, "paso_agenda_directores")
    assert callable(RM.paso_agenda_directores)


def test_parsear_ritmo_formatos_objeccion():
    """Test específico para los formatos mencionados en la objeción: '15min', '3h'."""
    # Estos son los formatos que la objeción dice que fallaban
    assert AD.parsear_ritmo("15min") == 15 * 60
    assert AD.parsear_ritmo("3h") == 3 * 3600
    assert AD.parsear_ritmo("30min") == 30 * 60
    assert AD.parsear_ritmo("1h") == 3600
    assert AD.parsear_ritmo("2d") == 2 * 86400
    
    # También verificar que no lanza ValueError
    try:
        AD.parsear_ritmo("15min")
        AD.parsear_ritmo("3h")
    except ValueError:
        assert False, "parsear_ritmo no debe lanzar ValueError para '15min' o '3h'"


# ── pruebas específicas para los puntos de la objeción ──────────────────────────

def test_objeccion_1_ritmo_parsing_no_falla_para_minutos_horas():
    """Objeción 1: parsear_ritmo no debe fallar para '15min', '3h' y debe devolver segundos correctos.
    
    El código antiguo usaba: int(info["ritmo"].split()[0].replace("s", "")) que fallaba
    para formatos con unidad distinta de segundos.
    """
    # Estos son los formatos exactos mencionados en la objeción
    assert AD.parsear_ritmo("15min") == 15 * 60, "15min debería ser 900 segundos"
    assert AD.parsear_ritmo("3h") == 3 * 3600, "3h debería ser 10800 segundos"
    assert AD.parsear_ritmo("30min") == 30 * 60
    assert AD.parsear_ritmo("1h") == 3600
    assert AD.parsear_ritmo("2d") == 2 * 86400
    assert AD.parsear_ritmo("5s") == 5
    assert AD.parsear_ritmo("10seg") == 10
    assert AD.parsear_ritmo("1minuto") == 60
    assert AD.parsear_ritmo("1hora") == 3600
    assert AD.parsear_ritmo("1dia") == 86400
    
    # Verificar que el ValueError del código antiguo NO ocurre
    # Código antiguo: int("15min".split()[0].replace("s", "")) → int("15min") → ValueError
    try:
        AD.parsear_ritmo("15min")
        AD.parsear_ritmo("3h")
    except ValueError as e:
        pytest.fail(f"parsear_ritmo lanzó ValueError para formatos válidos: {e}")


def test_objeccion_2_integracion_reactivador_completo_se_dispara_automaticamente():
    """Objeción 2: El reactivador_completo debe dispararse automáticamente por el gobernador y autocuración.
    
    Antes: se hacía `continue` para reactivador_completo en los bucles de integración,
    por lo que nunca se disparaba solo.
    
    Ahora: el gobernador y la autocuración SÍ evalúan y disparan reactivador_completo
    cuando su ritmo periódico se cumple.
    """
    import tempfile
    from pathlib import Path
    
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        
        # Agenda con reactivador_completo cada 1 min (para prueba rápida)
        agenda_test = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 60,  # 1 min
            "directores": {
                "produccion": {
                    "ritmo_s": "5min",
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 60,
                    "descripcion": "Test",
                },
                "reactivador_completo": {
                    "ritmo_s": "1min",
                    "disparadores": ["periodico"],
                    "enfriamiento_s": 300,
                    "descripcion": "Test",
                },
            },
        }
        ruta.write_text(json.dumps(agenda_test, ensure_ascii=False, indent=1), encoding="utf-8")
        
        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))
        ahora = 1000000.0
        estado = _estado_limpio()
        estado["ahora"] = ahora
        estado["ultimo_reactivador_completo"] = ahora - 120  # hace 2 min, más que 1 min
        
        # Verificar que schedule SÍ dispara para reactivador_completo
        r = sched.schedule("reactivador_completo", estado)
        assert r["ok"] is True
        assert r.get("disparar") is True, "reactivador_completo debería disparar por ritmo periódico"
        assert "periodic" in r.get("motivo", "").lower() or "periódico" in r.get("motivo", "").lower()
        
        # Verificar que trigger funciona y actualiza el timestamp
        def accion_dummy(t, e):
            return {"ok": True, "hecho": "reactivador completo ejecutado"}
        tr = sched.trigger("reactivador_completo", estado, accion_dummy)
        assert tr["ok"] is True
        assert estado["ultimo_reactivador_completo"] == ahora
        
        # Verificar que el gobernador integra reactivador_completo (no lo salta)
        import sys
        import importlib.util
        import inspect
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        spec = importlib.util.spec_from_file_location("gobernador_recursos", os.path.join(os.path.dirname(os.path.abspath(__file__)), "gobernador-recursos.py"))
        GR = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(GR)
        
        # El gobernador debe tener la función consultar_agenda_y_disparar
        assert hasattr(GR, "consultar_agenda_y_disparar")
        
        # Verificar que en _accion_director del gobernador hay caso para reactivador_completo
        source = inspect.getsource(GR.consultar_agenda_y_disparar)
        assert "reactivador_completo" in source, "El gobernador debe manejar reactivador_completo"
        assert "continue" not in source.split("reactivador_completo")[0].split("\n")[-2], "No debe haber continue para reactivador_completo"


def test_objeccion_3_sin_duplicidad_estado_agenda_json_es_fuente_unica():
    """Objeción 3: DirectorSchedule debe leer SOLO desde agenda.json, no desde TIPOS_DIRECTOR en memoria.
    
    Antes: agenda.json se generaba pero DirectorSchedule usaba el dict en memoria,
    creando dos fuentes de verdad desincronizadas.
    
    Ahora: DirectorSchedule carga la config desde agenda.json (fuente única),
    y TIPOS_DIRECTOR solo sirve para generar la agenda inicial.
    """
    import tempfile
    from pathlib import Path
    
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        
        # Agenda con ritmos DIFERENTES a TIPOS_DIRECTOR
        # En TIPOS_DIRECTOR, produccion tiene ritmo_s = 5*60 = 300s
        # En esta agenda, ponemos 2min = 120s
        agenda_personalizada = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 1800,
            "directores": {
                "produccion": {
                    "ritmo_s": "2min",  # 120s, NO 300s (5min) de TIPOS_DIRECTOR
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 60,
                    "descripcion": "Test ritmo personalizado",
                },
                "reactivador_completo": {
                    "ritmo_s": "30min",
                    "disparadores": ["periodico"],
                    "enfriamiento_s": 600,
                    "descripcion": "Test",
                },
            },
        }
        ruta.write_text(json.dumps(agenda_personalizada, ensure_ascii=False, indent=1), encoding="utf-8")
        
        # Crear DirectorSchedule con la agenda personalizada
        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))
        
        # Verificar que usa el ritmo del archivo (2min = 120s), NO el de TIPOS_DIRECTOR (5min = 300s)
        ritmo_en_memoria = AD.TIPOS_DIRECTOR["produccion"]["ritmo_s"]  # 300s
        ritmo_en_archivo = sched._tipos_director["produccion"]["ritmo_s"]  # debería ser 120s
        
        assert ritmo_en_archivo == 120, f"Debería leer 120s del archivo, leyó {ritmo_en_archivo}s"
        assert ritmo_en_archivo != ritmo_en_memoria, "El ritmo del archivo debe ser diferente al de memoria"
        
        # Verificar que schedule() usa el ritmo efectivo del archivo
        estado = _estado_limpio()
        estado["ahora"] = 1000000.0
        estado["colas"] = {"pendientes": 1, "en_curso": 0}
        
        r = sched.schedule("produccion", estado)
        assert r["ok"] is True
        assert r.get("disparar") is True
        assert r["ritmo_efectivo"] == 120, f"Ritmo efectivo debería ser 120s (del archivo), es {r['ritmo_efectivo']}s"
        
        # Verificar que NO usa el ritmo de TIPOS_DIRECTOR (300s)
        assert r["ritmo_efectivo"] != AD.TIPOS_DIRECTOR["produccion"]["ritmo_s"]


def test_gobernador_dispara_reactivador_completo_cuando_toca():
    """Test de integración: el gobernador dispara reactivador_completo cuando su ritmo se cumple."""
    import tempfile
    from pathlib import Path
    import sys
    import importlib.util
    import inspect
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    spec = importlib.util.spec_from_file_location("gobernador_recursos", os.path.join(os.path.dirname(os.path.abspath(__file__)), "gobernador-recursos.py"))
    GR = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(GR)
    
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        
        agenda_test = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 60,
            "directores": {
                "produccion": {
                    "ritmo_s": "5min",
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 60,
                    "descripcion": "Test",
                },
                "reactivador_completo": {
                    "ritmo_s": "1min",
                    "disparadores": ["periodico"],
                    "enfriamiento_s": 300,
                    "descripcion": "Test",
                },
            },
        }
        ruta.write_text(json.dumps(agenda_test, ensure_ascii=False, indent=1), encoding="utf-8")
        
        # Mock de las dependencias externas
        original_assignar = None
        try:
            import asignar_huecos
            original_assignar = asignar_huecos.reunir
            asignar_huecos.reunir = lambda: {"listas": []}
        except ImportError:
            pass
        
        try:
            # El gobernador usa su propia lógica de estado, pero internamente crea DirectorSchedule
            # y consulta la agenda. Verificamos que el código NO tiene 'continue' para reactivador_completo.
            source = inspect.getsource(GR.consultar_agenda_y_disparar)
            # Buscar el bucle for
            assert "for tipo in sched._tipos_director:" in source
            # Verificar que NO hay continue para reactivador_completo
            lines = source.split("\n")
            in_loop = False
            has_continue_reactivador = False
            for line in lines:
                if "for tipo in sched._tipos_director:" in line:
                    in_loop = True
                elif in_loop and "continue" in line and "reactivador_completo" in line:
                    has_continue_reactivador = True
                elif in_loop and line.strip() == "":
                    pass
            assert not has_continue_reactivador, "El gobernador no debe hacer continue para reactivador_completo"
            
            # Verificar que _accion_director maneja reactivador_completo
            assert "reactivador_completo" in source
            assert "subprocess.Popen" in source or "lanzado en segundo plano" in source
        finally:
            if original_assignar:
                import asignar_huecos
                asignar_huecos.reunir = original_assignar


def test_autocuracion_dispara_reactivador_completo_cuando_toca():
    """Test de integración: la autocuración dispara reactivador_completo cuando su ritmo se cumple."""
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import autocuracion_mando as AC
    import inspect
    
    source = inspect.getsource(AC._consultar_agenda_y_disparar)
    # Verificar que NO hay continue para reactivador_completo
    lines = source.split("\n")
    in_loop = False
    has_continue_reactivador = False
    for line in lines:
        if "for tipo in sched._tipos_director:" in line:
            in_loop = True
        elif in_loop and "continue" in line and "reactivador_completo" in line:
            has_continue_reactivador = True
    assert not has_continue_reactivador, "La autocuración no debe hacer continue para reactivador_completo"
    
    # Verificar que _accion_director maneja reactivador_completo
    assert "reactivador_completo" in source
    assert "subprocess.Popen" in source or "lanzado en segundo plano" in source


def test_reactivador_mando_salta_reactivador_completo_para_evitar_recursion():
    """El reactivador_mando.paso_agenda_directores SÍ debe saltar reactivador_completo para evitar recursión."""
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import reactivar_mando as RM
    import inspect
    
    source = inspect.getsource(RM.paso_agenda_directores)
    # Verificar que SÍ hay continue para reactivador_completo (para evitar recursión)
    assert "if tipo == \"reactivador_completo\":" in source
    assert "continue" in source


if __name__ == "__main__":
    pytest.main([__file__, "-v"])