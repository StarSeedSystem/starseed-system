#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CAN0102A · En los cuatro canales el mensaje llega entero, las opciones se pulsan y ningún botón queda sin respuesta."""
import json

import pytest

import canal_casos as CC
import canal_mensajes as CM
import contactos_canal as CO
import director_autodesarrollo as DA
import director_presidente as DP
import opus_director
import peticiones_telegram as PT
import relevo_canales as RC
import sincronizador_direccion as SD

OPCIONES = "Hay dos caminos.\nA) Guion: lo escribo hoy\nB) Bocetos: tardan dos días"


def _boton(dato, texto=OPCIONES, chat="7", uid=50):
    return {"update_id": uid, "callback_query": {"id": "cb", "data": dato, "from": {"id": 7},
                                                 "message": {"message_id": 3, "chat": {"id": chat}, "text": texto}}}


@pytest.fixture
def credenciales(monkeypatch):
    monkeypatch.setattr(SD, "leer_telegram_canal", lambda c, **k: ("tok", "7"))
    monkeypatch.setattr(SD, "cargar_canales_direccion", lambda ruta=None: {})


def _enviar(canal, texto):
    envios = []
    assert SD.enviar_telegram_canal(canal, texto, enviar_fn=lambda *a: envios.append(a) or (True, "ok"))[0]
    return envios


def test_principal_lleva_botones_y_general_no(credenciales):
    assert _enviar("principal", OPCIONES)[-1][3]["inline_keyboard"][0][0]["callback_data"] == "opc:A"
    assert all(len(e) == 3 for e in _enviar("general", OPCIONES))  # su bot lo lee Hermes: allí se responde con la letra


def test_principal_manda_el_texto_largo_entero(credenciales):
    envios = _enviar("principal", "\n\n".join("Párrafo %d. " % i + "texto " * 60 for i in range(30)))
    assert all("Párrafo %d." % i in "".join(e[2] for e in envios) for i in range(30))


def _recoger(monkeypatch, upd, tmp_path):
    textos, llamadas = [], []
    monkeypatch.setattr(SD, "_sincronizar_entrada", None, raising=False)
    SD.recoger_maggacortex_telegram(
        {"maggacortex_tg_offset": 1, "principal_tg_offset": 1}, {}, raiz=tmp_path,
        get_updates_fn=lambda *a, **k: [upd], publicar_fn=lambda t, **k: textos.append(t) or {"id": "x"},
        api_fn=lambda m, d: llamadas.append((m, d)) or {"ok": True})
    return textos, llamadas


def test_pulsar_en_principal_escribe_la_opcion(monkeypatch, tmp_path, credenciales):
    textos, llamadas = _recoger(monkeypatch, _boton("opc:B"), tmp_path)
    assert textos == ["Elijo la opción B: Bocetos: tardan dos días"] and llamadas[0][0] == "answerCallbackQuery"


def test_un_boton_desconocido_en_principal_tambien_contesta(monkeypatch, tmp_path, credenciales):
    textos, llamadas = _recoger(monkeypatch, _boton("cosa-vieja"), tmp_path)
    assert textos == [] and [m for m, _ in llamadas] == ["answerCallbackQuery"]


@pytest.fixture
def diseno(monkeypatch, tmp_path):
    envios = []
    monkeypatch.setattr(PT, "CHAT", "7")
    monkeypatch.setattr(CM, "CHAT", "7")
    for n in ("COLA", "CONVERSACION", "ESTADO"):
        monkeypatch.setattr(PT, n, str(tmp_path / n.lower()))
    monkeypatch.setattr(CM, "CANAL_DIR", str(tmp_path))
    monkeypatch.setattr(CM, "MENSAJES_ENVIADOS", str(tmp_path / "enviados.json"))
    monkeypatch.setattr(CM, "TECNICOS_LOG", str(tmp_path / "tec.log"))
    monkeypatch.setenv("TELEGRAM_MANDO_CHAT_ID", "99")
    falso = lambda m, d=None, t=0: envios.append((m, d)) or {"ok": True, "result": {"message_id": 1}}  # noqa: E731
    monkeypatch.setattr(CM, "tg", falso)
    monkeypatch.setattr(PT, "tg", falso)
    for n in ("_registrar_mensaje_audiovisual", "_reflejar_en_mac"):
        monkeypatch.setattr(CM, n, lambda *a, **k: None)
        monkeypatch.setattr(PT, n, lambda *a, **k: None)
    monkeypatch.setattr(PT, "_registrar_mensaje_recibido", lambda *a: None)
    monkeypatch.setattr(PT, "_atender_sintesis", lambda u: False)
    monkeypatch.setattr(PT, "_atender_orden_director_a1", lambda t: "")
    monkeypatch.setattr(CC, "cargar", lambda ruta=None: [])
    return envios


def test_diseno_contesta_siempre_aqui_aunque_hable_de_sistemas(diseno):
    for _ in range(12):  # ni el tope del día ni «eso ya lo dije» callan una respuesta
        PT.decir("La Mac sigue con la sesión y el encargo en cola.", "modelo-x")
    assert len(diseno) == 12 and {d["chat_id"] for _, d in diseno} == {"7"}
    PT.decir("La Mac no responde: reintento en cola.")
    assert diseno[-1][1]["chat_id"] == "99"  # un aviso suelto sí va a General


def test_diseno_pone_botones_y_pulsarlos_sigue_la_propuesta(diseno):
    PT._recordar_pregunta_abierta(OPCIONES, "idea")
    PT.decir(OPCIONES, "modelo-x")
    assert json.loads(diseno[-1][1]["reply_markup"])["inline_keyboard"][1][0]["callback_data"] == "opc:B"
    PT.recibir(_boton("opc:B"))
    cola = PT.leer_json(PT.COLA, [])
    assert len(cola) == 1 and "Opción elegida: Bocetos" in cola[0]["texto"]


