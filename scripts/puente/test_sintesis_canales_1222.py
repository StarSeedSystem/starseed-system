# -*- coding: utf-8 -*-
"""SIN1222 · Tres síntesis por canal: configurar, aprender, redactar, entregar y enlazar con la Mac. Sin red."""
import json
import os
import re
import sys
import time
from datetime import datetime, timezone

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import sintesis_canales as SC
import sintesis_canales_enlace as E
import sintesis_canales_fuentes as F
import sintesis_canales_motor as M

AHORA = datetime(2026, 12, 23, 15, 0, tzinfo=timezone.utc)  # 09:00 en Ciudad de México
HOY = "2026-12-23"
CHAT = "77"


class Bot:
    def __init__(self, falla=()):
        self.llamadas, self.falla = [], falla

    def __call__(self, metodo, datos, archivo=None):
        self.llamadas.append((metodo, datos, archivo))
        return {"ok": metodo not in self.falla, "result": {"message_id": 5}}

    def de(self, metodo):
        return [d for m, d, _ in self.llamadas if m == metodo]


@pytest.fixture
def base(tmp_path):
    return str(tmp_path / "sin")


def boton(canal, dato, texto="☀️ x"):
    return {"update_id": 9, "callback_query": {"id": "c", "from": {"id": 1}, "data": "sin:%s:%s" % (SC.PERFILES[canal]["letra"], dato),
                                               "message": {"message_id": 3, "text": texto, "chat": {"id": int(CHAT)}}}}


def mensaje(texto, **extra):
    return {"update_id": 10, "message": {"message_id": 4, "date": 1, "text": texto, "from": {"id": 1}, "chat": {"id": int(CHAT)}, **extra}}


def respuesta(canal, cuerpo_extra="", opciones=None):
    cuerpo = "\n\n".join("## %s\n%s" % (n, "Texto con contenido suficiente para esta sección del día. " * 8) for n in SC.PERFILES[canal]["secciones"].values())
    cats = list(SC.PERFILES[canal]["categorias"])
    opciones = opciones if opciones is not None else [
        {"categoria": c, "titulo": "Hacer algo de " + c, "encargo": "Prepara una propuesta concreta y enséñala aquí."} for c in cats[:4]]
    return "<<<RESUMEN>>>\n- Primera frase con lo más importante de hoy.\nSegunda frase con otra cosa que importa.\n<<<SINTESIS>>>\n%s%s\n<<<OPCIONES>>>\n```json\n%s\n```" % (
        cuerpo, cuerpo_extra, json.dumps(opciones, ensure_ascii=False))


def preparar(canal, base, bot, texto=None, ctx=None, **kw):
    return M.preparar(canal, AHORA, base=base, api=bot, chat=CHAT, reunir=lambda c, a, base: ctx or {"fecha": HOY, "faltan": []},
                      llamar=lambda m, p: texto or respuesta(canal), subir=kw.pop("subir", lambda *a: "DOC1"), tablero=lambda f: None, **kw)


# ── Ajustes ──

def test_diseno_no_lleva_contactos_y_contactos_si():
    d, c = SC.PERFILES["audiovisual"], SC.PERFILES["contactos"]
    assert not re.search("contacto|borrador|difusi", " ".join(d["secciones"].values()), re.I)
    assert "seguimiento" in c["secciones"] and "nuevos" in c["secciones"]
    assert "pasos" in SC.PERFILES["principal"]["secciones"]


def test_toca_una_vez_al_dia_desde_su_hora_y_no_en_pausa():
    aj = SC.ajustes_defecto("contactos")
    assert SC.toca("contactos", aj, {}, AHORA)
    assert not SC.toca("contactos", aj, {HOY: {}}, AHORA)
    assert not SC.toca("contactos", {**aj, "hora": "10:00"}, {}, AHORA)
    assert not SC.toca("contactos", {**aj, "pausa": HOY}, {}, AHORA)
    assert SC.toca("contactos", {**aj, "pausa": "2026-12-22"}, {}, AHORA)


