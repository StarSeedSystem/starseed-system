#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de instalar_higgsfield.py (HGF1129H), sin red ni créditos.

`plan()` es puro y comprobable; `aplicar()` se prueba con descargas y
extracciones falsas sobre directorios temporales. Nunca se lanza el CLI real.
"""
import hashlib
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import instalar_higgsfield as I  # noqa: E402


def _rutas(tmp_path):
    bin_dir = tmp_path / "bin"
    return {
        "destino": str(bin_dir / "higgsfield-cli"),
        "real": str(bin_dir / "higgsfield.real"),
        "guardia": str(bin_dir / "higgsfield"),
        "login": str(bin_dir / "hf-login-remoto.sh"),
        "datos": str(tmp_path / "datos"),
        "origen": str(tmp_path / "origen"),
    }


def _plan(tmp_path, sistema="Linux", maquina="x86_64"):
    rutas = _rutas(tmp_path)
    return I.plan(sistema, maquina, version="1.2.2", **rutas), rutas


def _escribir_origen(rutas, credenciales=True):
    os.makedirs(rutas["origen"], exist_ok=True)
    with open(os.path.join(rutas["origen"], "proyectos.json"), "w", encoding="utf-8") as f:
        json.dump({"proyectos": ["bocetos"]}, f, ensure_ascii=False)
    with open(os.path.join(rutas["origen"], "cuenta.json"), "w", encoding="utf-8") as f:
        json.dump({"plan": "Plus", "creditos_mes": 1000}, f, ensure_ascii=False)
    if credenciales:
        with open(os.path.join(rutas["origen"], "credentials.json"), "w", encoding="utf-8") as f:
            f.write('{"token": "NO"}')


def _descargas_falsas(contenido):
    def descargar(url, ruta):
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "wb") as f:
            f.write(contenido if "hf_" in os.path.basename(ruta) else b"npm")
        return 0
    return descargar


def _extraccion_falsa(contenido, binario):
    def extraer(archivo, destino):
        os.makedirs(destino, exist_ok=True)
        if os.path.basename(archivo).startswith("hf_"):
            with open(os.path.join(destino, "higgsfield"), "wb") as f:
                f.write(contenido)
        else:
            with open(os.path.join(destino, "checksums.json"), "w", encoding="utf-8") as f:
                json.dump({binario: hashlib.sha256(contenido).hexdigest()}, f)
    return extraer


def test_plan_linux_x64_usa_npm_y_binario_con_checksums():
    p = I.plan("Linux", "x86_64", version="1.2.2")
    assert p["estado"] == "ok"
    assert (p["os"], p["arch"]) == ("linux", "x64")
    assert p["binario"] == "hf_1.2.2_linux_x64.tar.gz"
    cli = p["pasos"][0]
    assert cli["tipo"] == "instalar-cli"
    assert "@higgsfield/cli" in cli["url_npm"]
    assert "1.2.2" in cli["url_npm"]
    assert "github.com/higgsfield-ai/cli" in cli["url_binario"]
    assert p["binario"] in cli["url_binario"]
    assert "checksums.json" in cli["sha_de"]


def test_plan_macos_arm64_y_windows_x64():
    mac = I.plan("Darwin", "arm64")
    assert (mac["os"], mac["arch"]) == ("macos", "arm64")
    assert mac["binario"] == "hf_1.2.2_macos_arm64.tar.gz"
    win = I.plan("Windows", "AMD64")
    assert (win["os"], win["arch"]) == ("windows", "x64")
    assert win["binario"] == "hf_1.2.2_windows_x64.tar.gz"


def test_plan_sin_soporte_no_inventa_pasos():
    p = I.plan("Android", "aarch64")
    assert p["estado"] == "sin-soporte"
    assert p["pasos"] == []
    assert "Android" in p["motivo"]


def test_plan_define_binario_para_las_seis_plataformas():
    combinaciones = [
        ("Darwin", "x86_64", "macos", "x64"),
        ("Darwin", "arm64", "macos", "arm64"),
        ("Linux", "x86_64", "linux", "x64"),
        ("Linux", "aarch64", "linux", "arm64"),
        ("Windows", "AMD64", "windows", "x64"),
        ("Windows", "ARM64", "windows", "arm64"),
    ]
    for sistema, maquina, os_, arch in combinaciones:
        p = I.plan(sistema, maquina)
        assert (p["os"], p["arch"]) == (os_, arch)
        assert p["binario"] == "hf_1.2.2_%s_%s.tar.gz" % (os_, arch)


def test_plan_incluye_guardia_datos_y_receta_de_login(tmp_path):
    p, rutas = _plan(tmp_path)
    guardia = next(x for x in p["pasos"] if x["tipo"] == "copiar-guardia")
    assert guardia["origen"].endswith(os.path.join("deploy", "nodo", "higgsfield-guardia.sh"))
    assert guardia["destino"] == rutas["guardia"]

    datos = next(x for x in p["pasos"] if x["tipo"] == "copiar-datos")
    nombres = [os.path.basename(a["destino"]) for a in datos["archivos"]]
    assert nombres == ["proyectos.json", "cuenta.json"]
    assert all("cred" not in a["destino"].lower() and "token" not in a["destino"].lower()
               for a in datos["archivos"])

    login = next(x for x in p["pasos"] if x["tipo"] == "manual")
    texto = json.dumps(login, ensure_ascii=False)
    assert "8765" in texto
    assert any("auth login" in orden for orden in login["ordenes"])
    assert any("workspace set" in orden for orden in login["ordenes"])
    assert "hf-login-remoto.sh" in p["login"]


def test_sha_de_checksums_acepta_mapa_lista_y_anidado():
    nombre = "hf_1.2.2_linux_x64.tar.gz"
    assert I.sha_de_checksums({nombre: "a" * 64}, nombre) == "a" * 64
    assert I.sha_de_checksums({"files": {nombre: {"sha256": "b" * 64}}}, nombre) == "b" * 64
    assert I.sha_de_checksums({"checksums": [{"name": nombre, "sha256": "c" * 64}]}, nombre) == "c" * 64
    assert I.sha_de_checksums({}, nombre) == ""


def test_sin_visto_bueno_no_descarga_ni_instala(tmp_path):
    p, rutas = _plan(tmp_path)
    llamadas = []
    ok, motivo = I.aplicar(p, lambda url, ruta: llamadas.append(url) or 0, visto_bueno=False)
    assert not ok and "visto-bueno" in motivo
    assert llamadas == []
    assert not os.path.exists(rutas["destino"])


def test_sha_distinto_aborta_antes_de_instalar(tmp_path):
    p, rutas = _plan(tmp_path)
    contenido = b"binario de prueba"
    ok, motivo = I.aplicar(
        p,
        _descargas_falsas(contenido),
        visto_bueno=True,
        sha=lambda ruta: "0" * 64,
        extraer=_extraccion_falsa(contenido, p["binario"]),
    )
    assert not ok and "SHA-256" in motivo
    assert not os.path.exists(rutas["destino"])


def test_aplicar_instala_binario_real_guardia_y_datos(tmp_path):
    p, rutas = _plan(tmp_path)
    _escribir_origen(rutas)
    contenido = b"binario verificado"
    ok, motivo = I.aplicar(
        p,
        _descargas_falsas(contenido),
        visto_bueno=True,
        extraer=_extraccion_falsa(contenido, p["binario"]),
    )
    assert ok, motivo
    assert open(rutas["destino"], "rb").read() == contenido
    assert open(rutas["real"], "rb").read() == contenido
    assert os.access(rutas["destino"], os.X_OK)
    assert "higgsfield-guardia" in open(rutas["guardia"], encoding="utf-8").read()
    assert json.load(open(os.path.join(rutas["datos"], "proyectos.json"), encoding="utf-8"))["proyectos"] == ["bocetos"]
    assert json.load(open(os.path.join(rutas["datos"], "cuenta.json"), encoding="utf-8"))["creditos_mes"] == 1000
    assert not os.path.exists(os.path.join(rutas["datos"], "credentials.json"))
    receta = open(rutas["login"], encoding="utf-8").read()
    assert "8765" in receta and "auth login" in receta and "workspace set" in receta


def test_faltar_un_json_de_datos_no_tumba_la_instalacion(tmp_path):
    p, rutas = _plan(tmp_path)
    os.makedirs(rutas["origen"], exist_ok=True)
    with open(os.path.join(rutas["origen"], "proyectos.json"), "w", encoding="utf-8") as f:
        json.dump({"proyectos": []}, f)
    contenido = b"binario"
    ok, motivo = I.aplicar(
        p,
        _descargas_falsas(contenido),
        visto_bueno=True,
        extraer=_extraccion_falsa(contenido, p["binario"]),
    )
    assert ok, motivo
    assert os.path.exists(os.path.join(rutas["datos"], "proyectos.json"))
    assert not os.path.exists(os.path.join(rutas["datos"], "cuenta.json"))
