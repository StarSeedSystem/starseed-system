#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de instalar_higgsfield.py (HGF1129H).

Todo se prueba con directorios temporales y ejecutores falsos: ninguna prueba
descarga, inicia sesión ni lanza una generación de Higgsfield.
"""
import hashlib
import json
import os
import sys
from typing import Any

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import instalar_higgsfield as H  # noqa: E402

SHA = "a" * 64
ARTEFACTO = "hf_1.2.2_linux_x64.tar.gz"


def _plan(**extra):
    datos: dict[str, Any] = dict(
        sistema="Linux",
        maquina="x86_64",
        checksums={ARTEFACTO: SHA},
        bin_dir="/tmp/bin",
        estado_origen="/tmp/origen",
        estado_destino="/tmp/destino",
    )
    datos.update(extra)
    return H.plan(**datos)


def test_plataforma_mac_linux_windows():
    assert H.resolver_plataforma("Darwin", "arm64") == {"os": "mac", "arch": "arm64"}
    assert H.resolver_plataforma("Linux", "x86_64") == {"os": "linux", "arch": "x64"}
    assert H.resolver_plataforma("Windows", "AMD64") == {"os": "windows", "arch": "x64"}
    assert H.resolver_plataforma("Linux", "aarch64") == {"os": "linux", "arch": "arm64"}


def test_plataforma_no_soportada():
    assert H.resolver_plataforma("FreeBSD", "x86_64") is None
    p = H.plan("freebsd", "x86_64")
    assert p["estado"] == "sin-soporte" and p["pasos"] == []
    assert H.aplicar(p, True, lambda paso: 0)[0] is False


def test_nombre_artefacto():
    assert H.nombre_artefacto("1.2.2", "linux", "x64") == ARTEFACTO
    assert H.nombre_artefacto("1.2.2", "windows", "arm64") == "hf_1.2.2_windows_arm64.tar.gz"


def test_sha_de_checksums():
    assert H.sha_de_checksums({ARTEFACTO: SHA}, ARTEFACTO) == SHA
    assert H.sha_de_checksums({}, ARTEFACTO) is None
    assert H.sha_de_checksums({ARTEFACTO: "zzz"}, ARTEFACTO) is None


def test_plan_binario_verifica_sha_y_no_usa_sudo():
    p = _plan()
    assert p["estado"] == "ok"
    tipos = [s["tipo"] for s in p["pasos"]]
    assert tipos[0] == "descarga" and tipos[1] == "verificar"
    assert "sudo" not in json.dumps(p["pasos"])
    ver = next(s for s in p["pasos"] if s["tipo"] == "verificar")
    assert ver["sha256"] == SHA
    assert next(s for s in p["pasos"] if s["tipo"] == "instalar_binario")["destino"] == "/tmp/bin/higgsfield-cli"
    assert next(s for s in p["pasos"] if s["tipo"] == "instalar_guardia")["destino"] == "/tmp/bin/higgsfield"


def test_plan_sin_checksum_no_instala():
    p = _plan(checksums={})
    assert p["estado"] == "sin-checksum" and p["pasos"] == []
    assert H.aplicar(p, True, lambda paso: 0)[0] is False


def test_plan_npm_no_descarga_binario():
    p = _plan(estrategia="npm")
    npm = next(s for s in p["pasos"] if s["tipo"] == "npm")
    assert npm["args"] == ["npm", "install", "-g", "@higgsfield/cli@1.2.2"]
    assert not any(s["tipo"] in ("descarga", "verificar", "instalar_binario") for s in p["pasos"])


def test_plan_copia_solo_proyectos_y_cuenta():
    p = _plan()
    copiar = next(s for s in p["pasos"] if s["tipo"] == "copiar_estado")
    assert copiar["nombres"] == ["proyectos.json", "cuenta.json"]
    assert H.es_credencial("credenciales.json") is True
    assert H.es_credencial("token.json") is True
    assert H.es_credencial("proyectos.json") is False


def test_archivos_estado_filtra_credenciales(tmp_path):
    for nombre, texto in (
        ("proyectos.json", "{}"),
        ("cuenta.json", "{}"),
        ("credenciales.json", "secreto"),
        ("auth.json", "secreto"),
    ):
        (tmp_path / nombre).write_text(texto, encoding="utf-8")
    nombres = H.archivos_estado_a_copiar([x.name for x in tmp_path.iterdir()])
    assert nombres == ["proyectos.json", "cuenta.json"]
    assert "auth.json" not in nombres and "credenciales.json" not in nombres


def test_receta_login_con_tunel_8765():
    receta = H.receta_login(8765)
    assert "8765" in receta
    assert "higgsfield auth login" in receta
    assert "ssh -N -L 8765" in receta


def test_aplicar_exige_visto_bueno():
    llamadas = []
    ok, _ = H.aplicar(_plan(), False, lambda paso: llamadas.append(paso["tipo"]) or 0)
    assert ok is False and llamadas == []


def test_aplicar_sha_distinto_aborta_antes_de_instalar():
    llamadas = []
    ok, motivo = H.aplicar(_plan(), True, lambda paso: llamadas.append(paso["tipo"]) or 0, sha=lambda ruta: "b" * 64)
    assert ok is False and "SHA-256" in motivo
    assert llamadas == ["descarga"]
    assert "instalar_binario" not in llamadas and "instalar_guardia" not in llamadas


def test_aplicar_completo_ordena_pasos():
    hechos = []
    ok, motivo = H.aplicar(_plan(), True, lambda paso: hechos.append(paso["tipo"]) or 0, sha=lambda ruta: SHA)
    assert ok is True, motivo
    assert hechos[0] == "descarga"
    assert "instalar_binario" in hechos and "instalar_guardia" in hechos and "copiar_estado" in hechos
    assert hechos[-1] == "copiar_estado"


def test_sha256_archivo_temporal(tmp_path):
    archivo = tmp_path / "x.bin"
    archivo.write_bytes(b"hola")
    assert H.sha256_archivo(str(archivo)) == hashlib.sha256(b"hola").hexdigest()