@pytest.mark.parametrize("texto,clave,valor", [
    ("a las 7:30", "hora", "07:30"), ("a las 8 pm", "hora", "20:00"), ("más corta", "extension", "corta"),
    ("pausa una semana", "pausa", "2026-12-30"), ("pausa", "pausa", "siempre"), ("reanuda", "pausa", None),
    ("quita Guiones y storyboard", "ocultas", ["guiones"]), ("céntrate en tipografía", "indicaciones", ["céntrate en tipografía"])])
def test_interpretar(texto, clave, valor):
    cambios, frase = SC.interpretar("audiovisual", texto, SC.ajustes_defecto("audiovisual"), AHORA)
    assert cambios == {clave: valor} and frase


def test_botones_de_pausa_y_modificar(base):
    bot = Bot()
    assert SC.atender("principal", boton("principal", "pausa:7"), bot, AHORA, base)
    assert SC.ajustes("principal", base)["pausa"] == "2026-12-30"
    assert SC.ajustes("contactos", base)["pausa"] is None
    SC.atender("principal", boton("principal", "seguir", "⚙️ Síntesis"), bot, AHORA, base)
    assert SC.ajustes("principal", base)["pausa"] is None and bot.de("editMessageText")
    SC.atender("principal", mensaje("/sintesis"), bot, AHORA, base)
    assert "Reanudar" not in bot.de("sendMessage")[-1]["reply_markup"] and "Pausar" in bot.de("sendMessage")[-1]["reply_markup"]
    SC.atender("principal", mensaje("más larga", reply_to_message={"text": SC.MARCA_CAMBIOS + " de avances", "from": {"is_bot": True}}), bot, AHORA, base)
    assert SC.ajustes("principal", base)["extension"] == "larga"
    assert not SC.atender("principal", mensaje("hola, ¿cómo va?"), bot, AHORA, base)


def test_todos_los_botones_caben_y_se_entienden(base):
    for canal in SC.CANALES:
        aj = {**SC.ajustes_defecto(canal), "indicaciones": ["x"]}
        for _, teclado in (SC.tarjeta_ajustes(canal, aj, AHORA), SC.tarjeta_pausas(canal), SC.tarjeta_secciones(canal, aj),
                           SC.tarjeta_formatos(canal, "20261223")):
            for b in sum(teclado["inline_keyboard"], []):
                bot = Bot()
                SC.atender(canal, {**boton(canal, "x"), "callback_query": {**boton(canal, "x")["callback_query"], "data": b["callback_data"]}}, bot, AHORA, base)
                assert not any("ya no vale" in d.get("text", "") for d in bot.de("answerCallbackQuery")), b


# ── Aprendizaje ──

def test_las_opciones_se_ordenan_por_lo_que_elige():
    h = [{"que": "mostrada", "fecha": HOY, "categoria": c} for c in ("pieza", "guion") for _ in range(8)]
    h += [{"que": "elegida", "fecha": HOY, "categoria": "guion", "titulo": "t"}] * 5
    pesos = SC.preferencias("audiovisual", h, HOY)
    crudas = [{"categoria": c, "titulo": "Titulo " + c, "encargo": "Un encargo que se entiende solo."} for c in ("pieza", "guion", "guion", "ajena")]
    assert [o["categoria"] for o in SC.normalizar_opciones("audiovisual", crudas, pesos)] == ["guion", "pieza"]
    frases = " ".join(SC.aprendido("audiovisual", h, HOY))
    assert "Le sirve más: Guiones" in frases and "Casi nunca elige: Piezas nuevas" in frases


def test_elegir_encarga_una_sola_vez_y_marca_el_boton(base):
    bot = Bot()
    preparar("contactos", base, bot)
    SC.confirmar_salientes([s["id"] for s in SC.salientes(base)], base)
    for _ in range(2):
        SC.atender("contactos", boton("contactos", "o:20261223:0"), bot, AHORA, base)
    [s] = SC.salientes(base)
    assert s["tipo"] == "encargo" and s["autor"] == {"medio": "telegram", "id": "1", "reenviado": False}
    assert len(bot.de("editMessageReplyMarkup")) == 1 and "✅" in bot.de("editMessageReplyMarkup")[0]["reply_markup"]
    assert [x["que"] for x in SC.sucesos("contactos", base)].count("elegida") == 1


