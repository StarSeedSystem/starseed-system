#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del mensajero único del canal de diseño (CAN1130A §10.1, §10.5 y §10.6).

Sin red ni Telegram real: `canal_mensajes.tg` se sustituye por `ClienteFalso`,
que registra cada envío. El estado (dedup, contador, registro técnico) vive en
un temporal por prueba: nada toca `~/.starseed` real.

§10.5: todo aviso sin decisión para Maggasukha ni avance de un caso (Mac
401/sin respuesta, sesiones, reintentos, colas, reinicios, accesos) va al
Mando con destino «tecnico»; al chat de diseño solo llega, una vez, el aviso
⚠️ de un caso bloqueado más de 24 h, en palabras simples.
"""
import os
import re
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import pytest  # noqa: E402

import canal_enrutador as CE  # noqa: E402
import canal_mensajes as CM  # noqa: E402
import canal_tecnico as CT  # noqa: E402
from canal_mensajes import (  # noqa: E402
    LIMITE_PIE,
    LIMITE_TEXTO,
    MAX_NO_SOLICITADOS_DIA,
    PALABRAS_PROHIBIDAS,
    EstadoCanal,
    Tarjeta,
    _cortar,
    _es_tecnico,
    _guardar_estado,
    _hash_texto,
    _leer_estado,
    _limpiar_antiguos,
    _para_html,
    aviso_bloqueado_24h,
    aviso_tecnico,
    avance,
    caso_nuevo,
    chat_mando,
    chat_tecnico,
    decision,
    editar,
    enviar,
    foto,
    no_pude,
    peticion_recibida,
    peticion_resultado,
    respuesta,
    resumen_dia,
)

CHAT_DISENO = "123456"
CHAT_MANDO = "654321"


class ClienteFalso:
    """Sustituye a `canal_mensajes.tg`: registra cada llamada sin red."""

    def __init__(self):
        self.llamadas = []

    def __call__(self, metodo, datos=None, timeout=70):
        self.llamadas.append((metodo, dict(datos or {})))
        return {"ok": True, "result": {"message_id": 1000 + len(self.llamadas)}}

    def textos(self, chat_id):
        return [d["text"] for _m, d in self.llamadas if d.get("chat_id") == str(chat_id)]

    def total(self):
        return len(self.llamadas)


@pytest.fixture(autouse=True)
def cliente(monkeypatch, tmp_path):
    """Estado del mensajero en un temporal y cliente falso puesto (§10 sin red)."""
    falso = ClienteFalso()
    monkeypatch.setattr(CM, "DIR", str(tmp_path))
    monkeypatch.setattr(CM, "CANAL_DIR", str(tmp_path / "canal"))
    monkeypatch.setattr(CM, "MENSAJES_ENVIADOS", str(tmp_path / "canal" / "mensajes_enviados.json"))
    monkeypatch.setattr(CM, "TECNICOS_LOG", str(tmp_path / "tecnicos.log"))
    monkeypatch.setattr(CM, "tg", falso)
    monkeypatch.setattr(CM, "_registrar_mensaje_audiovisual", lambda *a, **k: None)
    monkeypatch.setattr(CM, "_reflejar_en_mac", lambda *a, **k: None)
    monkeypatch.setattr(CM, "CHAT", CHAT_DISENO)
    monkeypatch.setattr(CM, "ENV", {})
    monkeypatch.setenv("TELEGRAM_MANDO_CHAT_ID", CHAT_MANDO)
    return falso


def _palabras(texto):
    return set(re.findall(r"[a-záéíóúñ]+", str(texto or "").lower()))


def _sin_jerga(texto):
    """Sin `**`, sin «Alex» y sin palabras prohibidas como palabra completa (§10.1)."""
    return "**" not in texto and "alex" not in _palabras(texto) \
        and not (_palabras(texto) & PALABRAS_PROHIBIDAS)


class TestPlantillas:
    """Pruebas de las plantillas del §4."""

    def test_caso_nuevo(self):
        t = caso_nuevo(1, "Prueba", "Qué es esto", "Idea", "Siguiente paso")
        assert isinstance(t, Tarjeta)
        assert "#1 · Prueba" in t.texto
        assert "Qué es esto" in t.texto
        assert "<b>Fase:</b> Idea" in t.texto
        assert "<b>Siguiente:</b> Siguiente paso" in t.texto
        assert t.inline_keyboard is not None
        assert len(t.inline_keyboard[0]) == 4
        assert t.inline_keyboard[0][0]["callback_data"] == "caso:1:ver"
        assert t.inline_keyboard[0][1]["callback_data"] == "caso:1:si"
        assert t.inline_keyboard[0][2]["callback_data"] == "caso:1:cambios"
        assert t.inline_keyboard[0][3]["callback_data"] == "caso:1:pausa"

    def test_avance(self):
        t = avance(2, "Avance", "Idea", "Guion", "Se escribió el guion", "Aprobar el guion")
        assert "#2 · Avance" in t.texto
        assert "Idea → <b>Guion</b>" in t.texto
        assert "Se escribió el guion" in t.texto
        assert "<b>Te toca:</b> Aprobar el guion" in t.texto
        assert t.inline_keyboard is not None

    def test_avance_sin_decision_dice_que_no_hace_falta_nada(self):
        t = avance(2, "Avance", "Idea", "Guion", "Se escribió el guion",
                   "No necesito nada de ti.")
        assert "<b>Te toca:</b> No necesito nada de ti." in t.texto

    def test_decision(self):
        t = decision(3, "Decisión", "¿Qué prefieres?", "Opción A", "Opción B")
        assert "#3 · Decisión" in t.texto
        assert "¿Qué prefieres?" in t.texto
        assert "A) Opción A  ·  B) Opción B" in t.texto
        assert t.inline_keyboard is not None
        assert t.inline_keyboard[0][0]["callback_data"] == "caso:3:a"
        assert t.inline_keyboard[0][1]["callback_data"] == "caso:3:b"
        assert t.inline_keyboard[0][2]["callback_data"] == "caso:3:cambios"

    def test_peticion_recibida(self):
        t = peticion_recibida("quiero un vídeo", "lo hago con Higgsfield", 5)
        assert "<b>Entendí:</b> quiero un vídeo" in t.texto
        assert "<b>Lo hago así:</b> lo hago con Higgsfield" in t.texto
        assert "caso #5" in t.texto
        assert t.inline_keyboard is None

    def test_peticion_recibida_sin_caso(self):
        t = peticion_recibida("pregunta simple", "respondo directo")
        assert "caso #" not in t.texto

    def test_peticion_resultado(self):
        t = peticion_resultado(
            "Vídeo listo", "Se generó el vídeo correctamente",
            [("documento", "http://doc"), ("imagen", "http://img"), ("audio", "http://aud")])
        assert "✅ <b>Vídeo listo</b>" in t.texto
        assert "Se generó el vídeo correctamente" in t.texto
        assert t.inline_keyboard is not None
        botones = {b["text"] for b in t.inline_keyboard[0]}
        assert botones == {"📄 Documento", "🖼 Imagen", "🎧 Audio"}

    def test_peticion_resultado_sin_enlaces_sin_botones(self):
        t = peticion_resultado("Título", "Resultado", [])
        assert t.inline_keyboard is None

    def test_no_pude(self):
        t = no_pude("generar vídeo", "créditos agotados", "lo dejo en pausa")
        assert "⚠️ <b>generar vídeo</b>" in t.texto
        assert "créditos agotados" in t.texto
        assert "lo dejo en pausa" in t.texto
        assert t.inline_keyboard is not None
        assert t.inline_keyboard[0][0]["callback_data"] == "reintentar"
        assert t.inline_keyboard[0][1]["callback_data"] == "pausar"

    def test_resumen_dia(self):
        t = resumen_dia("30 nov", "#1 guion aprobado, #2 en producción", "#1, #2",
                        ["idea 1", "idea 2"])
        assert "Resumen del día · 30 nov" in t.texto
        assert "<b>Avanzó:</b> #1 guion aprobado, #2 en producción" in t.texto
        assert "<b>Te toca decidir:</b> #1, #2" in t.texto
        assert "<b>Ideas nuevas:</b> idea 1 | idea 2" in t.texto
        assert t.inline_keyboard is not None

    def test_resumen_dia_sin_ideas_y_maximo_tres(self):
        assert "<b>Ideas nuevas:</b> ninguna" in resumen_dia("30 nov", "nada nuevo", "nada", []).texto
        t = resumen_dia("30 nov", "avanzó", "nada", ["a", "b", "c", "d", "e"])
        assert "<b>Ideas nuevas:</b> a | b | c" in t.texto
        assert "| d" not in t.texto

    def test_respuesta(self):
        t = respuesta("¿Cómo va?", "Va bien, el guion está listo.")
        assert "💬 ¿Cómo va?" in t.texto
        assert "Va bien, el guion está listo." in t.texto
        assert t.inline_keyboard is None


class TestFormatoYLimites:
    """Escape HTML, límites de longitud y recorrido de salidas «malas» (§10.1)."""

    def test_para_html_escapado(self):
        assert _para_html("<script>") == '&lt;script&gt;'
        assert _para_html("Hola & adiós") == 'Hola &amp; adiós'

    def test_para_html_markdown_a_html(self):
        assert _para_html("**negrita**") == "<b>negrita</b>"
        assert _para_html("# Título") == "Título"
        assert _para_html("## Subtítulo") == "Subtítulo"
        assert _para_html("- item") == "• item"
        assert _para_html("* item") == "• item"

    def test_cortar_limite(self):
        texto = "a" * 700
        assert len(_cortar(texto, 600)) == 600
        assert _cortar(texto, 600).endswith("…")
        assert _cortar("corto", 600) == "corto"

    def test_plantilla_larga_no_supera_600(self):
        t = caso_nuevo(1, "x" * 200, "y" * 500, "Idea", "sig")
        assert len(t.texto) <= LIMITE_TEXTO

    def test_respuesta_larga_se_corta_a_600_sin_markdown(self):
        t = respuesta("**Hola Alex**", "z" * 2000)
        assert len(t.texto) <= LIMITE_TEXTO
        assert "**" not in t.texto

    def test_recorrido_plantillas_limpias_llega_a_diseno_sin_jerga(self, cliente):
        """§10.1: lo que sale por las plantillas al chat de diseño va limpio."""
        tarjetas = [
            caso_nuevo(1, "Vídeo intro", "Crear la pieza de presentación", "Idea",
                       "Escribir el guion"),
            avance(1, "Vídeo intro", "Idea", "Guion", "Guion escrito", "Validar el guion"),
            decision(1, "Vídeo intro", "¿Seguimos con este guion?", "Seguir", "Cambiarlo"),
            peticion_recibida("quiero el vídeo", "lo preparo y te aviso", 2),
            peticion_resultado("Vídeo listo", "La pieza está subida y se puede ver",
                               [("documento", "http://doc")]),
            resumen_dia("30 nov", "#1 guion aprobado", "#1", ["idea nueva"]),
            respuesta("¿Cómo va?", "El guion está listo para ver."),
        ]
        for t in tarjetas:
            # Las de caso llevan hilo; el resto son respuestas que cuentan como tales
            # solo si no son no solicitadas: se responde en el hilo del caso.
            t.reply_to_message_id = 42
            assert enviar(t) is not None
        textos = cliente.textos(CHAT_DISENO)
        assert len(textos) == len(tarjetas)
        assert cliente.textos(CHAT_MANDO) == []
        for texto in textos:
            assert len(texto) <= LIMITE_TEXTO, texto
            assert _sin_jerga(texto), texto

    def test_recorrido_texto_con_jerga_no_llega_a_diseno(self, cliente):
        """§10.1/§10.5: con jerga interna el mensajero desvía al Mando, no a diseño."""
        malo = Tarjeta(texto="Hola Alex, la Mac no responde (puerta 401); lo dejo en cola.")
        assert enviar(malo) is not None
        assert cliente.textos(CHAT_DISENO) == []
        assert len(cliente.textos(CHAT_MANDO)) == 1

    def test_foto_pie_maximo_1024_y_destino_diseno(self, monkeypatch, tmp_path, cliente):
        ruta = tmp_path / "tablero.png"
        ruta.write_bytes(b"\x89PNG\r\n\x1a\n")
        capturado = {}

        class _Resp:
            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

            def read(self):
                return b'{"ok": true, "result": {"message_id": 5}}'

        def urlopen_falsa(req, timeout=None):
            capturado["cuerpo"] = req.data.decode("utf-8", "ignore")
            return _Resp()

        monkeypatch.setattr("urllib.request.urlopen", urlopen_falsa)
        r = foto(str(ruta), "x" * 2000)
        assert r == {"message_id": 5}
        cuerpo = capturado["cuerpo"]
        assert CHAT_DISENO in cuerpo
        assert "x" * 1023 + "…" in cuerpo  # pie cortado a 1.024 (§3.1)
        assert "x" * 1024 not in cuerpo
        assert LIMITE_PIE == 1024


class TestDeduplicacionYRitmo:
    """Sin duplicados en 24 h (§3.8) y techo de mensajes no solicitados al día."""

    def test_hash_consistente(self):
        h1 = _hash_texto("mensaje de prueba")
        h2 = _hash_texto("mensaje de prueba")
        assert h1 == h2
        assert len(h1) == 12

    def test_no_duplicado_en_24h(self, cliente):
        t = caso_nuevo(1, "Test", "Contenido", "Idea", "Sig")
        assert enviar(t) is not None
        assert enviar(t) is None  # mismo texto: se bloquea antes de llamar a Telegram
        assert cliente.total() == 1

    def test_limpieza_antiguos(self):
        estado = EstadoCanal()
        estado.hash_enviados = {"hash1": time.time() - 25 * 3600, "hash2": time.time()}
        _limpiar_antiguos(estado)
        assert "hash1" not in estado.hash_enviados
        assert "hash2" in estado.hash_enviados

    def test_contador_no_solicitados(self, cliente):
        for i in range(MAX_NO_SOLICITADOS_DIA):
            t = caso_nuevo(1, f"Test{i}", f"Contenido{i}", "Idea", "Sig")
            assert enviar(t) is not None, f"Mensaje {i + 1} debería enviarse"
        t = caso_nuevo(1, "Test9", "Contenido9", "Idea", "Sig")
        assert enviar(t) is None, "El 9.º mensaje no solicitado debería bloquearse"
        assert cliente.total() == MAX_NO_SOLICITADOS_DIA

    def test_solicitados_no_cuentan(self, cliente):
        for i in range(15):
            t = caso_nuevo(1, f"Test{i}", f"Contenido{i}", "Idea", "Sig")
            t.reply_to_message_id = 100  # respuesta en un hilo: no es no solicitado
            assert enviar(t) is not None, f"Respuesta {i + 1} debería enviarse"
        assert cliente.total() == 15

    def test_enviar_fallo_de_telegram_devuelve_none(self, monkeypatch, cliente):
        monkeypatch.setattr(CM, "tg", lambda *a, **k: {"ok": False, "description": "sin red"})
        assert enviar(respuesta("¿Cómo va?", "Va bien.")) is None


# ── §10.5: avisos técnicos al Mando, nunca al chat de diseño ──────────────────

TEXTOS_TECNICOS = [
    "La Mac no responde (la puerta contestó 401). Dejo la orden en cola",
    "La Mac sigue sin respuesta tras el reinicio",
    "Tu sesión caducó; vuelve a entrar",
    "Sigo sin poder con tu petición; lo reintento como encargo",
    "Retiro de la cola tras 24 h: lo pasé a la dirección",
    "El orquestador no late; el enjambre se reinicia en 5 min",
    "Acceso denegado en la puerta; credencial caducada",
]


class TestEnrutadoTecnico:
    """§10.5: lo técnico va al Mando con destino «tecnico»; el resto, a diseño."""

    def test_es_tecnico_detecta_palabras_prohibidas(self):
        assert _es_tecnico("La Mac no responde")
        assert _es_tecnico("El orquestador falló")
        assert _es_tecnico("Commit abc123 integrado")
        assert _es_tecnico("Cola de tareas vacía")
        assert _es_tecnico("Puerta contestó 401")
        assert _es_tecnico("Reintento en 5 min")
        assert _es_tecnico("SHA-256 del entregable")
        assert not _es_tecnico("Guion aprobado, siguiente paso storyboard")

    def test_es_tecnico_no_confunde_subcadenas(self):
        # «ola» dentro de «Hola» y «cola» dentro de «escolar» no son jerga:
        # un saludo o un mensaje normal no puede desviarse al Mando (§3.7).
        assert not _es_tecnico("Hola Maggasukha, ¿cómo va el guion?")
        assert not _es_tecnico("El material escolar está listo para ver")
        assert not _es_tecnico("Guion aprobado, siguiente paso: storyboard")

    def test_enviar_tecnico_automatico_va_a_mando(self, cliente):
        t = caso_nuevo(1, "Técnico", "La Mac no responde (puerta 401)", "Idea", "Sig")
        assert enviar(t) is not None
        assert cliente.textos(CHAT_DISENO) == []
        assert len(cliente.textos(CHAT_MANDO)) == 1
        assert cliente.llamadas[0][0] == "sendMessage"
        assert cliente.llamadas[0][1]["chat_id"] == CHAT_MANDO

    def test_destino_tecnico_explicito_va_a_mando_aunque_el_texto_sea_simple(self, cliente):
        """«sesión caducó» no lleva palabra prohibida: sin el destino explícito
        caería al chat de diseño. Con destino «tecnico» va al Mando (§3.7)."""
        tarjeta = Tarjeta(texto="Tu sesión caducó; vuelve a entrar", destino="tecnico")
        assert not _es_tecnico(tarjeta.texto)
        assert enviar(tarjeta) is not None
        assert cliente.textos(CHAT_DISENO) == []
        assert len(cliente.textos(CHAT_MANDO)) == 1

    def test_enviar_normal_va_a_diseno(self, cliente):
        t = respuesta("¿Cómo va el guion?", "Está listo para ver.")
        assert enviar(t) is not None
        assert cliente.textos(CHAT_MANDO) == []
        assert len(cliente.textos(CHAT_DISENO)) == 1

    def test_chat_tecnico_es_siempre_el_mando(self, monkeypatch, cliente):
        """Aunque exista otro chat técnico configurado, lo técnico va al Mando:
        mientras no haya bot técnico propio, no se inventa otro destino."""
        monkeypatch.setenv("TELEGRAM_TECNICO_CHAT_ID", "999999")
        assert chat_tecnico() == CHAT_MANDO == chat_mando()
        assert aviso_tecnico("La Mac no responde (401); orden en cola") is not None
        assert cliente.textos("999999") == []
        assert cliente.textos(CHAT_DISENO) == []
        assert len(cliente.textos(CHAT_MANDO)) == 1

    def test_chat_mando_sin_variable_cae_al_chat_principal(self, monkeypatch):
        monkeypatch.delenv("TELEGRAM_MANDO_CHAT_ID", raising=False)
        assert chat_mando() == CHAT_DISENO

    @pytest.mark.parametrize("texto", TEXTOS_TECNICOS)
    def test_aviso_tecnico_va_al_mando_no_a_diseno(self, texto, cliente):
        assert aviso_tecnico(texto) is not None
        assert cliente.textos(CHAT_DISENO) == [], texto
        assert len(cliente.textos(CHAT_MANDO)) == 1, texto

    def test_aviso_tecnico_sin_red_no_lanza_y_queda_registrado(self, monkeypatch, tmp_path):
        def sin_red(*a, **k):
            raise RuntimeError("sin red")

        monkeypatch.setattr(CM, "tg", sin_red)
        assert aviso_tecnico("La Mac no responde (401); orden en cola") is None
        registro = (tmp_path / "tecnicos.log").read_text(encoding="utf-8")
        assert "401" in registro

    def test_canal_tecnico_avisar_va_al_mando(self, cliente):
        assert CT.destino_de("La Mac no responde (401); orden en cola") == "tecnico"
        assert CT.destino_de("Tu sesión caducó; vuelve a entrar") == "tecnico"
        assert CT.destino_de("Tu guion está listo para ver") == "diseno"
        assert CT.avisar("Sesión", "La sesión caducó; se reintenta en 5 min") is True
        assert cliente.textos(CHAT_DISENO) == []
        assert len(cliente.textos(CHAT_MANDO)) == 1

    def test_peticion_telegram_decir_tecnico_va_al_mando(self, cliente):
        """La superficie pública que usan los remitentes (`decir` con destino
        técnico en peticiones_telegram) pasa por este mismo mensajero."""
        import peticiones_telegram as PT

        PT.decir("La Mac no responde (401); la orden queda en cola.", destino="tecnico")
        PT.decir("Tu guion está listo para ver.", destino="diseno")
        assert len(cliente.textos(CHAT_MANDO)) == 1
        assert len(cliente.textos(CHAT_DISENO)) == 1


class TestCasoBloqueado24h:
    """La excepción de §10.5: un caso bloqueado > 24 h avisa UNA vez en diseño."""

    def test_plantilla_en_palabras_simples(self):
        t = aviso_bloqueado_24h("Vídeo intro", "Falta tu aprobación del guion.")
        assert t.texto.startswith("⚠️ <b>Vídeo intro</b>")
        assert "más de 24 horas" in t.texto
        assert "Falta tu aprobación del guion." in t.texto
        assert t.destino is None  # no es técnico: por eso puede llegar a diseño
        assert len(t.texto) <= LIMITE_TEXTO
        assert _sin_jerga(t.texto)

    def test_va_a_diseno_una_sola_vez_y_no_repite(self, cliente):
        t = aviso_bloqueado_24h("Vídeo intro", "Falta tu aprobación del guion.")
        assert enviar(t) is not None
        assert cliente.textos(CHAT_MANDO) == []
        diseno = cliente.textos(CHAT_DISENO)
        assert len(diseno) == 1 and diseno[0].count("⚠️") == 1
        # El mismo aviso repetido lo frena la deduplicación de 24 h: ni un
        # segundo envío ni una contradicción («reintento» + «retiro», §2).
        assert enviar(aviso_bloqueado_24h("Vídeo intro", "Falta tu aprobación del guion.")) is None
        assert cliente.textos(CHAT_DISENO) == diseno
        assert cliente.total() == 1


class TestComandosExistentes:
    """Los comandos de siempre siguen siendo comandos: no caen a petición (§10.2)."""

    @pytest.mark.parametrize("comando", [
        "/estado", "/sintesis", "/sintesis estado", "/alcance", "/ver 12",
        "/approve 12", "/edit 12 texto nuevo", "/reject 12", "/sent 12",
        "/higgsfield", "/higgsfield aprobar 1", "/ayuda", "/start",
    ])
    def test_comando_clasifica_como_comando(self, comando):
        assert CE.es_comando(comando)
        assert CE.clasificar(comando) == "comando"

    def test_el_comando_manda_sobre_el_caso(self):
        assert CE.clasificar("/estado", es_caso=True) == "comando"


class TestEditarYFoto:
    """`editar` reutiliza la misma tarjeta (una petición = un mensaje, §10.2)."""

    def test_editar_llama_editMessageText(self, cliente):
        t = peticion_resultado("Título", "Resultado actualizado", [])
        r = editar(123, t)
        assert r is not None
        metodo, payload = cliente.llamadas[0]
        assert metodo == "editMessageText"
        assert payload["message_id"] == 123
        assert payload["chat_id"] == CHAT_DISENO

    def test_foto_archivo_no_existe(self):
        assert foto("/no/existe.png", "Pie de foto") is None


class TestPersistenciaEstado:
    """Guardado y lectura del estado de deduplicación y ritmo."""

    def test_guardar_y_leer_estado(self):
        estado = EstadoCanal(hash_enviados={"abc": 1.0}, no_solicitados_hoy=3,
                             fecha_actual="2026-11-30")
        _guardar_estado(estado)
        leido = _leer_estado()
        assert leido.hash_enviados == {"abc": 1.0}
        assert leido.no_solicitados_hoy == 3
        assert leido.fecha_actual == "2026-11-30"


class TestIntegracion:
    """Flujo completo: caso nuevo → avance → resultado, todo a diseño (§10.2)."""

    def test_flujo_caso_nuevo_a_resultado(self, cliente):
        t1 = caso_nuevo(1, "Vídeo intro", "Crear vídeo de presentación", "Idea", "Guion")
        r1 = enviar(t1)
        assert r1 is not None
        msg_id = r1["message_id"]

        t2 = avance(1, "Vídeo intro", "Idea", "Guion", "Guion escrito y aprobado",
                    "Validar storyboard")
        t2.reply_to_message_id = msg_id
        assert enviar(t2) is not None

        t3 = peticion_resultado("Vídeo intro completado", "Vídeo generado y subido",
                                [("video", "http://drive.com/vid")])
        t3.reply_to_message_id = msg_id
        assert enviar(t3) is not None

        assert cliente.total() == 3
        assert len(cliente.textos(CHAT_DISENO)) == 3
        assert cliente.textos(CHAT_MANDO) == []


class TestDefectos1224:
    """Caducidad real, reintento tras fallo, un solo envío entre procesos, HTML entero y palabras corrientes."""

    def test_el_techo_y_las_huellas_de_ayer_caducan_al_enviar(self, cliente):
        _guardar_estado(EstadoCanal(hash_enviados={_hash_texto("igual"): time.time() - 25 * 3600},
                                    no_solicitados_hoy=MAX_NO_SOLICITADOS_DIA, fecha_actual="2026-01-01"))
        assert enviar(Tarjeta("igual")) is not None
        estado = _leer_estado()
        assert estado.no_solicitados_hoy == 1 and estado.fecha_actual == time.strftime("%Y-%m-%d")

    @pytest.mark.parametrize("lanza", [False, True])
    def test_un_fallo_de_telegram_no_deja_huella_ni_gasta_techo(self, monkeypatch, cliente, lanza):
        def falla(*a, **k):
            if lanza:
                raise RuntimeError("sin red")
            return {"ok": False}

        monkeypatch.setattr(CM, "tg", falla)
        if lanza:
            with pytest.raises(RuntimeError):
                enviar(Tarjeta("boceto"))
        else:
            assert enviar(Tarjeta("boceto")) is None
        assert _leer_estado().hash_enviados == {} and _leer_estado().no_solicitados_hoy == 0
        monkeypatch.setattr(CM, "tg", cliente)
        assert enviar(Tarjeta("boceto")) is not None

    def test_envios_simultaneos_salen_una_sola_vez(self, monkeypatch, tmp_path):
        registro = tmp_path / "envios"

        def lento(*a, **k):
            time.sleep(0.2)
            with open(registro, "a") as f:
                f.write("x")
            return {"ok": True, "result": {"message_id": 1}}

        monkeypatch.setattr(CM, "tg", lento)
        # Cada `enviar` abre su propio candado: entre hilos se excluyen igual que entre procesos.
        hilos = [threading.Thread(target=enviar, args=(Tarjeta("a la vez"),)) for _ in range(4)]
        for h in hilos:
            h.start()
        for h in hilos:
            h.join()
        assert registro.read_text() == "x"

    @pytest.mark.parametrize("largo", range(500, 620, 3))
    def test_el_corte_deja_html_valido(self, largo):
        for relleno in ("x", "& ", "**negrita** ", "<x> "):
            t = caso_nuevo(3, "Paz", (relleno * largo)[:largo], "Guion", "y & " * 60).texto
            assert len(t) <= LIMITE_TEXTO
            assert t.count("<b>") == t.count("</b>")
            assert not re.search(r"<(?!/?b>)|&(?!(?:amp|lt|gt|quot|#x27);)", t)
        for t in (CT.tarjeta_tecnica("Aviso", "&" * largo).texto,):
            assert len(t) <= LIMITE_TEXTO and not re.search(r"&(?!amp;)", t)

    def test_una_palabra_corriente_no_desvia_el_guion(self, cliente):
        texto = "La puerta de madera se abre"
        assert not _es_tecnico(texto) and CT.destino_de(texto) == "diseno"
        assert CT.destino_de("Estamos tomando planos en colaboración") == "diseno"
        assert enviar(Tarjeta(texto)) is not None
        assert cliente.textos(CHAT_DISENO) == [texto]


if __name__ == "__main__":
    raise SystemExit(pytest.main([__file__, "-v"]))
