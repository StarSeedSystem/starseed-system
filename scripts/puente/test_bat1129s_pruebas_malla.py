# -*- coding: utf-8 -*-
"""BAT1129S-d1c · la batería no mezcla el resultado de una orden con la siguiente.

Caso real 29-11 22:20: tres órdenes seguidas (5 s entre ellas) y las tres
imprimieron «fallo sin-aparato» a los 4 s, aunque los `.resultado.json` dicen
otra cosa (042010 sin-aparato en su hora; 042014 y 042019 aceptada escritos
DESPUÉS del veredicto). El veredicto real llegó por el registro mucho después
(04:20:58 y 04:21:38, «fallo:sin-respuesta») y el informe no lo recogió.

Reglas que se prueban aquí (parte 1 de 2, solo scripts/puente/pruebas_malla.py):
1) cada orden espera SU .resultado.json (por id) y nunca uno anterior a su lanzamiento;
2) antes de lanzar, se espera a que la anterior haya sido recogida (buzón libre);
3) el veredicto final sale de la línea `prueba-fin id=… resultado=… motivo=…`
   de ESTA orden; «aceptada» solo significa que la orden se entregó;
4) tabla previa de parejas: si el controlado aún no aceptó al controlador, la
   prueba se marca «pendiente de la persona: acepta …» en vez de «fallo».
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalogo_malla as CM  # noqa: E402
import pruebas_malla as PM  # noqa: E402

HUELLA = "a" * 64
ID_MAC = "62d50afc-6354-414c-9835-028f525b9d4a"
ID_BOX = "9a543488-7ba5-4a78-aba4-932b0c2aab5f"


def _preparar(tmp_path, monkeypatch):
    pruebas = tmp_path / "pruebas"
    pruebas.mkdir()
    (pruebas / "bateria.json").write_text(json.dumps({"pruebas": []}), encoding="utf-8")
    monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
    monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
    monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
    monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
    monkeypatch.setattr(PM, "MAC_LOGS", tmp_path / "maclogs")
    (tmp_path / "datos").mkdir()
    (tmp_path / "maclogs").mkdir()
    monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
    return tmp_path / "banco"


def _dejar_resultado(banco: Path, oid: str, datos: dict, mtime: float | None = None) -> Path:
    ruta = banco / f"{oid}.resultado.json"
    ruta.write_text(json.dumps(datos), encoding="utf-8")
    if mtime is not None:
        os.utime(ruta, (mtime, mtime))
    return ruta


class _Actor:
    """Actor de ensayo controlado por el sueño: toca el banco en cada llamada a sleep."""

    def __init__(self, al_dormir):
        self.al_dormir = al_dormir
        self.llamadas = 0
        self._duerme_de_verdad = time.sleep  # capturado ANTES del monkeypatch

    def __call__(self, segundos):
        self.llamadas += 1
        self.al_dormir(self.llamadas)
        self._duerme_de_verdad(min(segundos, 0.01))


# ───────────────────── (1) cada orden espera SU resultado ─────────────────────
def test_no_acepta_un_resultado_escrito_antes_del_lanzamiento(tmp_path, monkeypatch):
    banco = _preparar(tmp_path, monkeypatch)
    banco.mkdir()
    # Resultado de la orden anterior (escribe 04:20:13Z en el caso real): queda
    # en disco con hora vieja ANTES de lanzar la nueva.
    viejo = _dejar_resultado(banco, "B4-TB-MB-042014", {"ok": False, "motivo": "sin-aparato"}, mtime=time.time() - 60)
    assert viejo.exists()
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 0.4)
    rc = PM.main(["lanzar", "B4-TB-MB-042014", "--origen", "neu", "--destino", HUELLA, "--duracion", "45000"])
    # Sin arreglo: el viejo se lee al instante y se imprime «fallo: sin-aparato» heredado.
    assert rc == 2  # sin respuesta PROPIA de esta orden
    assert not (banco / "orden.json").exists()  # la orden sin recoger se retira


def test_si_el_resultado_propio_llega_tarde_se_lee_al_llegar(tmp_path, monkeypatch, capsys):
    banco = _preparar(tmp_path, monkeypatch)
    banco.mkdir()
    _dejar_resultado(banco, "B4-TF-MB-042014", {"ok": False, "motivo": "sin-aparato"}, mtime=time.time() - 60)
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 5.0)

    def actor(n):
        if n == 2:
            _dejar_resultado(banco, "B4-TF-MB-042014", {"ok": True, "motivo": "aceptada"}, mtime=time.time() + 1)

    monkeypatch.setattr(time, "sleep", _Actor(actor))
    rc = PM.main(["lanzar", "B4-TF-MB-042014", "--origen", "neu", "--destino", HUELLA, "--duracion", "45000"])
    salida = capsys.readouterr().out
    assert rc == 0
    assert "aceptada" in salida  # el resultado propio, no el heredado


def test_esperar_resultado_exige_mtime_posterior_al_lanzamiento(tmp_path, monkeypatch):
    banco = _preparar(tmp_path, monkeypatch)
    banco.mkdir()
    ruta = _dejar_resultado(banco, "ord-vieja", {"ok": True, "motivo": "aceptada"}, mtime=time.time() - 30)
    monkeypatch.setattr(time, "sleep", _Actor(lambda _n: None))
    # Sin lanzamiento de esta orden no hay «desde»: el resultado ya presente sí vale.
    datos = PM._esperar_resultado(ruta, 0.3)
    assert datos is not None and datos["motivo"] == "aceptada"
    # Tras lanzar (instante anotado), un mtime ANTERIOR ya no vale.
    PM._LANZAMIENTOS["ord-vieja"] = time.time() + 30
    assert PM._esperar_resultado(ruta, 0.3) is None
    _dejar_resultado(banco, "ord-vieja", {"ok": True, "motivo": "aceptada"}, mtime=time.time() + 60)
    datos = PM._esperar_resultado(ruta, 0.3)
    assert datos is not None and datos["motivo"] == "aceptada"


# ───────────────────── (2) buzón libre antes de lanzar ─────────────────────
def test_no_lanza_con_el_buzon_ocupado_por_la_anterior(tmp_path, monkeypatch, capsys):
    banco = _preparar(tmp_path, monkeypatch)
    banco.mkdir()
    (banco / "orden.json").write_text(json.dumps({"id": "B4-TB-MB-042010", "tipo": "prueba-control"}), encoding="utf-8")
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 0.3)
    rc = PM.main(["lanzar", "B4-TF-MB-042014", "--origen", "neu", "--destino", HUELLA, "--duracion", "45000"])
    salida = capsys.readouterr().out
    assert rc == 2
    assert "buzón" in salida.lower() and "ocupado" in salida.lower()
    # NO se pisa la orden anterior: sigue siendo la de 042010.
    assert json.loads((banco / "orden.json").read_text(encoding="utf-8"))["id"] == "B4-TB-MB-042010"
    assert not (banco / "B4-TF-MB-042014.resultado.json").exists()


def test_espera_a_que_se_libere_el_buzon_y_lanza(tmp_path, monkeypatch, capsys):
    banco = _preparar(tmp_path, monkeypatch)
    banco.mkdir()
    (banco / "orden.json").write_text(json.dumps({"id": "anterior", "tipo": "prueba-control"}), encoding="utf-8")
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 5.0)

    def actor(n):
        if n == 1:
            resultado = banco / "anterior.resultado.json"
            resultado.write_text(json.dumps({"ok": True, "motivo": "aceptada"}), encoding="utf-8")
            (banco / "orden.json").unlink()
        elif n >= 2:
            orden = banco / "orden.json"
            if orden.exists():
                oid = json.loads(orden.read_text(encoding="utf-8")).get("id", "")
                _dejar_resultado(banco, oid, {"ok": True, "motivo": "aceptada"}, mtime=time.time() + 1)

    monkeypatch.setattr(time, "sleep", _Actor(actor))
    rc = PM.main(["lanzar", "nueva-orden", "--origen", "neu", "--destino", HUELLA, "--duracion", "45000"])
    salida = capsys.readouterr().out
    assert rc == 0
    assert "aceptada" in salida
    assert json.loads((banco / "orden.json").read_text(encoding="utf-8"))["id"] == "nueva-orden"


# ───────────────────── (3) veredicto desde prueba-fin de ESTA orden ─────────────────────
def test_el_veredicto_sale_de_la_linea_prueba_fin_de_esta_orden():
    linea = "2026-11-30T04:20:58Z web mapa prueba-fin id=abc12345 resultado=fallo motivo=fallo:sin-respuesta destino=62d50afc dur=45"
    ver, nota = PM.veredicto_final_prueba_fin(linea)
    assert ver == "fallo" and nota == "sin-respuesta"


def test_aceptada_solo_significa_que_se_entrego_la_orden():
    # Sin línea final, por más «aceptada» que diga el buzón, no hay veredicto.
    assert PM.veredicto_final_prueba_fin(None) == ("sin-dato", "sin-dato: sin línea «prueba-fin» del aparato que controla")
    assert PM.veredicto_final_prueba_fin("") == ("sin-dato", "sin-dato: sin línea «prueba-fin» del aparato que controla")


def test_no_se_confunde_el_cierre_de_otra_orden():
    # Un cierre de OTRA orden (id distinto) no vale para esta.
    lineas = [
        "2026-11-30T04:20:13Z web prueba-fin id=otra-orden resultado=ok motivo=ok destino=62d50afc dur=45",
        "2026-11-30T04:20:58Z web prueba-fin id=mi-orden resultado=fallo motivo=fallo:sin-respuesta destino=62d50afc dur=45",
    ]
    assert PM.linea_prueba_fin_de(lineas, "mi-orden") == lineas[1]
    assert PM.linea_prueba_fin_de(lineas, "orden-que-no-existe") is None


# ───────────────────── (4) tabla previa de parejas ─────────────────────
def test_tabla_de_parejas_marca_pendiente_si_no_hay_aceptacion():
    textos = PM.tabla_parejas_previa(
        [("tableta", "telefono"), ("mac", "tableta")],
        {("mac", "tableta")},
    )
    por_pareja = PM.pares_parejas_previa([("tableta", "telefono"), ("mac", "tableta")], {("mac", "tableta")})
    assert por_pareja[("tableta", "telefono")]["pendiente_persona"] is True
    assert por_pareja[("mac", "tableta")]["pendiente_persona"] is False
    assert "pendiente de la persona" in textos
    assert "acepta" in textos and "Maggaboard" in textos and "Maggaphone" in textos


def test_pareja_sin_aceptar_no_sale_como_fallo_en_el_informe():
    # Con la tabla previa, una pareja sin aceptación se anota «pendiente de la
    # persona», nunca «fallo».
    estado = PM.estado_con_parejas("fallo", [("tableta", "telefono")], {("mac", "tableta")})
    assert estado == "pendiente-persona"
    frase = PM.frase_pendiente_persona("tableta", "telefono")
    assert "pendiente de la persona" in frase and "acepta" in frase
    assert "Maggaboard" in frase and "Maggaphone" in frase


def test_nunca_se_acepta_un_controlador_en_silencio(tmp_path, monkeypatch):
    # La tabla previa solo LEE: no escribe nada en el buzón ni en aparatos.
    banco = _preparar(tmp_path, monkeypatch)
    banco.mkdir()
    parejas = PM.pares_parejas_previa([("mac", "tableta")], set())
    assert parejas[("mac", "tableta")]["pendiente_persona"] is True
    assert not (banco / "orden.json").exists()


def test_correr_usa_el_veredicto_real_no_el_aceptada_del_buzon(tmp_path, monkeypatch, capsys):
    """042019 en el caso real: el buzón dijo «aceptada» y el aparato cerró
    «fallo:sin-respuesta» a los 79 s. `correr` no debe cerrar en ok/fallo
    heredado: el resultado final es el de la línea prueba-fin."""
    banco = _preparar(tmp_path, monkeypatch)
    pruebas = tmp_path / "pruebas"
    prueba = {
        "id": "B4-TB-TF", "titulo": "tableta→teléfono", "aparatos": ["tableta", "telefono"], "antena": "malla",
        "par": "tableta→telefono", "pasos": ["x"],
        "manos": {"persona": [], "direccion": [
            {"tipo": "prueba-control", "origen": "tableta", "destino": "telefono", "duracion": 45000, "fuente": "auto"}]},
        "criterios": {"tableta": {"debe": ["prueba-fin"], "no_debe": []}, "telefono": {"debe": ["llamada"], "no_debe": []}},
    }
    (pruebas / "bateria.json").write_text(json.dumps({"pruebas": [prueba]}), encoding="utf-8")
    (pruebas / "aparatos.json").write_text(json.dumps({"aparatos": {
        "tableta": {"nombre": "Maggaboard", "neurona": "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7"},
        "telefono": {"nombre": "Maggaphone", "neurona": "11111111-2222-3333-4444-555555555555"},
    }}), encoding="utf-8")
    monkeypatch.setattr(PM, "APARATOS_JSON", pruebas / "aparatos.json")
    (tmp_path / "maclogs" / "enlaces.log").write_text("", encoding="utf-8")
    reloj = {"n": 0}

    def actor(_s):
        reloj["n"] += 1
        orden_p = banco / "orden.json"
        if not orden_p.exists():
            return
        oid = json.loads(orden_p.read_text(encoding="utf-8"))["id"]
        resultado = banco / f"{oid}.resultado.json"
        if not resultado.exists():
            _dejar_resultado(banco, oid, {"ok": True, "motivo": "aceptada"}, mtime=time.time() + 1)
        if reloj["n"] == 3:
            ahora = PM._ahora_utc().strftime("%Y-%m-%dT%H:%M:%SZ")
            with (tmp_path / "maclogs" / "enlaces.log").open("a", encoding="utf-8") as f:
                f.write(f"{ahora} web (Maggaboard) {ahora} · llamada · banco prueba-fin id=abc12345 resultado=fallo motivo=fallo:sin-respuesta destino=e0b9faf2 dur=45\n")

    monkeypatch.setattr(time, "sleep", _Actor(lambda _n: actor(0)))
    rc = PM.main(["correr", "B4-TB-TF", "--duracion", "45000", "--espera", "5", "--margen", "25", "--presupuesto", "200", "--sin-cerrar"])
    salida = capsys.readouterr().out
    assert "sin-respuesta" in salida
    assert rc == 1  # el veredicto de la línea prueba-fin manda
