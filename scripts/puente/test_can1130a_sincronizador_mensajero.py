#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CAN1130A · el sincronizador habla al canal de diseño solo por el mensajero único.

Pruebas §10.1 y §10.5 de `architecture/canal-diseno-1130.md`. Sin red ni Telegram real:
`canal_mensajes.tg` es un cliente falso que registra lo enviado.
"""
from __future__ import annotations

import json
import re
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

import canal_casos as CC  # noqa: E402
import canal_mensajes as CM  # noqa: E402
import sincronizador_direccion as SD  # noqa: E402

DISENO, GENERAL = "111", "222"
TECNICOS = (
    "La Mac no responde (la puerta contestó 401). Dejo la orden pendiente",
    "Retiro de la cola tras 24 h",
    "Commit abc123 integrado por el orquestador",
)
LARGO_MALO = "## Hola Alex\n**Propuesta** con <etiquetas> & signos\n- punto uno\n" + "colaboración creativa & más " * 80


class TelegramFalso:
    def __init__(self):
        self.envios = []
        self.acepta = True

    def __call__(self, metodo, datos=None, timeout=70):
        self.envios.append((metodo, dict(datos or {}), CM.TOKEN))
        if not self.acepta:
            return {"ok": False, "description": "HTTP 500"}
        return {"ok": True, "result": {"message_id": len(self.envios)}}


@pytest.fixture()
def tg(monkeypatch, tmp_path):
    """Camino de producción completo (sin `enviar_fn`), con estado en un temporal."""
    falso = TelegramFalso()
    monkeypatch.setenv("STARSEED_CHAT_EN_PRUEBAS", "1")
    monkeypatch.delenv("TELEGRAM_MANDO_CHAT_ID", raising=False)
    monkeypatch.setattr(CM, "DIR", str(tmp_path))
    monkeypatch.setattr(CM, "CANAL_DIR", str(tmp_path / "canal"))
    monkeypatch.setattr(CM, "MENSAJES_ENVIADOS", str(tmp_path / "canal" / "enviados.json"))
    monkeypatch.setattr(CM, "TECNICOS_LOG", str(tmp_path / "tecnicos.log"))
    monkeypatch.setattr(CM, "tg", falso)
    monkeypatch.setattr(CM, "TOKEN", "")
    monkeypatch.setattr(CM, "ENV", {})
    monkeypatch.setattr(CM, "CHAT", DISENO)
    monkeypatch.setattr(CM, "_reflejar_en_mac", lambda *a, **k: None)
    monkeypatch.setattr(CC, "cargar", lambda ruta=None: [{"id": 2, "nombre": "Paz", "mensaje_raiz": 77}])
    monkeypatch.setattr(SD, "cargar_canales_direccion", lambda ruta=None: {})
    credenciales = {"audiovisual": ("tok-diseno", DISENO), "mando": ("tok-general", GENERAL)}
    monkeypatch.setattr(SD, "leer_telegram_canal", lambda c, **k: credenciales.get(c, ("", "")))

    def sin_red(*a, **k):
        raise AssertionError("intento de red real")

    monkeypatch.setattr(SD.urllib.request, "urlopen", sin_red)
    return falso


def _enviar(texto, **kw):
    return SD.enviar_telegram_canal("audiovisual", texto, prefijo="Audiovisual y diseño", **kw)


def _limpio(texto):
    palabras = set(re.findall(r"[a-záéíóúñ]+", texto.lower()))
    assert len(texto) <= CM.LIMITE_TEXTO
    assert "**" not in texto and "##" not in texto
    assert "alex" not in palabras and not palabras & CM.PALABRAS_PROHIBIDAS
    # HTML que Telegram acepta: solo <b> emparejadas y ninguna entidad partida.
    assert texto.count("<b>") == texto.count("</b>")
    assert not re.search(r"<(?!/?b>)", texto)
    assert not re.search(r"&(?!(?:amp|lt|gt|quot|#x27);)", texto)


# ─── §10.1 · límite, HTML y voz ───────────────────────────────────────────


def test_texto_largo_llega_entero_y_con_formato(tg):
    assert _enviar(LARGO_MALO) == (True, "ok")
    textos = [datos["text"] for _, datos, _ in tg.envios]
    assert all(datos["chat_id"] == DISENO and datos["parse_mode"] == "HTML" and tok == "tok-diseno" for _, datos, tok in tg.envios)
    assert textos[0].startswith("💬 Audiovisual y diseño\n<b>Hola Maggasukha</b>\n<b>Propuesta</b> con &lt;etiquetas&gt;")
    assert "\n• punto uno" in textos[0]
    assert sum(t.count("colaboración creativa") for t in textos) == 80  # nada se recorta ni se resume


@pytest.mark.parametrize("largo", range(540, 640, 7))
def test_el_corte_nunca_parte_etiquetas_ni_entidades(largo):
    for relleno in ("& ", "**negrita** ", "<x> ", "colaboración ", "&"):
        _limpio(CM._cortar(CM._para_html(relleno * largo), CM.LIMITE_TEXTO))


def test_plantilla_con_icono_no_lleva_otro_y_responde_en_el_hilo_del_caso(tg):
    _enviar("🔄 #2 · Paz: guion terminado")
    datos = tg.envios[0][1]
    assert "💬" not in datos["text"] and "#2 · Paz" in datos["text"]
    assert datos["reply_to_message_id"] == 77


def test_respuesta_a_una_orden_se_queda_en_diseno_sin_jerga(tg):
    assert _enviar("Van 3 tareas en la cola del enjambre: todo bien.", es_respuesta=True)[0]
    assert tg.envios[0][1]["chat_id"] == DISENO
    _limpio(tg.envios[0][1]["text"])


# ─── Ritmo: sin duplicados, techo y reintentos ────────────────────────────


def test_repetido_en_24h_no_se_envia_y_caduca_despues(tg):
    assert _enviar("Boceto listo")[0]
    ok, detalle = _enviar("Boceto listo")
    assert ok and "deduplicado" in detalle and len(tg.envios) == 1
    estado = CM._leer_estado()
    estado.hash_enviados = {h: time.time() - 25 * 3600 for h in estado.hash_enviados}
    CM._guardar_estado(estado)
    assert _enviar("Boceto listo") == (True, "ok") and len(tg.envios) == 2


def test_techo_diario_se_dice_y_se_renueva_al_dia_siguiente(tg):
    for i in range(CM.MAX_NO_SOLICITADOS_DIA):
        assert _enviar(f"Boceto {i}") == (True, "ok")
    ok, detalle = _enviar("Uno de más")
    assert not ok and "techo diario" in detalle
    assert len(tg.envios) == CM.MAX_NO_SOLICITADOS_DIA
    estado = CM._leer_estado()
    estado.fecha_actual = "2026-01-01"
    CM._guardar_estado(estado)
    assert _enviar("Uno de más") == (True, "ok")


def test_fallo_de_telegram_no_quema_el_reintento(tg):
    tg.acepta = False
    ok, detalle = _enviar("Boceto listo")
    assert not ok and "no confirmó" in detalle
    assert CM._leer_estado().no_solicitados_hoy == 0
    tg.acepta = True
    assert _enviar("Boceto listo") == (True, "ok")


# ─── §10.5 · lo técnico va a Genesis ──────────────────────────────────────


@pytest.mark.parametrize("texto", TECNICOS)
@pytest.mark.parametrize("chat_mando", ["", "333"])
def test_tecnico_no_llega_a_diseno_y_llega_integro_a_genesis(tg, monkeypatch, tmp_path, texto, chat_mando):
    if chat_mando:
        monkeypatch.setenv("TELEGRAM_MANDO_CHAT_ID", chat_mando)
    salidas = []

    class Respuesta:
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self): return b'{"ok": true}'

    def urlopen(req, timeout=0):
        salidas.append((req.full_url, json.loads(req.data)))
        return Respuesta()

    monkeypatch.setattr(SD.urllib.request, "urlopen", urlopen)
    res = SD.publicar_en_canal_especializado(
        "audiovisual", texto, de="hermes", raiz=tmp_path, espejar_hermes=False, enrutar_direccion=False)
    assert res["telegram_ok"] and tg.envios == []
    (url, datos), = salidas
    assert "bottok-general/" in url and datos["chat_id"] == (chat_mando or GENERAL)
    assert texto in datos["text"] and "[[" not in datos["text"]


def test_tecnico_sin_chat_de_genesis_queda_anotado_y_no_va_a_diseno(tg, monkeypatch):
    monkeypatch.setattr(SD, "leer_telegram_canal",
                        lambda c, **k: ("tok-diseno", DISENO) if c == "audiovisual" else ("", ""))
    ok, _ = _enviar(TECNICOS[0])
    assert not ok and tg.envios == []
    assert TECNICOS[0] in Path(CM.TECNICOS_LOG).read_text(encoding="utf-8")


def test_credenciales_de_genesis_son_las_del_canal_general(tmp_path, monkeypatch):
    for k in ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "TELEGRAM_MANDO_CHAT_ID"):
        monkeypatch.delenv(k, raising=False)
    env = tmp_path / "env"
    env.write_text("TELEGRAM_BOT_TOKEN" "=tg\nTELEGRAM_CHAT_ID=22\n", encoding="utf-8")
    assert SD.leer_telegram_canal("mando", archivos=[str(env)]) == ("tg", "22")


# ─── Sin eco ni restos del envío directo ──────────────────────────────────


def test_lo_enviado_no_vuelve_como_mensaje_nuevo(tg, tmp_path):
    _enviar("Boceto listo")
    _enviar("🔄 #2 · Paz: guion terminado")
    CM._registrar_mensaje_audiovisual("saliente", {}, "💬 \nRespuesta propia del bot")
    n = SD.sincronizar_desde_a1_audiovisual({}, CM._audiovisual_log_path(), raiz=tmp_path)
    textos = [r["texto"] for r in SD._leer_jsonl_canal(SD._archivo_canal_jsonl("audiovisual", raiz=tmp_path))]
    assert n == 1 and textos == ["💬 \nRespuesta propia del bot"]


def test_en_pruebas_sin_cliente_falso_no_envia(tg, monkeypatch):
    monkeypatch.delenv("STARSEED_CHAT_EN_PRUEBAS")
    assert _enviar("Boceto listo") == (False, "bloqueado en pruebas sin inyección")
    assert tg.envios == []
