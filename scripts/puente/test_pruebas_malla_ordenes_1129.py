# -*- coding: utf-8 -*-
"""BAT1129S · la batería no mezcla el resultado de una orden con la siguiente.

Reproduce el caso real del 29-11 (tres `correr` seguidos, 5 s entre ellos):
resultado viejo en disco y el nuevo llegando tarde, buzón aún ocupado por la
orden anterior, veredicto colgado de otra orden y parejas sin aceptar
marcadas como «fallo». Todo contra `pruebas_malla` de verdad, en tmp_path.
"""
from __future__ import annotations

import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pruebas_malla as PM  # noqa: E402

HUELLA = "a" * 64
ID_MAC = "62d50afc-6354-414c-9835-028f525b9d4a"
ID_BOX = "9a543488-7ba5-4a78-aba4-932b0c2aab5f"


def _ahora_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _preparar(tmp_path, monkeypatch, bateria=None):
    pruebas = tmp_path / "pruebas"
    pruebas.mkdir()
    (pruebas / "bateria.json").write_text(json.dumps(bateria or {"pruebas": []}), encoding="utf-8")
    monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
    monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
    monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
    monkeypatch.setattr(PM, "APARATOS_JSON", tmp_path / "aparatos.json")
    monkeypatch.setattr(PM, "CATALOGO_JSON", tmp_path / "catalogo.json")
    monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
    monkeypatch.setattr(PM, "MAC_LOGS", tmp_path / "maclogs")
    (tmp_path / "datos").mkdir()
    (tmp_path / "maclogs").mkdir()
    monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: adb no disponible"])
    monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
    return pruebas


def _escribir_resultado(ruta: Path, datos: dict, hace_s: float = 0.0) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(datos), encoding="utf-8")
    if hace_s:
        viejo = time.time() - hace_s
        os.utime(ruta, (viejo, viejo))


def _log_mac(tmp_path) -> Path:
    return tmp_path / "maclogs" / "enlaces.log"


class _Reloj:
    """Sustituye `PM.time`: el tiempo solo avanza al dormir (sin esperas reales)."""

    def __init__(self, al_dormir=None):
        self.t = 0.0
        self.al_dormir = al_dormir
        self.llamadas = 0

    def monotonic(self) -> float:
        return self.t

    def time(self) -> float:
        return 1_800_000_000.0 + self.t

    def sleep(self, s: float) -> None:
        self.t += max(0.0, s)
        self.llamadas += 1
        if self.al_dormir:
            self.al_dormir(self)


# ── 1) cada orden espera SU resultado (por id) y nunca uno escrito antes ────
def test_resultado_viejo_de_otra_orden_no_se_hereda(tmp_path, monkeypatch):
    """El caso B4-TB-MB-042010: el resultado de la orden anterior ya está en
    disco. La espera de ESTA orden debe ignorarlo y dar sin-dato."""
    _preparar(tmp_path, monkeypatch)
    banco = PM.BANCO_DIR
    banco.mkdir()
    _escribir_resultado(banco / "ORD-ANTERIOR.resultado.json",
                        {"v": 1, "t": int((time.time() - 60) * 1000), "ok": False, "motivo": "sin-aparato"}, hace_s=60)
    datos = PM._esperar_resultado(banco / "ORD-NUEVA.resultado.json", 0.3)
    assert datos is None


def test_resultado_escrito_antes_de_lanzar_esta_orden_no_se_acepta(tmp_path, monkeypatch):
    """Mismo id, pero escrito ANTES de lanzar: no vale (puede ser de la ronda
    anterior). Solo vale el que llega después de lanzar esta orden."""
    _preparar(tmp_path, monkeypatch)
    banco = PM.BANCO_DIR
    banco.mkdir()
    ruta = banco / "ORD-MISMO.resultado.json"
    _escribir_resultado(ruta, {"v": 1, "t": int((time.time() - 30) * 1000), "ok": False, "motivo": "sin-aparato"}, hace_s=30)
    datos = PM._esperar_resultado(ruta, 0.3)
    assert datos is None or datos.get("motivo") != "sin-aparato"


