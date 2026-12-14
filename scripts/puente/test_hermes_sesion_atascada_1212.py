#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para DIR1212M: sesión de Hermes atascada desde el 04-12.

La sesión de dirección está en `hermes_pausas` y cada entrega falla con
«Gateway connection failed; no local fallback»; la pasarela registra
«an earlier delivery is still running».

_entregar_hermes debe, tras 2 fallos seguidos de pasarela con la sesión
en pausa más de 1 h, abrir una sesión de dirección nueva (guardada en
motores_director) y avisar una vez en el Chat Director.
"""

import json
import os
import sqlite3
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import MagicMock, patch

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


def test_entregar_hermes_crea_sesion_nueva_tras_dos_fallos_pasarela_pausa_larga():
    """Tras 2 fallos de pasarela con sesión en pausa > 1 h, crea sesión nueva y avisa una vez."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        # Parchear DIRECCION para que apunte al tmp y no a ~/.starseed/direccion-motor.json real
        dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
        dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
        dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "20241204_120000_abc123"}))

        # Estado con sesión en pausa desde hace más de 1 hora
        estado = _estado_base(raiz)
        sesion_pausada = "20241204_120000_abc123"
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 7200, "avisado": time.time() - 3600}}
        estado["hermes_pasarela_hasta"] = 0  # no hay espera de pasarela activa
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        # Mock para simular 3 llamadas a _entregar_hermes:
        # 1. Primera entrega: fallo de pasarela
        # 2. Segunda entrega: fallo de pasarela  
        # 3. Tercera entrega: condiciones cumplidas -> crea sesión nueva
        contador_entregas = {"n": 0}

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            contador_entregas["n"] += 1
            if contador_entregas["n"] <= 2:
                # Primeras 2 entregas: fallo de pasarela
                return {
                    "rc": 1,
                    "salida": "Gateway connection failed; no local fallback. an earlier delivery is still running",
                    "uso": {},
                    "pausa": None,
                    "fresca": False,
                    "descartada": False,
                    "recuperada": False,
                }
            # Tercera entrega: la lógica DIR1212M crea sesión nueva ANTES de llamar a hermes_con_pausa
            # Esta rama no debería alcanzarse porque el código crea la sesión nueva antes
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
            # Cuando se llama SIN sesión (crear nueva), devuelve session_id
            # Cuando se llama CON sesión, devuelve error de pasarela
            if "--resume" not in str(orden):
                return 0, '{"result": "OK", "session_id": "new-session-456", "usage": {"input_tokens": 10, "output_tokens": 20, "total_cost_usd": 0.001}, "is_error": false}'
            return 1, "Gateway connection failed; no local fallback. an earlier delivery is still running"

        with patch.object(motores_director, "DIRECCION", str(dir_motor_tmp)):
            with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                    with patch.object(motores_director, "correr", side_effect=mock_correr):
                        with patch.object(motores_director, "turnos_perdidos_hermes", return_value=1):
                            with patch.object(director_chat, "leer", return_value=[]):
                                with patch.object(director_chat, "publicar") as mock_publicar:
                                    with patch.object(director_chat, "entrega") as mock_entrega:
                                        with patch.object(cartero_director, "_contexto", return_value=""):
                                            # 1ª entrega: fallo
                                            r1 = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )
                                            # 2ª entrega: fallo
                                            r2 = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )
                                            # 3ª entrega: debería crear sesión nueva
                                            r3 = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )

        # Verificar resultados
        assert r1 == "ok", f"1ª entrega: esperaba 'ok', got {r1}"
        assert r2 == "ok", f"2ª entrega: esperaba 'ok', got {r2}"
        assert r3 == "ok", f"3ª entrega: esperaba 'ok', got {r3}"

        # Verificar que se publicó un aviso en el Chat Director (canal mando) sobre sesión nueva
        avisos_sesion_nueva = [call for call in mock_publicar.call_args_list
                               if call.kwargs.get("canal") == "mando"
                               and call.kwargs.get("tipo") == "aviso"
                               and "sesión de dirección de hermes renovada" in str(call.args[0]).lower()]
        assert len(avisos_sesion_nueva) == 1, f"Esperaba 1 aviso de sesión nueva, got {len(avisos_sesion_nueva)}"

        # Verificar que el direccion-motor.json del tmp contiene la sesión nueva
        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("motor") == "hermes", f"Motor esperado 'hermes', got {datos.get('motor')}"
        assert datos.get("sesion") == "new-session-456", f"Sesión esperada 'new-session-456', got {datos.get('sesion')}"


