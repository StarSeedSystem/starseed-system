# -*- coding: utf-8 -*-
"""RES0101D · El A1 contesta en Principal y General solo cuando la Mac duerme. Sin red ni modelos."""
import json
import os
import sys
import time

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import director_chat as DC
import relevo_canales as R
import respuestas_canales
import sincronizador_direccion as SD
import sintesis_canales as SC
import sintesis_canales_enlace as E
import sintesis_canales_motor as M

CHAT, T = "77", 1_800_000_000.0


class Telegram:
    """Un bot con su cola: getUpdates con offset confirma, como el de verdad."""

    def __init__(self, *updates):
        self.cola, self.enviado, self.lecturas, self.avisos = list(updates), [], 0, []

    def __call__(self, metodo, datos, archivo=None):
        if metodo == "getWebhookInfo":
            return {"ok": True, "result": {"pending_update_count": len(self.cola)}}
        if metodo == "getUpdates":
            self.lecturas += 1
            self.cola = [u for u in self.cola if u["update_id"] >= datos.get("offset", 0)]
            return {"ok": True, "result": list(self.cola)}
        if metodo == "sendMessage":
            self.enviado.append(datos["text"])
        if metodo == "answerCallbackQuery":
            self.avisos.append(datos["text"])
        return {"ok": True, "result": {}}


def msg(texto, uid=10, **extra):
    return {"update_id": uid, "message": {"message_id": 4, "date": 1, "text": texto, "from": {"id": 1}, "chat": {"id": int(CHAT)}, **extra}}


@pytest.fixture
def base(tmp_path):
    return str(tmp_path / "sin")


def mac_hablo(base, hace):
    SC.escribir_json(SC._ruta("mac.json", base), {"t": T - hace})


def dos_vueltas(canal, tg, base, modelo=lambda p: "Te contesto.", espera=60):
    R.vuelta(canal, tg, CHAT, base, T, modelo)
    return R.vuelta(canal, tg, CHAT, base, T + espera, modelo)


def test_con_la_mac_despierta_no_toca_el_bot(base):
    mac_hablo(base, 20)
    tg = Telegram(msg("hola"))
    assert dos_vueltas("general", tg, base) == "espera"
    assert tg.lecturas == 0 and tg.enviado == [] and len(tg.cola) == 1


def test_sin_haber_oido_nunca_a_la_mac_tampoco(base):
    tg = Telegram(msg("hola"))
    assert dos_vueltas("principal", tg, base) == "espera" and tg.lecturas == 0


def test_con_la_mac_dormida_contesta_una_vez_y_lo_guarda(base):
    mac_hablo(base, 400)
    tg = Telegram(msg("¿cómo vamos?"))
    assert dos_vueltas("principal", tg, base) == "contestado"
    assert tg.enviado == [R.AVISO + "Te contesto."] and tg.cola == []
    assert R.vuelta("principal", tg, CHAT, base, T + 70) == "nada" and len(tg.enviado) == 1
    recado = SC.salientes(base)[0]
    assert (recado["tipo"], recado["canal"], recado["pendiente"]) == ("relevo", "principal", False)


def test_en_conversacion_no_vuelve_a_esperar(base):
    mac_hablo(base, 400)
    tg = Telegram(msg("hola"))
    dos_vueltas("general", tg, base)
    tg.cola = [msg("otra cosa", 11)]
    vistos = []
    assert R.vuelta("general", tg, CHAT, base, T + 90, lambda p: vistos.append(p) or "Sí.") == "contestado"
    assert "[Maggasukha] hola" in vistos[0]


def test_un_lector_caido_con_la_mac_despierta_tambien_se_cubre():
    assert not R.toca(1, T - 600, T, None, T)
    assert R.toca(1, T - 1300, T, None, T)


@pytest.mark.parametrize("texto", ["#3 sí", "/publicar", "aprobado, adelante"])
def test_una_orden_o_aprobacion_se_apunta_sin_preguntar_a_ningun_modelo(base, texto):
    mac_hablo(base, 400)
    tg = Telegram(msg(texto))
    dos_vueltas("principal", tg, base, modelo=lambda p: pytest.fail("no toca"))
    assert tg.enviado == [R.AVISO + R.APUNTADO] and SC.salientes(base)[0]["pendiente"]


@pytest.mark.parametrize("texto,dice", [("sí", "Entendido."), ("revisa la compilación", "Lo verá la dirección.\nPENDIENTE: revisar la compilación")])
def test_un_si_o_un_trabajo_quedan_pendientes(base, texto, dice):
    mac_hablo(base, 400)
    tg = Telegram(msg(texto))
    dos_vueltas("general", tg, base, modelo=lambda p: dice)
    assert SC.salientes(base)[0]["pendiente"] and "PENDIENTE" not in tg.enviado[0] and R.APUNTADO in tg.enviado[0]


def test_lo_que_solo_puede_la_mac_se_dice(base):
    mac_hablo(base, 400)
    boton = {"update_id": 12, "callback_query": {"id": "c", "from": {"id": 1}, "data": "aprobar x", "message": {"chat": {"id": int(CHAT)}}}}
    voz = msg(None, 13, voice={"file_id": "v"})
    tg = Telegram(msg("/new", 11), boton, voz)
    dos_vueltas("general", tg, base)
    assert len(tg.enviado) == 2 and "Hermes" in tg.enviado[0] and len(tg.avisos) == 1 and SC.salientes(base) == []


