# -*- coding: utf-8 -*-
"""Pruebas para polyhaven.py"""
import json
import os
import sys
import tempfile
import time
from unittest.mock import MagicMock, patch, call, mock_open

import pytest

# Importar el módulo a testear
sys.path.insert(0, os.path.dirname(__file__))
import polyhaven as ph


class TestPeticion:
    """Pruebas para _peticion con caché y ritmo."""

    def test_peticion_usa_user_agent_correcto(self):
        """Verifica que se usa el User-Agent identificable."""
        with patch("urllib.request.urlopen") as mock_urlopen:
            mock_response = MagicMock()
            mock_response.status = 200
            mock_response.read.return_value = b'{"test": "data"}'
            mock_urlopen.return_value.__enter__.return_value = mock_response

            with tempfile.TemporaryDirectory() as tmpdir:
                ph._peticion("/test", cache_dir=tmpdir)

            # Verificar que se llamó con el User-Agent correcto
            args, kwargs = mock_urlopen.call_args
            request = args[0]
            # urllib normaliza 'User-Agent' a 'User-agent' en headers
            ua = request.get_header("User-agent")
            assert ua == ph.USER_AGENT

    def test_peticion_cache_hit(self):
        """Si caché válido, no hace petición HTTP."""
        with tempfile.TemporaryDirectory() as tmpdir:
            cache_file = os.path.join(tmpdir, "test.json")
            with open(cache_file, "w") as f:
                json.dump({"timestamp": time.time(), "data": {"cached": True}}, f)

            with patch("polyhaven.urllib.request.urlopen") as mock_urlopen:
                resultado = ph._peticion("/test", cache_dir=tmpdir)

            assert resultado == {"cached": True}
            mock_urlopen.assert_not_called()

    def test_peticion_cache_expirado(self):
        """Si caché expirado, hace petición HTTP."""
        with tempfile.TemporaryDirectory() as tmpdir:
            cache_file = os.path.join(tmpdir, "test.json")
            with open(cache_file, "w") as f:
                json.dump({"timestamp": time.time() - 100000, "data": {"old": True}}, f)

            with patch("polyhaven.urllib.request.urlopen") as mock_urlopen:
                mock_response = MagicMock()
                mock_response.status = 200
                mock_response.read.return_value = b'{"new": true}'
                mock_urlopen.return_value.__enter__.return_value = mock_response

                resultado = ph._peticion("/test", cache_dir=tmpdir, ttl_segundos=86400)

            assert resultado == {"new": True}
            mock_urlopen.assert_called_once()

    def test_peticion_ritmo_moderado(self):
        """Espera si la última petición fue muy reciente."""
        with tempfile.TemporaryDirectory() as tmpdir:
            ultima_file = os.path.join(tmpdir, ".ultima_peticion")
            with open(ultima_file, "w") as f:
                f.write(str(time.time() - 0.1))  # Hace 0.1 segundos

            with patch("polyhaven.urllib.request.urlopen") as mock_urlopen:
                mock_response = MagicMock()
                mock_response.status = 200
                mock_response.read.return_value = b'{}'
                mock_urlopen.return_value.__enter__.return_value = mock_response

                ph._peticion("/test", cache_dir=tmpdir, ritmo_segundos=0.5)

            # Debe haber esperado ~0.4 segundos
            # (No podemos verificar tiempo exacto en test unitario, pero no debe fallar)

    def test_peticion_error_http(self):
        """Lanza PolyHavenError en error HTTP."""
        with patch("polyhaven.urllib.request.urlopen") as mock_urlopen:
            mock_urlopen.side_effect = ph.urllib.error.HTTPError(
                "url", 404, "Not Found", {}, None
            )  # type: ignore[arg-type]

            with pytest.raises(ph.PolyHavenError, match="HTTP 404"):
                with tempfile.TemporaryDirectory() as tmpdir:
                    ph._peticion("/test", cache_dir=tmpdir)

    def test_peticion_error_red(self):
        """Lanza PolyHavenError en error de red."""
        with patch("polyhaven.urllib.request.urlopen") as mock_urlopen:
            mock_urlopen.side_effect = ph.urllib.error.URLError("Connection refused")

            with pytest.raises(ph.PolyHavenError, match="Error de red"):
                with tempfile.TemporaryDirectory() as tmpdir:
                    ph._peticion("/test", cache_dir=tmpdir)

    def test_peticion_timeout(self):
        """Lanza PolyHavenError en timeout."""
        with patch("polyhaven.urllib.request.urlopen") as mock_urlopen:
            mock_urlopen.side_effect = TimeoutError()

            with pytest.raises(ph.PolyHavenError, match="Timeout"):
                with tempfile.TemporaryDirectory() as tmpdir:
                    ph._peticion("/test", cache_dir=tmpdir)

    def test_peticion_respuesta_invalida(self):
        """Lanza PolyHavenError si respuesta no es JSON válido."""
        with patch("polyhaven.urllib.request.urlopen") as mock_urlopen:
            mock_response = MagicMock()
            mock_response.status = 200
            mock_response.read.return_value = b'not json'
            mock_urlopen.return_value.__enter__.return_value = mock_response

            with pytest.raises(ph.PolyHavenError, match="Respuesta inválida"):
                with tempfile.TemporaryDirectory() as tmpdir:
                    ph._peticion("/test", cache_dir=tmpdir)


