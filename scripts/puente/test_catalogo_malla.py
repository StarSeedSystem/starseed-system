# -*- coding: utf-8 -*-
"""CAT1205A · catálogo completo de la malla: resumen, siguiente, veredicto y anotación (sin red, todo en tmp)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalogo_malla as CM  # noqa: E402
import pruebas_malla as PM  # noqa: E402


def _p(ident, familia="F2", quien="direccion", a="mac", b="tableta", carril="auto", estado="pendiente", **extra):
    return {"id": ident, "familia": familia, "titulo": ident, "quien": quien, "origen": a, "destino": b,
            "carril": carril, "variantes": [], "hace_falta": "", "estado": estado, "ultimo": "", **extra}


def _cat(*pruebas):
    return {"catalogo": "t", "aparatos": {"mac": {"nombre": "MaggaBook"}, "tableta": {"nombre": "Maggaboard"},
                                          "telefono": {"nombre": "Maggaphone"}},
            "familias": {"F2": "Mensajes"}, "pruebas": list(pruebas)}


VIVAS = {"mac", "tableta", "telefono"}
PARES = {("mac", "tableta"), ("tableta", "mac")}


def test_resumen_no_cuenta_falta_aparato_como_fallo():
    r = CM.resumen(_cat(_p("a"), _p("b", quien="falta-aparato", estado="fallo"), _p("c", estado="fallo")))
    assert r["por_familia"]["F2"] == {"direccion": 2, "falta-aparato": 1}
    assert r["por_quien"] == {"direccion": 2, "falta-aparato": 1}
    assert r["fallos"] == 1


def test_siguiente_respeta_vivas_parejas_orden_y_quien():
    cat = _cat(
        _p("persona", quien="persona"),
        _p("sin-orden", familia="F1", quien="orden"),
        _p("hecha", estado="ok"),
        _p("no-aceptada", b="telefono"),
        _p("desde-telefono", a="telefono", b="tableta"),  # esa pareja no está aceptada
        _p("carril-raro", carril="ble-gatt"),
        _p("buena"),
    )
    assert CM.siguiente(cat, VIVAS, PARES)["id"] == "buena"
    assert CM.siguiente(cat, {"mac"}, PARES) is None


def test_siguiente_tambien_las_que_salen_de_otra_neurona():
    cat = _cat(_p("desde-telefono", a="telefono", b="tableta"))
    pares = {("telefono", "tableta")}
    assert CM.siguiente(cat, VIVAS, pares) is None  # la Mac no puede pedírsela
    assert CM.siguiente(cat, VIVAS, pares | {("mac", "telefono")})["id"] == "desde-telefono"


def test_siguiente_el_control_de_direccion_no_entra_y_el_de_orden_si():
    cat = _cat(_p("c-dir", familia="F4", a="tableta", b="mac"), _p("c-ord", familia="F4", quien="orden", a="tableta", b="mac"))
    assert CM.siguiente(cat, VIVAS, PARES)["id"] == "c-ord"


def test_orden_de_traduce_familia_y_carril():
    assert CM.orden_de(_p("m")) == {"tipo": "prueba-mensaje"}
    assert CM.orden_de(_p("a", familia="F3", carril="lan-tcp")) == {"tipo": "prueba-archivo", "bytes": 1_048_576, "via": "lan-tcp"}
    assert CM.orden_de(_p("v", familia="F5"))["tipo"] == "prueba-llamada"
    assert CM.orden_de(_p("c", familia="F4", carril="cuenta")) == {"tipo": "prueba-control", "duracion_ms": 15_000, "fuente": "auto", "via": "cuenta"}
    assert CM.orden_de(_p("x", carril=None)) is None
    assert CM.orden_de(_p("y", carril="cable")) is None


def _linea(resto, ident="o1", destino="e0b9faf2"):
    return f"2026-12-05T10:00:00Z web banco prueba-fin id={ident} {resto} destino={destino} dur=1"


def test_linea_fin_casa_por_id_y_el_control_por_destino():
    lineas = [_linea("resultado=fallo motivo=x", ident="otra"), _linea("resultado=ok motivo=ok")]
    assert CM.linea_fin(lineas, "prueba-mensaje", "o1", "e0b9faf2-0000") == lineas[1]
    nonce = _linea("resultado=ok motivo=ok", ident="nonce9")
    assert CM.linea_fin([nonce], "prueba-control", "o1", "e0b9faf2-0000") == nonce
    assert CM.linea_fin([nonce], "prueba-control", "o1", "11111111-0000") is None


@pytest.mark.parametrize("familia,carril,linea,aceptada,estado", [
    ("F2", "auto", None, True, "aceptada"),
    ("F2", "auto", None, False, "sin-dato"),
    ("F2", "auto", _linea("resultado=ok motivo=ok via=lan-tcp"), True, "ok"),
    ("F2", "cuenta", _linea("resultado=ok motivo=ok via=lan-tcp"), True, "parcial"),
    ("F2", "auto", _linea("resultado=fallo motivo=sin-acuse"), True, "fallo"),
    ("F2", "ble-gatt", _linea("resultado=fallo motivo=carril-no-disponible"), True, "sin-dato"),
    ("F3", "auto", _linea("resultado=ok motivo=ok huella-origen=a huella-destino=a"), True, "parcial"),
    ("F3", "auto", _linea("resultado=ok motivo=ok huella-igual=si"), True, "ok"),
    ("F5", "auto", _linea("resultado=ok motivo=ok audio=si video=si"), True, "parcial"),  # app anterior: no lo medía
    ("F5", "auto", _linea("resultado=ok motivo=ok audio=si video=si aqui=si,si alli=si,si"), True, "ok"),
    ("F5", "auto", _linea("resultado=ok motivo=ok audio=sin-medir video=si aqui=si,si alli=sin-medir,si"), True, "parcial"),
    ("F4", "auto", _linea("resultado=ok motivo=ok") + " fps=8.2", True, "ok"),
    ("F4", "auto", _linea("resultado=ok motivo=ok") + " fps=1", True, "parcial"),
    ("F4", "auto", _linea("resultado=sin-dato motivo=espera-permiso"), True, "pendiente-persona"),
])
def test_veredicto(familia, carril, linea, aceptada, estado):
    assert CM.veredicto(_p("p", familia=familia, carril=carril), linea, aceptada)[0] == estado


def test_frase_persona_dice_aparato_y_que_hacer():
    cat = _cat()
    p = _p("p", quien="persona", hace_falta="enchufar el cable")
    assert CM.frase_persona(cat, p) == "En MaggaBook y Maggaboard: enchufar el cable."
    assert "En Maggaboard: acepta a MaggaBook" in CM.frase_persona(cat, _p("q"), "no-aceptado")


def _escribir(tmp_path, cat):
    ruta = tmp_path / "catalogo.json"
    ruta.write_text(json.dumps(cat), encoding="utf-8")
    return ruta


def test_anotar_ok_exige_la_linea_del_aparato(tmp_path):
    ruta = _escribir(tmp_path, _cat(_p("a")))
    with pytest.raises(ValueError):
        CM.anotar(ruta, "a", "ok", "a ojo")
    mala = tmp_path / "mala.txt"
    mala.write_text("prueba-control fin id=o1 ok=true motivo=aceptada\n", encoding="utf-8")
    with pytest.raises(ValueError):
        CM.anotar(ruta, "a", "ok", "aceptada", evidencia=mala)
    assert CM.cargar(ruta)["pruebas"][0]["estado"] == "pendiente"


def test_anotar_guarda_fecha_version_evidencia_sin_perder_nada(tmp_path):
    ruta = _escribir(tmp_path, {**_cat(_p("a", raro=7), _p("b", estado="fallo")), "extra": [1]})
    ev = tmp_path / "linea.txt"
    ev.write_text(_linea("resultado=ok motivo=ok") + "\n", encoding="utf-8")
    CM.anotar(ruta, "a", "ok", "llegó", version="0.5.9", evidencia=ev, fecha="2026-12-05T10:00:00Z")
    cat = CM.cargar(ruta)
    a, b = cat["pruebas"]
    assert a["estado"] == "ok" and a["raro"] == 7 and a["evidencia"] == "linea.txt"
    assert a["ultimo"] == "llegó · 2026-12-05 con la 0.5.9"
    assert b["estado"] == "fallo" and cat["extra"] == [1]
    assert not list(tmp_path.glob("*.tmp*"))
    with pytest.raises(KeyError):
        CM.anotar(ruta, "no-esta", "fallo", "")
    with pytest.raises(ValueError):
        CM.anotar(ruta, "a", "inventado", "")


def test_conservar_resultados_por_id_al_regenerar():
    viejo = _cat(_p("a", estado="ok", ultimo="u", anotado="t", evidencia="e"), _p("fuera", estado="fallo", anotado="t"), _p("b"))
    nuevo = _cat(_p("a", carril="lan-tcp"), _p("b", estado="parcial"), _p("c"))
    r = CM.conservar_resultados(nuevo, viejo)
    a, b, _c = r["pruebas"]
    assert (a["estado"], a["ultimo"], a["evidencia"], a["carril"]) == ("ok", "u", "e", "lan-tcp")
    assert b["estado"] == "parcial"  # lo no anotado lo manda el catálogo nuevo
    assert [p["id"] for p in r["retirados"]] == ["fuera"]
    assert [p["id"] for p in CM.conservar_resultados(_cat(_p("a")), r)["retirados"]] == ["fuera"]


# ───────────── CLI con una app de mentira: nada sale de tmp_path ─────────────
def _preparar(tmp_path, monkeypatch, cat, responde, linea=None):
    ruta = _escribir(tmp_path, cat)
    ordenes: list[dict] = []
    monkeypatch.setattr(PM, "CATALOGO_JSON", ruta)
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
    monkeypatch.setattr(PM, "MAC_LOGS", tmp_path / "logs")
    monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
    monkeypatch.setattr(PM, "EVIDENCIAS_DIR", tmp_path / "evidencias")
    monkeypatch.setattr(PM, "APARATOS_JSON", tmp_path / "aparatos.json")
    monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: pytest.fail("no se publica"))
    (tmp_path / "logs").mkdir()

    def app(resultado, espera_s):
        orden = json.loads((tmp_path / "banco" / "orden.json").read_text(encoding="utf-8"))
        ordenes.append(orden)
        if linea:
            ahora = PM._ahora_utc().strftime("%Y-%m-%dT%H:%M:%SZ")
            texto = f"{ahora} web · llamada · banco prueba-fin id={orden['id']} {linea}\n"
            (tmp_path / "logs" / "enlaces.log").write_text(texto, encoding="utf-8")
        return responde

    monkeypatch.setattr(PM, "_esperar_resultado", app)
    return ruta, ordenes


def test_correr_pone_el_carril_en_via_y_solo_ok_con_linea(tmp_path, monkeypatch):
    ruta, ordenes = _preparar(tmp_path, monkeypatch, _cat(_p("a", carril="cuenta")), {"ok": True, "motivo": "ok"},
                              "resultado=ok motivo=ok via=cuenta destino=e0b9faf2 dur=1")
    assert PM.main(["catalogo", "correr", "a", "--margen", "0"]) == 0
    assert (ordenes[0]["tipo"], ordenes[0]["via"]) == ("prueba-mensaje", "cuenta")
    p = CM.cargar(ruta)["pruebas"][0]
    assert p["estado"] == "ok" and p["evidencia"].endswith("prueba-fin.log")


def test_correr_aceptada_sin_linea_no_es_ok(tmp_path, monkeypatch):
    ruta, _ = _preparar(tmp_path, monkeypatch, _cat(_p("a")), {"ok": True, "motivo": "ok"})
    assert PM.main(["catalogo", "correr", "a", "--margen", "0"]) == 2
    assert CM.cargar(ruta)["pruebas"][0]["estado"] == "aceptada"


def test_correr_sin_app_no_cambia_el_catalogo(tmp_path, monkeypatch):
    ruta, _ = _preparar(tmp_path, monkeypatch, _cat(_p("a")), None)
    antes = ruta.read_text(encoding="utf-8")
    assert PM.main(["catalogo", "correr", "a"]) == 2
    assert ruta.read_text(encoding="utf-8") == antes
    assert not (tmp_path / "banco" / "orden.json").exists()


def test_correr_de_persona_y_de_falta_aparato(tmp_path, monkeypatch):
    cat = _cat(_p("p", quien="persona", hace_falta="enchufar el cable"), _p("f", quien="falta-aparato"))
    ruta, ordenes = _preparar(tmp_path, monkeypatch, cat, None)
    assert PM.main(["catalogo", "correr", "p"]) == 2
    assert PM.main(["catalogo", "correr", "f"]) == 0
    p, f = CM.cargar(ruta)["pruebas"]
    assert p["estado"] == "pendiente-persona" and "enchufar el cable" in p["ultimo"]
    assert f["estado"] == "pendiente" and not ordenes
