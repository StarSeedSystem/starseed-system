# -*- coding: utf-8 -*-
"""Pruebas de avisos_sin_mac.py (DIR1128F): los avisos de `direccion/salida` entran en el
registro del canal principal de la Mac sin volver a mandarlos a Telegram."""
import json, os, sys
import pytest
AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)
import avisos_sin_mac as A
import sincronizador_direccion as SD

VALIDO = "avisos/20261129T000300Z-canal-sin-la-mac.json"
OTRO = "avisos/20261129T010000Z-otro-aviso.json"


def _aviso(texto="Hola desde GitHub", canal="principal", de="director-presidente"):
    return json.dumps({"canal": canal, "de": de, "texto": texto})


class GitFalso:
    def __init__(self, avisos=None, fetch_ok=True, rama_ok=True):
        self.avisos, self.fetch_ok, self.rama_ok, self.llamadas = dict(avisos or {}), fetch_ok, rama_ok, []

    def __call__(self, args):
        self.llamadas.append(list(args))
        if args[:1] == ["fetch"]:
            return (0 if self.fetch_ok else 128, "")
        if args[:1] == ["ls-tree"]:
            return (0, "\n".join(self.avisos)) if self.rama_ok else (128, "")
        if args[:1] == ["show"]:
            ref = str(args[1]); pref = "origin/direccion/salida:"
            ruta = ref[len(pref):] if ref.startswith(pref) else ref
            return (0, self.avisos[ruta]) if ruta in self.avisos else (1, "")
        return (1, "")


def _registro(tmp_path):
    ruta = SD._archivo_canal_jsonl("principal", raiz=tmp_path)
    if not ruta.exists():
        return []
    return [json.loads(l) for l in ruta.read_text(encoding="utf-8").splitlines() if l.strip()]


@pytest.mark.parametrize("ruta,ok", [
    (VALIDO, True),
    ("20261129T000300Z-canal-sin-la-mac.json", False),
    ("avisos/2026-11-29-canal.json", False),
    ("avisos/20261129T000300Z-ab.json", False),
    ("avisos/20261129T000300Z-CANAL.json", False),
    ("avisos/20261129T000300Z-canal.txt", False),
    ("avisos/20261129T000300Z-canal-sin-la-mac.json/extra", False),
])
def test_nombre_valido(ruta, ok):
    assert A.nombre_valido(ruta) is ok


def test_leer_aviso_valida_y_recorta():
    assert A.leer_aviso(_aviso("  texto  ")) == {
        "canal": "principal", "de": "director-presidente", "texto": "texto"}


@pytest.mark.parametrize("texto", [
    "no es json", "[]", _aviso(canal="general"), _aviso(de="otro"),
    _aviso(texto="   "), _aviso(texto="x" * 3501),
])
def test_leer_aviso_ignora_invalidos(texto):
    assert A.leer_aviso(texto) is None


def test_pendientes_orden_y_filtros():
    nombres = [OTRO, VALIDO, "avisos/20261129T000100Z-primero.json", VALIDO, "avisos/malo.json"]
    assert A.pendientes(nombres, {OTRO}) == ["avisos/20261129T000100Z-primero.json", VALIDO]


def test_entrada_de_canal_usa_id_nombre_hora_y_origen():
    e = A.entrada_de_canal(VALIDO, A.leer_aviso(_aviso("Texto")))
    assert e["id"] == "20261129T000300Z-canal-sin-la-mac.json"
    assert e["t"] == "2026-11-29T00:03:00+00:00" and e["origen"] == "github-sin-mac"
    assert (e["de"], e["rol"], e["tipo"], e["canal"]) == (
        "director-presidente", "director", "aviso", "director-presidente")
    assert e["texto"] == "Texto"


def test_una_pasada_escribe_registro_y_marca_vistos(tmp_path):
    git, vistos = GitFalso({VALIDO: _aviso("Primer aviso")}), tmp_path / "vistos.json"
    assert A.una_pasada(raiz=tmp_path, correr_fn=git, vistos_path=vistos, salida=lambda *_: None) == 0
    regs = _registro(tmp_path)
    assert len(regs) == 1 and regs[0]["id"] == os.path.basename(VALIDO)
    assert json.loads(vistos.read_text(encoding="utf-8"))["vistos"] == [VALIDO]


def test_una_pasada_es_idempotente_y_no_reenvia_telegram(tmp_path, monkeypatch):
    llamadas = []
    monkeypatch.setattr(SD, "enviar_telegram_canal", lambda *a, **k: llamadas.append(a))
    git, vistos = GitFalso({VALIDO: _aviso("Uno")}), tmp_path / "vistos.json"
    for _ in range(2):
        A.una_pasada(raiz=tmp_path, correr_fn=git, vistos_path=vistos, salida=lambda *_: None)
    assert len(_registro(tmp_path)) == 1 and llamadas == []


def test_una_pasada_ignora_aviso_invalido(tmp_path):
    git, vistos = GitFalso({VALIDO: "no es json"}), tmp_path / "vistos.json"
    A.una_pasada(raiz=tmp_path, correr_fn=git, vistos_path=vistos, salida=lambda *_: None)
    assert _registro(tmp_path) == []
    assert json.loads(vistos.read_text(encoding="utf-8"))["vistos"] == [VALIDO]


@pytest.mark.parametrize("git", [
    GitFalso({VALIDO: _aviso()}, fetch_ok=False),
    GitFalso({VALIDO: _aviso()}, rama_ok=False),
])
def test_una_pasada_sin_red_o_sin_rama_sale_cero(tmp_path, git):
    mensajes = []
    assert A.una_pasada(raiz=tmp_path, correr_fn=git, vistos_path=tmp_path / "v.json",
                        salida=mensajes.append) == 0
    assert mensajes and _registro(tmp_path) == []


def test_una_pasada_no_duplica_si_el_id_ya_esta_en_el_registro(tmp_path):
    entrada = A.entrada_de_canal(VALIDO, A.leer_aviso(_aviso("Ya estaba")))
    SD._escribir_jsonl_canal("principal", entrada, raiz=tmp_path)
    A.una_pasada(raiz=tmp_path, correr_fn=GitFalso({VALIDO: _aviso("Otra vez")}),
                 vistos_path=tmp_path / "v.json", salida=lambda *_: None)
    assert len(_registro(tmp_path)) == 1
