#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de produccion_estructura.py (PRO1130A).

Comprueban la taxonomía documentada, la migración de estructura.json con enlace
simbólico, la ruta nueva de la Maggabox y el movimiento del almacén pesado. No
hay red: el ssh es falso y todo vive en una carpeta temporal.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import produccion_estructura as pe


def test_taxonomia_tiene_diez_etapas_y_siete_categorias():
    assert [e[0] for e in pe.ETAPAS] == list(range(10))
    assert pe.ETAPAS[0][2] == "00 Ficha y plan"
    assert pe.ETAPAS[9][2] == "09 Publicación y difusión"
    assert len(pe.CATEGORIAS) == 7
    assert pe.numero_categoria("Películas y ensayos") == 1
    assert pe.numero_categoria(5) == 5
    assert pe.numero_categoria("5 · Alcance y comunidad") == 5
    assert pe.categoria_de_proyecto(10)["numero"] == 5
    assert pe.es_alcance(10)
    assert len(pe.etapas_para(10)) == 4
    assert len(pe.etapas_para(1)) == 10


def test_clave_de_proyecto_y_ruta_nueva_de_la_maggabox():
    assert pe.clave_proyecto(3, "Demo") == "#03 · Demo"
    ruta = pe.ruta_maggabox(1, {"numero": 3, "nombre": "Demo"}, "01 Guion")
    assert ruta == ("StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/"
                    "1 · Películas y ensayos/#03 · Demo/01 Guion")
    assert pe.ruta_maggabox_vieja("demo") == "StarSeed-almacen/pesados/produccion/demo"


def test_siguiente_numero_y_busqueda_por_nombre():
    estructura = pe.estructura_inicial()
    assert pe.siguiente_numero(estructura) == 1
    estructura["proyectos"] = {
        "3": {"numero": 3, "nombre": "Demo"},
        "7": {"numero": 7, "nombre": "Otro"},
    }
    assert pe.siguiente_numero(estructura) == 8
    clave, proyecto = pe.buscar_proyecto(estructura, "  DEMO ")
    assert clave == "3" and proyecto["numero"] == 3
    assert pe.buscar_proyecto(estructura, "No existe") == (None, None)


def test_guardar_y_cargar_estructura(tmp_path):
    ruta = tmp_path / "estructura.json"
    estructura = pe.estructura_inicial()
    pe.guardar_estructura(estructura, ruta)
    assert pe.cargar_estructura(ruta)["version"] == 1
    assert pe.cargar_estructura(tmp_path / "no-existe.json")["categorias"]


def test_migrar_estructura_mueve_el_archivo_y_deja_enlace(tmp_path):
    vieja = tmp_path / "canal" / "estructura.json"
    nueva = tmp_path / "produccion" / "estructura.json"
    vieja.parent.mkdir(parents=True)
    vieja.write_text(json.dumps({"version": 1, "raiz": {"id": "raiz-x"},
                                 "proyectos": {"1": {"numero": 1}}}), encoding="utf-8")
    r = pe.migrar_estructura(vieja, nueva)
    assert r["ok"] and r["migrada"]
    assert json.loads(nueva.read_text(encoding="utf-8"))["raiz"]["id"] == "raiz-x"
    assert vieja.is_symlink()
    assert os.path.realpath(vieja) == os.path.realpath(nueva)
    r2 = pe.migrar_estructura(vieja, nueva)
    assert r2["ok"] and not r2["migrada"]


def test_migrar_estructura_sin_archivo_viejo_crea_la_inicial(tmp_path):
    vieja = tmp_path / "canal" / "estructura.json"
    nueva = tmp_path / "produccion" / "estructura.json"
    r = pe.migrar_estructura(vieja, nueva)
    assert r["ok"]
    datos = json.loads(nueva.read_text(encoding="utf-8"))
    assert datos["raiz"]["id"] == pe.RAIZ_DRIVE
    assert "categorias" in datos and "proyectos" in datos
    assert vieja.is_symlink()
    assert os.path.realpath(vieja) == os.path.realpath(nueva)


def test_mover_almacen_mueve_y_deja_enlace_sin_red(tmp_path):
    registro = []

    def ssh(argv):
        registro.append(argv)
        return {"codigo": 0, "stdout": "", "stderr": ""}

    r = pe.mover_almacen("demo", 1, {"numero": 3, "nombre": "Demo"}, ssh=ssh)
    assert r["ok"]
    assert r["ruta"].endswith("1 · Películas y ensayos/#03 · Demo")
    assert r["anterior"].endswith("pesados/produccion/demo")
    guion = registro[0][-1]
    assert "mkdir -p" in guion
    assert "ln -sfn" in guion
    assert r["ruta"] in guion and r["anterior"] in guion
    assert "04 Bocetos Blender" in guion


def test_mover_almacen_informa_del_fallo_de_ssh():
    def ssh(_argv):
        return {"codigo": 2, "stdout": "", "stderr": "sin sesión ssh"}

    r = pe.mover_almacen("demo", 1, "Demo", ssh=ssh)
    assert not r["ok"] and "sin sesión ssh" in r["motivo"]