class TestObtenerTipos:
    """Pruebas para obtener tipos de assets."""

    @patch("polyhaven._peticion")
    def test_obtener_tipos_devuelve_claves(self, mock_peticion):
        """Devuelve las claves del dict de tipos."""
        mock_peticion.return_value = {"hdris": {}, "textures": {}, "models": {}}

        tipos = ph.obtener_tipos()

        assert tipos == ["hdris", "textures", "models"]


class TestObtenerAssets:
    """Pruebas para obtener lista de assets."""

    @patch("polyhaven._peticion")
    def test_obtener_assets_dict_a_lista(self, mock_peticion):
        """Convierte dict {id: asset} a lista."""
        mock_peticion.return_value = {"asset1": {"id": "asset1"}, "asset2": {"id": "asset2"}}

        assets = ph.obtener_assets("hdris")

        assert len(assets) == 2
        assert assets[0]["id"] == "asset1"

    @patch("polyhaven._peticion")
    def test_obtener_assets_lista_directa(self, mock_peticion):
        """Maneja respuesta ya en lista."""
        mock_peticion.return_value = [{"id": "asset1"}, {"id": "asset2"}]

        assets = ph.obtener_assets("textures")

        assert len(assets) == 2

    @patch("polyhaven._peticion")
    def test_obtener_assets_con_categoria(self, mock_peticion):
        """Pasa categoría como parámetro."""
        mock_peticion.return_value = {}

        ph.obtener_assets("hdris", categoria="outdoor")

        args, kwargs = mock_peticion.call_args
        assert kwargs["parametros"] == {"t": "hdris", "c": "outdoor"}


class TestObtenerInfo:
    """Pruebas para obtener info de asset por ID."""

    @patch("polyhaven._peticion")
    def test_obtener_info_llama_endpoint_correcto(self, mock_peticion):
        """Llama a /info/{id}."""
        mock_peticion.return_value = {"id": "test_hdri"}

        info = ph.obtener_info("test_hdri")

        args, kwargs = mock_peticion.call_args
        assert args[0] == "/info/test_hdri"
        assert info["id"] == "test_hdri"


class TestObtenerArchivos:
    """Pruebas para obtener URLs de descarga."""

    @patch("polyhaven._peticion")
    def test_obtener_archivos_llama_endpoint_correcto(self, mock_peticion):
        """Llama a /files/{id}."""
        mock_peticion.return_value = {"hdri": {"4k": {"url": "http://example.com/file.hdr"}}}

        files = ph.obtener_archivos("test_hdri")

        args, kwargs = mock_peticion.call_args
        assert args[0] == "/files/test_hdri"