# ── Redacción ──

def test_revisar_quita_enlaces_inventados_y_datos_privados():
    aj = SC.ajustes_defecto("contactos")
    r, c, _ = M.partir_respuesta(respuesta("contactos", "\n[bueno](https://a.org/x) [malo](https://b.org/y) https://c.org/z ana@a.org +52 55 1234 5678"))
    _, c = M.revisar("contactos", r, c, aj, {"https://a.org/x"})
    assert "[bueno](https://a.org/x)" in c
    assert not re.search(r"b\.org|c\.org|ana@|1234", c)


def test_revisar_rechaza_si_falta_una_seccion_salvo_que_este_quitada():
    r, c, _ = M.partir_respuesta(respuesta("principal"))
    c = c.replace("## Próximos pasos", "## Otra cosa")
    with pytest.raises(ValueError, match="Próximos pasos"):
        M.revisar("principal", r, c, SC.ajustes_defecto("principal"), set())
    M.revisar("principal", r, c, {**SC.ajustes_defecto("principal"), "ocultas": ["pasos"]}, set())


def test_redactar_pasa_al_siguiente_modelo():
    def llamar(modelo, texto):
        return "basura" if modelo == "a" else respuesta("principal")
    llamar.modelos = ("a", "b")
    assert M.redactar("principal", {"fecha": HOY}, SC.ajustes_defecto("principal"), [], llamar=llamar)["modelo"] == "b"


def test_el_encargo_lleva_lo_pedido_y_lo_aprendido():
    aj = {**SC.ajustes_defecto("audiovisual"), "indicaciones": ["más tipografía"], "ocultas": ["guiones"]}
    p = M.prompt("audiovisual", {"fecha": HOY, "faltan": ["x"]}, aj, ["Le sirve más: Guiones."])
    assert "más tipografía" in p and "Le sirve más" in p and "- Guiones y storyboard" not in p


# ── Entrega ──

def test_entrega_un_mensaje_con_opciones_y_no_repite(base):
    bot = Bot()
    preparar("principal", base, bot)
    [m] = bot.de("sendMessage")
    teclas = m["reply_markup"]
    assert "Síntesis de avances" in m["text"] and all(x in teclas for x in ("Leer completa", "Pausar", "Modificar", "o:20261223:3"))
    estado = SC.leer_json(SC._ruta("estado.json", base), {})
    assert not SC.toca("principal", SC.ajustes("principal", base), estado["principal"]["entregas"], AHORA)
    assert SC.salientes(base)[0]["tipo"] == "sintesis"
    assert os.path.exists(SC._ruta("pedidos/fmt-principal-20261223-audio.json", base))


def test_si_telegram_falla_se_reintenta_sin_redactar_ni_subir_otra_vez(base):
    subidas = []
    subir = lambda *a: subidas.append(1) or "DOC1"
    with pytest.raises(RuntimeError):
        preparar("principal", base, Bot(falla=("sendMessage",)), subir=subir)
    bot = Bot()
    M.preparar("principal", AHORA, base=base, api=bot, chat=CHAT, reunir=None, llamar=None, subir=subir, tablero=None)
    assert len(subidas) == 1 and len(bot.de("sendMessage")) == 1


def test_sin_drive_llega_entera_al_chat(base):
    def subir(*a):
        raise OSError("caído")
    bot = Bot()
    preparar("contactos", base, bot, subir=subir)
    assert len(bot.de("sendMessage")) >= 2 and "Leer completa" not in bot.de("sendMessage")[0]["reply_markup"]