def test_resultado_propio_que_llega_tarde_si_se_acepta(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch)
    banco = PM.BANCO_DIR
    banco.mkdir()
    estado = {"n": 0}

    def actor(_reloj):
        estado["n"] += 1
        if estado["n"] >= 3 and not (banco / "ORD-TARDE.resultado.json").exists():
            _escribir_resultado(banco / "ORD-TARDE.resultado.json",
                                {"v": 1, "t": int(time.time() * 1000), "ok": True, "motivo": "aceptada"})

    monkeypatch.setattr(PM, "time", _Reloj(actor))
    datos = PM._esperar_resultado(banco / "ORD-TARDE.resultado.json", 5.0)
    assert datos is not None and datos["motivo"] == "aceptada"


def test_sin_resultado_en_el_presupuesto_es_sin_dato_no_motivo_heredado(tmp_path, monkeypatch, capsys):
    _preparar(tmp_path, monkeypatch)
    banco = PM.BANCO_DIR
    banco.mkdir()
    _escribir_resultado(banco / "otra.resultado.json",
                        {"v": 1, "t": int((time.time() - 120) * 1000), "ok": False, "motivo": "sin-aparato"}, hace_s=120)
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 0.3)
    rc = PM.main(["lanzar", "ORD-SIN-DATO", "--origen", "neu", "--destino", HUELLA, "--duracion", "10000"])
    salida = capsys.readouterr().out
    assert rc == 2
    assert "sin-aparato" not in salida
    assert "sin-dato" in salida or "la app no recogió" in salida


# ── 2) antes de lanzar, el buzón tiene que estar libre (tope claro) ─────────
def test_buzon_ocupado_no_se_pisa_y_no_se_lanza(tmp_path, monkeypatch, capsys):
    _preparar(tmp_path, monkeypatch)
    banco = PM.BANCO_DIR
    banco.mkdir()
    (banco / "orden.json").write_text(json.dumps({"id": "ORD-ANTERIOR", "tipo": "prueba-control"}), encoding="utf-8")
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 5.0)
    monkeypatch.setattr(PM, "ESPERA_BUZON_LIBRE_S", 0.3)
    rc = PM.main(["lanzar", "ORD-NUEVA", "--origen", "neu", "--destino", HUELLA, "--duracion", "10000"])
    salida = capsys.readouterr().out
    assert rc != 0
    assert json.loads((banco / "orden.json").read_text(encoding="utf-8"))["id"] == "ORD-ANTERIOR"
    assert "buzón" in salida.lower()
    assert "no se ha lanzado" in salida or "no se lanzó" in salida


def test_buzon_que_se_libera_en_la_espera_permite_lanzar(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch)
    banco = PM.BANCO_DIR
    banco.mkdir()
    (banco / "orden.json").write_text(json.dumps({"id": "ORD-ANTERIOR", "tipo": "prueba-control"}), encoding="utf-8")
    monkeypatch.setattr(PM, "ESPERA_RESULTADO_S", 5.0)
    monkeypatch.setattr(PM, "ESPERA_BUZON_LIBRE_S", 5.0)
    estado = {"n": 0}

    def actor(_reloj):
        estado["n"] += 1
        if estado["n"] == 2 and (banco / "orden.json").exists():
            if json.loads((banco / "orden.json").read_text(encoding="utf-8"))["id"] == "ORD-ANTERIOR":
                (banco / "orden.json").unlink(missing_ok=True)
        orden_path = banco / "orden.json"
        if orden_path.exists():
            oid = json.loads(orden_path.read_text(encoding="utf-8"))["id"]
            if not (banco / f"{oid}.resultado.json").exists():
                _escribir_resultado(banco / f"{oid}.resultado.json",
                                    {"v": 1, "t": int(time.time() * 1000), "ok": True, "motivo": "aceptada"})
            return

    monkeypatch.setattr(PM, "time", _Reloj(actor))
    rc = PM.main(["lanzar", "ORD-LIBRE", "--origen", "neu", "--destino", HUELLA, "--duracion", "10000"])
    assert rc == 0


