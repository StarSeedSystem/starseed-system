# -*- coding: utf-8 -*-
"""BLQ1220H · con `json_mode=True` el Llamador solo prueba a quien acepta JSON mode, y sin ninguno
disponible vuelve a la flota entera sin pedirlo. Flota y `llamar_llm` simulados: sin red ni esperas."""
import os
import sys

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import analista as A  # noqa: E402

XKIRO = ("xkiro", "qwen/qwen3.8-max:free")   # sin JSON mode
LLM7 = ("llm7", "gpt-oss")                   # sin JSON mode
NIM = ("nim", "moonshotai/kimi-k3")          # con JSON mode
GEMINI = ("gemini", "gemini-2.5-flash-lite")  # con JSON mode


class Llm(object):
    """`llamar_llm` falso: apunta (proveedor, json_mode) y falla para los proveedores de `fallos`."""

    def __init__(self, fallos=None):
        self.fallos = fallos or {}
        self.llamadas = []

    def __call__(self, prov, modelo, prompt, timeout=120, max_tokens=2500, json_mode=False):
        self.llamadas.append((prov, json_mode))
        if prov in self.fallos:
            raise RuntimeError(self.fallos[prov])
        return '{"ok": 1}'


def llamador(llm, flota, dormidas=None, **kw):
    kw.setdefault("rotar", False)
    return A.Llamador({"id": "T1220"}, llm, flota=flota, salud=A.SaludFlota(), reloj=lambda: 1000.0,
                      dormir=(dormidas if dormidas is not None else []).append, **kw)


def pedir(ll, **kw):
    return ll.llamar("lectura", "mapa", "p", A.extraer_json, **kw)[1]


def test_la_flota_filtrada_llega_como_dict_y_se_usa():
    """El fallo de origen: el dict se llamaba como función y se acababa en la flota fija entera."""
    par = ("nim", "modelo/solo-de-esta-flota")
    llm = Llm()
    assert llamador(llm, {"mapa": [par]})._lista("mapa") == [par]
    assert pedir(llamador(llm, {"mapa": [par]})) == "nim/modelo/solo-de-esta-flota"


def test_la_flota_viva_llega_como_funcion_y_se_usa():
    assert llamador(Llm(), lambda: {"mapa": [NIM]})._lista("mapa") == [NIM]


def test_con_json_mode_solo_se_prueban_los_que_lo_aceptan():
    llm = Llm(fallos={"nim": "HTTP Error 403: Forbidden"})
    assert pedir(llamador(llm, {"mapa": [XKIRO, NIM, LLM7, GEMINI]})) == "gemini/gemini-2.5-flash-lite"
    assert llm.llamadas == [("nim", True), ("gemini", True)]


def test_el_filtro_vale_tambien_en_el_reparto_por_turnos():
    llm = Llm()
    ll = llamador(llm, lambda: {"mapa": [XKIRO, NIM, LLM7]}, rotar=True)
    for _ in range(3):
        pedir(ll)
    assert llm.llamadas == [("nim", True)] * 3


def test_sin_ninguno_que_lo_acepte_la_flota_entera_sin_json_mode():
    llm = Llm(fallos={"xkiro": "HTTP Error 403: Forbidden"})
    assert pedir(llamador(llm, {"mapa": [XKIRO, LLM7]})) == "llm7/gpt-oss"
    assert llm.llamadas == [("xkiro", False), ("llm7", False)]


def test_si_los_que_lo_aceptan_estan_saturados_se_releva_sin_esperar():
    llm, dormidas = Llm(fallos={"nim": "HTTP Error 429: Too Many Requests"}), []
    assert pedir(llamador(llm, {"mapa": [LLM7, NIM]}, dormidas)) == "llm7/gpt-oss"
    assert llm.llamadas == [("nim", True), ("llm7", False)]
    assert dormidas == []


def test_un_excluido_no_cuenta_como_disponible():
    """Contraste: si el único con JSON mode escribió la síntesis, revisa otro."""
    llm = Llm()
    assert pedir(llamador(llm, {"mapa": [NIM, LLM7]}), excluir={"nim"}) == "llm7/gpt-oss"
    assert llm.llamadas == [("llm7", False)]


def test_sin_pedir_json_mode_no_se_filtra():
    llm = Llm()
    assert pedir(llamador(llm, {"mapa": [LLM7, NIM]}), json_mode=False) == "llm7/gpt-oss"
    assert llm.llamadas == [("llm7", False)]


def test_un_llamar_llm_que_no_sabe_pedirlo_no_filtra():
    usados = []

    def llamar(prov, modelo, prompt, timeout=120, max_tokens=2500):
        usados.append(prov)
        return '{"ok": 1}'

    assert pedir(llamador(llamar, {"mapa": [LLM7, NIM]})) == "llm7/gpt-oss"
    assert usados == ["llm7"]


def test_ningun_proveedor_esta_en_las_dos_listas():
    assert not A.PROVEEDORES_JSON_MODE & A.PROVEEDORES_SIN_JSON_MODE