def test_ciclo_un_canal_caido_no_para_a_los_otros_y_avisa_una_vez(base, monkeypatch):
    avisos = []
    monkeypatch.setattr(M, "_avisar_fallo", avisos.append)

    def prep(canal, ahora, base=None, seco=False):
        if canal == "contactos":
            raise RuntimeError("sin modelo")
        return {"modelo": "m"}
    r = M.ciclo(base=base, ahora=AHORA, preparar_fn=prep)
    assert r["contactos"]["ok"] is False and r["principal"]["ok"] and r["audiovisual"]["ok"]
    for _ in range(9):
        M.ciclo(("contactos",), base=base, ahora=AHORA, preparar_fn=prep)
    assert avisos == ["contactos"] and SC.motor_manda(base)


def test_en_pausa_no_se_prepara_pero_enviar_ahora_si(base):
    hechas = []
    prep = lambda canal, *a, **k: hechas.append(canal) or {}
    SC.cambiar("contactos", {"pausa": "siempre"}, base)
    M.ciclo(("contactos",), base=base, ahora=AHORA, preparar_fn=prep)
    assert hechas == []
    SC.pedir_ahora("contactos", base)
    M.ciclo(("contactos",), base=base, ahora=AHORA, preparar_fn=prep)
    M.ciclo(("contactos",), base=base, ahora=AHORA, preparar_fn=prep)
    assert hechas == ["contactos"]


# ── Bot de Contactos y Mac ──

def test_lo_que_no_es_de_la_sintesis_va_al_hilo_y_lo_ajeno_se_ignora(base):
    bot = Bot()
    assert M.atender_o_pasar("contactos", mensaje("aprobar abc", forward_origin={"x": 1}), bot, CHAT, base, AHORA) == "hilo"
    [s] = SC.salientes(base)
    assert s["registro"]["id"] == "con-tg10" and s["registro"]["autor"]["reenviado"] is True
    assert M.atender_o_pasar("contactos", mensaje("/sintesis"), bot, "88", base, AHORA) == "ajeno"
    assert M.atender_o_pasar("contactos", mensaje("/sintesis"), bot, CHAT, base, AHORA) == "sintesis"


def test_ida_y_vuelta_con_la_mac_publica_una_vez(base, tmp_path, monkeypatch):
    mac = str(tmp_path / "mac")
    monkeypatch.setattr(M, "credenciales", lambda c: ("t", CHAT))
    bot, publicados = Bot(), []
    SC.dejar_saliente({"tipo": "sintesis", "canal": "principal", "id": "s1", "texto": "hola"}, base)
    E.dejar_aviso("principal", boton("principal", "pausa:x"), mac)
    E.dejar_orden("contactos", "más corta", mac)

    def llamar(datos):
        return json.loads(json.dumps(M.intercambio(json.loads(json.dumps(datos)), base, lambda c: bot, AHORA)))

    def pasada():
        return E.pasada(mac, llamar, lambda r: publicados.append(r["id"]) or True, lambda: {"principal": {"t": time.time(), "x": 1}})
    assert pasada()["ok"] and pasada()["ok"]
    assert publicados == ["s1"] and SC.salientes(base) == []
    assert SC.ajustes("principal", base)["pausa"] == "siempre" and SC.ajustes("contactos", base)["extension"] == "corta"
    assert F.paquete("principal", base)["x"] == 1 and os.listdir(SC._ruta("avisos", mac)) == []


def test_si_el_a1_no_contesta_no_se_pierde_nada(tmp_path):
    mac = str(tmp_path / "mac")
    E.dejar_aviso("principal", boton("principal", "menu"), mac)

    def llamar(datos):
        raise RuntimeError("caído")
    assert E.pasada(mac, llamar, None, dict)["ok"] is False
    assert len(os.listdir(SC._ruta("avisos", mac))) == 1 and not SC.motor_manda(mac)


def test_lo_que_sale_de_la_mac_va_sin_datos_privados():
    assert E._corto("escribe a ana@a.org o al +52 55 1234 5678") == "escribe a (dato privado) o al (dato privado)"


# ── Fuentes ──

