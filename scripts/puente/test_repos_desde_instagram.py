#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de repos_desde_instagram (SIN1213): gh simulado, carpetas temporales."""
import json
import os
import sys
import urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import repos_desde_instagram as R


def api_repo(full, descripcion="Herramienta de búsqueda con IA", licencia="MIT", archivado=False):
    return {"full_name": full, "html_url": f"https://github.com/{full}", "description": descripcion,
            "archived": archivado, "stargazers_count": 42,
            "license": {"spdx_id": licencia} if licencia else None}


class GhFalso:
    """gh simulado: repos por nombre completo y búsquedas por nombre de proyecto."""

    def __init__(self, repos=None, busquedas=None):
        self.repos = {k.lower(): v for k, v in (repos or {}).items()}
        self.busquedas = {k.lower(): v for k, v in (busquedas or {}).items()}
        self.llamadas = []

    def __call__(self, args):
        self.llamadas.append(list(args))
        ep = args[1] if len(args) > 1 else ""
        if ep.startswith("repos/"):
            datos = self.repos.get(ep[6:].lower())
            return (0, json.dumps(datos)) if datos else (1, '{"message":"Not Found"}')
        if ep.startswith("search/repositories"):
            q = urllib.parse.unquote(ep.split("q=", 1)[1].split("&")[0]).split("+")[0].split()[0]
            return (0, json.dumps({"items": self.busquedas.get(q.lower(), [])}))
        return (1, "")


def ficha(titulo, enlace="https://www.instagram.com/p/ABC123/", coleccion="programación"):
    return {"titulo": titulo, "enlace": enlace, "coleccion": coleccion, "autor": "alguien"}


def crear_falso(capturas):
    def crear(texto, area, pieza_base, id_propuesta=None):
        rec = {"id": f"rec-{len(capturas) + 1}", "texto": texto, "area": area,
               "pieza_base": pieza_base, "estado": "propuesta"}
        capturas.append(rec)
        return rec
    return crear


def test_extrae_url_owner_repo_y_proyecto():
    f = ficha("Mira https://github.com/All-Hands-AI/OpenHands y anthropics/claude-code; prueba VaneSearch hoy")
    menciones = R.extraer_menciones(f)
    repos = {m["mencion"].lower() for m in menciones if m["tipo"] == "repo"}
    assert repos == {"all-hands-ai/openhands", "anthropics/claude-code"}
    assert any(m["tipo"] == "proyecto" and m["mencion"] == "VaneSearch" for m in menciones)


def test_verificar_usa_el_nombre_canonico_y_la_licencia():
    gh = GhFalso(repos={"all-hands-ai/openhands": api_repo("OpenHands/OpenHands")})
    verificado = R.verificar("All-Hands-AI/OpenHands", "agentes de código", gh)
    assert verificado["repo"] == "OpenHands/OpenHands"
    assert verificado["url"] == "https://github.com/OpenHands/OpenHands"
    assert verificado["licencia"] == "MIT" and verificado["archivado"] is False


def test_verificar_404_busca_y_solo_acepta_lo_coherente():
    gh = GhFalso(busquedas={"vane": [api_repo("otros/vane", descripcion="Recetas de cocina y clima"),
                                    api_repo("ItzCrazyKns/Vane", descripcion="Herramienta de búsqueda con IA")]})
    verificado = R.verificar("ItzCrazyKns/Vane", "herramienta de búsqueda con ia para investigar", gh)
    assert verificado["repo"] == "ItzCrazyKns/Vane"
    gh2 = GhFalso(busquedas={"vane": [api_repo("otros/vane", descripcion="Recetas de cocina")]})
    assert R.verificar("alguien/Vane", "herramienta de búsqueda con ia", gh2) is None


def test_procesar_descarta_excluidas_revisar_y_en_libreria():
    import tempfile
    capturas = []
    gh = GhFalso(repos={
        "Nuevo/RepoValido": api_repo("Nuevo/RepoValido"),
        "Viejo/EnLibreria": api_repo("Viejo/EnLibreria"),
        "Malware/RAT": api_repo("Malware/RAT"),
        "Seguridad/Rev": api_repo("Seguridad/Rev"),
    })
    config = {"excluidas": {"Malware/RAT": "x"}, "revisar": {"Seguridad/Rev": "x"},
              "paquetes": [{"repo": "Viejo/EnLibreria"}]}
    fichas = [ficha("Prueba Nuevo/RepoValido y https://github.com/Viejo/EnLibreria y "
                    "https://github.com/Malware/RAT y Seguridad/Rev hoy")]
    with tempfile.TemporaryDirectory() as tmp:
        ruta = os.path.join(tmp, "config.json")
        json.dump(config, open(ruta, "w", encoding="utf-8"))
        resumen = R.procesar(fichas, gh=gh, crear=crear_falso(capturas), ruta_config=ruta)
    assert resumen["creadas"] == 1 and len(capturas) == 1
    assert "Nuevo/RepoValido" in capturas[0]["texto"] and capturas[0]["estado"] == "propuesta"
    assert capturas[0]["area"] == "ia" and capturas[0]["pieza_base"] == "instagram"
    assert resumen["descartadas"] == 3
    assert resumen["motivos"] == {"excluida": 1, "revisar": 1, "en_libreria_o_recomendado": 1}


def test_procesar_solo_programacion_por_defecto_y_toda_con_flag():
    capturas = []
    gh = GhFalso(repos={"Nuevo/RepoValido": api_repo("Nuevo/RepoValido")})
    config = {"excluidas": {}, "revisar": {}, "paquetes": []}
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        ruta = os.path.join(tmp, "config.json")
        json.dump(config, open(ruta, "w", encoding="utf-8"))
        fichas = [ficha("Nuevo/RepoValido", coleccion="cocina"),
                  ficha("Otro proyecto mío", coleccion="programación")]
        resumen = R.procesar(fichas, gh=gh, crear=crear_falso(capturas), ruta_config=ruta)
        assert resumen["creadas"] == 0
        resumen = R.procesar(fichas, gh=gh, crear=crear_falso(capturas), ruta_config=ruta, solo_programacion=False)
    assert resumen["creadas"] == 1


def test_procesar_recomendacion_es_idempotente_por_enlace_y_repo():
    capturas = []
    gh = GhFalso(repos={"Nuevo/RepoValido": api_repo("Nuevo/RepoValido")})
    config = {"excluidas": {}, "revisar": {}, "paquetes": []}
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        ruta = os.path.join(tmp, "config.json")
        json.dump(config, open(ruta, "w", encoding="utf-8"))
        fichas = [ficha("Nuevo/RepoValido")]
        existentes = [{"texto": "Repo Nuevo/RepoValido https://github.com/Nuevo/RepoValido instagram", "estado": "propuesta"}]
        resumen = R.procesar(fichas, gh=gh, crear=crear_falso(capturas), ruta_config=ruta, existentes=existentes)
    assert resumen["creadas"] == 0 and capturas == []


def test_descartar_novacios_y_menciones_sin_nombre_reconocible():
    assert R.extraer_menciones(ficha("")) == []
    assert R.extraer_menciones(ficha("Instagram es genial")) == []

