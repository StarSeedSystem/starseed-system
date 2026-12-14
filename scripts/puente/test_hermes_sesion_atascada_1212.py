#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para DIR1212M: sesión de Hermes atascada desde el 04-12.

La sesión de dirección está en `hermes_pausas` y cada entrega falla con
«Gateway connection failed; no local fallback»; la pasarela registra
«an earlier delivery is still running».

_entregar_hermes debe, tras 2 fallos seguidos de pasarela con la sesión
en pausa más de 1 h Y turnos perdidos reales en Hermes, abrir una sesión
de dirección nueva (guardada en motores_director) y avisar una vez en el
Chat Director.

DIR1214B: ahora se consulta session_admissions en ~/.hermes/state.db para
verificar turnos perdidos reales (status='unknown').
"""

import json
import os
import sqlite3
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cartero_director
import director_chat
import motores_director


def _estado_base(raiz):
    return cartero_director.cargar_estado(raiz)


def _mensaje_base(idm="msg-123"):
    return {
        "id": idm,
        "t": time.time() * 1000,
        "de": "alex",
        "rol": "alex",
        "tipo": "mensaje",
        "texto": "Hola, ¿cómo va?",
        "canal": "principal",
        "canales": ["hermes"],
    }


def _crear_db_hermes(ruta_db, sesion, turnos_unknown=0):
    """Crea una BD temporal de Hermes con la tabla session_admissions."""
    conn = sqlite3.connect(ruta_db)
    try:
        conn.execute("""
            CREATE TABLE session_admissions (
                seq INTEGER PRIMARY KEY,
                admission_id TEXT,
                target_session_id TEXT,
                status TEXT
            )
        """)
        for i in range(turnos_unknown):
            conn.execute(
                "INSERT INTO session_admissions (admission_id, target_session_id, status) VALUES (?, ?, ?)",
                (f"adm-{i}", sesion, "unknown"),
            )
        # Añadir algunas filas con otros status para realismo
        conn.execute(
            "INSERT INTO session_admissions (admission_id, target_session_id, status) VALUES (?, ?, ?)",
            ("adm-ok", sesion, "confirmed"),
        )
        conn.commit()
    finally:
        conn.close()


# ── Pruebas existentes (parcheadas para que sigan pasando) ────────────────────

def test_entregar_hermes_crea_sesion_nueva_tras_dos_fallos_pasarela_pausa_larga():
    """Tras 2 fallos de pasarela con sesión en pausa > 1 h, crea sesión nueva y avisa una vez."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
        dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
        dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "20241204_120000_abc123"}))

        estado = _estado_base(raiz)
        sesion_pausada = "20241204_120000_abc123"
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 7200, "avisado": time.time() - 3600}}
        estado["hermes_pasarela_hasta"] = 0
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        contador_entregas = {"n": 0}

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            contador_entregas["n"] += 1
            if contador_entregas["n"] <= 2:
                return {
                    "rc": 1,
                    "salida": "Gateway connection failed; no local fallback. an earlier delivery is still running",
                    "uso": {},
                    "pausa": None,
                    "fresca": False,
                    "descartada": False,
                    "recuperada": False,
                }
            return {
                "rc": 0,
                "salida": "Respuesta de la sesión nueva",
                "uso": {"input_tokens": 10, "output_tokens": 20, "cost_usd": 0.001},
                "pausa": None,
                "fresca": True,
                "descartada": False,
                "recuperada": False,
            }

        def mock_direccion_motor(ruta=None):
            return {"motor": "hermes", "sesion": sesion_pausada}

        def mock_correr(orden, entrada=None, segundos=300, env=None, cwd=None):
            if "--resume" not in str(orden):
                return 0, '{"result": "OK", "session_id": "new-session-456", "usage": {"input_tokens": 10, "output_tokens": 20, "total_cost_usd": 0.001}, "is_error": false}'
            return 1, "Gateway connection failed; no local fallback. an earlier delivery is still running"

        with patch.object(motores_director, "DIRECCION", str(dir_motor_tmp)):
            with patch.object(motores_director, "turnos_perdidos_hermes", return_value=1):
                with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                    with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                        with patch.object(motores_director, "correr", side_effect=mock_correr):
                            with patch.object(director_chat, "leer", return_value=[]):
                                with patch.object(director_chat, "publicar") as mock_publicar:
                                    with patch.object(director_chat, "entrega"):
                                        with patch.object(cartero_director, "_contexto", return_value=""):
                                            r1 = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )
                                            r2 = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )
                                            r3 = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )

        assert r1 == "ok", f"1ª entrega: esperaba 'ok', got {r1}"
        assert r2 == "ok", f"2ª entrega: esperaba 'ok', got {r2}"
        assert r3 == "ok", f"3ª entrega: esperaba 'ok', got {r3}"

        avisos_sesion_nueva = [call for call in mock_publicar.call_args_list
                               if call.kwargs.get("canal") == "mando"
                               and call.kwargs.get("tipo") == "aviso"
                               and "sesión de dirección de hermes renovada" in str(call.args[0]).lower()]
        assert len(avisos_sesion_nueva) == 1, f"Esperaba 1 aviso de sesión nueva, got {len(avisos_sesion_nueva)}"

        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("motor") == "hermes"
        assert datos.get("sesion") == "new-session-456"


