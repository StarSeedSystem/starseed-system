#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para polyhaven.py"""
from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest

import sys
sys.path.insert(0, os.path.dirname(__file__))
from polyhaven import (
    PolyHavenClient,
    descargar_asset,
    obtener_rutas_para_blender,
    main,
)


class TestPolyHavenClient:
    """Pruebas para PolyHavenClient"""

    def test_user_agent_identificable(self):
        """El cliente debe usar User-Agent identificable"""
        client = PolyHavenClient()
        assert "StarSeed-MetaGenesis/1.0" in client.session.headers["User-Agent"]
        assert "starseed-os.vercel.app" in client.session.headers["User-Agent"]

    def test_obtener_tipos(self):
        """Debe obtener tipos de assets (hdris, textures, models)"""
        client = PolyHavenClient()
        with patch.object(client.session, "get") as mock_get:
            mock_get.return_value = MagicMock(
                json=lambda: {"hdris": {}, "textures": {}, "models": {}},
                raise_for_status=lambda: None
            )
            tipos = client.obtener_tipos()
            assert "hdris" in tipos
            assert "textures" in tipos
            assert "models" in tipos
            mock_get.assert_called_once_with("https://api.polyhaven.com/types", params=None, timeout=30)

    def test_listar_assets_con_filtros(self):
        """Debe listar assets con filtros de tipo y categoría"""
        client = PolyHavenClient()
        with patch.object(client.session, "get") as mock_get:
            mock_get.return_value = MagicMock(
                json=lambda: {"asset1": {"name": "Asset 1"}, "asset2": {"name": "Asset 2"}},
                raise_for_status=lambda: None
            )
            assets = client.listar_assets(tipo="hdris", categoria="outdoor")
            assert len(assets) == 2
            # Verificar parámetros de consulta
            args, kwargs = mock_get.call_args
            assert args[0] == "https://api.polyhaven.com/assets"
            assert kwargs["params"]["t"] == "hdris"
            assert kwargs["params"]["c"] == "outdoor"
            assert kwargs["timeout"] == 30

    def test_obtener_info_asset(self):
        """Debe obtener información detallada de un asset"""
        client = PolyHavenClient()
        with patch.object(client.session, "get") as mock_get:
            mock_get.return_value = MagicMock(
                json=lambda: {
                    "id": "test_hdri",
                    "name": "Test HDRI",
                    "type": "hdris",
                    "categories": ["outdoor"],
                    "files": {"hdri": {"1k": {"hdr": {"url": "http://example.com/test.hdr"}}}}
                },
                raise_for_status=lambda: None
            )
            info = client.obtener_info("test_hdri")
            assert info["id"] == "test_hdri"
            assert info["name"] == "Test HDRI"
            mock_get.assert_called_once_with("https://api.polyhaven.com/info/test_hdri", params=None, timeout=30)

    def test_obtener_archivos_asset(self):
        """Debe obtener URLs de descarga de un asset"""
        client = PolyHavenClient()
        with patch.object(client.session, "get") as mock_get:
            mock_get.return_value = MagicMock(
                json=lambda: {
                    "hdri": {"1k": {"hdr": {"url": "http://example.com/test.hdr"}}},
                    "thumbnail": {"url": "http://example.com/thumb.jpg"}
                },
                raise_for_status=lambda: None
            )
            archivos = client.obtener_archivos("test_hdri")
            assert "hdri" in archivos
            mock_get.assert_called_once_with("https://api.polyhaven.com/files/test_hdri", params=None, timeout=30)


def _make_response(content: bytes) -> MagicMock:
    """Crea un mock de response con iter_content funcional."""
    resp = MagicMock()
    resp.content = content
    resp.raise_for_status = lambda: None
    resp.headers = {"content-type": "application/octet-stream"}
    resp.iter_content = lambda chunk_size=8192: [content[i:i+chunk_size] for i in range(0, len(content), chunk_size)]
    return resp


class TestDescargarAsset:
    """Pruebas para descargar_asset con caché"""

    def test_descargar_con_cache(self):
        """Debe usar caché en ~/StarSeed-almacen/pesados/polyhaven"""
        with tempfile.TemporaryDirectory() as tmpdir:
            cache_dir = Path(tmpdir) / "cache"
            cache_dir.mkdir()
            
            client = PolyHavenClient(cache_dir=str(cache_dir))
            
            # Mock para obtener_archivos
            archivos_mock = {
                "hdri": {"1k": {"hdr": {"url": "http://example.com/test.hdr"}}}
            }
            
            # Primera descarga
            with patch.object(client, "obtener_archivos", return_value=archivos_mock):
                with patch.object(client.session, "get", return_value=_make_response(b"fake hdr content")) as mock_get:
                    ruta1 = descargar_asset(client, "test_hdri", "hdri", "1k", "hdr")
                    assert mock_get.call_count == 1
                    assert os.path.exists(ruta1)
            
            # Segunda descarga - debe usar caché (sin llamadas HTTP)
            with patch.object(client, "obtener_archivos", return_value=archivos_mock):
                with patch.object(client.session, "get") as mock_get:
                    mock_get.return_value = _make_response(b"fake hdr content")
                    ruta2 = descargar_asset(client, "test_hdri", "hdri", "1k", "hdr")
                    assert mock_get.call_count == 0  # No debe descargar de nuevo
                    assert ruta1 == ruta2

    def test_descargar_diferentes_resoluciones(self):
        """Debe cachear por separado cada resolución/formato"""
        with tempfile.TemporaryDirectory() as tmpdir:
            cache_dir = Path(tmpdir) / "cache"
            cache_dir.mkdir()
            
            client = PolyHavenClient(cache_dir=str(cache_dir))
            
            with patch.object(client, "obtener_archivos") as mock_archivos:
                # Devolver URLs diferentes para 1k y 4k
                def archivos_side_effect(asset_id):
                    return {
                        "hdri": {
                            "1k": {"hdr": {"url": "http://example.com/test_1k.hdr"}},
                            "4k": {"hdr": {"url": "http://example.com/test_4k.hdr"}}
                        }
                    }
                mock_archivos.side_effect = archivos_side_effect
                
                with patch.object(client.session, "get", return_value=_make_response(b"content")) as mock_get:
                    ruta_1k = descargar_asset(client, "test", "hdri", "1k", "hdr")
                    ruta_4k = descargar_asset(client, "test", "hdri", "4k", "hdr")
                    assert ruta_1k != ruta_4k
                    # 2 descargas = 2 llamadas a session.get (obtener_archivos está mockeado)
                    assert mock_get.call_count == 2


