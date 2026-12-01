# -*- coding: utf-8 -*-
"""DIR1201 · escribir en el canal de diseño («Audiovisual y diseño») sin esperar al A1.

El texto se envía como una entrada normal de dirección (`fuente: direccion`, `accion: decir`,
`canales: ["audiovisual"]`), pero la Mac lo publica por su ruta propia
(`/api/mando/canales-direccion`), que escribe `director/audiovisual.jsonl` y habla con Telegram.
No va por el hilo `mando` del director, donde caería en el canal principal.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import genesis_chats_logica as L  # noqa: E402


def _entrada(**extra):
    base = {
        "v": 1, "id": 1, "nonce": "A" * 24, "cuenta": "00000000-0000-4000-8000-000000000001",
        "rol": "dueño", "recibido": 1700000000, "fuente": "direccion",
    }
    base.update(extra)
    return base


def test_audiovisual_es_un_canal_válido_y_se_deduplica():
    assert L._canales(["audiovisual", "audiovisual", "mando"]) == ["audiovisual", "mando"]
    assert L._canales(["no-existe"]) is None


def test_decir_al_canal_de_diseño_va_por_la_ruta_del_canal():
    plan = L.plan_de_entrada(_entrada(accion="decir", texto="  pieza lista  ", canales=["audiovisual"]))
    assert plan["tipo"] == "http-local"
    assert plan["metodo"] == "POST"
    assert plan["ruta"] == "/api/mando/canales-direccion"
    assert plan["cuerpo"] == {"canal": "audiovisual", "texto": "pieza lista", "origen": "genesis"}


def test_decir_a_mando_sigue_yendo_al_hilo_del_director():
    plan = L.plan_de_entrada(_entrada(accion="decir", texto="hola", canales=["mando"]))
    assert plan["tipo"] == "chat-hilo"
    assert plan["texto"] == "hola"


def test_un_decir_con_modelo_no_se_confunde_con_el_canal_de_diseño():
    plan = L.plan_de_entrada(_entrada(accion="decir", texto="hola", canales=["audiovisual"], modelo="hermes/predeterminado"))
    assert plan["ruta"] == L.RUTA_DIRECTOR
    assert plan["cuerpo"]["canales"] == ["audiovisual"]


def test_el_espejo_sube_el_canal_con_autor_hora_y_orden():
    import json
    lineas = [
        json.dumps({"id": "aud-1", "t": 1, "de": "hermes", "texto": "primera"}),
        json.dumps({"id": "aud-2", "t": 2, "de": "alex", "texto": "segunda"}),
    ]
    r = L.registros_de_canal(lineas, "audiovisual", "direccion", [])
    assert [x["texto"] for x in r] == ["primera", "segunda"]
    assert [(x["de"], x["t"]) for x in r] == [("hermes", 1), ("alex", 2)]
    assert all(x["canalEspecializado"] == "audiovisual" and x["fuente"] == "direccion" for x in r)