def test_nombres_de_la_lista_sin_particulares_ni_excluidos():
    texto = "Ana Pérez\n\tPersona\n\tx\nEmi\n\tPersona\n\tx\nRed Uno\n\tProyecto\n\ty\nVetado Total\n\tProyecto\n\ty\n"
    assert [n["nombre"] for n in F.nombres_de_lista(texto, ["vetado total"])] == ["Ana Pérez", "Red Uno"]


def test_nombres_con_la_tabla_como_la_exporta_drive():
    texto = "\ufeffT\r\n\t11 · redes\r\n\tRed Uno\r\n\tcomunidad\r\n\t—\r\n\t[web]\r\n\t13 · x\r\n\tDos\r\n\tcanal\r\n\t—\r\n"
    assert [n["nombre"] for n in F.nombres_de_lista(texto)] == ["Red Uno", "Dos"]


def test_redes_descarta_medios_masivos_y_cuentas_ajenas():
    perfiles = [{"handle": h, "description": d, "followersCount": n} for h, d, n in
                (("a.io", "Participatory budgeting tools", 900), ("b.com", "Democracy dies", 3_000_000), ("c.io", "Cats", 900))]
    datos = {"getProfiles": {"profiles": perfiles}, "searchActors": {"actors": perfiles}, "mastodon": {"accounts": []}}
    abrir = lambda url: json.dumps(next(v for k, v in datos.items() if k in url)).encode()
    assert [c["titulo"] for c in F.redes("participatory democracy open source", abrir)] == ["a.io"]


def test_revistas_solo_lo_reciente_y_una_caida_no_estorba():
    def abrir(url):
        if "caida" in url:
            raise OSError("no")
        return (b"<rss><channel><item><title>Nueva</title><link>https://r.org/1</link><pubDate>Tue, 22 Dec 2026 09:00:00 +0000</pubDate></item>"
                b"<item><title>Vieja</title><link>https://r.org/2</link><pubDate>Tue, 01 Dec 2026 09:00:00 +0000</pubDate></item></channel></rss>")
    ahora = datetime(2026, 12, 22, 14, tzinfo=timezone.utc)
    assert [r["titulo"] for r in F.revistas(ahora, abrir, (("A", "https://caida"), ("B", "https://b")))] == ["Nueva"]


def test_reunir_dice_que_falto_y_no_se_cae(base):
    def abrir(url):
        if "news.google" in url:
            return b"<rss><channel><item><title>T</title><link>https://n.org/1</link></item></channel></rss>"
        raise OSError("caído")
    ctx = F.reunir("contactos", AHORA, base, abrir, drive=lambda d: "Red Uno\n\tProyecto\n\ty\n")
    assert ctx["lista_de_drive"] == ["Red Uno"] and ctx["revisados_hoy"] == ["Red Uno"]
    assert any("proyectos_nuevos" in f for f in ctx["faltan"]) and any("Mac" in f for f in ctx["faltan"])
    assert "https://n.org/1" in F.enlaces(ctx)


def test_integrado_sin_contabilidad():
    filas = F.integrado("x", correr=lambda c: "a|2026-12-22T10:00:00Z|Botón nuevo\nb|2026-12-22T10:00:00Z|chore(memoria): x\n")
    assert [f["asunto"] for f in filas] == ["Botón nuevo"]


# ── Enganches ──

def test_el_bot_principal_entrega_los_botones_al_motor():
    import sincronizador_direccion as SD
    dados, publicados = [], []
    SD.recoger_maggacortex_telegram({"maggacortex_tg_offset": 1}, get_updates_fn=lambda o: [boton("principal", "menu")], chat_id_autorizado=CHAT,
                                    publicar_fn=lambda *a, **k: publicados.append(a), aviso_sintesis_fn=lambda c, u: dados.append(c))
    assert dados == ["principal"] and publicados == []


