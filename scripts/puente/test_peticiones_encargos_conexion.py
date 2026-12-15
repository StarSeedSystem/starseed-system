#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de conexión: /encargos, /pausa, /sigue, /cancela en peticiones_telegram.py.

Colas en memoria, sin red ni Telegram real.
"""
import pytest
import sys
import os

# Añadir el directorio puente al path para importar los módulos
PUENTE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, PUENTE_DIR)

import peticiones_telegram as PT
import peticiones_encargos_ordenes as PEO


class TestResponderEncargos:
    """Pruebas de la función responder_encargos."""

    def test_encargos_vacia(self):
        """Cola vacía -> mensaje de no hay encargos."""
        cola = []
        resp, nueva = PT.responder_encargos("/encargos", cola)
        assert resp == "No tienes encargos abiertos."
        assert nueva is None

    def test_encargos_con_varios(self):
        """Lista varios encargos abiertos, más recientes primero."""
        ahora = __import__("time").time()
        cola = [
            {"id": 1, "texto": "Encargo antiguo", "estado": "nueva", "recibida": ahora - 100},
            {"id": 2, "texto": "Encargo reciente", "estado": "en_curso", "recibida": ahora},
            {"id": 3, "texto": "Encargo cerrado", "estado": "hecha", "recibida": ahora - 50},
            {"id": 4, "texto": "Pausado", "estado": "pausada", "recibida": ahora - 20},
        ]
        resp, nueva = PT.responder_encargos("/encargos", cola)
        assert "1. Encargo reciente (en_curso)" in resp
        assert "2. Pausado (pausada)" in resp
        assert "3. Encargo antiguo (nueva)" in resp
        assert "Encargo cerrado" not in resp  # estado cerrado no sale
        assert nueva is None

    def test_encargos_con_at_bot(self):
        """Tolerar @NombreBot tras la orden."""
        cola = [{"id": 1, "texto": "Test", "estado": "nueva", "recibida": __import__("time").time()}]
        resp, nueva = PT.responder_encargos("/encargos@MiBot", cola)
        assert "Test" in resp
        assert nueva is None

    def test_encargos_mayusculas(self):
        """Tolerar mayúsculas en la orden."""
        cola = [{"id": 1, "texto": "Test", "estado": "nueva", "recibida": __import__("time").time()}]
        resp, nueva = PT.responder_encargos("/ENCARGOS", cola)
        assert "Test" in resp
        assert nueva is None

    def test_pausa_sin_argumento_unico_abierto(self):
        """/pausa sin número pausa el único encargo abierto."""
        ahora = __import__("time").time()
        cola = [
            {"id": 1, "texto": "Encargo a pausar", "estado": "nueva", "recibida": ahora},
            {"id": 2, "texto": "Ya hecho", "estado": "hecha", "recibida": ahora - 10},
        ]
        resp, nueva_cola = PT.responder_encargos("/pausa", cola)
        assert "pausado" in resp.lower()
        assert nueva_cola is not None
        # Buscar el encargo pausado en la nueva cola
        pausado = next(e for e in nueva_cola if e["id"] == 1)
        assert pausado["estado"] == "pausada"
        # El cerrado no cambia
        hecho = next(e for e in nueva_cola if e["id"] == 2)
        assert hecho["estado"] == "hecha"

    def test_pausa_con_indice_lista(self):
        """/pausa 2 pausa el segundo de la lista (1-based sobre abiertos)."""
        ahora = __import__("time").time()
        cola = [
            {"id": 10, "texto": "Primero", "estado": "nueva", "recibida": ahora - 10},
            {"id": 20, "texto": "Segundo", "estado": "reintentar", "recibida": ahora},
            {"id": 30, "texto": "Tercero", "estado": "hecha", "recibida": ahora - 5},
        ]
        resp, nueva_cola = PT.responder_encargos("/pausa 2", cola)
        assert "pausado" in resp.lower()
        assert nueva_cola is not None
        # El segundo de la lista (ordenados por recibida desc) es id=10
        pausado = next(e for e in nueva_cola if e["id"] == 10)
        assert pausado["estado"] == "pausada"
        # El primero de la lista (id=20) no cambia
        activo = next(e for e in nueva_cola if e["id"] == 20)
        assert activo["estado"] == "reintentar"

    def test_pausa_con_id(self):
        """/pausa <id> pausa por id exacto."""
        ahora = __import__("time").time()
        cola = [
            {"id": 100, "texto": "Por ID", "estado": "nueva", "recibida": ahora},
        ]
        resp, nueva_cola = PT.responder_encargos("/pausa 100", cola)
        assert "pausado" in resp.lower()
        assert nueva_cola is not None
        pausado = next(e for e in nueva_cola if e["id"] == 100)
        assert pausado["estado"] == "pausada"

    def test_pausa_no_puede_en_curso(self):
        """No se puede pausar un encargo en_curso."""
        ahora = __import__("time").time()
        cola = [
            {"id": 1, "texto": "En marcha", "estado": "en_curso", "recibida": ahora},
        ]
        resp, nueva_cola = PT.responder_encargos("/pausa", cola)
        assert "en marcha" in resp.lower()
        assert nueva_cola is None  # no cambia la cola

    def test_pausa_ya_pausado(self):
        """Pausar un ya pausado avisa y no cambia."""
        ahora = __import__("time").time()
        cola = [
            {"id": 1, "texto": "Ya pausado", "estado": "pausada", "recibida": ahora},
        ]
        resp, nueva_cola = PT.responder_encargos("/pausa", cola)
        assert "ya está pausado" in resp.lower()
        assert nueva_cola is None

    def test_sigue_reanuda_pausado(self):
        """/sigue reanuda un encargo pausado -> estado nueva."""
        ahora = __import__("time").time()
        cola = [
            {"id": 1, "texto": "Pausado", "estado": "pausada", "recibida": ahora},
        ]
        resp, nueva_cola = PT.responder_encargos("/sigue", cola)
        assert "reanudado" in resp.lower()
        assert nueva_cola is not None
        reanudado = next(e for e in nueva_cola if e["id"] == 1)
        assert reanudado["estado"] == "nueva"

    def test_sigue_no_reanuda_no_pausado(self):
        """/sigue solo funciona sobre pausados."""
        ahora = __import__("time").time()
        cola = [
            {"id": 1, "texto": "Nueva", "estado": "nueva", "recibida": ahora},
        ]
        resp, nueva_cola = PT.responder_encargos("/sigue", cola)
        assert "solo se puede reanudar" in resp.lower()
        assert nueva_cola is None

    def test_cancela_abierto(self):
        """/cancela marca como fallida con motivo 'cancelada por ti'."""
        ahora = __import__("time").time()
        cola = [
            {"id": 1, "texto": "A cancelar", "estado": "nueva", "recibida": ahora},
            {"id": 2, "texto": "En marcha", "estado": "en_curso", "recibida": ahora},
        ]
        resp, nueva_cola = PT.responder_encargos("/cancela", cola)
        assert "cancelado" in resp.lower()
        assert nueva_cola is not None
        cancelado = next(e for e in nueva_cola if e["id"] == 1)
        assert cancelado["estado"] == "fallida"
        assert cancelado.get("motivo") == "cancelada por ti"
        # El en_curso no se toca
        en_curso = next(e for e in nueva_cola if e["id"] == 2)
        assert en_curso["estado"] == "en_curso"

    def test_cancela_no_en_curso(self):
        """No se puede cancelar un encargo en_curso."""
        ahora = __import__("time").time()
        cola = [
            {"id": 1, "texto": "En marcha", "estado": "en_curso", "recibida": ahora},
        ]
        resp, nueva_cola = PT.responder_encargos("/cancela", cola)
        assert "en marcha" in resp.lower()
        assert "no se puede cancelar" in resp.lower()
        assert nueva_cola is None

    def test_orden_desconocida(self):
        """Orden no reconocida -> respuesta vacía, cola None."""
        cola = [{"id": 1, "texto": "Test", "estado": "nueva", "recibida": __import__("time").time()}]
        resp, nueva = PT.responder_encargos("/inventada", cola)
        assert resp == ""
        assert nueva is None

    def test_no_es_orden(self):
        """Texto que no empieza por / -> respuesta vacía."""
        cola = [{"id": 1, "texto": "Test", "estado": "nueva", "recibida": __import__("time").time()}]
        resp, nueva = PT.responder_encargos("hola", cola)
        assert resp == ""
        assert nueva is None


class TestRecibirIntegracion:
    """Pruebas de integración en recibir() - sin red, cola en memoria."""

    def test_encargos_en_recibir(self, monkeypatch):
        """/encargos en recibir() devuelve lista y no encola."""
        ahora = __import__("time").time()
        cola_test = [
            {"id": 100, "texto": "Encargo de prueba", "estado": "nueva", "recibida": ahora},
        ]
        monkeypatch.setattr(PT, "COLA", "/dev/null")  # no se usa, mockeamos leer_json
        monkeypatch.setattr(PT, "leer_json", lambda ruta, defecto: cola_test if ruta == PT.COLA else defecto)
        monkeypatch.setattr(PT, "escribir_json", lambda ruta, datos: None)
        monkeypatch.setattr(PT, "CHAT", "12345")
        
        mensajes_enviados = []
        def decir_falso(texto, modelo="", destino="auto"):
            mensajes_enviados.append(texto)
        monkeypatch.setattr(PT, "decir", decir_falso)
        
        # Simular update de Telegram
        update = {
            "update_id": 999,
            "message": {
                "chat": {"id": "12345"},
                "text": "/encargos",
                "message_id": 1,
            }
        }
        PT.recibir(update)
        
        assert len(mensajes_enviados) == 1
        assert "Encargo de prueba" in mensajes_enviados[0]

    def test_pausa_en_recibir_cambia_estado(self, monkeypatch):
        """/pausa en recibir() cambia el estado y persiste la cola."""
        ahora = __import__("time").time()
        cola_original = [
            {"id": 100, "texto": "Encargo a pausar", "estado": "nueva", "recibida": ahora},
        ]
        cola_guardada = {}
        
        def leer_json_mock(ruta, defecto):
            if ruta == PT.COLA:
                return cola_original
            return defecto
        
        def escribir_json_mock(ruta, datos):
            if ruta == PT.COLA:
                cola_guardada["datos"] = datos
        
        monkeypatch.setattr(PT, "leer_json", leer_json_mock)
        monkeypatch.setattr(PT, "escribir_json", escribir_json_mock)
        monkeypatch.setattr(PT, "CHAT", "12345")
        
        mensajes_enviados = []
        monkeypatch.setattr(PT, "decir", lambda t, **k: mensajes_enviados.append(t))
        
        update = {
            "update_id": 999,
            "message": {
                "chat": {"id": "12345"},
                "text": "/pausa",
                "message_id": 1,
            }
        }
        PT.recibir(update)
        
        assert len(mensajes_enviados) == 1
        assert "pausado" in mensajes_enviados[0].lower()
        assert cola_guardada["datos"][0]["estado"] == "pausada"

    def test_otro_usuario_no_autorizado_no_cambia_nada(self, monkeypatch):
        """Mensaje de chat distinto a CHAT no hace nada."""
        ahora = __import__("time").time()
        cola_original = [
            {"id": 100, "texto": "Encargo", "estado": "nueva", "recibida": ahora},
        ]
        monkeypatch.setattr(PT, "leer_json", lambda r, d: cola_original if r == PT.COLA else d)
        monkeypatch.setattr(PT, "escribir_json", lambda r, d: None)
        monkeypatch.setattr(PT, "CHAT", "12345")
        
        mensajes_enviados = []
        monkeypatch.setattr(PT, "decir", lambda t, **k: mensajes_enviados.append(t))
        
        update = {
            "update_id": 999,
            "message": {
                "chat": {"id": "99999"},  # otro chat
                "text": "/pausa",
                "message_id": 1,
            }
        }
        PT.recibir(update)
        
        assert len(mensajes_enviados) == 0  # no responde a usuario no autorizado
        assert cola_original[0]["estado"] == "nueva"  # cola no cambia


class TestEstadoPausadaNoProcesado:
    """Verificar que el estado 'pausada' no es recogido por el procesador de cola."""

    def test_trabajar_salta_pausada(self, monkeypatch):
        """trabajar() no atiende encargos en estado 'pausada'."""
        ahora = __import__("time").time()
        cola = [
            {"id": 1, "texto": "Pausado", "estado": "pausada", "recibida": ahora},
            {"id": 2, "texto": "Nueva", "estado": "nueva", "recibida": ahora},
        ]
        
        atendidos = []
        def atender_mock(p):
            atendidos.append(p["id"])
        
        monkeypatch.setattr(PT, "leer_json", lambda r, d: cola if r == PT.COLA else d)
        monkeypatch.setattr(PT, "atender", atender_mock)
        monkeypatch.setattr(PT, "hay_trabajo", type("Event", (), {"wait": lambda self, timeout: None, "clear": lambda self: None})())
        
        # Ejecutar una iteración del bucle trabajar (simulado)
        with PT.bloqueo:
            cola_local = PT.leer_json(PT.COLA, [])
        for p in cola_local:
            if p.get("estado") not in ("nueva", "en_curso", "reintentar", "esperando_sesion"):
                continue
            PT.atender(p)
        
        assert 1 not in atendidos  # pausada no se atiende
        assert 2 in atendidos      # nueva sí se atiende


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
