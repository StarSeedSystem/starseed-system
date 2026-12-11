#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CAN1130G · Avisos técnicos fuera del chat de diseño (sin red ni Telegram real).

Todo por la superficie pública: `decir`/`avisar_tecnico` de peticiones_telegram
con un cliente falso que registra lo enviado, `canal_mensajes.enviar` con `tg`
falso, y los módulos puros `verificar_accesos` / `genesis_canon_logica` /
`oracle_nodo`. Nada toca red, Telegram real ni el disco real.
"""
import importlib
import json
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import canal_mensajes as CM  # noqa: E402
import genesis_canon_logica as GC  # noqa: E402
import oracle_nodo as ON  # noqa: E402
import peticiones_telegram as PT  # noqa: E402
import verificar_accesos as VA  # noqa: E402

CHAT_DISENO = "111111"
CHAT_MANDO = "222222"
CHAT_DIGITAL = "333333"


class ClienteFalso:
    """Sustituye a `canal_mensajes.tg`: registra cada llamada sin red."""

    def __init__(self):
        self.llamadas = []

    def __call__(self, metodo, datos=None, timeout=70):
        self.llamadas.append((metodo, dict(datos or {})))
        return {"ok": True, "result": {"message_id": 9000 + len(self.llamadas)}}

    def textos(self, chat_id):
        return [d["text"] for _m, d in self.llamadas if d.get("chat_id") == chat_id]

    def total(self):
        return len(self.llamadas)


def _aislar_cm(monkeypatch, tmp_path):
    """Estado del mensajero en un temporal; el cliente falso queda puesto."""
    cliente = ClienteFalso()
    monkeypatch.setattr(CM, "MENSAJES_ENVIADOS", str(tmp_path / "enviados.json"))
    monkeypatch.setattr(CM, "CANAL_DIR", str(tmp_path))
    monkeypatch.setattr(CM, "tg", cliente)
    monkeypatch.setattr(CM, "_registrar_mensaje_audiovisual", lambda *a, **k: None)
    monkeypatch.setattr(CM, "_reflejar_en_mac", lambda *a, **k: None)
    monkeypatch.setattr(CM, "CHAT", CHAT_DISENO)
    monkeypatch.setenv("TELEGRAM_MANDO_CHAT_ID", CHAT_MANDO)
    monkeypatch.setenv("TELEGRAM_TECNICO_CHAT_ID", CHAT_DIGITAL)
    return cliente


def _aislar_pt(monkeypatch, tmp_path):
    """La cola y los ficheros del bot en un temporal."""
    for nombre, valor in (
        ("DIR", str(tmp_path)), ("COLA", str(tmp_path / "cola.json")),
        ("ESTADO", str(tmp_path / "estado.json")),
        ("PREFERENCIAS", str(tmp_path / "preferencias.json")),
        ("RUTINAS", str(tmp_path / "rutinas.json")),
        ("CONDICIONES", str(tmp_path / "condiciones.json")),
        ("CONVERSACION", str(tmp_path / "conversacion.json")),
        ("ORDENES_MAC", str(tmp_path / "ordenes-mac.json")),
        ("CHAT", CHAT_DISENO),
    ):
        monkeypatch.setattr(PT, nombre, valor)
    return _aislar_cm(monkeypatch, tmp_path)


# ── §10.5: lo técnico no llega al chat de diseño ─────────────────────────────

TEXTOS_TECNICOS = [
    "La Mac no responde (la puerta contestó 401). Dejo la orden en cola…",
    "La sesión de NotebookLM ha caducado; se reintentará en 5 min.",
    "Sigo sin poder con tu petición; lo reintento como encargo.",
    "No pude con tu petición en 24 h: lo pasé a la dirección.",
    "NotebookLM vuelve a estar viva (reparada por refresh).",
    "Mac de vuelta: 2 orden(es) ejecutadas; 1 pendiente en la cola.",
    "La cola de tareas está vacía y el orquestador no late.",
    "No se pudo reparar la sesión automáticamente; revisa los logs.",
]


def test_decir_tecnico_va_al_mando_no_al_diseno(monkeypatch, tmp_path):
    cliente = _aislar_pt(monkeypatch, tmp_path)
    for texto in TEXTOS_TECNICOS:
        PT.decir(texto)
    assert cliente.textos(CHAT_DISENO) == [], cliente.textos(CHAT_DISENO)
    assert len(cliente.textos(CHAT_MANDO)) == len(TEXTOS_TECNICOS)


def test_decir_normal_sigue_al_diseno(monkeypatch, tmp_path):
    cliente = _aislar_pt(monkeypatch, tmp_path)
    PT.decir("Tu guion está listo y te espero en el storyboard.")
    assert cliente.textos(CHAT_MANDO) == []
    textos = cliente.textos(CHAT_DISENO)
    assert len(textos) == 1 and "guion" in textos[0]


def test_enviar_tarjeta_tecnico_va_al_mando(monkeypatch, tmp_path):
    cliente = _aislar_cm(monkeypatch, tmp_path)
    tarjeta = CM.Tarjeta(texto="Aviso de sistema: la puerta contestó 401")
    assert CM.enviar(tarjeta) is not None
    assert cliente.textos(CHAT_MANDO) != []
    assert cliente.textos(CHAT_DISENO) == []


def test_avisar_tecnico_publico_va_al_mando(monkeypatch, tmp_path):
    cliente = _aislar_pt(monkeypatch, tmp_path)
    PT.avisar_tecnico("La Mac no responde (401); orden en cola.")
    assert cliente.textos(CHAT_DISENO) == []
    assert "401" in "".join(cliente.textos(CHAT_MANDO))


def test_drenar_ordenes_no_escribe_en_diseno(monkeypatch, tmp_path):
    cliente = _aislar_pt(monkeypatch, tmp_path)
    PT.escribir_json(PT.ORDENES_MAC, [{"orden": "buscar_capacidad"}])
    assert PT.drenar_ordenes_mac(enviar_fn=lambda p: {"ok": True}) == 1
    assert cliente.total() == 0


# ── Caso bloqueado > 24 h: un solo aviso ⚠️ en el chat de diseño ────────────

def test_caso_24h_avisa_una_vez_en_diseno_y_no_repite(monkeypatch, tmp_path):
    cliente = _aislar_pt(monkeypatch, tmp_path)
    pid = 4242
    PT.escribir_json(PT.COLA, [{"id": pid, "texto": "haz el vídeo",
                                "recibida": time.time() - 25 * 3600,
                                "estado": "nueva", "intentos": 0}])
    monkeypatch.setattr(PT.CD, "al_buzon",
                        lambda *a, **k: {"id": "buzon-1", "analisis": ""})
    PT._expirar_si_24h(pid, PT.leer_json(PT.COLA, [])[0])
    aviso = "".join(cliente.textos(CHAT_DISENO))
    assert aviso.count("⚠️") == 1
    assert "24 h" in aviso or "24 horas" in aviso
    assert cliente.textos(CHAT_MANDO) != []
    # Segunda llamada sobre el mismo caso: cero avisos nuevos en diseño.
    antes = cliente.total()
    PT._expirar_si_24h(pid, {"id": pid, "texto": "haz el vídeo",
                             "recibida": time.time() - 25 * 3600,
                             "estado": "en_direccion"})
    assert cliente.total() == antes
    assert cliente.textos(CHAT_DISENO).count(aviso) == 1


# ── Preferencias mal guardadas: el aviso no llega al chat de diseño ─────────

def test_preferencia_mal_guardada_no_llega_al_diseno(monkeypatch, tmp_path):
    cliente = _aislar_pt(monkeypatch, tmp_path)
    PT._responder_con_regla_permanente(
        "Envíame antes la idea, propósito y storyboards de cada caso")
    assert cliente.textos(CHAT_DISENO) == []
    assert "Preferenc" in "".join(cliente.textos(CHAT_MANDO))


def test_condicion_no_crea_preferencia_ni_avisa_en_diseno(monkeypatch, tmp_path):
    cliente = _aislar_pt(monkeypatch, tmp_path)
    monkeypatch.setattr(PT, "_hfa_aprobaciones", lambda: {})
    monkeypatch.setattr(PT, "_hfa_propuestas", lambda: [])
    PT._aceptar_con_condiciones(
        "Envíame antes la idea, propósito, visión y storyboards de cada caso")
    prefs = PT._leer_preferencias()
    assert not any("Envíame" in str(v) for v in prefs.values())
    assert cliente.textos(CHAT_DISENO) == []


# ── Comandos existentes: siguen respondiendo en el chat de diseño ───────────

def test_comandos_existentes_siguen_en_diseno(monkeypatch, tmp_path):
    cliente = _aislar_pt(monkeypatch, tmp_path)
    monkeypatch.setattr(PT, "_hfa_propuestas", lambda: [])
    monkeypatch.setattr(PT, "_hfa_aprobaciones", lambda: {})
    monkeypatch.setattr(PT, "_hfa_gastos", lambda: [])
    monkeypatch.setattr(PT, "_hfa_limites", lambda: {})
    monkeypatch.setattr(PT, "texto_ayuda", lambda: "Ayuda de comandos")
    PT._comando_higgsfield_listar()
    PT._comando_alcance()
    assert cliente.textos(CHAT_MANDO) == []
    assert cliente.textos(CHAT_DISENO) != []


def test_procesar_multiformato_sesion_caida_no_avisa_en_diseno(monkeypatch, tmp_path):
    cliente = _aislar_pt(monkeypatch, tmp_path)
    monkeypatch.setattr(PT, "_procesar_multiformato_texto_solo",
                        lambda fecha: {"fecha": fecha, "formatos": []})
    import peticiones_notebooklm as PNB
    monkeypatch.setattr(PNB, "sesion_viva", lambda: False)
    PT._procesar_multiformato_con_degradacion("2026-12-11")
    assert cliente.textos(CHAT_DISENO) == []
    assert cliente.textos(CHAT_MANDO) != []


def test_sesion_vuelve_va_al_mando(monkeypatch, tmp_path):
    cliente = _aislar_pt(monkeypatch, tmp_path)
    PT.avisar_tecnico("NotebookLM vuelve a estar viva (reparada por refresh)")
    assert cliente.textos(CHAT_DISENO) == []
    assert cliente.textos(CHAT_MANDO) != []


# ── verificar_accesos: canal técnico en la tabla ────────────────────────────

def test_verificar_accesos_incluye_canal_tecnico():
    assert "tecnico" in VA.CANALES
    env = {"TELEGRAM_TECNICO_BOT_TOKEN": "t", "TELEGRAM_TECNICO_CHAT_ID": "9",
           "TELEGRAM_BOT_TOKEN": "t", "TELEGRAM_CHAT_ID": "9",
           "TELEGRAM_SINTESIS_BOT_TOKEN": "t", "TELEGRAM_SINTESIS_CHAT_ID": "9",
           "TELEGRAM_MAGGACORTEX_BOT_TOKEN": "t", "TELEGRAM_MAGGACORTEX_CHAT_ID": "9"}
    sondas = VA.sondear(env=env, pruebas=(True, True, True))
    tabla = VA.evaluar(sondas)
    tecnico = [f for f in tabla if f["canal"] == "tecnico"]
    assert len(tecnico) == len(VA.MEDIOS)
    assert all(f["estado"] in VA.ESTADOS for f in tecnico)
    resumen = VA.resumir(tabla)
    assert sum(resumen.values()) == len(tabla)


def test_verificar_accesos_tecnico_sin_bot_pendiente():
    env = {"TELEGRAM_BOT_TOKEN": "t", "TELEGRAM_CHAT_ID": "9",
           "TELEGRAM_SINTESIS_BOT_TOKEN": "t", "TELEGRAM_SINTESIS_CHAT_ID": "9",
           "TELEGRAM_MAGGACORTEX_BOT_TOKEN": "t", "TELEGRAM_MAGGACORTEX_CHAT_ID": "9"}
    sondas = VA.sondear(env=env, pruebas=(True, True, True))
    assert sondas[("tecnico", "telegram")][0] == "pendiente de bot"


# ── genesis_canon_logica: puente del canal técnico ──────────────────────────

CANALES_GEN = ("mando", "director-presidente", "claude-cowork", "claude-mac",
               "hermes", "telegram", "chatgpt", "antigravity", "ide", "terminal")
NOMBRES_GEN = {"mando": "Este chat (Genesis)", "director-presidente": "Director presidente",
               "claude-cowork": "Cowork", "claude-mac": "Mac", "hermes": "Hermes",
               "telegram": "Telegram", "chatgpt": "ChatGPT", "antigravity": "Antigravity",
               "ide": "IDE", "terminal": "Terminal"}
CHATS_GEN = {"nombre_canonico": "GENESIS · StarSeed OS", "entornos": {
    "telegram": {"id": None}}}


def test_canon_incluye_puente_tecnico():
    assert "canal-tecnico" in GC.PUENTES
    puente = GC.PUENTES["canal-tecnico"]
    assert puente["token"] == "TELEGRAM_TECNICO_BOT_TOKEN"
    assert puente["chat"] == "TELEGRAM_TECNICO_CHAT_ID"
    canon = GC.semilla(CHATS_GEN, CANALES_GEN, NOMBRES_GEN, "2026-12-11T00:00:00Z")
    fuentes = [c.get("fuente") for c in canon["chats"]]
    assert "puente:canal-tecnico" in fuentes
    assert GC.sin_ids(canon) is True
    tecnico = [c for c in canon["chats"] if c.get("fuente") == "puente:canal-tecnico"][0]
    claves = " ".join(r["clave"] for r in tecnico.get("refs", []))
    assert "TELEGRAM_TECNICO_CHAT_ID" in claves


# ── oracle_nodo: lo técnico va al Mando, nunca al chat de diseño ────────────

def test_oracle_avisar_tecnico_solo_publica_en_mando(monkeypatch):
    publicados = []

    class DirectorFalso:
        @staticmethod
        def publicar(texto, de=None, rol=None, tipo=None, **kw):
            publicados.append((texto, kw.get("canal", "mando")))

    monkeypatch.setitem(sys.modules, "director_chat", DirectorFalso)
    ON._avisar_tecnico("El nodo del A1 no late; se reintenta en 5 min.")
    assert publicados and all(canal == "mando" for _t, canal in publicados)
    assert all("diseno" not in canal and "audiovisual" not in canal
               for _t, canal in publicados)


def test_oracle_archivos_peticiones_incluye_mensajero():
    # ARCHIVOS_PETICIONES solo dispara el reinicio del servicio; el pull es del
    # repo entero. Aun así el mensajero debe estar declarado para reiniciar.
    assert "canal_mensajes.py" in ON.ARCHIVOS_PETICIONES
    assert "canal_tecnico.py" in ON.ARCHIVOS_PETICIONES


if __name__ == "__main__":
    import pytest
    raise SystemExit(pytest.main([__file__, "-v"]))
