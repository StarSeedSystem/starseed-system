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


# ── pruebas para objeciones DIR1201A ──────────────────────────────────────────────

def test_parsear_ritmo_formatos_que_rompian_codigo_antiguo():
    """Formatos que el código antiguo (split+replace) no parseaba: '15min', '3h', '30min', '2min'."""
    # El código viejo: int(info["ritmo"].split()[0].replace("s", "")) fallaba en estos
    assert AD.parsear_ritmo("15min") == 900
    assert AD.parsear_ritmo("3h") == 10800
    assert AD.parsear_ritmo("30min") == 1800
    assert AD.parsear_ritmo("2min") == 120
    assert AD.parsear_ritmo("1h") == 3600
    assert AD.parsear_ritmo("1d") == 86400
    assert AD.parsear_ritmo("7d") == 604800


def test_parsear_ritmo_con_espacios_y_mayusculas():
    """parsear_ritmo tolera espacios y mayúsculas: ' 15min ', '3H', '2Min'."""
    assert AD.parsear_ritmo(" 15min ") == 900
    assert AD.parsear_ritmo("3H") == 10800
    assert AD.parsear_ritmo("2Min") == 120
    assert AD.parsear_ritmo(" 1H ") == 3600


def test_parsear_ritmo_string_numerico_puro():
    """String numérico puro se interpreta como segundos (compatibilidad)."""
    assert AD.parsear_ritmo("300") == 300
    assert AD.parsear_ritmo("3600") == 3600


def test_parsear_ritmo_decimal_lanza_error():
    """Formato decimal '1.5h' lanza ValueError (no soportado)."""
    try:
        AD.parsear_ritmo("1.5h")
        assert False, "Debía lanzar ValueError"
    except ValueError as e:
        assert "ritmo" in str(e).lower()


def test_director_schedule_sin_ruta_usa_agenda_json_por_defecto():
    """DirectorSchedule() sin argumentos lee desde AGENDA_JSON por defecto."""
    # No creamos el archivo, así que debe caer en defaults
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    estado["colas"] = {"pendientes": 1, "en_curso": 0}
    r = sched.schedule("produccion", estado)
    # Debe usar el ritmo por defecto de TIPOS_DIRECTOR (5 min = 300s)
    assert r["ok"] is True
    assert r["ritmo_efectivo"] == 300


def test_director_schedule_lee_agenda_json_existente_en_ruta_por_defecto():
    """Si AGENDA_JSON existe, DirectorSchedule() lo usa en vez de defaults."""
    import shutil
    # Backup del archivo real si existe
    ruta_real = Path(AD.AGENDA_JSON)
    backup = None
    if ruta_real.exists():
        backup = ruta_real.with_suffix(".json.bak")
        shutil.move(str(ruta_real), str(backup))
    
    try:
        # Crear agenda.json con ritmo personalizado
        ruta_real.parent.mkdir(parents=True, exist_ok=True)
        agenda_test = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 1800,
            "directores": {
                "produccion": {
                    "ritmo_s": "1min",  # 1 min = 60s
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 30,
                    "descripcion": "Test",
                },
            },
        }
        ruta_real.write_text(json.dumps(agenda_test, ensure_ascii=False, indent=1), encoding="utf-8")
        
        # Nueva instancia debe leer el archivo
        sched = AD.DirectorSchedule()
        estado = _estado_limpio()
        estado["colas"] = {"pendientes": 1, "en_curso": 0}
        r = sched.schedule("produccion", estado)
        assert r["ok"] is True
        assert r["ritmo_efectivo"] == 60, f"Esperado 60s (1min), got {r['ritmo_efectivo']}"
    finally:
        # Restaurar
        if ruta_real.exists():
            ruta_real.unlink()
        if backup and backup.exists():
            shutil.move(str(backup), str(ruta_real))


