"""DIR1125W: los canales General y Audiovisual llegan al espejo de Astraura › Genesis."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import genesis_chats_logica as L  # noqa: E402


def test_cada_canal_va_a_una_fuente_que_la_mac_puede_escribir():
    destinos = {n: f for n, _p, f in L.CANALES_ESPEJO}
    assert destinos == {
        "general": "puente:hermes-avisos",
        "audiovisual": "direccion:audiovisual",
        "contactos": "direccion:contactos",
    }
    assert all(f in L.FUENTES for f in destinos.values())
    assert "puente:peticiones" not in destinos.values()


def test_registros_de_canal_solo_lo_nuevo_y_marcado():
    lineas = [json.dumps({"id": "gen-1", "t": 1, "texto": "a"}), "no es json", json.dumps({"sin": "id"}),
              json.dumps({"id": "gen-2", "t": 2, "texto": "b"}), json.dumps({"id": "gen-2", "t": 2, "texto": "b"})]
    r = L.registros_de_canal(lineas, "general", "puente:hermes-avisos", ["gen-1"])
    assert [x["id"] for x in r] == ["gen-2"]
    assert r[0]["fuente"] == "puente:hermes-avisos" and r[0]["canalEspecializado"] == "general"


def test_registros_de_canal_nunca_lanza():
    assert L.registros_de_canal(None, "audiovisual", "direccion:audiovisual", None) == []


def test_audiovisual_canal_tiene_fuente_propia_no_compartida():
    """El canal audiovisual sube a su propia fuente para no ser desplazado por el canal principal."""
    lineas = [json.dumps({"id": "av-1", "t": 1, "texto": "diseño 1"}),
              json.dumps({"id": "av-2", "t": 2, "texto": "diseño 2"})]
    r = L.registros_de_canal(lineas, "audiovisual", "direccion:audiovisual", [])
    assert len(r) == 2
    assert all(x["fuente"] == "direccion:audiovisual" for x in r)
    assert all(x["canalEspecializado"] == "audiovisual" for x in r)
    # Verificar que los ids se conservan
    assert [x["id"] for x in r] == ["av-1", "av-2"]


def test_general_y_audiovisual_tienen_fuentes_distintas():
    """General y Audiovisual van a fuentes distintas del espejo."""
    gen_lineas = [json.dumps({"id": "gen-1", "t": 1, "texto": "general"})]
    av_lineas = [json.dumps({"id": "av-1", "t": 1, "texto": "audiovisual"})]
    gen_r = L.registros_de_canal(gen_lineas, "general", "puente:hermes-avisos", [])
    av_r = L.registros_de_canal(av_lineas, "audiovisual", "direccion:audiovisual", [])
    assert gen_r[0]["fuente"] == "puente:hermes-avisos"
    assert av_r[0]["fuente"] == "direccion:audiovisual"
    assert gen_r[0]["fuente"] != av_r[0]["fuente"]


def test_contactos_canal_tiene_fuente_propia_no_compartida():
    """El canal contactos sube a su propia fuente para no ser desplazado por el canal principal."""
    lineas = [json.dumps({"id": "ct-1", "t": 1, "texto": "contacto 1"}),
              json.dumps({"id": "ct-2", "t": 2, "texto": "contacto 2"})]
    r = L.registros_de_canal(lineas, "contactos", "direccion:contactos", [])
    assert len(r) == 2
    assert all(x["fuente"] == "direccion:contactos" for x in r)
    assert all(x["canalEspecializado"] == "contactos" for x in r)
    assert [x["id"] for x in r] == ["ct-1", "ct-2"]


def test_todos_los_canales_tienen_fuentes_distintas():
    """General, Audiovisual y Contactos van a fuentes distintas del espejo."""
    gen_lineas = [json.dumps({"id": "gen-1", "t": 1, "texto": "general"})]
    av_lineas = [json.dumps({"id": "av-1", "t": 1, "texto": "audiovisual"})]
    ct_lineas = [json.dumps({"id": "ct-1", "t": 1, "texto": "contactos"})]
    gen_r = L.registros_de_canal(gen_lineas, "general", "puente:hermes-avisos", [])
    av_r = L.registros_de_canal(av_lineas, "audiovisual", "direccion:audiovisual", [])
    ct_r = L.registros_de_canal(ct_lineas, "contactos", "direccion:contactos", [])
    fuentes = {gen_r[0]["fuente"], av_r[0]["fuente"], ct_r[0]["fuente"]}
    assert fuentes == {"puente:hermes-avisos", "direccion:audiovisual", "direccion:contactos"}