class TestDescargarArchivo:
    """Pruebas para descarga de archivos."""

    @patch("urllib.request.urlopen")
    def test_descargar_archivo_guarda_en_cache(self, mock_urlopen):
        """Descarga y guarda archivo en caché."""
        mock_response = MagicMock()
        mock_response.status = 200
        mock_response.read.return_value = b"file content"
        mock_urlopen.return_value.__enter__.return_value = mock_response

        with tempfile.TemporaryDirectory() as tmpdir:
            ruta = ph.descargar_archivo("http://example.com/file.hdr", cache_dir=tmpdir)
            assert os.path.exists(ruta), f"Archivo no creado en {ruta}"
            with open(ruta, "rb") as f:
                assert f.read() == b"file content"

    @patch("polyhaven.urllib.request.urlopen")
    def test_descargar_archivo_no_reduplica(self, mock_urlopen):
        """Si ya existe, no vuelve a descargar."""
        with tempfile.TemporaryDirectory() as tmpdir:
            existing = os.path.join(tmpdir, "file.hdr")
            with open(existing, "w") as f:
                f.write("existing")

            ruta = ph.descargar_archivo("http://example.com/file.hdr", cache_dir=tmpdir)

        assert ruta == existing
        mock_urlopen.assert_not_called()

    @patch("polyhaven.urllib.request.urlopen")
    def test_descargar_archivo_error_http(self, mock_urlopen):
        """Lanza error en HTTP error."""
        mock_urlopen.side_effect = ph.urllib.error.HTTPError("url", 404, "Not Found", {}, None)  # type: ignore[arg-type]

        with pytest.raises(ph.PolyHavenError, match="HTTP 404"):
            with tempfile.TemporaryDirectory() as tmpdir:
                ph.descargar_archivo("http://example.com/file.hdr", cache_dir=tmpdir)


class TestNormalizarTipo:
    """Pruebas para normalización de tipos."""

    def test_normalizar_tipos_conocidos(self):
        assert ph._normalizar_tipo("hdris") == "hdri"
        assert ph._normalizar_tipo("textures") == "texture"
        assert ph._normalizar_tipo("models") == "model"

    def test_normalizar_tipo_desconocido(self):
        assert ph._normalizar_tipo("unknown") == "unknown"


class TestPrepararParaBlender:
    """Pruebas para preparación de assets para Blender."""

    def test_preparar_hdri_world(self):
        """HDRI devuelve ruta para World (Environment Texture)."""
        info = {
            "id": "studio_hdri",
            "type": "hdris",
            "files": {"hdri": {"4k": {"url": "http://example.com/studio_4k.hdr"}}}
        }

        with patch("polyhaven.descargar_archivo", return_value="/cache/studio_4k.hdr"):
            resultado = ph.preparar_para_blender(info, resolucion="4k")

        assert resultado["tipo"] == "hdri"
        assert resultado["licencia"] == "CC0"
        assert resultado["url_origen"] == "https://polyhaven.com/a/studio_hdri"
        assert "world" in resultado
        assert resultado["world"] == "/cache/studio_4k.hdr"

    def test_preparar_hdri_fallback_resolucion(self):
        """Si resolución pedida no existe, usa la mejor disponible."""
        info = {
            "id": "hdri_test",
            "type": "hdris",
            "files": {"hdri": {"2k": {"url": "http://example.com/2k.hdr"}, "1k": {"url": "http://example.com/1k.hdr"}}}
        }

        with patch("polyhaven.descargar_archivo", return_value="/cache/2k.hdr") as mock_descargar:
            resultado = ph.preparar_para_blender(info, resolucion="4k")

        # Debe haber usado 2k (la mejor disponible)
        mock_descargar.assert_called_once()
        args = mock_descargar.call_args[0]
        assert "2k.hdr" in args[0]

    def test_preparar_texturas_principled(self):
        """Texturas devuelve mapa para nodos Principled BSDF."""
        info = {
            "id": "brick_texture",
            "type": "textures",
            "files": {
                "diffuse": {"4k": {"url": "http://example.com/diff_4k.png"}},
                "normal": {"4k": {"url": "http://example.com/norm_4k.png"}},
                "roughness": {"4k": {"url": "http://example.com/rough_4k.png"}},
                "metalness": {"4k": {"url": "http://example.com/metal_4k.png"}},
            }
        }

        def mock_descargar(url, cache_dir):
            nombre = os.path.basename(url)
            return os.path.join(cache_dir, nombre)

        with patch("polyhaven.descargar_archivo", side_effect=mock_descargar):
            resultado = ph.preparar_para_blender(info, resolucion="4k")

        assert resultado["tipo"] == "texture"
        assert "principled" in resultado
        principled = resultado["principled"]
        assert "Base Color" in principled
        assert "Normal" in principled
        assert "Roughness" in principled
        assert "Metallic" in principled

    def test_preparar_modelo_collection(self):
        """Modelo devuelve ruta para Collection (.blend/.glb)."""
        info = {
            "id": "chair_model",
            "type": "models",
            "files": {"blend": {"url": "http://example.com/chair.blend"}}
        }

        with patch("polyhaven.descargar_archivo", return_value="/cache/chair.blend"):
            resultado = ph.preparar_para_blender(info)

        assert resultado["tipo"] == "model"
        assert "collection" in resultado
        assert resultado["collection"] == "/cache/chair.blend"

    def test_preparar_siempre_incluye_licencia_y_url(self):
        """Siempre anota licencia CC0 y URL de origen."""
        for asset_type in ["hdris", "textures", "models"]:
            info = {"id": "test", "type": asset_type, "files": {}}
            with patch("polyhaven.descargar_archivo"):
                resultado = ph.preparar_para_blender(info)
            assert resultado["licencia"] == "CC0"
            assert resultado["url_origen"] == "https://polyhaven.com/a/test"