def test_modulo_no_genera_agenda_al_importar():
    """Importar agenda_directores NO genera agenda.json automáticamente."""
    import importlib
    # Verificar que no existe antes (o contar archivos)
    ruta = Path(AD.AGENDA_JSON)
    existia_antes = ruta.exists()
    mtime_antes = ruta.stat().st_mtime if existia_antes else None
    
    # Re-importar (simular importación fresca)
    importlib.reload(AD)
    
    # El archivo no debe haberse creado/modificado por la importación
    if not existia_antes:
        assert not ruta.exists(), "La importación no debe crear agenda.json"
    else:
        mtime_despues = ruta.stat().st_mtime
        assert mtime_despues == mtime_antes, "La importación no debe modificar agenda.json"


def test_generar_agenda_y_leer_ida_vuelta():
    """Round-trip: generar_agenda → leer con DirectorSchedule → ritmos coinciden."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        # Generar
        agenda_generada = AD.generar_agenda(str(ruta))
        # Leer con DirectorSchedule
        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))
        estado = _estado_limpio()
        estado["colas"] = {"pendientes": 1, "en_curso": 0}
        
        for nombre, cfg_orig in AD.TIPOS_DIRECTOR.items():
            if nombre not in agenda_generada["directores"]:
                continue
            cfg_archivo = agenda_generada["directores"][nombre]
            ritmo_esperado = AD.parsear_ritmo(cfg_archivo["ritmo_s"])
            r = sched.schedule(nombre, estado)
            assert r["ok"] is True, f"{nombre}: schedule falló"
            assert r["ritmo_efectivo"] == ritmo_esperado, \
                f"{nombre}: ritmo_efectivo={r['ritmo_efectivo']}, esperado={ritmo_esperado}"


def test_agenda_json_malformado_cae_en_defaults():
    """agenda.json malformado (JSON inválido, claves faltantes) cae en defaults sin error."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        # JSON inválido
        ruta.write_text("{ invalid json }", encoding="utf-8")
        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))
        estado = _estado_limpio()
        estado["colas"] = {"pendientes": 1, "en_curso": 0}
        r = sched.schedule("produccion", estado)
        assert r["ok"] is True
        assert r["ritmo_efectivo"] == 300  # default de TIPOS_DIRECTOR
        
        # JSON válido pero estructura incompleta
        ruta.write_text('{"directores": {}}', encoding="utf-8")
        sched2 = AD.DirectorSchedule(ruta_agenda=str(ruta))
        r2 = sched2.schedule("produccion", estado)
        assert r2["ok"] is True
        assert r2["ritmo_efectivo"] == 300


def test_agenda_json_parcial_combina_con_defaults():
    """agenda.json con solo algunos directores combina con defaults para el resto."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        # Solo definir 'produccion' con ritmo custom
        agenda_parcial = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 1800,
            "directores": {
                "produccion": {
                    "ritmo_s": "1min",
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 30,
                    "descripcion": "Test",
                },
            },
        }
        ruta.write_text(json.dumps(agenda_parcial, ensure_ascii=False, indent=1), encoding="utf-8")
        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))
        estado = _estado_limpio()
        estado["colas"] = {"pendientes": 1, "en_curso": 0}
        
        # produccion usa el ritmo del archivo
        r1 = sched.schedule("produccion", estado)
        assert r1["ritmo_efectivo"] == 60
        
        # verificacion usa el default (no está en el archivo)
        r2 = sched.schedule("verificacion", estado)
        assert r2["ritmo_efectivo"] == AD.TIPOS_DIRECTOR["verificacion"]["ritmo_s"]


def test_ritmo_efectivo_con_aprendizaje_respeta_limite_inferior():
    """ritmo_efectivo con aprendizaje no baja de un mínimo razonable (ej. 30s)."""
    sched = AD.DirectorSchedule()
    estado = _estado_limpio()
    # Muchas repeticiones de la misma causa en la última hora
    ahora = estado["ahora"]
    estado["historial_reparaciones"] = [
        {"causa": "cola_bloqueada", "arreglo": "reintentar", "t": ahora - i * 100}
        for i in range(10)  # 10 repeticiones
    ]
    r = sched.schedule("produccion", estado)
    # ritmo base 300s, factor 0.5 → 150s mínimo (no baja de 30s por implementación actual)
    assert r["ritmo_efectivo"] >= 30
    assert r["ritmo_efectivo"] <= 300


if __name__ == "__main__":
    pytest.main([__file__, "-v"])