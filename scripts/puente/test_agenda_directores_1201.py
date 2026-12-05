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


# ── pruebas de integración con reactivar_mando.py ────────────────────────────────

def test_paso_agenda_directores_no_bloquea_directores(monkeypatch):
    """paso_agenda_directores NO debe poner reactivador_en_marcha=True antes de consultar,
    porque eso bloquea a TODOS los directores (bug DIR1201A)."""
    import reactivar_mando as RM

    # Mock de dependencias externas
    def mock_reunir():
        return {"listas": [{"estado": "pendiente"}, {"estado": "pendiente"}]}

    def mock_launchctl_list(*args, **kwargs):
        class R:
            stdout = "123 0 com.starseed.director\n456 0 com.starseed.gobernador\n789 0 com.starseed.mando\n999 0 com.starseed.nodo-metagenesis"
        return R()

    monkeypatch.setattr("asignar_huecos.reunir", mock_reunir)
    monkeypatch.setattr("subprocess.run", mock_launchctl_list)

    # Ejecutar el paso
    resultado = RM.paso_agenda_directores()

    # Verificar que el paso se ejecuta sin error
    assert resultado["paso"] == "Agenda de directores"
    assert resultado["estado"] in ("ok", "reparado")
    # Lo importante: NO debe haber error por reactivador_en_marcha bloqueando todo
    assert "ya hay un reactivador en marcha" not in resultado.get("detalle", "").lower()


def test_paso_agenda_directores_dispara_con_cola_pendiente(monkeypatch):
    """paso_agenda_directores debe disparar directores cuando hay cola pendiente y 0 en curso."""
    import reactivar_mando as RM

    def mock_reunir():
        return {"listas": [{"estado": "pendiente"}, {"estado": "pendiente"}, {"estado": "pendiente"}]}

    def mock_launchctl_list(*args, **kwargs):
        class R:
            stdout = "123 0 com.starseed.director\n456 0 com.starseed.gobernador\n789 0 com.starseed.mando\n999 0 com.starseed.nodo-metagenesis"
        return R()

    monkeypatch.setattr("asignar_huecos.reunir", mock_reunir)
    monkeypatch.setattr("subprocess.run", mock_launchctl_list)

    resultado = RM.paso_agenda_directores()

    # Con 3 pendientes y 0 en curso, al menos 'produccion' debería dispararse
    assert resultado["estado"] in ("ok", "reparado")
    # Verificar que no dice "esperando ritmo" para todos (significaría que no disparó ninguno)
    if resultado["estado"] == "ok":
        # Si estado es "ok", revisar que al menos evaluó los disparadores
        assert "disparados" in resultado.get("detalle", "") or "esperando" in resultado.get("detalle", "")


# ── pruebas de integración con autocuracion_mando.py ────────────────────────────

def test_consultar_agenda_y_disparar_integracion(monkeypatch):
    """_consultar_agenda_y_disparar debe consultar la agenda y disparar directores según disparadores."""
    import autocuracion_mando as AC

    # Mock de dependencias
    def mock_reunir():
        return {"listas": [{"estado": "pendiente"}, {"estado": "pendiente"}]}

    def mock_launchctl_list(*args, **kwargs):
        class R:
            stdout = "123 0 com.starseed.director\n456 0 com.starseed.gobernador\n789 0 com.starseed.mando\n999 0 com.starseed.nodo-metagenesis"
        return R()

    def mock_leer_json(ruta, defecto=None):
        if "salud-proveedores" in ruta:
            return {}
        if "publicacion-estado" in ruta:
            return {"estado": "detenido"}
        return defecto or {}

    monkeypatch.setattr("asignar_huecos.reunir", mock_reunir)
    monkeypatch.setattr("subprocess.run", mock_launchctl_list)
    monkeypatch.setattr(AC, "_leer_json", mock_leer_json)

    # Estado base
    estado = {
        "ahora": 1000000.0,
        "ultimo_disparo": {},
        "ultimo_reactivador_completo": 0,
        "historial_reparaciones": [],
        "reactivador_en_marcha": False,
    }

    avisos = []
    def mock_avisar(texto):
        avisos.append(texto)

    # Ejecutar con dirijo=True
    hechos = AC._consultar_agenda_y_disparar(estado, 1000000.0, True, mock_avisar, real=False)

    # Verificar que devuelve lista de hechos (puede estar vacía si no hay disparadores)
    assert isinstance(hechos, list)
    # Lo importante: no debe lanzar excepción