def test_otro_chat_no_recibe_nada(base):
    mac_hablo(base, 400)
    ajeno = msg("hola")
    ajeno["message"]["chat"]["id"] = 5
    tg = Telegram(ajeno)
    dos_vueltas("general", tg, base)
    assert tg.enviado == [] and SC.salientes(base) == []


def test_sin_modelos_reintenta_y_al_final_lo_dice(base):
    mac_hablo(base, 400)
    tg = Telegram(msg("hola"))
    assert dos_vueltas("general", tg, base, modelo=lambda p: None) == "reintento"
    R.vuelta("general", tg, CHAT, base, T + 65, lambda p: None)
    assert R.vuelta("general", tg, CHAT, base, T + 70, lambda p: None) == "contestado"
    assert len(tg.enviado) == 1 and SC.salientes(base)[0]["pendiente"]


def test_nombrar_a_un_agente_dice_que_no_puede(base):
    mac_hablo(base, 400)
    tg = Telegram(msg("Hermes, ¿estás?"))
    dos_vueltas("principal", tg, base)
    assert "Hermes no puede contestar mientras la Mac duerme" in tg.enviado[0]


def test_cada_intercambio_deja_la_senal_de_la_mac_y_el_hilo(base):
    M.intercambio({"hilos": {"general": [{"de": "x", "texto": "y"}]}}, base)
    assert time.time() - SC.leer_json(SC._ruta("mac.json", base), {})["t"] < 5
    assert SC.leer_json(SC._ruta("hilos.json", base), {})["general"]


# ── Al despertar ──

def recado(canal, texto, pendiente, uid=10):
    return {"tipo": "relevo", "canal": canal, "id": "relevo-%s-%s" % (canal, uid), "update": msg(texto, uid), "texto": texto,
            "respuesta": "Respuesta del A1.", "pendiente": pendiente, "t": time.time()}


def test_general_contestado_no_se_contesta_otra_vez_y_pendiente_si(tmp_path):
    assert E.publicar(recado("general", "¿qué hora es?", False), raiz=tmp_path)
    assert E.publicar(recado("general", "revisa la cola", True, 11), raiz=tmp_path)
    regs = SD._leer_jsonl_canal(SD._archivo_canal_jsonl("general", raiz=tmp_path))
    assert [r["texto"] for r in respuestas_canales.pendientes(regs, "general", [], {}, time.time())] == ["revisa la cola"]
    assert sum(r["de"] == "relevo-a1" for r in regs) == 2


def test_principal_contestado_no_llama_al_presidente_y_pendiente_si(tmp_path):
    import cartero_director as C
    assert E.publicar(recado("principal", "¿cómo vamos hoy?", False), raiz=tmp_path)
    assert E.publicar(recado("principal", "prepara el plan de mañana", True, 11), raiz=tmp_path)
    regs = DC.leer(limite=50, raiz=tmp_path)
    por_texto = {r["id"]: r["texto"] for r in regs if r.get("texto")}
    assert {por_texto[i] for i, c in C.que_hacer(regs, {}) if c == "director-presidente"} == {"prepara el plan de mañana"}
    mas_tarde = [por_texto[i] for i, _ in C.rescates_presidente(regs, {}, ahora=time.time() + 3600)]
    assert "¿cómo vamos hoy?" not in mas_tarde
    assert not any(SD.es_mensaje_direccion_para_telegram(r) for r in regs)  # ya está en Telegram: no se repite


def test_lo_que_la_mac_ya_leyo_no_entra_dos_veces_pero_dos_si_son_dos(tmp_path):
    def personas():
        return sum(r["rol"] == "alex" for r in SD._leer_jsonl_canal(SD._archivo_canal_jsonl("general", raiz=tmp_path)))
    ahora = time.time()
    leido = recado("general", "hola", False)
    leido["update"]["message"]["date"] = ahora - 10
    SD._escribir_jsonl_canal("general", {"id": "gen-%d-a" % ((ahora - 5) * 1000), "t": ahora - 5, "de": "alex", "rol": "alex",
                                         "tipo": "mensaje", "canal": "telegram", "texto": "hola"}, raiz=tmp_path)
    assert E.publicar(leido, raiz=tmp_path) and personas() == 1
    for uid in (20, 21):
        assert E.publicar({**recado("general", "sí", True, uid), "t": ahora}, raiz=tmp_path)
    assert personas() == 3


def test_el_hilo_que_viaja_no_lleva_correos(tmp_path):
    E.publicar(recado("general", "escribe a ana@example.com", False), raiz=tmp_path)
    assert "@example" not in json.dumps(E.hilos(raiz=tmp_path)) and E.hilos(raiz=tmp_path)["general"]


def test_la_senal_de_la_mac_no_depende_de_la_version_del_repo_del_a1(tmp_path):
    """La orden que la Mac corre en el A1 deja ella misma la hora, aunque `intercambio` sea una versión vieja."""
    import json
    import subprocess
    import time
    import sintesis_canales_enlace as E
    destino = tmp_path / "mac.json"
    orden = (E.ORDEN_A1 % tmp_path).replace("sudo -u starseed -H ", "").replace(
        "/home/starseed/.starseed/sintesis-canales/mac.json", str(destino))
    subprocess.run(orden, shell=True, capture_output=True)  # el motor no existe ahí: falla, y la señal queda igual
    assert abs(json.loads(destino.read_text())["t"] - time.time()) < 30
