#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de la taxonomía de Producción StarSeed (PRO1130A).

Comprueban la fuente de verdad (categorías, las 10 etapas y las de alcance),
la ruta de la capa personal en la Maggabox y la migración de estructura.json
con enlace simbólico en la ruta vieja. La Maggabox es falsa: solo se apunta.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import produccion_estructura as pe


def test_taxonomia_categorias_y_etapas():
    assert len(pe.CATEGORIAS) == 7
    assert [e["numero"] for e in pe.ETAPAS] == list(range(10))
    assert pe.ETAPAS[0]["nombre"] == "Ficha y plan"
    assert pe.ETAPAS[-1]["nombre"] == "Publicación y difusión"
    assert len(pe.ETAPAS_ALCANCE) == 4
    assert pe.categoria_por_numero(3)["numero"] == 1
    assert pe.categoria_por_numero(12)["numero"] == 2
    assert pe.categoria_por_numero(10)["numero"] == 5
    assert pe.categoria_por_numero(99) is None


def test_etapas_de_alcance():
    assert [e["numero"] for e in pe.etapas_de(5)] == [0, 1, 2, 3]
    assert len(pe.etapas_de(1)) == 10
    assert [e["nombre"] for e in pe.etapas_de(1, tipo="alcance")] == [
        "Ficha y plan", "Investigación del canal", "Mensajes", "Respuestas y seguimiento"]


def test_carpeta_y_ruta_maggabox():
    assert pe.carpeta_proyecto(3, "Órbita") == "#03 · Órbita"
    ruta = pe.ruta_maggabox(1, 3, "Órbita", "01 Guion")
    assert "capas_privadas/maggasukha/produccion-starseed" in ruta
    assert "1 · Películas y ensayos/#03 · Órbita/01 Guion" in ruta
    assert pe.ruta_maggabox(5, 10, "Canal").endswith(
        "5 · Alcance y comunidad/#10 · Canal")


def test_resolver_categoria_por_numero_clave_y_nombre():
    assert pe.resolver_categoria(1)["numero"] == 1
    assert pe.resolver_categoria("alcance")["numero"] == 5
    assert pe.resolver_categoria("3 · Redes y piezas cortas")["numero"] == 3
    assert pe.resolver_categoria("no existe") is None


def test_estructura_inicial_tiene_la_taxonomia():
    datos = pe.estructura_inicial()
    assert datos["version"] == 1
    assert len(datos["categorias"]) == 7
    assert len(datos["etapas"]) == 10
    assert len(datos["etapas_alcance"]) == 4
    assert "proyectos" in datos


def test_migrar_estructura_mueve_y_deja_enlace(tmp_path):
    origen = tmp_path / "canal" / "estructura.json"
    destino = tmp_path / "produccion" / "estructura.json"
    origen.parent.mkdir(parents=True)
    origen.write_text(json.dumps({"version": 1, "raiz": "r"}), encoding="utf-8")
    r = pe.migrar_estructura(origen, destino)
    assert r["ok"]
    assert json.loads(destino.read_text(encoding="utf-8"))["raiz"] == "r"
    assert origen.is_symlink()
    assert origen.resolve() == destino.resolve()


def test_migrar_estructura_es_idempotente(tmp_path):
    origen = tmp_path / "canal" / "estructura.json"
    destino = tmp_path / "produccion" / "estructura.json"
    origen.parent.mkdir(parents=True)
    origen.write_text(json.dumps({"version": 1}), encoding="utf-8")
    pe.migrar_estructura(origen, destino)
    r = pe.migrar_estructura(origen, destino)
    assert r["ok"] and r.get("ya")
    assert origen.is_symlink() and destino.is_file()


def test_migrar_estructura_sin_origen(tmp_path):
    r = pe.migrar_estructura(tmp_path / "no.json", tmp_path / "destino.json")
    assert not r["ok"] and "no existe" in r["motivo"]


def test_asegurar_estructura_crea_la_inicial(tmp_path):
    destino = tmp_path / "produccion" / "estructura.json"
    datos = pe.asegurar_estructura(tmp_path / "no.json", destino)
    assert destino.exists() and len(datos["etapas"]) == 10


def test_comandos_migracion_maggabox():
    comandos = pe.comandos_migracion_maggabox("demo", 1, 3, "Órbita")
    script = "\n".join(comandos)
    assert "StarSeed-almacen/pesados/produccion/demo" in script
    assert "#03 · Órbita" in script
    assert "01 Guion" in script and "09 Publicación y difusión" in script
    assert "cp -a " in script and "ln -s " in script


def test_migrar_maggabox_ejecuta_los_comandos():
    registro = []

    def ssh(argv):
        registro.append(argv)
        return {"codigo": 0, "stdout": "", "stderr": ""}

    r = pe.migrar_maggabox("demo", 1, 3, "Órbita", ssh=ssh)
    assert r["ok"] and registro
    plano = " ".join(registro[0])
    assert "#03 · Órbita" in plano and "ln -s " in plano