def test_la_ficha_de_google_se_escribe_entera_y_una_rota_no_tumba(tmp_path):
    import cuentas_google as CG
    from cuentas_google_env import escribir_json
    ruta = tmp_path / "x.json"
    escribir_json(str(ruta), {"a": 1})
    assert json.loads(ruta.read_text()) == {"a": 1} and ruta.stat().st_mode & 0o777 == 0o600 and len(list(tmp_path.iterdir())) == 1
    ruta.write_text('{"a": 1}{"b"')
    assert CG.token("x", None, dir_cuentas=str(tmp_path)) is None


def test_redactar_prefiere_la_que_cabe_y_guarda_la_larga_por_si_acaso():
    larga = respuesta("principal").replace("<<<OPCIONES>>>", "x" * 20000 + "\n<<<OPCIONES>>>")

    def llamar(modelo, texto):
        return larga if modelo == "a" or llamar.todas else respuesta("principal")
    llamar.modelos, llamar.todas = ("a", "b"), False
    pedir = lambda: M.redactar("principal", {"fecha": HOY}, SC.ajustes_defecto("principal"), [], llamar=llamar)
    assert pedir()["modelo"] == "b"
    llamar.todas = True
    assert len(pedir()["cuerpo"]) > 20000


def test_enlazar_solo_la_primera_mencion_y_nunca_dentro_de_otro_enlace():
    ctx = {"a": [{"titulo": "Red Uno", "enlace": "https://u.org"}, {"titulo": "Red Uno Dos", "enlace": "https://d.org"}], "faltan": []}
    assert M.enlazar("Red Uno Dos y Red Uno, Red Uno.", ctx) == "[Red Uno Dos](https://d.org) y [Red Uno](https://u.org), Red Uno."


def test_una_opcion_nunca_es_un_permiso():
    def op(cat, encargo):
        return {"categoria": cat, "titulo": "Preparar algo", "encargo": encargo}
    crudas = [op("borrador", "Preparar un borrador breve para aprobar."), op("nuevo", "Revisar el borrador y aprobarlo hoy mismo."),
              op("comunidad", "Enviar el mensaje a la comunidad."), op("seguimiento", "Resumir sus publicaciones recientes.")]
    assert {o["categoria"] for o in SC.normalizar_opciones("contactos", crudas)} == {"borrador", "seguimiento"}


def test_los_formatos_van_aparte_y_el_cuaderno_queda_limpio(base, monkeypatch):
    SC.escribir_json(SC._ruta("textos/contactos-%s.json" % HOY, base), {"doc": "d"})
    borradas, avisos = [], []

    class Cuaderno:
        CUADERNO = "c"
        asegurar_fuente = staticmethod(lambda doc, titulo: "f1")
        nb = staticmethod(lambda args, t: borradas.append(args))

        @staticmethod
        def lanzar(*a):
            raise RuntimeError("sin cupo")
    api = lambda metodo, datos, archivo=None: avisos.append(metodo) or {"ok": True}
    assert M._formato({"canal": "contactos", "tipo": "audio", "fecha": HOY, "automatico": True}, base, api, "1", Cuaderno) is False
    assert borradas and "f1" in borradas[0] and not avisos
    SC.pedir_formato("contactos", "audio", HOY.replace("-", ""), base=base)
    monkeypatch.setattr(M, "_formato", lambda datos, base: True)
    assert M.ciclo(("contactos",), base=base, ahora=AHORA, preparar_fn=lambda *a, **k: {}) is not None
    assert list(M.formatos(base)) and not M.formatos(base)


def test_un_muro_de_texto_se_parte_y_cede_ante_otra_mejor():
    muro = "Astraura ya responde a la voz. " * 120
    aireado = M.airear("## Lo que se avanzó\n" + muro + "\nCorto.")
    assert aireado.startswith("## Lo que se avanzó\n- Astraura") and aireado.endswith("\nCorto.")
    assert max(map(len, aireado.splitlines())) < 200 and aireado.count("Astraura") == 120
    aj = {"extension": "larga"}
    assert M.desbordada("## Uno\n" + muro, aj) and not M.desbordada("## Uno\n" + muro[:1500] + "\n## Dos\n" + muro[:1500], aj)