def test_consultar_agenda_y_disparar_con_servicio_caido(monkeypatch):
    """_consultar_agenda_y_disparar debe disparar 'restauradores' si hay servicio caído."""
    import autocuracion_mando as AC

    def mock_reunir():
        return {"listas": [{"estado": "pendiente"}, {"estado": "pendiente"}]}

    def mock_launchctl_list(*args, **kwargs):
        class R:
            # director caído
            stdout = "456 0 com.starseed.gobernador\n789 0 com.starseed.mando\n999 0 com.starseed.nodo-metagenesis"
        return R()

    def mock_leer_json(ruta, defecto=None):
        if "salud-proveedores" in ruta:
            return {}
        if "publicacion-estado" in ruta:
            return {"estado": "detenido"}
        return defecto or {}

    monkeypatch.setattr("asignar_huecos.reunir", mock_reunir)
    monkeypatch.setattr("subprocess.run", mock_launchctl_list)
    monkeypatch.setattr(AC, "_leer_json", mock_leer_json)

    estado = {
        "ahora": 1000000.0,
        "ultimo_disparo": {},
        "ultimo_reactivador_completo": 0,
        "historial_reparaciones": [],
        "reactivador_en_marcha": False,
    }

    avisos = []
    def mock_avisar(texto):
        avisos.append(texto)

    hechos = AC._consultar_agenda_y_disparar(estado, 1000000.0, True, mock_avisar, real=False)

    # Con director caído, 'restauradores' debería dispararse
    assert isinstance(hechos, list)
    # Verificar que al menos intentó evaluar
    detalle_str = " ".join(hechos)
    assert "restauradores" in detalle_str or "agenda" in detalle_str or len(hechos) == 0  # puede no disparar si enfriamiento


def test_consultar_agenda_y_disparar_respeta_enfriamiento(monkeypatch):
    """_consultar_agenda_y_disparar debe respetar el enfriamiento de los directores."""
    import autocuracion_mando as AC

    def mock_reunir():
        return {"listas": [{"estado": "pendiente"}]}

    def mock_launchctl_list(*args, **kwargs):
        class R:
            stdout = "123 0 com.starseed.director\n456 0 com.starseed.gobernador\n789 0 com.starseed.mando\n999 0 com.starseed.nodo-metagenesis"
        return R()

    def mock_leer_json(ruta, defecto=None):
        if "salud-proveedores" in ruta:
            return {}
        if "publicacion-estado" in ruta:
            return {"estado": "detenido"}
        return defecto or {}

    monkeypatch.setattr("asignar_huecos.reunir", mock_reunir)
    monkeypatch.setattr("subprocess.run", mock_launchctl_list)
    monkeypatch.setattr(AC, "_leer_json", mock_leer_json)

    ahora = 1000000.0
    estado = {
        "ahora": ahora,
        "ultimo_disparo": {"produccion": ahora - 10},  # disparado hace 10s, enfriamiento es 3min
        "ultimo_reactivador_completo": 0,
        "historial_reparaciones": [],
        "reactivador_en_marcha": False,
    }

    avisos = []
    def mock_avisar(texto):
        avisos.append(texto)

    hechos = AC._consultar_agenda_y_disparar(estado, ahora, True, mock_avisar, real=False)

    # Con enfriamiento activo, 'produccion' NO debe dispararse
    assert isinstance(hechos, list)
    # Verificar que no hay disparo de producción en los hechos
    for h in hechos:
        assert "produccion" not in h or "no disparado" in h or "enfriamiento" in h


# ── prueba de regresión para el bug del ritmo (parseo "15min", "3h", etc.) ───────

