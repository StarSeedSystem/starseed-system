#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de CAN1130C: enrutador limpio, una tarjeta editada y fallos sin contradicciones.

Sin red ni Telegram real: un cliente falso registra lo enviado y lo editado.
"""
import json
import os
import sys
from unittest.mock import MagicMock

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import canal_enrutador as ER  # noqa: E402
import peticiones_telegram as mod  # noqa: E402
from canal_mensajes import Tarjeta  # noqa: E402


class ClienteFalso:
    """Registra lo que el bot manda y edita, sin tocar Telegram."""

    def __init__(self):
        self.enviados: list[Tarjeta] = []
        self.editados: list[tuple[int, Tarjeta]] = []
        self.dichos: list[str] = []
        self.tg: list[tuple[str, dict]] = []

    def enviar(self, tarjeta, chat_id=None):
        self.enviados.append(tarjeta)
        return {"message_id": 100 + len(self.enviados)}

    def editar(self, message_id, tarjeta, chat_id=None):
        self.editados.append((message_id, tarjeta))
        return {"message_id": message_id}

    def decir(self, texto, modelo=""):
        self.dichos.append(texto)

    def llamar_tg(self, metodo, datos=None, timeout=70):
        self.tg.append((metodo, datos or {}))
        return {"ok": True, "result": {"message_id": 1}}


@pytest.fixture
def entorno(tmp_path, monkeypatch):
    cliente = ClienteFalso()
    rutas = {
        "CHAT": "123", "DIR": str(tmp_path),
        "COLA": str(tmp_path / "cola.json"), "ESTADO": str(tmp_path / "estado.json"),
        "PREFERENCIAS": str(tmp_path / "preferencias.json"), "RUTINAS": str(tmp_path / "rutinas.json"),
        "SALIDAS": str(tmp_path / "salidas"), "EXPEDIENTES": str(tmp_path / "expedientes.json"),
        "CONVERSACION": str(tmp_path / "conversacion.json"),
        "CONDICIONES": str(tmp_path / "condiciones.json"),
    }
    for nombre, valor in rutas.items():
        monkeypatch.setattr(mod, nombre, valor)
    monkeypatch.setattr(mod, "enviar", cliente.enviar)
    monkeypatch.setattr(mod, "editar", cliente.editar)
    monkeypatch.setattr(mod, "decir", cliente.decir)
    monkeypatch.setattr(mod, "tg", cliente.llamar_tg)
    monkeypatch.setattr(mod, "hay_trabajo", MagicMock())
    monkeypatch.setattr(mod, "_atender_orden_director_a1", lambda texto: None)
    monkeypatch.setattr(mod, "_avanzar_conjunto", lambda texto: False)
    monkeypatch.setattr(mod, "_es_peticion_higgsfield", lambda texto: False)
    monkeypatch.setattr(mod.CD, "es_pedido_de_trabajo", lambda texto: False)
    monkeypatch.setattr(mod.CD, "es_regla_permanente", lambda texto: False)
    return cliente


def _upd(texto, update_id=1, raiz=None):
    mensaje = {"chat": {"id": "123"}, "text": texto}
    if raiz:
        mensaje["reply_to_message"] = {"message_id": raiz}
    return {"update_id": update_id, "message": mensaje}


# ─── §10.2 · una petición = una tarjeta editada ─────────────────────────────────
def test_una_peticion_produce_una_sola_tarjeta_entendi(entorno):
    mod.recibir(_upd("Necesito una imagen del logo para el café", 7))
    assert len(entorno.enviados) == 1
    tarjeta = entorno.enviados[0]
    assert tarjeta.texto.startswith("📝") and "Entendí:" in tarjeta.texto
    assert "Lo hago así:" in tarjeta.texto
    assert not any("Recibido" in t for t in entorno.dichos)
    cola = mod.leer_json(mod.COLA, [])
    assert len(cola) == 1 and cola[0]["tarjeta_id"] == 101
    assert mod.hay_trabajo.set.called


def test_el_resultado_edita_la_misma_tarjeta_con_contenido(entorno):
    mod.recibir(_upd("Necesito una imagen del logo para el café", 8))
    p = mod.leer_json(mod.COLA, [])[-1]
    mod._resultado_tarjeta(p, "Propuesta lista", "Línea uno.\nLínea dos.\nLínea tres.")
    assert len(entorno.enviados) == 1 and len(entorno.editados) == 1
    mid, tarjeta = entorno.editados[0]
    assert mid == 101 and tarjeta.texto.startswith("✅")
    assert "Línea uno." in tarjeta.texto and "https://" not in tarjeta.texto


def test_un_si_sin_pregunta_pide_el_numero_y_no_llama_a_notebooklm(entorno, monkeypatch):
    llamado = []
    monkeypatch.setattr(mod, "hacer_notebooklm", lambda p, plan: llamado.append(p))
    mod.recibir(_upd("sí", 9))
    assert len(entorno.dichos) == 1
    assert "número del caso" in entorno.dichos[0]
    assert entorno.enviados == [] and llamado == [] and mod.leer_json(mod.COLA, []) == []


# ─── §10.6 · un fallo, un solo aviso ⚠️ sin contradicciones ──────────────────────
def test_un_fallo_produce_un_unico_aviso_con_botones(entorno, monkeypatch):
    monkeypatch.setattr(mod, "actualizar", lambda pid, **cambios: None)
    monkeypatch.setattr(mod, "interpretar", lambda texto, excluir_id=None: {
        "tipo": "respuesta", "fuente": "cuaderno", "drive_id": "", "artefactos": [], "resumen": ""})

    def falla(p):
        raise RuntimeError("los modelos no respondieron")

    monkeypatch.setattr(mod, "responder", falla)
    p = {"id": 1, "texto": "Hazme un resumen semanal", "tarjeta_id": 55, "intentos": 0,
         "convertida_a_encargo": True, "reintentos_encargo": 0}
    mod.atender(p)
    mod._avisar_fallo(p, "resumen semanal", "un paso no salió", "lo reintento en 5 min")
    assert len(entorno.editados) == 1
    tarjeta = entorno.editados[0][1]
    assert "⚠️" in tarjeta.texto
    assert "Reintentar" in json.dumps(tarjeta.inline_keyboard, ensure_ascii=False)
    assert "Dejarlo" in json.dumps(tarjeta.inline_keyboard, ensure_ascii=False)
    assert "Retiro de la cola" not in tarjeta.texto


def test_no_quedan_mensajes_contradictorios_de_reintento_y_retiro():
    fuente = open(os.path.join(os.path.dirname(__file__), "peticiones_telegram.py"), encoding="utf-8").read()
    assert "Retiro de la cola tras 24 h" not in fuente
    assert "Recibido ✓ Lo atiende MetaGenesis" not in fuente
    assert "En marcha en NotebookLM" not in fuente
    assert "También quedó en el cuaderno" not in fuente


# ─── Enrutador: orden comando → caso → respuesta corta → pregunta → petición ────
def test_orden_del_enrutador():
    assert ER.clasificar(_upd("/estado")).tipo == ER.COMANDO
    assert ER.clasificar(_upd("#4 cambios: más azul")).tipo == ER.CASO
    assert ER.clasificar(_upd("sí")).tipo == ER.RESPUESTA_CORTA
    assert ER.clasificar(_upd("¿Cómo va la síntesis?")).tipo == ER.PREGUNTA
    assert ER.clasificar(_upd("Hazme un informe de la semana")).tipo == ER.PETICION


def test_caso_por_numero_y_por_hilo():
    ruta = ER.clasificar(_upd("#2 sí"))
    assert (ruta.caso, ruta.accion) == (2, "si")
    ruta = ER.clasificar(_upd("pausa", raiz=77), hilos={77: 9})
    assert (ruta.caso, ruta.accion) == (9, "pausa")


def test_callback_de_caso():
    ruta = ER.clasificar({"callback_query": {"id": "cb1", "data": "caso:2:si",
                                             "message": {"chat": {"id": "123"}}}})
    assert (ruta.tipo, ruta.caso, ruta.accion) == (ER.CASO, 2, "si")
    assert ruta.callback_id == "cb1"


def test_respuesta_corta_y_pregunta_abierta():
    ruta = ER.clasificar(_upd("vale"), conversacion={"t": 9e18, "pregunta": "¿Seguimos?"})
    assert ruta.tipo == ER.RESPUESTA_CORTA and ruta.hay_pregunta
    vieja = ER.clasificar(_upd("vale"), conversacion={"t": 0, "pregunta": "¿Seguimos?"})
    assert not vieja.hay_pregunta


def test_callback_de_fallo():
    ruta = ER.clasificar({"callback_query": {"id": "cb2", "data": "reintentar"}})
    assert ruta.tipo == ER.FALLO and ruta.accion == "reintentar"


# ─── Preferencias: solo si empiezan por recuerda / siempre / a partir de ahora ──
def test_preferencia_solo_por_comienzo():
    assert ER.preferencia_permitida("Recuerda que me gusta el café")
    assert ER.preferencia_permitida("Siempre usa tono formal")
    assert ER.preferencia_permitida("A partir de ahora, sin markdown")
    assert not ER.preferencia_permitida("Envíame antes la idea, propósito y storyboards")
    assert not ER.preferencia_permitida("Para cada caso quiero el guion")


def test_limpiar_preferencias_mal_guardadas_copia_antes(tmp_path, monkeypatch):
    prefs = tmp_path / "preferencias.json"
    prefs.write_text(json.dumps({"preferencia": "Envíame antes la idea", "siempre": "usa tono formal",
                                 "nombre": "Maggasukha"}, ensure_ascii=False), encoding="utf-8")
    monkeypatch.setattr(mod, "PREFERENCIAS", str(prefs))
    quitadas = mod._limpiar_preferencias_mal_guardadas()
    assert quitadas == ["preferencia", "siempre"]
    assert (tmp_path / "preferencias.json.antes-can1130c").exists()
    datos = json.loads(prefs.read_text(encoding="utf-8"))
    assert datos == {"nombre": "Maggasukha"}


def test_peticion_no_se_guarda_como_preferencia(entorno, monkeypatch):
    guardadas = []
    monkeypatch.setattr(mod.CD, "es_regla_permanente", lambda texto: True)
    monkeypatch.setattr(mod, "_procesar_regla_permanente", lambda texto: guardadas.append(texto))
    mod.recibir(_upd("Envíame antes la idea, propósito y storyboards", 20))
    assert guardadas == []
    mod.recibir(_upd("Recuerda que me gusta el café", 21))
    assert guardadas == ["Recuerda que me gusta el café"]


# ─── Comandos de siempre pasan por el mensajero nuevo ───────────────────────────
def test_los_comandos_siguen_funcionando(entorno):
    mod.recibir(_upd("/estado", 30))
    assert entorno.dichos and not entorno.enviados
    assert mod.leer_json(mod.COLA, []) == []


def test_callback_actualiza_el_caso_y_edita_la_tarjeta(entorno, tmp_path):
    mod.escribir_json(mod.EXPEDIENTES, {"casos": [{
        "id": 2, "nombre": "Salas", "estado": "decides", "fase": 1, "mensaje_raiz": 900,
        "historial": []}]})
    mod.recibir({"update_id": 31, "callback_query": {
        "id": "cb9", "data": "caso:2:si", "message": {"chat": {"id": "123"}}}})
    caso = mod._caso(2)
    assert caso["estado"] == "trabajo" and caso["fase"] == 2
    assert caso["historial"] and caso["historial"][-1]["que"] == "si"
    assert any(metodo == "answerCallbackQuery" for metodo, _ in entorno.tg)
    assert entorno.editados and entorno.editados[0][0] == 900