# ── 3) el veredicto de control sale de `prueba-fin` del aparato que controla ─
def test_el_cierre_de_otra_orden_no_cierra_esta(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch)
    ahora = _ahora_iso()
    _log_mac(tmp_path).write_text(
        f"{ahora} web · llamada · banco prueba-fin id=OTRA-ORDEN resultado=ok motivo=ok destino=aaaaaaaa dur=15\n",
        encoding="utf-8")
    inicio = datetime.now(timezone.utc) - timedelta(seconds=5)
    assert PM._hay_cierre(inicio, "MI-ORDEN") is False
    assert PM._hay_cierre(inicio, "OTRA-ORDEN") is True


def test_la_linea_fin_del_control_reflejada_se_lee_con_su_motivo(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch)
    ahora = _ahora_iso()
    _log_mac(tmp_path).write_text(
        f"{ahora} web (Maggaboard) {_ahora_iso()} · web · llamada · banco prueba-fin id=ececut0r "
        "resultado=fallo motivo=fallo:sin-respuesta destino=9a543488 dur=15\n",
        encoding="utf-8")
    inicio = datetime.now(timezone.utc) - timedelta(seconds=5)
    leida = PM._linea_cierre(inicio, None)
    assert leida is not None and "resultado=fallo" in leida and "motivo=fallo:sin-respuesta" in leida


def test_correr_hereda_no_el_fallo_de_la_orden_anterior(tmp_path, monkeypatch, capsys):
    """Las tres `correr` seguidas: la orden anterior dejó «sin-aparato» y esta
    llega tarde con «aceptada»; la línea final de ESTE control dice
    «fallo:sin-respuesta». El conductor no debe colgar el motivo anterior."""
    prueba = {
        "id": "B4-MB-MX", "bloque": "B4", "ronda": 4, "titulo": "Control MaggaBook→Maggabox",
        "aparatos": ["mac", "maggabox"], "antena": "malla", "par": "mac→maggabox",
        "pasos": ["x"],
        "manos": {"persona": ["Acepta al controlador"], "direccion": [
            {"tipo": "prueba-control", "origen": "mac", "destino": "maggabox", "duracion": 10000, "fuente": "malla"}]},
        "criterios": {"mac": {"debe": ["prueba-control fin"], "no_debe": []},
                      "maggabox": {"debe": ["llamada"], "no_debe": []}},
    }
    _preparar(tmp_path, monkeypatch, {"pruebas": [prueba]})
    banco = PM.BANCO_DIR
    banco.mkdir()
    viejo = {"v": 1, "t": int((time.time() - 180) * 1000), "ok": False, "motivo": "sin-aparato"}
    ahora = datetime.now(timezone.utc)
    for delta in range(-2, 4):
        oid = "B4-MB-MX-" + (ahora + timedelta(seconds=delta)).strftime("%H%M%S")
        _escribir_resultado(banco / f"{oid}.resultado.json", viejo, hace_s=180)

    class _Ejecutor:
        def __call__(self, cmd, **kw):
            import subprocess
            return subprocess.CompletedProcess(cmd, 0, f"{_ahora_iso()} web x · llamada · b\n", "")

    monkeypatch.setattr(PM, "EJECUTOR_SSH", _Ejecutor())
    estado = {"visto": False, "n": 0}

    def actor(reloj):
        if (banco / "orden.json").exists() and not estado["visto"]:
            estado["n"] += 1
            if estado["n"] < 2:
                return
            oid = json.loads((banco / "orden.json").read_text(encoding="utf-8"))["id"]
            estado["visto"] = True
            _escribir_resultado(banco / f"{oid}.resultado.json",
                                {"v": 1, "t": int(time.time() * 1000), "ok": True, "motivo": "aceptada"})
            with _log_mac(tmp_path).open("a", encoding="utf-8") as f:
                f.write(f"{_ahora_iso()} web x · llamada · banco prueba-control fin id={oid} ok=true motivo=aceptada\n")
        elif estado["visto"] and reloj.llamadas > 8:
            with _log_mac(tmp_path).open("a", encoding="utf-8") as f:
                f.write(f"{_ahora_iso()} web (Maggaboard) {_ahora_iso()} · web · llamada · banco prueba-fin id=ececut0r "
                        "resultado=fallo motivo=fallo:sin-respuesta destino=9a543488 dur=15\n")

    monkeypatch.setattr(PM, "time", _Reloj(actor))
    PM.main(["correr", "B4-MB-MX", "--espera", "5", "--margen", "10", "--sin-cerrar"])
    salida = capsys.readouterr().out
    assert "fallo sin-aparato" not in salida
    assert "sin-aparato" not in salida
    assert "aceptada" in salida or "ok" in salida
    assert "prueba-fin" in salida or "sin línea" in salida or "sin-respuesta" in salida


