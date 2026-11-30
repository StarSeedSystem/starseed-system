# -*- coding: utf-8 -*-
"""PRU1129B · la batería falla por sí misma: evidencias por ejecución, enlace vivo, motivos con dueño,
ventanas filtradas por la orden y tabla corta de la malla.

Registros de ejemplo copiados de las evidencias reales del 29-11 (sin IPs ni rutas de usuario).
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pruebas_malla as PM  # noqa: E402

UTC = timezone.utc
T1 = datetime(2026, 11, 30, 0, 56, 28, tzinfo=UTC)
T2 = datetime(2026, 11, 30, 1, 7, 41, tzinfo=UTC)
ID_ORDEN = "B4-MB-MX-005628"
ID_OTRA = "B4-MB-MX-004500"
NEU_TEL = "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7"

BLE_VIVO = (
    "2026-11-29T04:10:00.100Z web 2026-11-29T04:09:59.900Z · ble-enlace · b1 · "
    "neurona aaaaaaaa-0000-4000-8000-000000000001 · escrituras/s=1.2 bytes/escritura=5 ms-puente=0.1 phy=2M mtu=515"
)
MEDIO_VIVO = (
    "2026-11-29T04:10:01.000Z web 2026-11-29T04:10:00.800Z · llamada · control-medio cambio uso=ordenes "
    "de=ninguno a=directo:red-local causa=inicial ms=8 kbps=5000"
)
HOLA_VIVO = (
    "2026-11-29T04:10:02.000Z web (Maggaboard) 2026-11-29T04:10:01.000Z · web · hola · b3 · "
    "neurona aaaaaaaa-0000-4000-8000-000000000001 · saludo firmado"
)
SIN_VIDA = "2026-11-29T04:10:03.000Z web 2026-11-29T04:10:02.000Z · anuncio-caducado Maggaboard"


def _nombres() -> dict[str, str]:
    return {"mac": "MaggaBook", "maggabox": "Maggabox", "tableta": "Maggaboard", "telefono": "Maggaphone"}


def _linea_fin(orden: str, resultado: str, destino: str = NEU_TEL) -> str:
    return (
        f"2026-11-29T04:12:30.000Z web 2026-11-29T04:12:29.900Z · llamada · banco prueba-control fin "
        f"id={orden} destino={destino} dur=15 resultado={resultado}"
    )


# ───────────────────────── (1) evidencias por ejecución ─────────────────────────
def test_cada_ejecucion_tiene_su_carpeta_y_la_ultima_manda(tmp_path, monkeypatch):
    monkeypatch.setattr(PM, "EVIDENCIAS_DIR", tmp_path / "evidencias")
    logs = {"mac": {"enlaces.log": ["una línea"]}}
    d1 = PM._guardar_evidencias("B4-MB-MX", T1, logs)
    d2 = PM._guardar_evidencias("B4-MB-MX", T2, logs)
    assert d1 != d2 and d1.name.endswith("20261130-005628") and d2.name.endswith("20261130-010741")
    assert PM._dir_evidencias("B4-MB-MX") == d2  # resumen/evaluación de la última vuelta, no de la primera
    d3 = PM._guardar_evidencias("B4-MB-MX", T2, logs)  # misma hora: no se pisa
    assert d3 not in (d1, d2) and PM._dir_evidencias("B4-MB-MX") == d3


def test_recoger_usa_el_ultimo_inicio_y_no_el_de_la_primera_vuelta(tmp_path, monkeypatch, capsys):
    pruebas = tmp_path / "pruebas"
    pruebas.mkdir()
    monkeypatch.setattr(PM, "PRUEBAS_DIR", pruebas)
    monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
    monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
    monkeypatch.setattr(PM, "APARATOS_JSON", pruebas / "aparatos.json")
    monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
    monkeypatch.setattr(PM, "MAC_LOGS", tmp_path / "maclogs")
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
    (tmp_path / "datos").mkdir()
    (tmp_path / "maclogs").mkdir()
    monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
    monkeypatch.setattr(PM, "_recoger_aparatos", lambda *a, **k: (
        {"mac": {"enlaces.log": []}}, {"mac": "local"}, {}
    ))
    lineas = [
        PM.linea_registro_inicio("B4-MB-MX", "2026-11-30T00:56:28Z"),
        PM.linea_registro_inicio("B4-MB-MX", "2026-11-30T01:07:41Z"),
        PM.linea_registro_fin("B4-MB-MX", "ok"),
    ]
    (pruebas / "registro.jsonl").write_text("\n".join(lineas) + "\n", encoding="utf-8")
    assert PM.main(["recoger", "B4-MB-MX"]) == 0
    cap = capsys.readouterr().out
    assert "01:07:41" in cap  # la ventana es la de la última ejecución
    carpeta = PM._dir_evidencias("B4-MB-MX")
    assert carpeta is not None and carpeta.name == "B4-MB-MX-20261130-010741"


# ───────────────────────── (2) enlace ya abierto y vivo ─────────────────────────
def _criterio_apertura() -> dict[str, dict[str, list[str]]]:
    return {"mac": {"debe": [r"· (abierto|ligado) ·"], "no_debe": []}}


def test_el_enlace_ya_abierto_cumple_con_su_vida_en_la_ventana():
    for linea in (BLE_VIVO, MEDIO_VIVO, HOLA_VIVO):
        ev = PM.evaluar_prueba(_criterio_apertura(), {"mac": [linea]}, {"mac": "local"})
        assert ev["aparatos"]["mac"]["estado"] == "ok", linea


def test_un_anuncio_caducado_sin_vida_no_cumple_la_apertura():
    ev = PM.evaluar_prueba(_criterio_apertura(), {"mac": [SIN_VIDA]}, {"mac": "local"})
    assert ev["aparatos"]["mac"]["estado"] == "fallo"
    assert ev["aparatos"]["mac"]["faltan"] == [r"· (abierto|ligado) ·"]


# ───────────────────────── (3) motivos con dueño y qué hacer ─────────────────────────
def test_motivos_agrupados_por_aparato_y_traducidos():
    lineas = {
        "maggabox": [_linea_fin(ID_ORDEN, "espera-permiso")],
        "tableta": [_linea_fin(ID_ORDEN, "sin-aparato", destino=NEU_TEL)],
        "telefono": [_linea_fin(ID_ORDEN, "fallo:sin-cuenta")],
        "mac": [_linea_fin(ID_ORDEN, "fallo:pausa-local", destino="aaaaaaaa-0000-4000-8000-000000000001")],
    }
    mapa = {"e0b9faf2-b6d8-44c2-9d6c-a99f000178f7": "telefono", "aaaaaaaa-0000-4000-8000-000000000001": "mac"}
    res = PM.resumir_motivos(lineas, _nombres(), mapa)
    assert res["maggabox"][0]["texto"] == "enciende «Control entre mis neuronas» en Maggabox"
    assert res["tableta"][0]["texto"] == "Maggaboard no tiene vinculada a Maggaphone"
    assert res["telefono"][0]["texto"] == "Maggaphone no tiene la sesión iniciada"
    assert res["mac"][0]["texto"] == "MaggaBook tiene el control en pausa"


def test_un_ok_no_inventa_motivos():
    assert PM.resumir_motivos({"mac": [_linea_fin(ID_ORDEN, "ok")]}, _nombres(), {}) == {}


# ───────────────────────── (4) ventanas filtradas por la orden ─────────────────────────
def test_filtra_cierres_de_otras_pruebas_y_conserva_lo_vivo():
    lineas = [
        _linea_fin(ID_ORDEN, "ok"),
        _linea_fin(ID_OTRA, "fallo:sin-aparato"),
        BLE_VIVO,
    ]
    filtradas = PM.filtrar_por_orden(lineas, [ID_ORDEN])
    assert len(filtradas) == 2 and BLE_VIVO in filtradas
    assert not any(ID_OTRA in x for x in filtradas)


def test_evaluar_directorio_no_se_deja_cerrar_por_la_orden_de_otra_prueba(tmp_path, monkeypatch):
    d = tmp_path / "ev"
    d.mkdir()
    prueba = {"id": "B4-MB-MX", "criterios": {"mac": {"debe": [r"prueba-control fin id=\S+ .*resultado=ok"], "no_debe": []}}}
    (d / "mac_enlaces.log").write_text(_linea_fin(ID_OTRA, "ok") + "\n", encoding="utf-8")
    (d / "resumen.json").write_text(
        json.dumps({"aparatos": {"mac": {"lineas": 1, "fuente": "local"}}, "ordenes": [ID_ORDEN]}), encoding="utf-8"
    )
    monkeypatch.setattr(PM, "cargar_aparatos", lambda: {a: {"nombre": n} for a, n in _nombres().items()})
    ev = PM.evaluar_directorio(prueba, d)
    assert ev["aparatos"]["mac"]["estado"] == "sin-dato"  # solo había líneas de OTRA orden: no se probó
    (d / "mac_enlaces.log").write_text(_linea_fin(ID_OTRA, "ok") + "\n" + BLE_VIVO + "\n", encoding="utf-8")
    ev = PM.evaluar_directorio(prueba, d)
    assert ev["aparatos"]["mac"]["estado"] == "fallo"  # hay vida, pero falta el cierre de SU orden


# ───────────────────────── (5) tabla corta aparato × aparato × medio ─────────────────────────
def test_tabla_corta_dice_ok_o_lo_que_falta_por_par_y_medio():
    filas = [
        {"id": "B1-MBMX-WIFI", "par": "mac↔maggabox", "antena": "wifi", "resultado": "ok", "nota": None},
        {"id": "B1-MBTF-BLE", "par": "mac↔telefono", "antena": "ble", "resultado": "parcial", "nota": "sin líneas de Maggaphone"},
    ]
    md = PM.formatear_tabla_malla(filas)
    assert "| Aparato A | Aparato B | Medio | Resultado | Qué falta |" in md
    assert "| mac | maggabox | wifi | ✅ ok | — |" in md
    assert "| mac | telefono | ble | ⚠️ parcial | sin líneas de Maggaphone |" in md
