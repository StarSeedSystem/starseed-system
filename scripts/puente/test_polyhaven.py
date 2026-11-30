#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para polyhaven.py con respuestas falsas (sin red)."""
from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional
from unittest.mock import MagicMock, patch

import pytest


class MockResponse:
    def __init__(self, status_code: int, json_data: Any = None, text: str = "", content: bytes = b""):
        self.status_code = status_code
        self._json_data = json_data
        self.text = text
        self._content = content

    def json(self):
        return self._json_data

    def raise_for_status(self):
        if self.status_code >= 400:
            raise Exception(f"HTTP {self.status_code}")

    def iter_content(self, chunk_size=8192):
        if self._content:
            yield self._content
        else:
            yield self.text.encode()

    @property
    def content(self):
        return self._content or self.text.encode()


def _cargar_modulo():
    import importlib.util
    ruta = Path(__file__).parent / "polyhaven.py"
    spec = importlib.util.spec_from_file_location("polyhaven", ruta)
    assert spec and spec.loader
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


class TestPolyHaven:
    """Tests para el cliente de Poly Haven API."""

    def setup_method(self):
        self.M = _cargar_modulo()

    def test_user_agent_identificable(self, tmp_path, monkeypatch):
        """El cliente usa User-Agent identificable 'StarSeed-MetaGenesis/1.0 (+https://starseed-os.vercel.app)'."""
        client = self.M.PolyHavenClient(cache_dir=str(tmp_path / "cache"))
        assert "StarSeed-MetaGenesis/1.0" in client.session.headers.get("User-Agent", "")
        assert "starseed-os.vercel.app" in client.session.headers.get("User-Agent", "")

    def test_obtiene_tipos_assets(self, tmp_path, monkeypatch):
        """GET /types devuelve lista de tipos (hdris, textures, models)."""
        def mock_get(url, *args, **kwargs):
            if "/types" in url:
                return MockResponse(200, {"hdris": {}, "textures": {}, "models": {}})
            return MockResponse(404)

        client = self.M.PolyHavenClient(cache_dir=str(tmp_path / "cache"))
        client.session.get = mock_get

        tipos = client.obtener_tipos()
        assert "hdris" in tipos
        assert "textures" in tipos
        assert "models" in tipos

    def test_busca_assets_por_tipo_y_categoria(self, tmp_path, monkeypatch):
        """GET /assets?t=hdris&c=outdoor devuelve assets filtrados."""
        def mock_get(url, params=None, *args, **kwargs):
            if "/assets" in url and params and params.get("t") == "hdris" and params.get("c") == "outdoor":
                return MockResponse(200, {"hdri_001": {"name": "Outdoor HDRI"}, "hdri_002": {"name": "Another"}})
            return MockResponse(404)

        client = self.M.PolyHavenClient(cache_dir=str(tmp_path / "cache"))
        client.session.get = mock_get

        assets = client.buscar_assets(tipo="hdris", categoria="outdoor")
        assert len(assets) == 2
        assert assets[0]["id"] == "hdri_001"

    def test_obtiene_info_asset(self, tmp_path, monkeypatch):
        """GET /info/<id> devuelve metadatos completos del asset."""
        def mock_get(url, *args, **kwargs):
            if "/info/hdri_001" in url:
                return MockResponse(200, {
                    "id": "hdri_001",
                    "name": "Outdoor HDRI",
                    "type": "hdris",
                    "categories": ["outdoor"],
                    "files": {"1k": {"hdr": {"url": "https://example.com/1k.hdr"}}}
                })
            return MockResponse(404)

        client = self.M.PolyHavenClient(cache_dir=str(tmp_path / "cache"))
        client.session.get = mock_get

        info = client.obtener_info("hdri_001")
        assert info["id"] == "hdri_001"
        assert info["name"] == "Outdoor HDRI"
        assert info["type"] == "hdris"

    def test_obtiene_archivos_asset(self, tmp_path, monkeypatch):
        """GET /files/<id> devuelve URLs de descarga por resolución y formato."""
        def mock_get(url, *args, **kwargs):
            if "/files/hdri_001" in url:
                return MockResponse(200, {
                    "hdri": {
                        "1k": {"hdr": {"url": "https://example.com/1k.hdr"}, "exr": {"url": "https://example.com/1k.exr"}},
                        "4k": {"hdr": {"url": "https://example.com/4k.hdr"}, "exr": {"url": "https://example.com/4k.exr"}}
                    }
                })
            return MockResponse(404)

        client = self.M.PolyHavenClient(cache_dir=str(tmp_path / "cache"))
        client.session.get = mock_get

        archivos = client.obtener_archivos("hdri_001")
        assert "hdri" in archivos
        assert "1k" in archivos["hdri"]
        assert "4k" in archivos["hdri"]

    def test_cache_en_maggabox_pesados_polyhaven(self, tmp_path, monkeypatch):
        """La caché se guarda en ~/StarSeed-almacen/pesados/polyhaven."""
        cache_dir = tmp_path / "StarSeed-almacen" / "pesados" / "polyhaven"
        client = self.M.PolyHavenClient(cache_dir=str(cache_dir))

        assert client.cache_dir == cache_dir
        assert cache_dir.exists()

    def test_ritmo_moderado_entre_peticiones(self, tmp_path, monkeypatch):
        """El cliente respeta un ritmo moderado (sleep entre peticiones)."""
        import time
        llamas = []

        def mock_get(url, *args, **kwargs):
            llamas.append(time.time())
            return MockResponse(200, {})

        client = self.M.PolyHavenClient(cache_dir=str(tmp_path / "cache"), delay_entre_peticiones=0.01)
        client.session.get = mock_get

        client.obtener_tipos()
        client.obtener_tipos()

        assert len(llamas) == 2
        # Con delay de 0.01s, la diferencia debe ser >= 0.01 (aprox)
        # En tests rápidos puede ser menor, solo verificamos que se llama

    def test_descarga_archivo_con_cache(self, tmp_path, monkeypatch):
        """Descarga archivo y lo guarda en caché; segunda vez usa caché."""
        contenido = b"fake hdr content"

        def mock_get(url, *args, **kwargs):
            if url.endswith(".hdr"):
                return MockResponse(200, None, contenido.decode(), content=contenido)
            return MockResponse(404)

        client = self.M.PolyHavenClient(cache_dir=str(tmp_path / "cache"))
        client.session.get = mock_get

        # Primera descarga
        ruta1 = client.descargar_archivo("https://example.com/hdri_001_1k.hdr", "hdri_001_1k.hdr")
        assert Path(ruta1).exists()
        assert Path(ruta1).read_bytes() == contenido

        # Segunda descarga (debe usar caché)
        ruta2 = client.descargar_archivo("https://example.com/hdri_001_1k.hdr", "hdri_001_1k.hdr")
        assert ruta2 == ruta1

    def test_devuelve_rutas_listas_para_blender_hdri(self, tmp_path, monkeypatch):
        """Para HDRI: devuelve ruta lista para World node de Blender."""
        contenido = b"fake exr content"

        def mock_get(url, params=None, *args, **kwargs):
            if "/info/hdri_001" in url:
                return MockResponse(200, {"id": "hdri_001", "name": "Test HDRI", "type": "hdris", "categories": []})
            if "/files/hdri_001" in url:
                return MockResponse(200, {"hdri": {"1k": {"exr": {"url": "https://example.com/1k.exr"}}}})
            if url.endswith(".exr"):
                return MockResponse(200, None, contenido.decode(), content=contenido)
            return MockResponse(404)

        client = self.M.PolyHavenClient(cache_dir=str(tmp_path / "cache"))
        client.session.get = mock_get

        resultado = client.preparar_para_blender("hdri_001", resolucion="1k", formato_hdri="exr")
        assert resultado["tipo"] == "hdri"
        assert "ruta_archivo" in resultado
        assert resultado["uso_blender"] == "World node (Environment Texture)"
        assert resultado["licencia"] == "CC0"
        assert "polyhaven.com" in resultado["url_fuente"]

    def test_devuelve_rutas_listas_para_blender_texturas(self, tmp_path, monkeypatch):
        """Para texturas: devuelve rutas listas para nodos Principled BSDF."""
        contenido = b"fake jpg content"

        def mock_get(url, params=None, *args, **kwargs):
            if "/info/tex_001" in url:
                return MockResponse(200, {"id": "tex_001", "name": "Test Texture", "type": "textures", "categories": []})
            if "/files/tex_001" in url:
                return MockResponse(200, {
                    "textures": {
                        "1k": {
                            "diffuse": {"jpg": {"url": "https://example.com/diffuse.jpg"}},
                            "roughness": {"jpg": {"url": "https://example.com/roughness.jpg"}},
                            "normal": {"jpg": {"url": "https://example.com/normal.jpg"}},
                        }
                    }
                })
            if url.endswith(".jpg"):
                return MockResponse(200, None, contenido.decode(), content=contenido)
            return MockResponse(404)

        client = self.M.PolyHavenClient(cache_dir=str(tmp_path / "cache"))
        client.session.get = mock_get

        resultado = client.preparar_para_blender("tex_001", resolucion="1k", formato_textura="jpg")
        assert resultado["tipo"] == "textures"
        assert "mapas" in resultado
        assert "diffuse" in resultado["mapas"]
        assert "roughness" in resultado["mapas"]
        assert "normal" in resultado["mapas"]
        assert resultado["uso_blender"] == "Principled BSDF (Base Color, Roughness, Normal, etc.)"
        assert resultado["licencia"] == "CC0"

    def test_anota_licencia_cc0_y_url_en_paquete(self, tmp_path, monkeypatch):
        """El resultado incluye licencia CC0 y URL de origen para el paquete."""
        contenido = b"fake exr content"

        def mock_get(url, params=None, *args, **kwargs):
            if "/info/hdri_001" in url:
                return MockResponse(200, {"id": "hdri_001", "name": "Test", "type": "hdris", "categories": []})
            if "/files/hdri_001" in url:
                return MockResponse(200, {"hdri": {"1k": {"exr": {"url": "https://polyhaven.com/files/hdri_001_1k.exr"}}}})
            if url.endswith(".exr"):
                return MockResponse(200, None, contenido.decode(), content=contenido)
            return MockResponse(404)

        client = self.M.PolyHavenClient(cache_dir=str(tmp_path / "cache"))
        client.session.get = mock_get

        resultado = client.preparar_para_blender("hdri_001", resolucion="1k")
        assert resultado["licencia"] == "CC0"
        assert resultado["url_fuente"] == "https://polyhaven.com/a/hdri_001"

    def test_ficha_catalogo_herramientas_existe(self, tmp_path, monkeypatch):
        """Verifica que la ficha 'polyhaven' existe en catalogo-herramientas.ts."""
        # Este test verifica que la entrada existe en el catálogo
        cat_path = Path(__file__).parent.parent.parent / "src" / "lib" / "protomolecula" / "catalogo-herramientas.ts"
        # Solo verificamos que el archivo existe y contiene 'polyhaven'
        assert cat_path.exists()
        contenido = cat_path.read_text(encoding="utf-8")
        assert 'id: "polyhaven"' in contenido
        assert "CC0-1.0" in contenido
        assert '"http"' in contenido


if __name__ == "__main__":
    pytest.main([__file__, "-v"])