def test_entregar_hermes_no_crea_sesion_nueva_si_pausa_corta():
    """Si la pausa es menor a 1 hora, NO crea sesión nueva aunque haya 2 fallos."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
        dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
        dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "20241204_120000_abc123"}))

        estado = _estado_base(raiz)
        sesion_pausada = "20241204_120000_abc123"
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 1800, "avisado": time.time() - 900}}
        estado["hermes_pasarela_hasta"] = 0
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        contador_llamadas = {"n": 0}

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            contador_llamadas["n"] += 1
            return {
                "rc": 1,
                "salida": "Gateway connection failed; no local fallback. an earlier delivery is still running",
                "uso": {},
                "pausa": None,
                "fresca": False,
                "descartada": False,
                "recuperada": False,
            }

        def mock_direccion_motor(ruta=None):
            return {"motor": "hermes", "sesion": sesion_pausada}

        with patch.object(motores_director, "DIRECCION", str(dir_motor_tmp)):
            with patch.object(motores_director, "turnos_perdidos_hermes", return_value=1):
                with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                    with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                        with patch.object(director_chat, "leer", return_value=[]):
                            with patch.object(director_chat, "publicar") as mock_publicar:
                                with patch.object(director_chat, "entrega"):
                                    with patch.object(cartero_director, "_contexto", return_value=""):
                                        resultado = cartero_director._entregar_hermes(
                                            mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                        )

        assert resultado in ("ok", "espera"), f"Resultado inesperado: {resultado}"

        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("sesion") == sesion_pausada, f"La sesión no debería haber cambiado: {datos.get('sesion')}"


def test_entregar_hermes_avisa_una_sola_vez_en_chat_director():
    """El aviso en el Chat Director se publica solo una vez por sesión nueva."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
        dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
        dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "20241204_120000_abc123"}))

        estado = _estado_base(raiz)
        sesion_pausada = "20241204_120000_abc123"
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 7200, "avisado": time.time() - 3600}}
        estado["hermes_pasarela_hasta"] = 0
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        contador_entregas = {"n": 0}

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            contador_entregas["n"] += 1
            if contador_entregas["n"] <= 2:
                return {
                    "rc": 1,
                    "salida": "Gateway connection failed; no local fallback. an earlier delivery is still running",
                    "uso": {},
                    "pausa": None,
                    "fresca": False,
                    "descartada": False,
                    "recuperada": False,
                }
            return {
                "rc": 0,
                "salida": "Respuesta de la sesión nueva",
                "uso": {"input_tokens": 10, "output_tokens": 20, "cost_usd": 0.001},
                "pausa": None,
                "fresca": True,
                "descartada": False,
                "recuperada": False,
            }

        def mock_direccion_motor(ruta=None):
            return {"motor": "hermes", "sesion": sesion_pausada}

        def mock_correr(orden, entrada=None, segundos=300, env=None, cwd=None):
            if "--resume" not in str(orden):
                return 0, '{"result": "OK", "session_id": "new-session-456", "usage": {"input_tokens": 10, "output_tokens": 20, "total_cost_usd": 0.001}, "is_error": false}'
            return 1, "Gateway connection failed; no local fallback. an earlier delivery is still running"

        with patch.object(motores_director, "DIRECCION", str(dir_motor_tmp)):
            with patch.object(motores_director, "turnos_perdidos_hermes", return_value=1):
                with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                    with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                        with patch.object(motores_director, "correr", side_effect=mock_correr):
                            with patch.object(director_chat, "leer", return_value=[]):
                                with patch.object(director_chat, "publicar") as mock_publicar:
                                    with patch.object(director_chat, "entrega"):
                                        with patch.object(cartero_director, "_contexto", return_value=""):
                                            cartero_director._entregar_hermes(mensaje, "hermes/predeterminado", raiz=raiz, estado=estado)
                                            cartero_director._entregar_hermes(mensaje, "hermes/predeterminado", raiz=raiz, estado=estado)
                                            cartero_director._entregar_hermes(mensaje, "hermes/predeterminado", raiz=raiz, estado=estado)
                                            cartero_director._entregar_hermes(mensaje, "hermes/predeterminado", raiz=raiz, estado=estado)

        avisos_sesion_nueva = [call for call in mock_publicar.call_args_list
                               if call.kwargs.get("canal") == "mando"
                               and call.kwargs.get("tipo") == "aviso"
                               and "sesión de dirección de hermes renovada" in str(call.args[0]).lower()]
        assert len(avisos_sesion_nueva) == 1, f"Esperaba 1 aviso de sesión nueva, got {len(avisos_sesion_nueva)}"

        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("motor") == "hermes"
        assert datos.get("sesion") == "new-session-456"