def test_entregar_hermes_no_crea_sesion_nueva_si_pausa_corta():
    """Si la pausa es menor a 1 hora, NO crea sesión nueva aunque haya 2 fallos."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        # Parchear DIRECCION para que apunte al tmp y no a ~/.starseed/direccion-motor.json real
        dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
        dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
        dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "20241204_120000_abc123"}))

        estado = _estado_base(raiz)
        sesion_pausada = "20241204_120000_abc123"
        # Pausa de solo 30 minutos
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 1800, "avisado": time.time() - 900}}
        estado["hermes_pasarela_hasta"] = 0
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        contador_llamadas = {"n": 0}

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            contador_llamadas["n"] += 1
            # Siempre fallo de pasarela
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
            with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                    with patch.object(motores_director, "turnos_perdidos_hermes", return_value=1):
                        with patch.object(director_chat, "leer", return_value=[]):
                            with patch.object(director_chat, "publicar") as mock_publicar:
                                with patch.object(director_chat, "entrega"):
                                    with patch.object(cartero_director, "_contexto", return_value=""):
                                        resultado = cartero_director._entregar_hermes(
                                            mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                        )

        # No debería intentar crear sesión nueva (solo los reintentos de pasarela)
        # hermes_con_pausa maneja los reintentos internamente (INTENTOS_PASARELA = 4)
        # Pero no debe abrir sesión nueva porque la pausa es corta
        assert resultado in ("ok", "espera"), f"Resultado inesperado: {resultado}"

        # Verificar que el direccion-motor.json del tmp NO cambió (siguiente sesión original)
        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("sesion") == sesion_pausada, f"La sesión no debería haber cambiado: {datos.get('sesion')}"


def test_entregar_hermes_avisa_una_sola_vez_en_chat_director():
    """El aviso en el Chat Director se publica solo una vez por sesión nueva."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        # Parchear DIRECCION para que apunte al tmp y no a ~/.starseed/direccion-motor.json real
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
            with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                    with patch.object(motores_director, "correr", side_effect=mock_correr):
                        with patch.object(motores_director, "turnos_perdidos_hermes", return_value=1):
                            with patch.object(director_chat, "leer", return_value=[]):
                                with patch.object(director_chat, "publicar") as mock_publicar:
                                    with patch.object(director_chat, "entrega"):
                                        with patch.object(cartero_director, "_contexto", return_value=""):
                                            # 3 entregas para activar la creación de sesión nueva
                                            cartero_director._entregar_hermes(mensaje, "hermes/predeterminado", raiz=raiz, estado=estado)
                                            cartero_director._entregar_hermes(mensaje, "hermes/predeterminado", raiz=raiz, estado=estado)
                                            cartero_director._entregar_hermes(mensaje, "hermes/predeterminado", raiz=raiz, estado=estado)
                                            # 4ª entrega: no debería avisar de nuevo
                                            cartero_director._entregar_hermes(mensaje, "hermes/predeterminado", raiz=raiz, estado=estado)

        # Contar avisos específicos de "sesión nueva" en canal mando
        avisos_sesion_nueva = [call for call in mock_publicar.call_args_list
                               if call.kwargs.get("canal") == "mando"
                               and call.kwargs.get("tipo") == "aviso"
                               and "sesión de dirección de hermes renovada" in str(call.args[0]).lower()]
        # Debe haber exactamente 1 aviso de sesión nueva
        assert len(avisos_sesion_nueva) == 1, f"Esperaba 1 aviso de sesión nueva, got {len(avisos_sesion_nueva)}"

        # Verificar que el direccion-motor.json del tmp contiene la sesión nueva
        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("motor") == "hermes", f"Motor esperado 'hermes', got {datos.get('motor')}"
        assert datos.get("sesion") == "new-session-456", f"Sesión esperada 'new-session-456', got {datos.get('sesion')}"