class TestObtenerRutasParaBlender:
    """Pruebas para obtener_rutas_para_blender - devuelve rutas listas para Blender"""

    def test_hdri_ruta_world(self):
        """HDRI debe devolver ruta para World environment"""
        with tempfile.TemporaryDirectory() as tmpdir:
            cache_dir = Path(tmpdir) / "cache"
            cache_dir.mkdir()
            
            client = PolyHavenClient(cache_dir=str(cache_dir))
            
            with patch.object(client, "obtener_info") as mock_info:
                mock_info.return_value = {"id": "test_hdri", "type": "hdris"}
                with patch.object(client, "obtener_archivos") as mock_files:
                    mock_files.return_value = {
                        "hdri": {"1k": {"hdr": {"url": "http://example.com/test.hdr"}}}
                    }
                    with patch.object(client.session, "get") as mock_get:
                        mock_get.return_value = MagicMock(
                            content=b"hdr content",
                            raise_for_status=lambda: None,
                            headers={"content-type": "application/octet-stream"}
                        )
                        rutas = obtener_rutas_para_blender(client, "test_hdri", "hdri")
                        
                        assert "world" in rutas
                        assert rutas["world"].endswith(".hdr")
                        assert "licencia" in rutas
                        assert rutas["licencia"] == "CC0"
                        assert "url_origen" in rutas

    def test_textura_rutas_principled(self):
        """Textura debe devolver rutas para nodos Principled BSDF"""
        with tempfile.TemporaryDirectory() as tmpdir:
            cache_dir = Path(tmpdir) / "cache"
            cache_dir.mkdir()
            
            client = PolyHavenClient(cache_dir=str(cache_dir))
            
            with patch.object(client, "obtener_info") as mock_info:
                mock_info.return_value = {"id": "test_tex", "type": "textures"}
                with patch.object(client, "obtener_archivos") as mock_files:
                    mock_files.return_value = {
                        "diffuse": {"1k": {"png": {"url": "http://example.com/diff.png"}}},
                        "roughness": {"1k": {"png": {"url": "http://example.com/rough.png"}}},
                        "normal": {"1k": {"png": {"url": "http://example.com/norm.png"}}},
                    }
                    with patch.object(client.session, "get", return_value=_make_response(b"png content")) as mock_get:
                        rutas = obtener_rutas_para_blender(client, "test_tex", "texture")
                        
                        assert "diffuse" in rutas
                        assert "roughness" in rutas
                        assert "normal" in rutas
                        # Solo verificar las claves de mapas de textura (no metadata)
                        claves_mapa = {"diffuse", "roughness", "normal", "displacement", "arm", "occlusion", "metallic", "specular", "opacity"}
                        for clave, valor in rutas.items():
                            if clave in claves_mapa:
                                assert valor.endswith(".png"), f"{clave}={valor}"
                        assert rutas["licencia"] == "CC0"
                        assert mock_get.call_count == 3  # 3 descargas (diffuse, roughness, normal)

    def test_modelo_rutas_blend_gltf(self):
        """Modelo debe devolver rutas .blend y .glb"""
        with tempfile.TemporaryDirectory() as tmpdir:
            cache_dir = Path(tmpdir) / "cache"
            cache_dir.mkdir()
            
            client = PolyHavenClient(cache_dir=str(cache_dir))
            
            with patch.object(client, "obtener_info") as mock_info:
                mock_info.return_value = {"id": "test_model", "type": "models"}
                with patch.object(client, "obtener_archivos") as mock_files:
                    mock_files.return_value = {
                        "blend": {"1k": {"blend": {"url": "http://example.com/model.blend"}}},
                        "gltf": {"1k": {"glb": {"url": "http://example.com/model.glb"}}},
                    }
                    with patch.object(client.session, "get") as mock_get:
                        mock_get.return_value = MagicMock(
                            content=b"model content",
                            raise_for_status=lambda: None,
                            headers={"content-type": "application/octet-stream"}
                        )
                        rutas = obtener_rutas_para_blender(client, "test_model", "model")
                        
                        assert "blend" in rutas
                        assert "glb" in rutas
                        assert rutas["blend"].endswith(".blend")
                        assert rutas["glb"].endswith(".glb")
                        assert rutas["licencia"] == "CC0"


class TestMain:
    """Pruebas de integración CLI"""

    def test_main_lista_assets(self):
        """CLI debe listar assets"""
        with patch("sys.argv", ["polyhaven.py", "listar", "--tipo", "hdris"]):
            with patch("polyhaven.PolyHavenClient") as mock_client_class:
                mock_client = MagicMock()
                mock_client.listar_assets.return_value = [{"id": "hdri1", "name": "HDRI 1"}]
                mock_client_class.return_value = mock_client
                
                with patch("builtins.print") as mock_print:
                    main()
                    mock_print.assert_called()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])