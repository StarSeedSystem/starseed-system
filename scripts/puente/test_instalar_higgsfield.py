#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""HGF1129H · pruebas sin red de instalar_higgsfield.py.

Nada descarga ni ejecuta de verdad: el plan se inspecciona como dato y `aplicar`
recibe ejecutor, sha y copias falsas. `copiar_datos` sí usa un directorio temporal
para probar que NUNCA copia credenciales.
"""
import io
import json
import os
import sys
import tarfile
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import instalar_higgsfield as I  # noqa: E402

HUELLA = "a" * 64
CHECKSUMS = {"hf_1.2.2_linux_x64.tar.gz": HUELLA}


def _plan(**cambios):
    datos = dict(checksums=CHECKSUMS, origen_datos="/tmp/mapa", sistema="linux", maquina="x86_64")
    datos.update(cambios)
    return I.plan(**datos)


def _tipos(p):
    return [paso["tipo"] for paso in p["pasos"]]


def test_plataforma_normaliza_sistemas_y_arquitecturas():
    assert I.plataforma("linux", "x86_64") == {"os": "linux", "arch": "x64"}
    assert I.plataforma("Darwin", "arm64") == {"os": "macos", "arch": "arm64"}
    assert I.plataforma("win32", "AMD64") == {"os": "windows", "arch": "x64"}
    assert I.plataforma("windows", "aarch64") == {"os": "windows", "arch": "arm64"}
    assert I.plataforma("freebsd", "x86_64") is None


def test_nombre_del_artefacto_y_sha_del_checksums():
    assert I.nombre_artefacto("linux", "arm64") == "hf_1.2.2_linux_arm64.tar.gz"
    assert I.sha256_de_checksums(CHECKSUMS, "hf_1.2.2_linux_x64.tar.gz") == HUELLA
    assert I.sha256_de_checksums({"files": CHECKSUMS}, "hf_1.2.2_linux_x64.tar.gz") == HUELLA
    for roto in ({}, {"hf_1.2.2_linux_x64.tar.gz": "corto"}):
        try:
            I.sha256_de_checksums(roto, "hf_1.2.2_linux_x64.tar.gz")
            assert False, "debía rechazar un checksums inválido"
        except ValueError:
            pass


def test_plan_completo_tiene_todos_los_pasos_y_la_receta_del_tunel():
    p = _plan()
    assert p["estado"] == "ok" and p["artefacto"] == "hf_1.2.2_linux_x64.tar.gz"
    assert _tipos(p) == ["descarga", "verificar", "extraer", "instalar", "enlazar",
                         "copiar", "copiar-datos", "manual"]
    verificar = next(x for x in p["pasos"] if x["tipo"] == "verificar")
    assert verificar["sha256"] == HUELLA and verificar["ruta"].endswith(p["artefacto"])
    guardia = next(x for x in p["pasos"] if x["tipo"] == "copiar")
    assert guardia["destino"].endswith(os.path.join(".local", "bin", "higgsfield"))
    assert guardia["origen"].endswith(os.path.join("deploy", "nodo", "higgsfield-guardia.sh"))
    datos = next(x for x in p["pasos"] if x["tipo"] == "copiar-datos")
    assert datos["archivos"] == ["proyectos.json", "cuenta.json"]
    login = next(x for x in p["pasos"] if x["tipo"] == "manual")
    texto = json.dumps(login, ensure_ascii=False)
    assert "hf-login-remoto.sh" in texto and "8765" in texto and "auth login" in texto
    assert "Maggasukha" in texto


def test_plan_sin_soporte_o_sin_checksums_no_inventa_pasos():
    assert I.plan(checksums=CHECKSUMS, sistema="freebsd", maquina="x86_64")["estado"] == "sin-soporte"
    sin = I.plan(checksums=None, sistema="linux", maquina="x86_64")
    assert sin["estado"] == "sin-checksums" and sin["pasos"] == []
    otro = I.plan(checksums={}, sistema="linux", maquina="x86_64")
    assert otro["estado"] == "sin-checksums" and otro["pasos"] == []


def test_sin_visto_bueno_no_hace_nada():
    llamadas = []
    ok, motivo = I.aplicar(_plan(), False, lambda p: llamadas.append(p["tipo"]) or 0,
                           sha=lambda r: HUELLA)
    assert not ok and "visto-bueno" in motivo and llamadas == []


def test_sha_distinto_aborta_antes_de_instalar_la_guardia():
    ejecutados, copiados = [], []
    ok, motivo = I.aplicar(
        _plan(), True, lambda p: ejecutados.append(p["tipo"]) or 0,
        sha=lambda r: "b" * 64,
        copiar=lambda *a: copiados.append(a),
        enlazar=lambda *a: copiados.append(a),
        copiar_datos=lambda *a: copiados.append(a),
    )
    assert not ok and "SHA-256" in motivo
    assert ejecutados == ["descarga"] and copiados == []


def test_aplicar_completo_instala_guarda_datos_y_deja_login_manual():
    ejecutados, copiados, enlaces, datos = [], [], [], []
    ok, motivo = I.aplicar(
        _plan(), True, lambda p: ejecutados.append(p["tipo"]) or 0,
        sha=lambda r: HUELLA,
        copiar=lambda origen, destino, modo: copiados.append(destino),
        enlazar=lambda origen, destino: enlaces.append(destino),
        copiar_datos=lambda origen, destino, archivos: datos.append(archivos),
    )
    assert ok and motivo == "ok"
    assert ejecutados == ["descarga", "extraer"]
    assert any(x.endswith(os.path.join(".local", "bin", "higgsfield")) for x in copiados)
    assert enlaces and datos == [["proyectos.json", "cuenta.json"]]


def test_copiar_datos_nunca_copia_credenciales():
    with tempfile.TemporaryDirectory() as tmp:
        origen = os.path.join(tmp, "origen")
        destino = os.path.join(tmp, "destino")
        os.makedirs(origen)
        for nombre in ("proyectos.json", "cuenta.json", "credenciales.json",
                       ".env", "token.txt", "session.json"):
            with open(os.path.join(origen, nombre), "w", encoding="utf-8") as f:
                f.write("{}")
        copiados = I.copiar_datos(origen, destino, ["proyectos.json", "cuenta.json",
                                                    "credenciales.json", ".env", "token.txt"])
        assert sorted(copiados) == ["cuenta.json", "proyectos.json"]
        assert sorted(os.listdir(destino)) == ["cuenta.json", "proyectos.json"]
        assert "proyectos.json" in os.listdir(destino)
        assert "credenciales.json" not in os.listdir(destino)


def test_leer_checksums_de_un_paquete_npm_local():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = os.path.join(tmp, "cli.tgz")
        contenido = json.dumps(CHECKSUMS).encode("utf-8")
        with tarfile.open(ruta, "w:gz") as tf:
            info = tarfile.TarInfo("package/checksums.json")
            info.size = len(contenido)
            tf.addfile(info, io.BytesIO(contenido))
        assert I.leer_checksums_de_paquete(ruta) == CHECKSUMS