@pytest.mark.parametrize("dato", ["reintentar", "pausar", "reintentar:404", "lo-que-sea"])
def test_diseno_ningun_boton_se_queda_callado(diseno, dato):
    PT.recibir(_boton(dato))
    assert [m for m, _ in diseno] == ["answerCallbackQuery"] and PT.leer_json(PT.COLA, []) == []


def test_diseno_reintentar_y_dejarlo_actuan_sobre_su_peticion(diseno):
    PT.escribir_json(PT.COLA, [{"id": 4, "texto": "x", "estado": "fallida"}])
    PT.recibir(_boton("reintentar:4"))
    assert PT.leer_json(PT.COLA, [])[0]["estado"] == "reintentar"
    PT.recibir(_boton("pausar:4"))
    assert PT.leer_json(PT.COLA, [])[0]["estado"] == "pausada"


def test_diseno_ver_ideas_y_ver_caso_ensenan_algo(diseno, monkeypatch):
    monkeypatch.setattr(CC, "leer_banco", lambda ruta=None: [{"nombre": "Jardín vivo", "que_es": "un corto"}])
    PT.recibir(_boton("ideas:ver"))
    assert "Jardín vivo: un corto" in diseno[-1][1]["text"]
    monkeypatch.setattr(CC, "cargar", lambda ruta=None: [{"id": 4, "nombre": "Paz", "que_es": "una pieza", "historial": []}])
    monkeypatch.setattr(CC, "guardar", lambda *a, **k: None)
    PT.recibir(_boton("caso:4:ver"))
    assert "#4 · Paz" in diseno[-1][1]["text"] and "una pieza" in diseno[-1][1]["text"]


def test_contactos_formato_opciones_y_borrador_intacto(monkeypatch, tmp_path):
    envios = []
    api = lambda m, d, t: envios.append((m, d)) or {"ok": True, "result": [_boton("opc:A")] if m == "getUpdates" else {}}  # noqa: E731
    monkeypatch.setattr(SD, "publicar_en_canal_especializado", lambda *a, **k: {"ok": True})
    CO.publicar("**Hola**\n" + OPCIONES, api=api, cred=("t", "7"))
    assert envios[0][1]["text"].startswith("<b>Hola</b>") and len(envios[0][1]["reply_markup"]["inline_keyboard"]) == 2
    CO.publicar("**Borrador** - tal cual", CO.botones_de("a" * 12), api=api, cred=("t", "7"))
    assert envios[1][1]["text"] == "**Borrador** - tal cual" and "parse_mode" not in envios[1][1]
    registros = []
    monkeypatch.setattr(SD, "_escribir_jsonl_canal", lambda c, r, raiz=None: registros.append(r))
    assert CO.recoger_telegram(str(tmp_path), api=api, cred=("t", "7")) == 1
    assert registros[0]["texto"] == "Elijo la opción A: Guion: lo escribo hoy" and registros[0]["autor"]["id"] == "7"


def test_con_la_mac_dormida_la_opcion_queda_apuntada_y_no_se_ejecuta(monkeypatch, tmp_path):
    salientes, envios = [], []
    monkeypatch.setattr(RC.SC, "dejar_saliente", lambda r, base=None: salientes.append(r))
    api = lambda m, d=None: envios.append((m, d)) or {"ok": True}  # noqa: E731
    RC.contestar("principal", _boton("opc:A"), api, "7", str(tmp_path))
    assert salientes[0]["pendiente"] is True and salientes[0]["texto"].startswith("Elijo la opción A")
    assert envios[-1][0] == "sendMessage" and RC.APUNTADO in envios[-1][1]["text"]


def test_imaginacion_solo_avisa_de_lo_nuevo_y_dice_donde_se_decide():
    t = DA.texto_aviso(0, 0, 0, [{"id": "a", "titulo": "Mapa sonoro"}], 74)
    assert "Mapa sonoro" in t and "74 en total" in t and "MetaGenesis" in t and "/repos" in t
    assert "decisión" not in DA.texto_aviso(2, 0, 0, [], 74)


def test_la_revision_interna_no_usa_la_conversacion_de_principal():
    assert "sesion-principal" not in opus_director._orden({"motor": "hermes", "sesion": "sesion-principal"}, "revisa")


def test_una_respuesta_escrita_para_la_persona_vale_aunque_no_sea_un_plan():
    assert DP.es_respuesta_en_prosa("He revisado el fallo del puente: la sesión estaba caducada y ya funciona en los cuatro canales.")
    assert not DP.es_respuesta_en_prosa('{"frentes": [' + "x" * 100) and not DP.es_respuesta_en_prosa("Vale.")
    assert "No mandes a GitHub" in DP.prompt_presidente("hola", [])


def test_las_entregas_de_diseno_dicen_cual_es_cada_una():
    import director_audiovisual as AV
    plan = {"texto": "Hazme un cartel para el encuentro de <jardines> comunitarios del próximo mes en el centro"}
    avisos = [{"n": 0, "etapa": "Pedido", "enlace": "https://a.org/1", "nombre": AV.nombre_aviso(0, "Pedido", plan)},
              {"n": 4, "etapa": "02 Storyboard", "enlace": "https://a.org/2", "estado": "decides"}]
    html, botones = AV.tarjeta_avisos(avisos)
    assert "Pedido · Pedido" not in html and "pasos" not in html
    assert "Tu pedido: «Hazme un cartel" in html and "&lt;jardines&gt;" in html and "«#4 sí»" in html
    assert [b[1] for b in botones] == ["https://a.org/1", "https://a.org/2"] and len({b[0] for b in botones}) == 2
