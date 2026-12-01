# -*- coding: utf-8 -*-
"""Pruebas de polyhaven.py (HGF1129Fb, parte 2).

Todo se prueba con respuestas falsas: no hay red ni Blender real. Se cubren
los endpoints (/types, /assets?t=&c=, /info/<id>, /files/<id>), el User-Agent
identificable, el ritmo moderado, la caché en la Maggabox
(~/StarSeed-almacen/pesados/polyhaven) y la conversión de assets a rutas
listas para Blender (HDRI -> World, texturas -> Principled, modelos ->
Collection), anotando licencia CC0 y URL de origen.
"""
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import polyhaven as PH  # noqa: E402

USER_AGENT_ESPERADO = "StarSeed-MetaGenesis/1.0 (+https://starseed-os.vercel.app)"


def _respuesta(data):
    """Context manager falso de urlopen con un JSON de respuesta."""
    respuesta = mock.MagicMock()
    respuesta.__enter__.return_value.read.return_value = json.dumps(data).encode("utf-8")
    respuesta.__enter__.return_value.status = 200
    return respuesta


class UserAgent(unittest.TestCase):
    """Toda petición lleva un User-Agent identificable."""

    def test_peticion_incluye_user_agent(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.Request") as mrequest, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        return_value=_respuesta({"hdris": [], "textures": [], "models": []})):
            PH.obtener_tipos(cache_dir=os.path.join(d, "polyhaven"))
        mrequest.assert_called()
        self.assertEqual(mrequest.call_args.kwargs["headers"]["User-Agent"],
                         USER_AGENT_ESPERADO)


class ConsultasAPI(unittest.TestCase):
    """Endpoints de la API de Poly Haven."""

    def test_tipos(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        return_value=_respuesta({"hdris": {}, "textures": {}, "models": {}})):
            tipos = PH.obtener_tipos(cache_dir=os.path.join(d, "polyhaven"))
        self.assertCountEqual(tipos, ["hdris", "textures", "models"])

    def test_assets_filtra_por_tipo_y_categoria(self):
        datos = {
            "asset1": {"id": "asset1", "name": "Asset 1"},
            "asset2": {"id": "asset2", "name": "Asset 2"},
        }
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        return_value=_respuesta(datos)) as mopen:
            assets = PH.obtener_assets(
                "hdris", categoria="outdoor",
                cache_dir=os.path.join(d, "polyhaven"),
            )
        self.assertEqual(len(assets), 2)
        url = mopen.call_args[0][0].full_url
        self.assertIn("/assets", url)
        self.assertIn("t=hdris", url)
        self.assertIn("c=outdoor", url)

    def test_info_asset(self):
        datos = {"id": "test_hdri", "name": "Test HDRI", "type": "hdris"}
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen", return_value=_respuesta(datos)):
            info = PH.obtener_info("test_hdri", cache_dir=os.path.join(d, "polyhaven"))
        self.assertEqual(info, datos)

    def test_archivos_asset(self):
        datos = {"hdri": {"4k": {"url": "https://dl.polyhaven.org/4k.exr"}}}
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        return_value=_respuesta(datos)) as mopen:
            archivos = PH.obtener_archivos("test_hdri",
                                           cache_dir=os.path.join(d, "polyhaven"))
        self.assertEqual(archivos, datos)
        self.assertIn("/files/test_hdri", mopen.call_args[0][0].full_url)


class Errores(unittest.TestCase):
    """Los fallos de red se convierten en PolyHavenError."""

    def test_http_404(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        side_effect=PH.urllib.error.HTTPError("url", 404, "Not Found", mock.Mock(), None)):
            with self.assertRaises(PH.PolyHavenError) as ctx:
                PH.obtener_info("inexistente", cache_dir=os.path.join(d, "polyhaven"))
        self.assertIn("404", str(ctx.exception))

    def test_timeout(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen", side_effect=TimeoutError("timeout")):
            with self.assertRaises(PH.PolyHavenError) as ctx:
                PH.obtener_info("test", cache_dir=os.path.join(d, "polyhaven"))
        self.assertIn("timeout", str(ctx.exception).lower())

    def test_error_de_red(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        side_effect=PH.urllib.error.URLError("sin red")):
            with self.assertRaises(PH.PolyHavenError) as ctx:
                PH.obtener_info("test", cache_dir=os.path.join(d, "polyhaven"))
        self.assertIn("red", str(ctx.exception).lower())


class Cache(unittest.TestCase):
    """Caché en la Maggabox (~/StarSeed-almacen/pesados/polyhaven)."""

    def test_almacena_y_recupera_sin_volver_a_la_red(self):
        datos = {"id": "test", "name": "Test"}
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        return_value=_respuesta(datos)) as mopen:
            cache_dir = os.path.join(d, "polyhaven")
            info1 = PH.obtener_info("test", cache_dir=cache_dir)
            info2 = PH.obtener_info("test", cache_dir=cache_dir)
        self.assertEqual(info1, info2)
        self.assertEqual(mopen.call_count, 1)

    def test_expira_tras_el_ttl(self):
        datos = {"id": "test", "name": "Test"}
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        return_value=_respuesta(datos)) as mopen:
            cache_dir = os.path.join(d, "polyhaven")
            PH.obtener_info("test", cache_dir=cache_dir, ttl_segundos=1, ritmo_segundos=0)
            PH.obtener_info("test", cache_dir=cache_dir, ttl_segundos=1, ritmo_segundos=0)
            self.assertEqual(mopen.call_count, 1)
            time.sleep(1.1)
            PH.obtener_info("test", cache_dir=cache_dir, ttl_segundos=1, ritmo_segundos=0)
        self.assertEqual(mopen.call_count, 2)

    def test_ignora_cache_corrupto(self):
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            os.makedirs(cache_dir)
            with open(os.path.join(cache_dir, "info_test.json"), "w", encoding="utf-8") as f:
                f.write("no es json válido")
            with mock.patch("polyhaven.urllib.request.urlopen",
                            return_value=_respuesta({"id": "test", "name": "Test"})) as mopen:
                info = PH.obtener_info("test", cache_dir=cache_dir)
        self.assertEqual(info["name"], "Test")
        self.assertEqual(mopen.call_count, 1)