def test_entregar_hermes_guarda_nueva_sesion_en_motores_director():
    """La nueva sesión de dirección se guarda en motores_director (direccion-motor.json)."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        dir_motor = raiz / ".starseed" / "direccion-motor.json"
        dir_motor.parent.mkdir(parents=True, exist_ok=True)
        dir_motor.write_text(json.dumps({"motor": "hermes", "sesion": "old-session-123"}))

        estado = _estado_base(raiz)
        sesion_pausada = "old-session-123"
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 7200, "avisado": time.time() - 3600}}
        estado["hermes_pasarela_hasta"] = 0
        estado["hermes_fallos_pasarela_consecutivos"] = 2
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            return {
                "rc": 0,
                "salida": "Respuesta de la sesión nueva",
                "uso": {"input_tokens": 10, "output_tokens": 20, "cost_usd": 0.001},
                "pausa": None,
                "fresca": True,
                "descartada": False,
                "recuperada": False,
            }

        def mock_correr(orden, entrada=None, segundos=300, env=None, cwd=None):
            return 0, '{"result": "OK", "session_id": "new-session-456", "usage": {"input_tokens": 10, "output_tokens": 20, "total_cost_usd": 0.001}, "is_error": false}'

        with patch.object(motores_director, "DIRECCION", str(dir_motor)):
            with patch.object(motores_director, "turnos_perdidos_hermes", return_value=1):
                with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                    with patch.object(motores_director, "correr", side_effect=mock_correr):
                        with patch.object(director_chat, "leer", return_value=[]):
                            with patch.object(director_chat, "publicar"):
                                with patch.object(director_chat, "entrega"):
                                    with patch.object(cartero_director, "_contexto", return_value=""):
                                        cartero_director._entregar_hermes(
                                            mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                        )

        with open(dir_motor, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("motor") == "hermes"
        assert datos.get("sesion") == "new-session-456"


# ── Nuevas pruebas DIR1214B con BD temporal real ────────────────────────────

def test_turnos_perdidos_hermes_cero_no_abre_sesion_nueva():
    """0 turnos unknown -> no se abre sesión nueva aunque haya 2 fallos y anotación de 8 días; anotación se borra."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        db_path = raiz / "hermes_state.db"
        _crear_db_hermes(db_path, "sesion-test-123", turnos_unknown=0)

        dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
        dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
        dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "sesion-test-123"}))

        estado = _estado_base(raiz)
        sesion_pausada = "sesion-test-123"
        # Anotación de 8 días (691200 segundos)
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 691200, "avisado": time.time() - 3600}}
        estado["hermes_pasarela_hasta"] = 0
        estado["hermes_fallos_pasarela_consecutivos"] = 2
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            return {
                "rc": 1,
                "salida": "Gateway connection failed; no local fallback. an earlier delivery is still running",
                "uso": {},
                "pausa": None,
                "fresca": False,
                "descartada": False,
                "recuperada": False,
            }

        def mock_direccion_motor(ruta=None):
            return {"motor": "hermes", "sesion": sesion_pausada}

        def mock_correr(orden, entrada=None, segundos=300, env=None, cwd=None):
            return 1, "Gateway connection failed; no local fallback. an earlier delivery is still running"

        # No parchear turnos_perdidos_hermes: usamos la función real con la BD temporal
        # Parcheamos direccion_motor para que devuelva nuestra sesión
        original_turnos = motores_director.turnos_perdidos_hermes
        try:
            motores_director.turnos_perdidos_hermes = lambda s, db=None: original_turnos(s, db=str(db_path))
            with patch.object(motores_director, "DIRECCION", str(dir_motor_tmp)):
                with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                    with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                        with patch.object(motores_director, "correr", side_effect=mock_correr):
                            with patch.object(director_chat, "leer", return_value=[]):
                                with patch.object(director_chat, "publicar") as mock_publicar:
                                    with patch.object(director_chat, "entrega"):
                                        with patch.object(cartero_director, "_contexto", return_value=""):
                                            resultado = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )
        finally:
            motores_director.turnos_perdidos_hermes = original_turnos

        # No debe crear sesión nueva
        assert resultado in ("ok", "espera"), f"Resultado inesperado: {resultado}"

        # La anotación de pausa debe haberse borrado
        assert sesion_pausada not in estado.get("hermes_pausas", {}), "La anotación de pausa debería haberse borrado"

        # El direccion-motor.json NO debe haber cambiado
        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("sesion") == sesion_pausada, f"La sesión no debería haber cambiado: {datos.get('sesion')}"

        # No debe haber aviso de sesión nueva
        avisos_sesion_nueva = [call for call in mock_publicar.call_args_list
                               if call.kwargs.get("canal") == "mando"
                               and call.kwargs.get("tipo") == "aviso"
                               and "sesión de dirección de hermes renovada" in str(call.args[0]).lower()]
        assert len(avisos_sesion_nueva) == 0, f"No debería haber aviso de sesión nueva, got {len(avisos_sesion_nueva)}"


