#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de produccion_estructura.py (PRO1130A).

La taxonomía, la migración de estructura.json, la ruta nueva de la Maggabox
y el movimiento del almacén se comprueban con SSH falso.
"""
import json
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import produccion_estructura as pe


def _ssh_ok(registro):
    def ssh(argv):
        registro.append(argv)
        return {"codigo": 0, "stdout": "", "stderr": ""}
    return ssh


def _ssh_falla(registro):
    def ssh(argv):
        registro.append(argv)
        return {"codigo": 1, "stdout": "", "stderr": "fallo ssh"}
    return ssh


def test_numero_categoria_acepta_varias_formas():
    assert pe.numero_categoria(1) == 1
    assert pe.numero_categoria("1") == 1
    assert pe.numero_categoria("#3") == 3
    assert pe.numero_categoria("peliculas") == 1
    assert pe.numero_categoria("Películas y ensayos") == 1
    assert pe.numero_categoria("1 · Películas y ensayos") == 1
    assert pe.numero_categoria("explicativos") == 2
    assert pe.numero_categoria("alcance") == 5
    assert pe.numero_categoria("banco") == 6
    assert pe.numero_categoria("no existe") is None


def test_nombre_categoria_devuelve_formato_canonico():
    assert pe.nombre_categoria(1) == "1 · Películas y ensayos"
    assert pe.nombre_categoria("peliculas") == "1 · Películas y ensayos"
    assert pe.nombre_categoria("#3") == "3 · Redes y piezas cortas"
    assert pe.nombre_categoria(5) == "5 · Alcance y comunidad"
    assert pe.nombre_categoria("no existe") is None


def test_etapas_para_proyecto_normal_tiene_diez():
    etapas = pe.etapas_para(1)
    assert len(etapas) == 10
    assert etapas[0] == (0, "Ficha y plan", "00 Ficha y plan")
    assert etapas[4] == (4, "Bocetos Blender", "04 Bocetos Blender")
    assert etapas[9] == (9, "Publicación y difusión", "09 Publicación y difusión")


def test_etapas_para_alcance_tiene_cuatro():
    etapas = pe.etapas_para(5)
    assert len(etapas) == 4
    assert etapas[0] == (0, "Ficha y plan", "00 Ficha y plan")
    assert etapas[1] == (1, "Investigación del canal", "01 Investigación del canal")
    assert etapas[3] == (3, "Respuestas y seguimiento", "03 Respuestas y seguimiento")


def test_es_alcance_detecta_categoria_y_proyecto():
    assert pe.es_alcance(5) is True
    assert pe.es_alcance("alcance") is True
    assert pe.es_alcance(1) is False
    assert pe.es_alcance(10) is True
    assert pe.es_alcance(3) is False


def test_clave_proyecto_formato_con_cero_izquierda():
    assert pe.clave_proyecto(3, "Demo") == "#03 · Demo"
    assert pe.clave_proyecto(10, "Alcance") == "#10 · Alcance"
    assert pe.clave_proyecto(None, "Solo Nombre") == "Solo Nombre"


def test_estructura_inicial_tiene_version_categorias_etapas():
    est = pe.estructura_inicial()
    assert est["version"] == 1
    assert est["raiz"]["id"] == pe.RAIZ_DRIVE
    assert est["raiz"]["nombre"] == pe.NOMBRE_RAIZ
    assert len(est["categorias"]) == 7
    assert "etapas" in est and len(est["etapas"]) == 10
    assert "etapas_alcance" in est and len(est["etapas_alcance"]) == 4


def test_migrar_estructura_mueve_y_enlaza(tmp_path):
    vieja = tmp_path / "canal" / "estructura.json"
    vieja.parent.mkdir(parents=True)
    vieja.write_text(json.dumps({"version": 1, "custom": True}), encoding="utf-8")
    nueva = tmp_path / "produccion" / "estructura.json"

    r = pe.migrar_estructura(vieja, nueva)
    assert r["ok"] and r["migrada"] is True
    assert nueva.exists()
    assert vieja.is_symlink()
    assert Path(os.path.realpath(vieja)) == Path(os.path.realpath(nueva))
    datos = json.loads(nueva.read_text(encoding="utf-8"))
    assert datos["custom"] is True


def test_migrar_estructura_si_ya_existe_no_pisa(tmp_path):
    vieja = tmp_path / "canal" / "estructura.json"
    vieja.parent.mkdir(parents=True)
    vieja.write_text(json.dumps({"version": 1, "vieja": True}), encoding="utf-8")
    nueva = tmp_path / "produccion" / "estructura.json"
    nueva.parent.mkdir(parents=True)
    nueva.write_text(json.dumps({"version": 1, "nueva": True}), encoding="utf-8")

    r = pe.migrar_estructura(vieja, nueva)
    assert r["ok"] and r["migrada"] is False
    datos = json.loads(nueva.read_text(encoding="utf-8"))
    assert datos["nueva"] is True
    assert vieja.is_symlink()


def test_ruta_maggabox_nueva_por_categoria_y_proyecto():
    proyecto = {"numero": 3, "nombre": "Demo"}
    ruta = pe.ruta_maggabox(1, proyecto, (4, "Bocetos Blender", "04 Bocetos Blender"))
    assert ruta == (
        "StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/"
        "1 · Películas y ensayos/#03 · Demo/04 Bocetos Blender"
    )


def test_ruta_maggabox_vieja_por_clave():
    assert pe.ruta_maggabox_vieja("demo") == "StarSeed-almacen/pesados/produccion/demo"


def test_mover_almacen_crea_nueva_ruta_y_deja_enlace(tmp_path):
    registro = []
    clave = "1-3"
    categoria_valor = 1
    proyecto = {"numero": 3, "nombre": "Demo"}

    r = pe.mover_almacen(clave, categoria_valor, proyecto, ssh=_ssh_ok(registro))
    assert r["ok"] is True
    assert r["ruta"] == (
        "StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/"
        "1 · Películas y ensayos/#03 · Demo"
    )
    assert r["anterior"] == "StarSeed-almacen/pesados/produccion/1-3"
    assert r["movido"] is True
    assert len(registro) == 1
    argv = registro[0]
    assert "sh" in argv and "-lc" in argv
    guion = argv[-1]
    assert "mkdir -p" in guion
    assert "ln -sfn" in guion
    assert r["anterior"] in guion
    assert r["ruta"] in guion


def test_mover_almacen_falla_si_ssh_falla(tmp_path):
    registro = []
    r = pe.mover_almacen("1-3", 1, {"numero": 3, "nombre": "Demo"}, ssh=_ssh_falla(registro))
    assert r["ok"] is False
    assert "no se pudo mover" in r["motivo"]


def test_carpetas_de_proyecto_normal_sigue_etapas():
    carpetas = pe.carpetas_de(1)
    assert carpetas == [
        "00 Ficha y plan", "01 Guion", "02 Storyboard", "03 Plan de escenas",
        "04 Bocetos Blender", "05 Referencias", "06 Assets", "07 Higgsfield",
        "08 Montaje y finales", "09 Publicación y difusión",
    ]


def test_carpetas_de_alcance_solo_cuatro():
    carpetas = pe.carpetas_de(5)
    assert carpetas == [
        "00 Ficha y plan", "01 Investigación del canal",
        "02 Mensajes", "03 Respuestas y seguimiento",
    ]


def test_categoria_de_proyecto_devuelve_categoria_correcta():
    cat = pe.categoria_de_proyecto(3)
    assert cat is not None and cat["numero"] == 1
    cat = pe.categoria_de_proyecto(10)
    assert cat is not None and cat["numero"] == 5
    cat = pe.categoria_de_proyecto(99)
    assert cat is None


def test_siguiente_numero_calcula_maximo_mas_uno():
    est = {"proyectos": {"1-3": {"numero": 3}, "1-7": {"numero": 7}, "2-2": {"numero": 2}}}
    assert pe.siguiente_numero(est) == 8
    est = {"proyectos": {}}
    assert pe.siguiente_numero(est) == 1