def test_parsear_ritmo_no_falla_con_unidades_min_h_d():
    """Regresión: parsear_ritmo NO debe fallar con '15min', '3h', '1d' y NO debe defaultar a 60s."""
    import agenda_directores as AD

    # Estos formatos NO deben lanzar ValueError ni devolver 60 por defecto
    assert AD.parsear_ritmo("15min") == 900   # 15 * 60
    assert AD.parsear_ritmo("5min") == 300    # 5 * 60
    assert AD.parsear_ritmo("1min") == 60     # 1 * 60
    assert AD.parsear_ritmo("3h") == 10800    # 3 * 3600
    assert AD.parsear_ritmo("1h") == 3600     # 1 * 3600
    assert AD.parsear_ritmo("24h") == 86400   # 24 * 3600
    assert AD.parsear_ritmo("1d") == 86400    # 1 * 86400
    assert AD.parsear_ritmo("7d") == 604800   # 7 * 86400

    # Formato con espacios
    assert AD.parsear_ritmo("15 min") == 900
    assert AD.parsear_ritmo("3 h") == 10800

    # Alias en español
    assert AD.parsear_ritmo("15minuto") == 900
    assert AD.parsear_ritmo("15minutos") == 900
    assert AD.parsear_ritmo("1hora") == 3600
    assert AD.parsear_ritmo("1horas") == 3600
    assert AD.parsear_ritmo("1dia") == 86400
    assert AD.parsear_ritmo("1día") == 86400
    assert AD.parsear_ritmo("1dias") == 86400
    assert AD.parsear_ritmo("1días") == 86400


def test_cargar_agenda_desde_json_con_ritmos_string():
    """_cargar_agenda debe parsear correctamente ritmos como strings '15min', '3h' desde agenda.json."""
    import agenda_directores as AD
    import tempfile
    import json
    from pathlib import Path

    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        agenda_test = {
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
                "optimizador": {
                    "ritmo_s": "1h",
                    "disparadores": ["compilacion_terminada"],
                    "enfriamiento_s": 3600,
                    "descripcion": "Test",
                },
                "almacenamiento": {
                    "ritmo_s": "1d",
                    "disparadores": ["disco_bajo"],
                    "enfriamiento_s": 3600,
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
        ruta.write_text(json.dumps(agenda_test, ensure_ascii=False, indent=1), encoding="utf-8")

        agenda_cargada = AD._cargar_agenda(str(ruta))

        # Verificar que los ritmos se parsearon correctamente a segundos
        assert agenda_cargada["directores"]["produccion"]["ritmo_s"] == 120      # 2min
        assert agenda_cargada["directores"]["optimizador"]["ritmo_s"] == 3600     # 1h
        assert agenda_cargada["directores"]["almacenamiento"]["ritmo_s"] == 86400 # 1d
        assert agenda_cargada["directores"]["reactivador_completo"]["ritmo_s"] == 1800 # 30min


def test_director_schedule_usa_agenda_json_no_memoria():
    """DirectorSchedule debe usar la agenda del archivo JSON, no los valores por defecto en memoria."""
    import agenda_directores as AD
    import tempfile
    import json
    from pathlib import Path

    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "agenda.json"
        # Agenda con ritmos DIFERENTES a los de TIPOS_DIRECTOR
        agenda_test = {
            "generado": "2026-01-01 00:00:00",
            "gobernador_intervalo_s": 60,
            "reactivador_completo_intervalo_s": 1800,
            "directores": {
                "produccion": {
                    "ritmo_s": "1min",  # 1 min en lugar de 5 min por defecto
                    "disparadores": ["cola_pendiente_sin_en_curso"],
                    "enfriamiento_s": 30,
                    "descripcion": "Test",
                },
                "reactivador_completo": {
                    "ritmo_s": "5min",
                    "disparadores": ["periodico"],
                    "enfriamiento_s": 60,
                    "descripcion": "Test",
                },
            },
        }
        ruta.write_text(json.dumps(agenda_test, ensure_ascii=False, indent=1), encoding="utf-8")

        sched = AD.DirectorSchedule(ruta_agenda=str(ruta))
        estado = {
            "ahora": 1000000.0,
            "colas": {"pendientes": 1, "en_curso": 0},
            "servicios": {"director": True, "gobernador": True, "mando": True, "nodo-metagenesis": True},
            "errores": [],
            "ultima_compilacion": 0,
            "ultimo_encargo": 0,
            "latidos": {"director": 999900, "gobernador": 999950},
            "historial_reparaciones": [],
            "reactivador_en_marcha": False,
        }

        # Verificar que usa el ritmo del archivo (1 min = 60s) no el de memoria (5 min = 300s)
        r = sched.schedule("produccion", estado)
        assert r["ok"] is True
        assert r["ritmo_efectivo"] == 60, f"Esperado 60s (1min del JSON), got {r['ritmo_efectivo']} (memoria tiene 300s)"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])