def test_entregar_hermes_guarda_nueva_sesion_en_motores_director():
    """La nueva sesión de dirección se guarda en motores_director (direccion-motor.json)."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        # Crear archivo direccion-motor.json en el tmp
        dir_motor = raiz / ".starseed" / "direccion-motor.json"
        dir_motor.parent.mkdir(parents=True, exist_ok=True)
        dir_motor.write_text(json.dumps({"motor": "hermes", "sesion": "old-session-123"}))

        estado = _estado_base(raiz)
        sesion_pausada = "old-session-123"
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 7200, "avisado": time.time() - 3600}}
        estado["hermes_pasarela_hasta"] = 0
        # Simular 2 fallos previos de pasarela para que se cumpla la condición de crear sesión nueva
        estado["hermes_fallos_pasarela_consecutivos"] = 2
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            # Esta llamada es para la sesión nueva (sin --resume), debe devolver éxito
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
            # Simular que Hermes devuelve una nueva sesión
            return 0, '{"result": "OK", "session_id": "new-session-456", "usage": {"input_tokens": 10, "output_tokens": 20, "total_cost_usd": 0.001}, "is_error": false}'

        # Parchear DIRECCION para que apunte al tmp; NO parchear direccion_motor para que lea el archivo real
        with patch.object(motores_director, "DIRECCION", str(dir_motor)):
            with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                with patch.object(motores_director, "correr", side_effect=mock_correr):
                    with patch.object(motores_director, "turnos_perdidos_hermes", return_value=1):
                        with patch.object(director_chat, "leer", return_value=[]):
                            with patch.object(director_chat, "publicar"):
                                with patch.object(director_chat, "entrega"):
                                    with patch.object(cartero_director, "_contexto", return_value=""):
                                        cartero_director._entregar_hermes(
                                            mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                        )

        # Verificar que el archivo direccion-motor.json del tmp se actualizó con la nueva sesión
        with open(dir_motor, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("motor") == "hermes", f"Motor esperado 'hermes', got {datos.get('motor')}"
        assert datos.get("sesion") == "new-session-456", f"Sesión esperada 'new-session-456', got {datos.get('sesion')}"


# ── DIR1214B: pruebas con base de datos SQLite temporal ─────────────────────────────

def _crear_db_hermes_temporal(tmp_path: Path, filas: list[tuple[str, str]]) -> Path:
    """Crea una BD SQLite temporal con tabla session_admissions y filas dadas.
    Cada fila es (target_session_id, status).
    """
    db_path = tmp_path / "state.db"
    with sqlite3.connect(db_path) as conn:
        conn.execute("""
            CREATE TABLE session_admissions (
                seq INTEGER PRIMARY KEY,
                admission_id TEXT,
                target_session_id TEXT,
                status TEXT
            )
        """)
        for target_session_id, status in filas:
            conn.execute(
                "INSERT INTO session_admissions (target_session_id, status) VALUES (?, ?)",
                (target_session_id, status),
            )
        conn.commit()
    return db_path


def test_turnos_perdidos_hermes_cero_no_abre_sesion_nueva():
    """0 turnos unknown -> no se abre sesión nueva aunque haya 2 fallos de pasarela
    y la anotación tenga 8 días; la anotación se borra.
    """
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        # BD temporal con 0 turnos unknown para la sesión
        db_path = _crear_db_hermes_temporal(raiz, [("sesion-test-123", "confirmed")])

        dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
        dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
        dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "sesion-test-123"}))

        estado = _estado_base(raiz)
        sesion_pausada = "sesion-test-123"
        # Pausa de 8 días (más de 1 hora)
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 8 * 86400, "avisado": time.time() - 3600}}
        estado["hermes_pasarela_hasta"] = 0
        # 2 fallos consecutivos de pasarela (umbral)
        estado["hermes_fallos_pasarela_consecutivos"] = 2
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            # No debería llamarse porque no se debe crear sesión nueva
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

        # Guardar referencia a la función original antes de parchear
        turnos_perdidos_original = motores_director.turnos_perdidos_hermes

        with patch.object(motores_director, "DIRECCION", str(dir_motor_tmp)):
            with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                    with patch.object(motores_director, "correr", side_effect=lambda *a, **k: (1, "fallo")):
                        with patch.object(director_chat, "leer", return_value=[]):
                            with patch.object(director_chat, "publicar") as mock_publicar:
                                with patch.object(director_chat, "entrega"):
                                    with patch.object(cartero_director, "_contexto", return_value=""):
                                        with patch.object(
                                            motores_director, "turnos_perdidos_hermes",
                                            side_effect=lambda s, db=None: turnos_perdidos_original(s, db=str(db_path))
                                        ):
                                            resultado = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )

        # No debe crear sesión nueva (debe fallar o esperar, pero no "ok" con sesión nueva)
        # Como hay 2 fallos de pasarela pero 0 turnos perdidos, la anotación se borra y pausa_larga=False
        assert sesion_pausada not in estado.get("hermes_pausas", {}), "La anotación de pausa debería haberse borrado"
        # Verificar que direccion-motor.json NO cambió
        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("sesion") == sesion_pausada, f"La sesión no debería haber cambiado: {datos.get('sesion')}"


def test_turnos_perdidos_hermes_uno_abre_sesion_nueva():
    """1 turno unknown -> sí se abre sesión nueva."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        # BD temporal con 1 turno unknown para la sesión
        db_path = _crear_db_hermes_temporal(raiz, [("sesion-test-456", "unknown")])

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
            # Se llama para la sesión nueva (sin --resume)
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

        # Guardar referencia a la función original antes de parchear
        turnos_perdidos_original = motores_director.turnos_perdidos_hermes

        with patch.object(motores_director, "DIRECCION", str(dir_motor_tmp)):
            with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                    with patch.object(motores_director, "correr", side_effect=mock_correr):
                        with patch.object(director_chat, "leer", return_value=[]):
                            with patch.object(director_chat, "publicar") as mock_publicar:
                                with patch.object(director_chat, "entrega"):
                                    with patch.object(cartero_director, "_contexto", return_value=""):
                                        with patch.object(
                                            motores_director, "turnos_perdidos_hermes",
                                            side_effect=lambda s, db=None: turnos_perdidos_original(s, db=str(db_path))
                                        ):
                                            resultado = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )

        # Debe crear sesión nueva
        assert resultado == "ok", f"Resultado inesperado: {resultado}"
        # Verificar que se guardó la nueva sesión
        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("sesion") == "new-session-789", f"Sesión esperada 'new-session-789', got {datos.get('sesion')}"


