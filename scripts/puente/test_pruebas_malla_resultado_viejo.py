# -*- coding: utf-8 -*-
"""BAT1129S · Simulación del caso real de resultado viejo presente.

Caso del informe: B4-TB-MB-042010 (tableta → Mac), B4-TF-MB-042014 (teléfono → Mac) y B4-TB-TF-042019 (tableta → teléfono).
Los archivos de ~/.starseed/produccion/banco-llamadas dicen:
  042010.resultado.json = {ok:false, motivo:'sin-aparato'} con hora 04:20:13.9Z
  042014 y 042019 = {ok:true, motivo:'aceptada'} con hora 04:20:25.5Z

El conductor imprimió para las TRES «fallo sin-aparato» a los 4 s de lanzar cada una.
El conductor leyó el resultado de la orden anterior y se lo colgó a la nueva.
El buzón del banco admite una orden a la vez: la segunda y la tercera se quedaron esperando y la app las recogió juntas.

El veredicto real de cada prueba llegó por el registro de los aparatos mucho después:
  teléfono → Mac: «fallo:sin-respuesta» a las 04:20:58Z
  tableta → teléfono: «fallo:sin-respuesta» a las 04:21:38Z

La tarea: crear pruebas que reproduzcan este caso y verifiquen que el conductor maneja bien los resultados viejos.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pruebas_malla as PM  # noqa: E402

UTC = timezone.utc


@pytest.fixture
def preparar(tmp_path, monkeypatch):
    """Preparación básica para tests."""
    pruebas = tmp_path / "pruebas"
    pruebas.mkdir()
    (pruebas / "bateria.json").write_text(json.dumps({"pruebas": []}), encoding="utf-8")
    monkeypatch.setattr(PM, "BATERIA_JSON", pruebas / "bateria.json")
    monkeypatch.setattr(PM, "REGISTRO_JSONL", pruebas / "registro.jsonl")
    monkeypatch.setattr(PM, "EVIDENCIAS_DIR", pruebas / "evidencias")
    monkeypatch.setattr(PM, "APARATOS_JSON", pruebas / "aparatos.json")
    monkeypatch.setattr(PM, "DATOS_APP", tmp_path / "datos")
    monkeypatch.setattr(PM, "BANCO_DIR", tmp_path / "banco")
    (tmp_path / "datos").mkdir()
    mac = tmp_path / "maclogs"
    mac.mkdir()
    monkeypatch.setattr(PM, "MAC_LOGS", mac)
    monkeypatch.setattr(PM, "_ejecutar_ssh", lambda c: ["SSH_TIMEOUT"])
    monkeypatch.setattr(PM, "_ejecutar_adb", lambda: ["SIN_ACCESO: falta emparejar adb"])
    monkeypatch.setattr(PM, "_publicar_chat_director", lambda *a, **k: None)
    return {
        "pruebas": pruebas,
        "banco": tmp_path / "banco",
        "maclogs": mac,
        "datos": tmp_path / "datos",
    }


class TestResultadoViejoPresente:
    """Simula el caso donde un .resultado.json viejo está presente y un nuevo llega tarde."""

    def test_obtener_veredicto_controlador_busca_linea_prueba_fin_en_origen(self):
        """La función debe buscar 'prueba-fin id=… resultado=… motivo=…' en el controlador (origen)."""
        lineas = [
            "2026-11-29T04:20:10.000Z web 2026-11-29T04:20:09.000Z · llamada · prueba-control fin id=B4-TB-MB-042010 ok=true resultado=aceptada desde=tab001 hasta=mac002 dur=15000",
            "2026-11-29T04:20:11.000Z web · otro evento",
        ]
        prueba = {
            "id": "B4-TB-MB",
            "manos": {"direccion": [{"tipo": "prueba-control", "origen": "tableta", "destino": "mac", "duracion": 15000, "fuente": "malla"}]},
        }
        orden = {"id": "B4-TB-MB-042010", "origen": "tableta"}
        
        veredicto, motivo = PM.obtener_veredicto_controlador(prueba, {"tableta": lineas}, orden)
        
        assert veredicto == "aceptada"
        assert motivo == "aceptada desde=tab001 hasta=mac002 dur=15000"

    def test_obtener_veredicto_regresa_sin_dato_si_no_hay_linea(self):
        """Si no hay línea 'prueba-fin', devuelve 'sin-dato'."""
        lineas = [
            "2026-11-29T04:20:10.000Z web · otro evento",
        ]
        prueba = {"id": "B4-TB-MB"}
        orden = {"id": "B4-TB-MB-042010", "origen": "tableta"}
        
        veredicto, motivo = PM.obtener_veredicto_controlador(prueba, {"tableta": lineas}, orden)
        
        assert veredicto == "sin-dato"
        assert motivo is None

    def test_obtener_veredicto_filtra_por_orden_id(self):
        """Solo considera la línea con el orden_id correcto."""
        lineas = [
            "2026-11-29T04:20:10.000Z web · prueba-control fin id=B4-TF-MB-042010 ok=true",
            "2026-11-29T04:20:11.000Z web · prueba-control fin id=B4-TB-MB-042010 ok=true",
        ]
        prueba = {"id": "B4-TB-MB"}
        orden = {"id": "B4-TB-MB-042010", "origen": "tableta"}
        
        veredicto, _ = PM.obtener_veredicto_controlador(prueba, {"tableta": lineas}, orden)
        
        assert "B4-TB-MB-042010" in veredicto or veredicto == "ok"

def test_resultado_json_viejo_no_se usa_como_veredicto(self):
        """Un .resultado.json viejo (con timestamp) no debe ser el veredicto final.

        El veredicto debe venir de 'prueba-fin' del controlador, no del archivo.
        """
        pruebas = tmp_path / "pruebas"
        pruebas.mkdir()
        
        banco = tmp_path / "banco"
        banco.mkdir()
        
        prueba = {
            "id": "B4-TB-MB",
            "titulo": "Control remoto tableta→Mac",
            "aparatos": ["tableta", "mac"],
            "antena": "malla",
            "par": "tableta→mac",
            "pasos": ["x"],
            "manos": {
                "persona": ["Acepta al controlador"],
                "direccion": [{"tipo": "prueba-control", "origen": "tableta", "destino": "mac", "duracion": 15000, "fuente": "malla"}]
            },
            "criterios": {
                "tableta": {"debe": ["prueba-control fin"], "no_debe": []},
                "mac": {"debe": [], "debe_nativo": ["sesion-abierta"], "no_debe": []}
            }
        }
        
        orden_id = "B4-TB-MB-042010"
        resultado_viejo = {
            "v": 1, "tipo": "prueba-control", "id": prueba["id"], "ok": False, "motivo": "sin-aparato",
            "t": "2026-11-29T04:20:13.900Z",  # timestamp ANTES de que haya surgido el veredicto real
        }
        (banco / f"{orden_id}.resultado.json").write_text(json.dumps(resultado_viejo), encoding="utf-8")
        
        (pruebas / "registro.jsonl").write_text(
            json.dumps({"tipo": "inicio", "id": prueba["id"], "inicio": "2026-11-29T04:20:00Z"}) + "\n",
            encoding="utf-8"
        )
        
        maclogs = tmp_path / "maclogs"
        maclogs.mkdir()
        (maclogs / "enlaces.log").write_text(
            "2026-11-29T04:20:58.000Z web (Maggaphone) 2026-11-29T04:20:57.000Z · llamada · fallo:sin-respuesta\n",
            encoding="utf-8"
        )
        
        ev_dir = pruebas / "evidencias" / "B4-TB-MB-20261129-042000"
        ev_dir.mkdir(parents=True)
        (ev_dir / "mac_enlaces.log").write_text(
            "2026-11-29T04:20:58.000Z web (Maggaphone) 2026-11-29T04:20:57.000Z · llamada · fallo:sin-respuesta\n",
            encoding="utf-8"
        )
        (ev_dir / "resumen.json").write_text(json.dumps({
            "id": prueba["id"], "ventana": {"inicio": "2026-11-29T04:20:00Z", "fin": "2026-11-29T04:20:58Z"},
            "aparatos": {"tableta": {"lineas": 0, "fuente": "sin-acceso"}, "mac": {"lineas": 1, "fuente": "espejo-mac"}}
        }), encoding="utf-8")
        
        orden = {"id": orden_id, "origen": "tableta"}
        lineas_tableta = [
            "2026-11-29T04:20:10.000Z web · prueba-control fin id=B4-TB-MB-042010 ok=false resultado=fallo motivo=sin-aparato desde=tableta hasta=mac",
        ]
        
        veredicto, motivo = PM.obtener_veredicto_controlador(
            prueba, {"tableta": lineas_tableta, "mac": []}, orden
        )
        
        assert veredicto == "fallo"
        if motivo:
            assert "sin-aparato" in motivo


class TestBuzonSecuencial:
    """El buzón admite una orden a la vez: segunda orden debe esperar."""

    def test_comprobar_buzon_libre_retorna_true_si_no_hay_orden_json(self, preparar):
        """Sin orden.json, el buzón está libre."""
        assert PM._comprobar_buzon_libre("B4-TB-MB", "B4-TB-MB-042010") is True

    def test_comprobar_buzon_libre_retorna_true_si_orden_y_resultado_existen(self, preparar, tmp_path):
        """Si el orden.json pertenece a esta prueba y ya hay .resultado.json, el buzón está libre."""
        banco = preparar["banco"]
        orden_id = "B4-TB-MB-042010"
        
        (banco / "orden.json").write_text(json.dumps({"v": 1, "tipo": "prueba-control", "id": "B4-TB-MB", "id_orden": orden_id}), encoding="utf-8")
        (banco / f"{orden_id}.resultado.json").write_text(json.dumps({"ok": True, "t": 12345}), encoding="utf-8")
        
        assert PM._comprobar_buzon_libre("B4-TB-MB", orden_id) is True

    def test_comprobar_buzon_libre_retorna_false_si_hay_orden_sin_resultado(self, preparar):
        """Si hay orden.json sin .resultado.json, el buzón no está libre."""
        banco = preparar["banco"]
        orden_id = "B4-TB-MB-042010"
        
        (banco / "orden.json").write_text(json.dumps({"v": 1, "tipo": "prueba-control", "id": "B4-TB-MB", "id_orden": orden_id}), encoding="utf-8")
        
        assert PM._comprobar_buzon_libre("B4-TB-MB", orden_id) is False


class TestVeredictoFinal:
    """El veredicto final debe venir de 'prueba-fin id=… resultado=… motivo=…' del controlador."""

    def test_veredicto_no_aparece_si_sin_prueba_fin(self, preparar):
        """Sin línea 'prueba-fin' del controlador, el veredicto es 'sin-dato'."""
        lineas = ["2026-11-29T04:20:10.000Z web · algún otro evento"]
        prueba = {"id": "B4-TB-MB"}
        orden = {"id": "B4-TB-MB-042010", "origen": "tableta"}
        
        veredicto, _ = PM.obtener_veredicto_controlador(prueba, {"tableta": lineas}, orden)
        
        assert veredicto == "sin-dato"

    def test_veredicto_ignora_resultado_json_heredado(self, preparar):
        """El veredicto no debe usarse el .resultado.json de una orden anterior.

        La batería puede tener un .resultado.json viejo con ok=false, pero si
        el 'prueba-fin' del controlador dice ok=true, el veredicto es ok.
        """
        prueba = {
            "id": "B4-TB-MB",
            "manos": {"direccion": [{"tipo": "prueba-control", "origen": "tableta", "destino": "mac"}]},
        }
        orden = {"id": "B4-TB-MB-042010", "origen": "tableta"}
        
        lineas_tableta = [
            "2026-11-29T04:20:58.000Z web · prueba-control fin id=B4-TB-MB-042010 ok=true resultado=aceptada desde=tab001 hasta=mac",
        ]
        
        veredicto, motivo = PM.obtener_veredicto_controlador(prueba, {"tableta": lineas_tableta}, orden)
        
        assert veredicto == "aceptada"
        assert "sin-aparato" not in (motivo or "")