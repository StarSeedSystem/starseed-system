# -*- coding: utf-8 -*-
"""BAT1129S · el conductor no hereda el resultado de la orden anterior, espera el buzón libre, espera el
veredicto final del aparato que controla y avisa de las parejas que aún no se aceptan."""
from __future__ import annotations

import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pruebas_malla as PM  # noqa: E402
from test_pruebas_malla_pru1128b import (  # noqa: E402
    ID_MAC,
    PRUEBA_B4,
    _ahora_iso,
    _EjecutorVivo,
    _orden_escrita,
    _preparar,
)

PRUEBA_MAC_TABLETA = {
    "id": "B4-MB-TB", "bloque": "B4", "ronda": 4, "titulo": "Control MaggaBook→Maggaboard",
    "aparatos": ["mac", "tableta"], "antena": "malla", "par": "mac→tableta",
    "pasos": ["x"], "manos": {"persona": ["Acepta al controlador"], "direccion": [
        {"tipo": "prueba-control", "origen": "mac", "destino": "tableta", "duracion": 15000, "fuente": "malla"}]},
    "criterios": {"mac": {"debe": ["prueba-control fin"], "no_debe": []},
                  "tableta": {"debe": ["control-aviso"], "no_debe": []}},
}


class _Reloj:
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


def _log_mac(tmp_path: Path) -> Path:
    return tmp_path / "maclogs" / "enlaces.log"


def test_no_acepta_un_resultado_escrito_antes_de_lanzar_la_orden(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch)
    PM.BANCO_DIR.mkdir(parents=True, exist_ok=True)
    ruta = PM.BANCO_DIR / "B4-MB-MX-000001.resultado.json"
    ruta.write_text(json.dumps({"id": "B4-MB-MX-000001", "ok": False, "motivo": "sin-aparato"}), encoding="utf-8")
    viejo = time.time() - 120
    os.utime(ruta, (viejo, viejo))
    assert PM._esperar_resultado(ruta, 0.05, orden_id="B4-MB-MX-000001", no_antes_de=time.time()) is None
    os.utime(ruta, None)
    assert PM._esperar_resultado(ruta, 0.05, orden_id="B4-MB-MX-000001", no_antes_de=time.time() - 5) is not None


def test_correr_con_un_resultado_viejo_presente_no_hereda_el_motivo(tmp_path, monkeypatch, capsys):
    pruebas = _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    monkeypatch.setattr(PM, "_id_orden", lambda *_a, **_k: "B4-MB-MX-000001")
    PM.BANCO_DIR.mkdir(parents=True, exist_ok=True)
    viejo = PM.BANCO_DIR / "B4-MB-MX-000001.resultado.json"
    viejo.write_text(json.dumps({"id": "B4-MB-MX-000001", "ok": False, "motivo": "sin-aparato"}), encoding="utf-8")
    os.utime(viejo, (time.time() - 120, time.time() - 120))
    assert PM.main(["correr", "B4-MB-MX", "--espera", "0", "--margen", "0"]) == 2
    salida = capsys.readouterr().out
    assert "sin-aparato" not in salida
    assert "sin-dato: la app no recogió la orden" in salida
    fin = [json.loads(x) for x in (pruebas / "registro.jsonl").read_text(encoding="utf-8").splitlines() if '"fin"' in x]
    assert fin and fin[0]["resultado"] == "sin-dato"


def test_un_resultado_que_llega_tarde_no_se_cuela(tmp_path, monkeypatch, capsys):
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    monkeypatch.setattr(PM, "EJECUTOR_SSH", _EjecutorVivo())
    visto: list[str] = []
    reloj = _Reloj(lambda r: _escribir_tarde(r, visto))
    monkeypatch.setattr(PM, "time", reloj)
    assert PM.main(["correr", "B4-MB-MX", "--espera", "1", "--margen", "0"]) == 2
    salida = capsys.readouterr().out
    assert "sin-dato: la app no recogió la orden" in salida


def _escribir_tarde(reloj: _Reloj, visto: list[str]) -> None:
    if reloj.llamadas == 20 and (PM.BANCO_DIR / "orden.json").exists():
        oid = _orden_escrita()["id"]
        visto.append(oid)
        (PM.BANCO_DIR / f"{oid}.resultado.json").write_text(
            json.dumps({"id": oid, "ok": True, "motivo": "aceptada"}), encoding="utf-8")


