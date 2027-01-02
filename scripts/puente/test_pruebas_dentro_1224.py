"""PSP1224A · `pruebas_malla.py dentro`: qué orden se deja en el buzón y cuándo no se lanza."""
import json

import pytest

import pruebas_malla as PM

MAC, TABLETA = "11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"
CFG = {"mac": {"neurona": MAC}, "tableta": {"neurona": TABLETA}, "sin": {"neurona": None}}


def _args(*a):
    return PM.construir_parser().parse_args(["dentro", *a])


def test_ordenes():
    o, espera = PM.orden_dentro(_args("lectura", "--en", "tableta", "--que", "vpn"), CFG)
    assert (o["tipo"], o["desde"], o["destino"], o["que"]) == ("prueba-lectura", TABLETA, TABLETA, "vpn")
    assert espera > 45
    o, espera = PM.orden_dentro(_args("llamada", "--en", "tableta", "--con", MAC), CFG)
    assert (o["desde"], o["destino"], o["duracion_ms"]) == (TABLETA, MAC, 40_000)
    assert espera >= 40 + 90
    o, _ = PM.orden_dentro(_args("internet", "--en", "tableta", "--con", "mac"), CFG)
    assert o["puerta"] == MAC
    o, _ = PM.orden_dentro(_args("vpn", "--en", "tableta"), CFG)
    assert o["duracion_ms"] == 20_000
    # PSP0102J: la pide la Mac (la neurona atascada no acepta encargos) y puede llevar la hora de la llamada.
    o, _ = PM.orden_dentro(_args("colgar", "--en", "tableta", "--inicio", "2027-01-02T15:06:00Z"), CFG)
    assert (o["tipo"], o["destino"], o["inicio_ms"], "desde" in o) == ("prueba-colgar", TABLETA, 1798902360000, False)


@pytest.mark.parametrize("a", [
    ("lectura", "--en", "nadie"), ("lectura", "--en", "sin"), ("mensaje", "--en", "mac"), ("mensaje", "--en", "mac", "--con", "mac"),
    ("descarga", "--en", "tableta", "--con", "mac"), ("mensaje", "--en", "mac", "--con", "nadie"),
])
def test_no_se_lanza(a):
    with pytest.raises(ValueError):
        PM.orden_dentro(_args(*a), CFG)


def test_imprime_la_linea_entera(monkeypatch, capsys, tmp_path):
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path)
    monkeypatch.setattr(PM, "cargar_aparatos", lambda: CFG)
    linea = "prueba-fin id=x resultado=ok motivo=ok destino=22222222 dur=0 " + "a" * 400
    monkeypatch.setattr(PM, "_esperar_resultado", lambda *a, **k: {"ok": True, "motivo": "ok", "linea": linea})
    assert PM.main(["dentro", "lectura", "--en", "tableta"]) == 0
    assert capsys.readouterr().out.strip() == linea
    assert json.loads((tmp_path / "orden.json").read_text())["tipo"] == "prueba-lectura"