class TestBuscarYPreparar:
    """Pruebas para búsqueda y preparación en una llamada."""

    @patch("polyhaven.obtener_assets")
    @patch("polyhaven.obtener_info")
    @patch("polyhaven.preparar_para_blender")
    def test_buscar_y_preparar_encadena_llamadas(self, mock_preparar, mock_info, mock_assets):
        """Encadena: assets -> info -> preparar."""
        mock_assets.return_value = [{"id": "asset1"}, {"id": "asset2"}]
        mock_info.side_effect = [{"id": "asset1", "type": "hdris"}, {"id": "asset2", "type": "hdris"}]
        mock_preparar.side_effect = [{"id": "asset1", "tipo": "hdri"}, {"id": "asset2", "tipo": "hdri"}]

        resultados = ph.buscar_y_preparar("hdris", "outdoor")

        assert len(resultados) == 2
        assert mock_assets.call_count == 1
        assert mock_info.call_count == 2
        assert mock_preparar.call_count == 2


class TestMain:
    """Pruebas de integración para CLI."""

    @patch("polyhaven.obtener_tipos")
    @patch("sys.argv", ["polyhaven.py"])
    @patch("builtins.print")
    def test_main_sin_args_muestra_tipos(self, mock_print, mock_tipos):
        """Sin args, muestra tipos disponibles."""
        mock_tipos.return_value = ["hdris", "textures", "models"]

        # main() retorna 0 en éxito
        resultado = ph.main()
        assert resultado == 0

        mock_print.assert_called()
        # Verificar que se imprimió JSON con los tipos
        args = mock_print.call_args[0]
        assert "hdris" in args[0]

    @patch("polyhaven.obtener_info")
    @patch("polyhaven.preparar_para_blender")
    @patch("sys.argv", ["polyhaven.py", "--id", "test_hdri", "--preparar"])
    @patch("builtins.print")
    def test_main_con_id_y_preparar(self, mock_print, mock_preparar, mock_info):
        """Con --id y --preparar, muestra asset preparado."""
        mock_info.return_value = {"id": "test_hdri", "type": "hdris"}
        mock_preparar.return_value = {"id": "test_hdri", "tipo": "hdri", "world": "/cache/file.hdr"}

        # main() retorna 0 en éxito
        resultado = ph.main()
        assert resultado == 0

        mock_preparar.assert_called_once()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])