def test_turnos_perdidos_hermes_uno_abre_sesion_nueva():
    """1 turno unknown -> sí se abre sesión nueva."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        db_path = raiz / "hermes_state.db"
        _crear_db_hermes(db_path, "sesion-test-456", turnos_unknown=1)

        dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
        dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
        dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "sesion-test-456"}))

        estado = _estado_base(raiz)
        sesion_pausada = "sesion-test-456"
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 7200, "avisado": time.time() - 3600}}
        estado["hermes_pasarela_hasta"] = 0
        estado["hermes_fallos_pasarela_consecutivos"] = 2
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            return {
                "rc": 0,
                "salida": "Respuesta de la sesión nueva",
                "uso": {"input_tokens": 10, "output_tokens": 20, "cost_usd": 0.001},
                "pausa": None,
                "fresca": True,
                "descartada": False,
                "recuperada": False,
            }

        def mock_direccion_motor(ruta=None):
            return {"motor": "hermes", "sesion": sesion_pausada}

        def mock_correr(orden, entrada=None, segundos=300, env=None, cwd=None):
            if "--resume" not in str(orden):
                return 0, '{"result": "OK", "session_id": "new-session-789", "usage": {"input_tokens": 10, "output_tokens": 20, "total_cost_usd": 0.001}, "is_error": false}'
            return 1, "Gateway connection failed; no local fallback. an earlier delivery is still running"

        original_turnos = motores_director.turnos_perdidos_hermes
        try:
            motores_director.turnos_perdidos_hermes = lambda s, db=None: original_turnos(s, db=str(db_path))
            with patch.object(motores_director, "DIRECCION", str(dir_motor_tmp)):
                with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                    with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                        with patch.object(motores_director, "correr", side_effect=mock_correr):
                            with patch.object(director_chat, "leer", return_value=[]):
                                with patch.object(director_chat, "publicar") as mock_publicar:
                                    with patch.object(director_chat, "entrega"):
                                        with patch.object(cartero_director, "_contexto", return_value=""):
                                            resultado = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )
        finally:
            motores_director.turnos_perdidos_hermes = original_turnos

        # Debe crear sesión nueva
        assert resultado == "ok", f"Resultado inesperado: {resultado}"

        # Verificar que el direccion-motor.json se actualizó
        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("motor") == "hermes"
        assert datos.get("sesion") == "new-session-789"

        # Debe haber aviso de sesión nueva
        avisos_sesion_nueva = [call for call in mock_publicar.call_args_list
                               if call.kwargs.get("canal") == "mando"
                               and call.kwargs.get("tipo") == "aviso"
                               and "sesión de dirección de hermes renovada" in str(call.args[0]).lower()]
        assert len(avisos_sesion_nueva) == 1, f"Esperaba 1 aviso de sesión nueva, got {len(avisos_sesion_nueva)}"


def test_turnos_perdidos_hermes_ruta_inexistente_no_abre_sesion_nueva():
    """Ruta BD inexistente -> None y no se abre sesión nueva."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        db_path = raiz / "no_existe.db"  # Esta ruta no existe

        dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
        dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
        dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "sesion-test-789"}))

        estado = _estado_base(raiz)
        sesion_pausada = "sesion-test-789"
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 691200, "avisado": time.time() - 3600}}
        estado["hermes_pasarela_hasta"] = 0
        estado["hermes_fallos_pasarela_consecutivos"] = 2
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            return {
                "rc": 1,
                "salida": "Gateway connection failed; no local fallback. an earlier delivery is still running",
                "uso": {},
                "pausa": None,
                "fresca": False,
                "descartada": False,
                "recuperada": False,
            }

        def mock_direccion_motor(ruta=None):
            return {"motor": "hermes", "sesion": sesion_pausada}

        def mock_correr(orden, entrada=None, segundos=300, env=None, cwd=None):
            return 1, "Gateway connection failed; no local fallback. an earlier delivery is still running"

        original_turnos = motores_director.turnos_perdidos_hermes
        try:
            motores_director.turnos_perdidos_hermes = lambda s, db=None: original_turnos(s, db=str(db_path))
            with patch.object(motores_director, "DIRECCION", str(dir_motor_tmp)):
                with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                    with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                        with patch.object(motores_director, "correr", side_effect=mock_correr):
                            with patch.object(director_chat, "leer", return_value=[]):
                                with patch.object(director_chat, "publicar") as mock_publicar:
                                    with patch.object(director_chat, "entrega"):
                                        with patch.object(cartero_director, "_contexto", return_value=""):
                                            resultado = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )
        finally:
            motores_director.turnos_perdidos_hermes = original_turnos

        # No debe crear sesión nueva (turnos_perdidos devuelve None)
        assert resultado in ("ok", "espera"), f"Resultado inesperado: {resultado}"

        # El direccion-motor.json NO debe haber cambiado
        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("sesion") == sesion_pausada, f"La sesión no debería haber cambiado: {datos.get('sesion')}"

        # No debe haber aviso de sesión nueva
        avisos_sesion_nueva = [call for call in mock_publicar.call_args_list
                               if call.kwargs.get("canal") == "mando"
                               and call.kwargs.get("tipo") == "aviso"
                               and "sesión de dirección de hermes renovada" in str(call.args[0]).lower()]
        assert len(avisos_sesion_nueva) == 0, f"No debería haber aviso de sesión nueva, got {len(avisos_sesion_nueva)}"


if __name__ == "__main__":
    import pytest
    sys.exit(pytest.main([__file__, "-v"]))