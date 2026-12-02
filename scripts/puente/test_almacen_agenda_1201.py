#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de ALM1201G · director de almacenamiento, traslados verificados y lista blanca.

Todo ocurre en carpetas temporales: no se toca la Mac real, ni GitHub, ni Telegram,
ni Drive, ni credenciales.
"""
from __future__ import annotations

import hashlib
import os
import sys
import tempfile
from pathlib import Path

import pytest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import agenda_directores as AD
import almacen_maggabox as AM
import autocuracion_mando as AC
import revisor_almacenamiento as RA

AHORA = 1_800_000_000.0


def _sha_bytes(datos: bytes) -> str:
    return hashlib.sha256(datos).hexdigest()


def _sha(ruta: str) -> str:
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for trozo in iter(lambda: f.read(65536), b""):
            h.update(trozo)
    return h.hexdigest()


# ── agenda de directores: el director de almacenamiento existe y responde a hechos ──

def test_agenda_tiene_director_de_almacenamiento():
    cfg = AD.TIPOS_DIRECTOR["almacenamiento"]
    assert cfg["ritmo_s"] > 0
    assert "disco_bajo" in cfg["disparadores"]
    assert "crecimiento_rapido" in cfg["disparadores"]
    assert "cargo_target_detectado" in cfg["disparadores"]


def test_director_dispara_por_disco_bajo():
    estado = {"ahora": AHORA, "disco_libre_gb": 4.4, "crecimiento_gb_dia": 0.2}
    r = AD.DirectorSchedule().schedule("almacenamiento", estado)
    assert r["disparar"] is True
    assert "disco" in r["motivo"].lower()


def test_director_dispara_por_crecimiento_rapido():
    estado = {"ahora": AHORA, "disco_libre_gb": 50.0, "crecimiento_gb_dia": 3.5}
    r = AD.DirectorSchedule().schedule("almacenamiento", estado)
    assert r["disparar"] is True
    assert "crecimiento" in r["motivo"].lower() or "crece" in r["motivo"].lower()


def test_director_no_dispara_si_todo_esta_bien():
    estado = {"ahora": AHORA, "disco_libre_gb": 80.0, "crecimiento_gb_dia": 0.1}
    r = AD.DirectorSchedule().schedule("almacenamiento", estado)
    assert r["disparar"] is False


def test_director_dispara_si_aparece_cargo_target():
    estado = {"ahora": AHORA, "disco_libre_gb": 80.0, "crecimiento_gb_dia": 0.1,
              "cargo_target": ["/Users/alex/.starseed/cargo-target"]}
    r = AD.DirectorSchedule().schedule("almacenamiento", estado)
    assert r["disparar"] is True
    assert "cargo" in r["motivo"].lower()


# ── el director mide qué crece y lo anota en el historial ──

def test_el_director_mide_crecimiento_en_24_horas():
    historial = [{"t": AHORA - 3600, "usado_gb": 90.0, "libre_gb": 10.0}]
    r = RA.director_almacenamiento(AHORA, libre_gb=7.0, usado_gb=93.0, historial=historial)
    assert r["crecimiento_gb"] == 3.0
    assert r["actuar"] is True
    assert r["mediciones"][-1]["usado_gb"] == 93.0


def test_el_historial_conserva_solo_la_ventana_de_un_dia():
    viejo = {"t": AHORA - 5 * 86400, "usado_gb": 10.0, "libre_gb": 90.0}
    r = RA.director_almacenamiento(AHORA, libre_gb=80.0, usado_gb=20.0, historial=[viejo])
    assert all(m["t"] >= AHORA - 86400 for m in r["mediciones"])


def test_sin_dos_mediciones_no_hay_crecimiento():
    assert RA.crecimiento_dia([], AHORA) == 0.0


# ── clasificación de la política ──

def test_clasifica_cache_dato_en_uso_e_informar():
    assert RA.clasificar("/Users/alex/Library/Caches/go-build") == "cache_regenerable"
    assert RA.clasificar("/Users/alex/.starseed/cargo-target/debug") == "cache_regenerable"
    assert RA.clasificar("/Users/alex/.hermes/state.db.pre-update-emergency-1.bak") == "dato_pesado"
    assert RA.clasificar("/Users/alex/Documents/IA 1.58 bit/modelo.gguf") == "en_uso"
    assert RA.clasificar("/Users/alex/Library/Application Support/Claude/Cache/x") == "solo_informar"
    assert RA.clasificar("/Users/alex/Library/Application Support/Google/Chrome/x") == "solo_informar"


# ── guardia de compilaciones Rust ──

def test_guardia_frena_y_avisa_si_hay_cargo_target():
    r = RA.guardia_cargo(["/Users/alex/.starseed/cargo-target"])
    assert r["frenar"] is True
    assert r["rutas"] == ["/Users/alex/.starseed/cargo-target"]
    assert "CI" in r["aviso"] or "nube" in r["aviso"].lower()


def test_guardia_no_hace_nada_sin_cargo_target():
    r = RA.guardia_cargo([])
    assert r["frenar"] is False


# ── rotación de respaldos de Hermes y compactación de state.db ──

def test_rotacion_deja_el_mas_reciente_y_saca_los_viejos():
    respaldos = [("/h/state.db.pre-update-emergency-a.bak", 100.0),
                 ("/h/state.db.pre-update-emergency-b.bak", 300.0),
                 ("/h/state.db.pre-update-emergency-c.bak", 200.0)]
    assert RA.plan_rotacion_respaldos(respaldos) == ["/h/state.db.pre-update-emergency-a.bak",
                                                      "/h/state.db.pre-update-emergency-c.bak"]


def test_rotacion_con_un_solo_respaldo_no_lo_toca():
    assert RA.plan_rotacion_respaldos([("/h/x.bak", 100.0)]) == []


def test_propone_compactar_state_db_grande_sin_perder_historia():
    r = RA.propuesta_compactar_state_db(2.3)
    assert r["compactar"] is True
    assert "VACUUM" in r["metodo"] or "vacuum" in r["metodo"].lower()
    assert r["margen_gb"] >= 0


def test_state_db_pequena_no_se_compacta():
    assert RA.propuesta_compactar_state_db(0.2)["compactar"] is False


# ── traslado a la Maggabox: copia con huella comprobada antes de borrar ──

def _copiar(origen: str, destino: str) -> bool:
    import shutil
    shutil.copy2(origen, destino)
    return True


def test_traslado_verificado_mueve_solo_si_la_huella_coincide():
    with tempfile.TemporaryDirectory() as tmp:
        origen = os.path.join(tmp, "state.db.pre-update-emergency-a.bak")
        destino = os.path.join(tmp, "maggabox", "state.db.pre-update-emergency-a.bak")
        os.makedirs(os.path.dirname(destino))
        Path(origen).write_bytes(b"historia de hermes")
        r = AM.trasladar_verificado(origen, destino, copiar_fn=_copiar,
                                    huella_fn=_sha, borrar_fn=os.remove)
        assert r["verificado"] is True
        assert r["estado"] == "movido"
        assert not os.path.exists(origen)
        assert _sha(destino) == _sha_bytes(b"historia de hermes")


def test_traslado_rechaza_huella_distinta_y_no_borra_el_origen():
    with tempfile.TemporaryDirectory() as tmp:
        origen = os.path.join(tmp, "copia.bak")
        destino = os.path.join(tmp, "destino.bak")
        Path(origen).write_bytes(b"contenido")
        llamadas = {"n": 0}

        def huella_distinta(ruta):
            llamadas["n"] += 1
            return _sha(ruta) if llamadas["n"] == 1 else "otra-huella"

        r = AM.trasladar_verificado(origen, destino, copiar_fn=_copiar,
                                    huella_fn=huella_distinta, borrar_fn=os.remove)
        assert r["verificado"] is False
        assert r["estado"] == "error_huella"
        assert os.path.exists(origen)


def test_traslado_no_borra_si_la_copia_falla():
    with tempfile.TemporaryDirectory() as tmp:
        origen = os.path.join(tmp, "copia.bak")
        Path(origen).write_bytes(b"contenido")
        borrados = []
        r = AM.trasladar_verificado(origen, os.path.join(tmp, "destino.bak"),
                                    copiar_fn=lambda _o, _d: False, huella_fn=_sha,
                                    borrar_fn=borrados.append)
        assert r["verificado"] is False
        assert borrados == []
        assert os.path.exists(origen)


# ── medidor: Mac, Maggabox y Drive con lo que movió cada director y cuándo ──

def test_medidor_muestra_los_tres_destinos_y_los_movimientos():
    movimientos = [
        {"en": AHORA - 100, "director": "almacenamiento", "accion": "trasladar:maggabox", "gb": 2.3},
        {"en": AHORA - 50, "director": "restauradores", "accion": "borrar", "gb": 1.0},
    ]
    r = AM.medidor_almacenamiento(mac_gb=4.4, maggabox_gb=385.0, drive_gb=1900.0,
                                  movimientos=movimientos)
    assert set(r["destinos"]) == {"mac", "maggabox", "drive"}
    assert r["destinos"]["mac"]["libre_gb"] == 4.4
    assert len(r["movimientos"]) == 2
    assert r["movimientos"][-1]["director"] == "restauradores"


def test_resumen_movimientos_limita_y_ordena():
    movimientos = [{"en": i, "director": "d", "gb": 1, "accion": "borrar"} for i in range(50)]
    r = AM.resumen_movimientos(movimientos, limite=5)
    assert len(r) == 5
    assert r[-1]["en"] == 49


# ── la autocuración jamás borra fuera de su lista blanca ──

def test_lista_blanca_acepta_solo_rutas_conocidas():
    home = "/Users/alex"
    assert AC.ruta_en_lista_blanca("/private/tmp/npm-cache-123/_cacache", home)
    assert AC.ruta_en_lista_blanca("/Users/alex/.gradle/caches/modules", home)
    assert AC.ruta_en_lista_blanca("/private/var/folders/ab/cd/X/com.google.Chrome.code_sign_clone/x", home)
    assert not AC.ruta_en_lista_blanca("/Users/alex/Documents/proyecto", home)
    assert not AC.ruta_en_lista_blanca("/etc/passwd", home)
    assert not AC.ruta_en_lista_blanca("/Users/alex/.ssh/id_rsa", home)


def test_solo_en_lista_blanca_filtra_las_acciones_peligrosas():
    home = "/Users/alex"
    acciones = [
        {"accion": "borrar", "ruta": "/private/tmp/npm-cache-1/_cacache"},
        {"accion": "borrar", "ruta": "/Users/alex/Documents/tesoro"},
        {"accion": "recortar", "ruta": "/Users/alex/.hermes/logs/hoy.log"},
    ]
    seguras = AC.solo_en_lista_blanca(acciones, home)
    assert [a["ruta"] for a in seguras] == ["/private/tmp/npm-cache-1/_cacache",
                                           "/Users/alex/.hermes/logs/hoy.log"]


def test_rotar_respaldos_hermes_manda_los_viejos_y_conserva_el_reciente():
    with tempfile.TemporaryDirectory() as tmp:
        hermes = os.path.join(tmp, ".hermes")
        os.makedirs(hermes)
        viejo = os.path.join(hermes, "state.db.pre-update-emergency-viejo.bak")
        nuevo = os.path.join(hermes, "state.db.pre-update-emergency-nuevo.bak")
        Path(viejo).write_bytes(b"viejo")
        Path(nuevo).write_bytes(b"nuevo")
        os.utime(viejo, (100.0, 100.0))
        os.utime(nuevo, (300.0, 300.0))
        enviados = []

        def trasladar(ruta):
            enviados.append(ruta)
            return {"verificado": True, "estado": "movido"}

        r = RA.rotar_respaldos_hermes(tmp, trasladar)
        assert enviados == [viejo]
        assert r["movidos"] == [viejo]
        assert r["errores"] == []


def test_rotar_respaldos_hermes_no_suelta_si_la_huella_falla():
    with tempfile.TemporaryDirectory() as tmp:
        hermes = os.path.join(tmp, ".hermes")
        os.makedirs(hermes)
        for nombre, fecha in (("state.db.pre-update-emergency-a.bak", 100.0),
                              ("state.db.pre-update-emergency-b.bak", 300.0)):
            ruta = os.path.join(hermes, nombre)
            Path(ruta).write_bytes(b"x")
            os.utime(ruta, (fecha, fecha))
        r = RA.rotar_respaldos_hermes(tmp, lambda _r: {"verificado": False, "estado": "error_huella"})
        assert r["movidos"] == []
        assert r["errores"] and r["errores"][0]["estado"] == "error_huella"
        assert os.path.exists(os.path.join(hermes, "state.db.pre-update-emergency-a.bak"))