# ── 4) tabla previa de parejas: qué falta aceptar y qué hacer ────────────────
PRUEBAS_PAREJAS = {"pruebas": [
    {"id": "B4-MB-TB", "titulo": "MaggaBook controla Maggaboard", "aparatos": ["mac", "tableta"],
     "antena": "ble", "par": "mac→tableta",
     "manos": {"persona": [], "direccion": [{"tipo": "prueba-control", "origen": "mac", "destino": "tableta"}]}},
    {"id": "B4-TB-MB", "titulo": "Maggaboard controla MaggaBook", "aparatos": ["tableta", "mac"],
     "antena": "ble", "par": "tableta→mac",
     "manos": {"persona": [], "direccion": [{"tipo": "prueba-control", "origen": "tableta", "destino": "mac"}]}},
    {"id": "B4-TB-TF", "titulo": "Maggaboard controla Maggaphone", "aparatos": ["tableta", "telefono"],
     "antena": "ble", "par": "tableta→telefono",
     "manos": {"persona": [], "direccion": [{"tipo": "prueba-control", "origen": "tableta", "destino": "telefono"}]}},
]}


def test_informe_avisa_que_falta_aceptar_sin_marcar_fallo(tmp_path, monkeypatch, capsys):
    pruebas = _preparar(tmp_path, monkeypatch, PRUEBAS_PAREJAS)
    (pruebas / "registro.jsonl").write_text("", encoding="utf-8")
    assert PM.main(["informe", "--sin-publicar"]) == 0
    salida = capsys.readouterr().out
    assert "Maggaboard" in salida and "Maggaphone" in salida
    assert "pendiente de la persona" in salida
    assert "código" in salida


def test_informe_no_marca_aceptada_sin_registro_del_aparato(tmp_path, monkeypatch, capsys):
    pruebas = _preparar(tmp_path, monkeypatch, PRUEBAS_PAREJAS)
    (pruebas / "registro.jsonl").write_text(
        json.dumps({"tipo": "fin", "id": "B4-MB-TB", "resultado": "ok"}) + "\n", encoding="utf-8")
    assert PM.main(["informe", "--sin-publicar"]) == 0
    salida = capsys.readouterr().out
    # la pareja con ok registrado no debe seguir como pendiente de la persona
    for ln in salida.splitlines():
        if "mac→tableta" in ln:
            assert "pendiente de la persona" not in ln.lower()


def test_la_tabla_de_parejas_es_de_solo_lectura(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch, PRUEBAS_PAREJAS)
    filas = PM.tabla_previa_parejas(PRUEBAS_PAREJAS["pruebas"], PM.cargar_aparatos(), {})
    assert filas
    texto = "\n".join(str(f.get("indicacion", "")) for f in filas)
    assert "pendiente de la persona" in texto
    assert "Maggaphone" in texto and "Maggaboard" in texto
    assert not (PM.BANCO_DIR / "orden.json").exists()


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