def test_no_lanza_si_el_buzon_no_se_libera_y_lo_dice_en_palabras_llanas(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    PM.BANCO_DIR.mkdir(parents=True, exist_ok=True)
    (PM.BANCO_DIR / "orden.json").write_text(json.dumps({"id": "orden-anterior"}), encoding="utf-8")
    lanzadas = PM._lanzar_automaticos(PRUEBA_B4, PM.cargar_aparatos(), esperar_buzon=True, tope_buzon_s=0)
    assert lanzadas[0]["estado"] == "omitida"
    assert "buzón sigue ocupado" in lanzadas[0]["motivo"] and "no se lanza" in lanzadas[0]["motivo"]
    assert json.loads((PM.BANCO_DIR / "orden.json").read_text(encoding="utf-8"))["id"] == "orden-anterior"


def test_lanza_en_cuanto_la_app_recoge_la_orden_anterior(tmp_path, monkeypatch):
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    PM.BANCO_DIR.mkdir(parents=True, exist_ok=True)
    (PM.BANCO_DIR / "orden.json").write_text(json.dumps({"id": "orden-anterior"}), encoding="utf-8")
    reloj = _Reloj(lambda _r: (PM.BANCO_DIR / "orden.json").unlink(missing_ok=True))
    monkeypatch.setattr(PM, "time", reloj)
    lanzadas = PM._lanzar_automaticos(PRUEBA_B4, PM.cargar_aparatos(), esperar_buzon=True, tope_buzon_s=5)
    assert lanzadas[0]["estado"] == "lanzada" and _orden_escrita()["id"] == lanzadas[0]["orden_id"]


def _actor_acepta(tmp_path: Path, visto: list[str], final: str | None) -> object:
    def actor(reloj: _Reloj) -> None:
        log = _log_mac(tmp_path)
        if (PM.BANCO_DIR / "orden.json").exists() and not visto:
            oid = _orden_escrita()["id"]
            visto.append(oid)
            (PM.BANCO_DIR / f"{oid}.resultado.json").write_text(
                json.dumps({"id": oid, "ok": True, "motivo": "aceptada"}), encoding="utf-8")
            with log.open("a", encoding="utf-8") as f:
                f.write(f"{_ahora_iso()} web x · llamada · prueba-control fin id={oid} ok=true motivo=aceptada\n")
        elif final and visto and reloj.llamadas == 4:
            with log.open("a", encoding="utf-8") as f:
                f.write(f"{_ahora_iso()} web (Maggaboard) {_ahora_iso()} · web · llamada · banco prueba-fin "
                        f"id={visto[0]} resultado={final} motivo=sin-respuesta\n")
    return actor


def test_aceptada_no_es_aprobada_sin_la_linea_prueba_fin(tmp_path, monkeypatch, capsys):
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    monkeypatch.setattr(PM, "EJECUTOR_SSH", _EjecutorVivo())
    visto: list[str] = []
    monkeypatch.setattr(PM, "time", _Reloj(_actor_acepta(tmp_path, visto, None)))
    assert PM.main(["correr", "B4-MB-MX", "--espera", "5", "--margen", "1"]) == 2
    salida = capsys.readouterr().out
    assert "no llegó el veredicto final del aparato que controla" in salida
    assert "Resultado global: sin dato" in salida


def test_el_veredicto_final_del_aparato_que_controla_manda(tmp_path, monkeypatch, capsys):
    pruebas = _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_B4]})
    monkeypatch.setattr(PM, "EJECUTOR_SSH", _EjecutorVivo())
    visto: list[str] = []
    monkeypatch.setattr(PM, "time", _Reloj(_actor_acepta(tmp_path, visto, "fallo")))
    assert PM.main(["correr", "B4-MB-MX", "--espera", "5", "--margen", "1"]) == 1
    salida = capsys.readouterr().out
    assert "veredicto del aparato que controla: fallo" in salida
    assert "Resultado global: fallo" in salida
    fin = [json.loads(x) for x in (pruebas / "registro.jsonl").read_text(encoding="utf-8").splitlines() if '"fin"' in x]
    assert fin and fin[0]["resultado"] == "fallo"


def _informe(tmp_path: Path, monkeypatch, capsys) -> str:
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_MAC_TABLETA]})
    capsys.readouterr()
    assert PM.main(["informe", "--sin-publicar"]) == 0
    return capsys.readouterr().out


def test_el_informe_avisa_de_las_parejas_que_aun_no_se_aceptan(tmp_path, monkeypatch, capsys):
    salida = _informe(tmp_path, monkeypatch, capsys)
    assert "pendiente de la persona: acepta MaggaBook en Maggaboard con su código" in salida


def test_el_informe_marca_pendiente_en_vez_de_fallo_si_la_pareja_no_se_acepta(tmp_path, monkeypatch, capsys):
    pruebas = _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_MAC_TABLETA]})
    (pruebas / "registro.jsonl").write_text(
        json.dumps({"tipo": "fin", "id": "B4-MB-TB", "resultado": "fallo", "nota": "sin respuesta"}) + "\n",
        encoding="utf-8")
    capsys.readouterr()
    assert PM.main(["informe", "--sin-publicar"]) == 0
    salida = capsys.readouterr().out
    fila = next(ln for ln in salida.splitlines() if ln.startswith("| B4-MB-TB |"))
    assert "pendiente" in fila and "fallo" not in fila


def test_el_informe_dice_cuando_la_pareja_ya_se_acepto(tmp_path, monkeypatch, capsys):
    _preparar(tmp_path, monkeypatch, {"pruebas": [PRUEBA_MAC_TABLETA]})
    (tmp_path / "datos" / "espejo-tableta.log").write_text(
        f"{_ahora_iso()} web (Maggaboard) {_ahora_iso()} · web · llamada · control-aviso "
        f"de={ID_MAC} tipo=abrir-sesion estado=abierta nivel=controlar alcance=total\n",
        encoding="utf-8")
    capsys.readouterr()
    assert PM.main(["informe", "--sin-publicar"]) == 0
    salida = capsys.readouterr().out
    assert "sí, Maggaboard ya aceptó a MaggaBook." in salida