class RutasParaBlender(unittest.TestCase):
    """Assets convertidos a rutas listas para Blender."""

    def test_hdri_a_world(self):
        info = {
            "id": "test_hdri",
            "type": "hdris",
            "files": {"hdri": {
                "4k": {"url": "https://dl.polyhaven.org/4k.exr"},
                "1k": {"url": "https://dl.polyhaven.org/1k.exr"},
            }},
        }
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.descargar_archivo",
                            side_effect=lambda url, c: os.path.join(c, os.path.basename(url))):
                rutas = PH.preparar_para_blender(info, cache_dir=cache_dir, resolucion="4k")
        self.assertIn("world", rutas)
        self.assertTrue(rutas["world"].endswith("4k.exr"))
        self.assertEqual(rutas["tipo"], "hdri")
        self.assertEqual(rutas["licencia"], "CC0")
        self.assertIn("polyhaven.com/a/test_hdri", rutas["url_origen"])

    def test_textura_a_principled(self):
        info = {
            "id": "test_texture",
            "type": "textures",
            "files": {
                "diffuse": {"4k": {"url": "https://example.com/diff_4k.png"}},
                "normal": {"4k": {"url": "https://example.com/norm_4k.png"}},
                "roughness": {"4k": {"url": "https://example.com/rough_4k.png"}},
                "metalness": {"4k": {"url": "https://example.com/metal_4k.png"}},
                "displacement": {"4k": {"url": "https://example.com/disp_4k.png"}},
            },
        }
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.descargar_archivo",
                            side_effect=lambda url, c: os.path.join(c, os.path.basename(url))):
                rutas = PH.preparar_para_blender(info, cache_dir=cache_dir, resolucion="4k")
        self.assertEqual(rutas["tipo"], "texture")
        self.assertEqual(rutas["licencia"], "CC0")
        self.assertCountEqual(
            rutas["principled"].keys(),
            ["Base Color", "Normal", "Roughness", "Metallic", "Displacement"],
        )

    def test_modelo_a_collection(self):
        info = {
            "id": "test_model",
            "type": "models",
            "files": {
                "gltf": {"url": "https://example.com/model.glb"},
                "blend": {"url": "https://example.com/model.blend"},
            },
        }
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.descargar_archivo",
                            side_effect=lambda url, c: os.path.join(c, os.path.basename(url))):
                rutas = PH.preparar_para_blender(info, cache_dir=cache_dir)
        self.assertEqual(rutas["tipo"], "model")
        self.assertTrue(rutas["collection"].endswith(".blend"))
        self.assertEqual(rutas["licencia"], "CC0")

    def test_anota_licencia_cc0_y_url(self):
        info = {"id": "test", "type": "hdris",
                "files": {"hdri": {"1k": {"url": "https://example.com/test.exr"}}}}
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.descargar_archivo",
                            side_effect=lambda url, c: os.path.join(c, os.path.basename(url))):
                rutas = PH.preparar_para_blender(info, cache_dir=cache_dir)
        self.assertEqual(rutas["licencia"], "CC0")
        self.assertIn("polyhaven.com", rutas["url_origen"])


class Descargas(unittest.TestCase):
    """Descarga de archivos con caché local."""

    def test_descarga_y_cachea(self):
        contenido = b"fake exr content"
        respuesta = mock.MagicMock()
        respuesta.__enter__.return_value.read.return_value = contenido
        respuesta.__enter__.return_value.status = 200
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen", return_value=respuesta):
            ruta = PH.descargar_archivo("https://example.com/test.exr",
                                        os.path.join(d, "polyhaven"))
            self.assertTrue(os.path.exists(ruta))
            with open(ruta, "rb") as f:
                self.assertEqual(f.read(), contenido)

    def test_no_vuelve_a_descargar_si_ya_existe(self):
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            os.makedirs(cache_dir)
            archivo = os.path.join(cache_dir, "test.exr")
            with open(archivo, "wb") as f:
                f.write(b"ya estaba")
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                ruta = PH.descargar_archivo("https://example.com/test.exr", cache_dir)
        self.assertEqual(ruta, archivo)
        self.assertEqual(mopen.call_count, 0)

    def test_error_de_descarga(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        side_effect=PH.urllib.error.HTTPError("url", 404, "Not Found", mock.Mock(), None)):
            with self.assertRaises(PH.PolyHavenError):
                PH.descargar_archivo("https://example.com/test.exr",
                                     os.path.join(d, "polyhaven"))


class RitmoModerado(unittest.TestCase):
    """Las peticiones respetan un ritmo moderado."""

    def test_espera_entre_peticiones(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        return_value=_respuesta({"id": "x"})):
            cache_dir = os.path.join(d, "polyhaven")
            inicio = time.time()
            PH.obtener_info("a", cache_dir=cache_dir, ritmo_segundos=0.1)
            PH.obtener_info("b", cache_dir=cache_dir, ritmo_segundos=0.1)
            duracion = time.time() - inicio
        self.assertGreaterEqual(duracion, 0.09)


if __name__ == "__main__":
    unittest.main()