def test_turnos_perdidos_hermes_ruta_inexistente_no_abre_sesion():
    """Ruta de BD inexistente -> None y no se abre sesión nueva."""
    with tempfile.TemporaryDirectory() as tmp:
        raiz = Path(tmp)
        # BD que NO existe
        db_path = raiz / "no_existe" / "state.db"

        dir_motor_tmp = raiz / ".starseed" / "direccion-motor.json"
        dir_motor_tmp.parent.mkdir(parents=True, exist_ok=True)
        dir_motor_tmp.write_text(json.dumps({"motor": "hermes", "sesion": "sesion-test-999"}))

        estado = _estado_base(raiz)
        sesion_pausada = "sesion-test-999"
        estado["hermes_pausas"] = {sesion_pausada: {"desde": time.time() - 7200, "avisado": time.time() - 3600}}
        estado["hermes_pasarela_hasta"] = 0
        estado["hermes_fallos_pasarela_consecutivos"] = 2
        cartero_director.guardar_estado(estado, raiz)

        mensaje = _mensaje_base()

        def mock_hermes_con_pausa(ejecutar, prompt, prompt_fresco, sesion, registrar=None, resolver=None):
            # No debería llamarse para crear sesión nueva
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

        # Guardar referencia a la función original antes de parchear
        turnos_perdidos_original = motores_director.turnos_perdidos_hermes

        with patch.object(motores_director, "DIRECCION", str(dir_motor_tmp)):
            with patch.object(motores_director, "hermes_con_pausa", side_effect=mock_hermes_con_pausa):
                with patch.object(motores_director, "direccion_motor", side_effect=mock_direccion_motor):
                    with patch.object(motores_director, "correr", side_effect=lambda *a, **k: (1, "fallo")):
                        with patch.object(director_chat, "leer", return_value=[]):
                            with patch.object(director_chat, "publicar") as mock_publicar:
                                with patch.object(director_chat, "entrega"):
                                    with patch.object(cartero_director, "_contexto", return_value=""):
                                        with patch.object(
                                            motores_director, "turnos_perdidos_hermes",
                                            side_effect=lambda s, db=None: turnos_perdidos_original(s, db=str(db_path))
                                        ):
                                            resultado = cartero_director._entregar_hermes(
                                                mensaje, "hermes/predeterminado", raiz=raiz, estado=estado
                                            )

        # No debe crear sesión nueva (turnos_perdidos_hermes devuelve None)
        # La anotación NO se borra porque es None (no 0)
        assert sesion_pausada in estado.get("hermes_pausas", {}), "La anotación de pausa NO debería borrarse con None"
        # Verificar que direccion-motor.json NO cambió
        with open(dir_motor_tmp, encoding="utf-8") as f:
            datos = json.load(f)
        assert datos.get("sesion") == sesion_pausada, f"La sesión no debería haber cambiado: {datos.get('sesion')}"


if __name__ == "__main__":
    import pytest
    sys.exit(pytest.main([__file__, "-v"]))
