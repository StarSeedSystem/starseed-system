# -*- coding: utf-8 -*-
"""Pruebas de polyhaven.py: cliente API de Poly Haven con caché y rutas para Blender."""
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import polyhaven as PH  # noqa: E402


class PolyHavenAPI(unittest.TestCase):
    """Pruebas de llamadas a la API de Poly Haven."""

    def test_user_agent_identificable(self):
        """Todas las peticiones deben incluir User-Agent identificable."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.urllib.request.Request") as mrequest, \
                 mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = b'{"hdris": [], "textures": [], "models": []}'
                mopen.return_value.__enter__.return_value.status = 200

                PH.obtener_tipos(cache_dir=cache_dir)

                # Verificar que Request se llamó con User-Agent correcto
                mrequest.assert_called()
                args, kwargs = mrequest.call_args
                headers = kwargs.get("headers", {})
                self.assertEqual(headers.get("User-Agent"), "StarSeed-MetaGenesis/1.0 (+https://starseed-os.vercel.app)")

    def test_obtener_tipos_devuelve_categorias(self):
        """obtener_tipos debe devolver lista de tipos disponibles."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            respuesta = {"hdris": [], "textures": [], "models": []}
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = json.dumps(respuesta).encode()
                mopen.return_value.__enter__.return_value.status = 200

                tipos = PH.obtener_tipos(cache_dir=cache_dir)
                self.assertEqual(set(tipos), {"hdris", "textures", "models"})

    def test_obtener_assets_con_filtros(self):
        """obtener_assets debe filtrar por tipo y categoría."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            respuesta = [
                {"id": "asset1", "name": "Asset 1", "categories": ["outdoor"]},
                {"id": "asset2", "name": "Asset 2", "categories": ["indoor"]},
            ]
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = json.dumps(respuesta).encode()
                mopen.return_value.__enter__.return_value.status = 200

                assets = PH.obtener_assets(tipo="hdris", categoria="outdoor", cache_dir=cache_dir)
                self.assertEqual(len(assets), 2)

                # Verificar URL construida correctamente
                args, _ = mopen.call_args
                url = args[0].full_url
                self.assertIn("t=hdris", url)
                self.assertIn("c=outdoor", url)

    def test_obtener_info_asset(self):
        """obtener_info debe devolver detalles completos de un asset."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            respuesta = {
                "id": "test_hdri",
                "name": "Test HDRI",
                "type": "hdris",
                "categories": ["outdoor"],
                "files": {
                    "hdri": {
                        "4k": {"url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/4k/test_hdri.exr"},
                        "1k": {"url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/1k/test_hdri.exr"}
                    }
                }
            }
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = json.dumps(respuesta).encode()
                mopen.return_value.__enter__.return_value.status = 200

                info = PH.obtener_info("test_hdri", cache_dir=cache_dir)
                self.assertEqual(info["id"], "test_hdri")
                self.assertEqual(info["name"], "Test HDRI")
                self.assertIn("files", info)

    def test_obtener_archivos_asset(self):
        """obtener_archivos debe devolver URLs de descarga por resolución."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            respuesta = {
                "hdri": {
                    "4k": {"url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/4k/test.exr"},
                    "1k": {"url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/1k/test.exr"}
                }
            }
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = json.dumps(respuesta).encode()
                mopen.return_value.__enter__.return_value.status = 200

                archivos = PH.obtener_archivos("test_hdri", cache_dir=cache_dir)
                self.assertIn("hdri", archivos)
                self.assertIn("4k", archivos["hdri"])
                self.assertEqual(archivos["hdri"]["4k"]["url"], "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/4k/test.exr")

    def test_manejo_errores_http(self):
        """Debe manejar errores HTTP graciosamente."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.side_effect = PH.urllib.error.HTTPError("url", 404, "Not Found", {}, None)

                with self.assertRaises(PH.PolyHavenError) as ctx:
                    PH.obtener_info("inexistente", cache_dir=cache_dir)
                self.assertIn("404", str(ctx.exception))

    def test_manejo_timeout(self):
        """Debe manejar timeouts."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.side_effect = TimeoutError("timeout")

                with self.assertRaises(PH.PolyHavenError) as ctx:
                    PH.obtener_info("test", cache_dir=cache_dir)
                self.assertIn("timeout", str(ctx.exception).lower())


class CachePolyHaven(unittest.TestCase):
    """Pruebas de caché en Maggabox ~/StarSeed-almacen/pesados/polyhaven."""

    def test_cache_almacena_y_recupera(self):
        """Las respuestas deben cachearse y recuperarse."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            respuesta = {"id": "test", "name": "Test"}

            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = json.dumps(respuesta).encode()
                mopen.return_value.__enter__.return_value.status = 200

                # Primera llamada: va a la red
                info1 = PH.obtener_info("test", cache_dir=cache_dir)
                # Segunda llamada: debe venir de caché
                info2 = PH.obtener_info("test", cache_dir=cache_dir)

                self.assertEqual(info1, info2)
                # Solo una llamada a la red
                self.assertEqual(mopen.call_count, 1)

    def test_cache_expira_tras_ttl(self):
        """La caché debe expirar tras el TTL configurado."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            respuesta = {"id": "test", "name": "Test"}

            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = json.dumps(respuesta).encode()
                mopen.return_value.__enter__.return_value.status = 200

                # Primera llamada
                PH.obtener_info("test", cache_dir=cache_dir, ttl_segundos=1)
                # Segunda llamada inmediata: caché
                PH.obtener_info("test", cache_dir=cache_dir, ttl_segundos=1)
                self.assertEqual(mopen.call_count, 1)

                # Esperar a que expire
                time.sleep(1.1)
                # Tercera llamada: debe ir a la red de nuevo
                PH.obtener_info("test", cache_dir=cache_dir, ttl_segundos=1)
                self.assertEqual(mopen.call_count, 2)

    def test_cache_ignora_archivos_corruptos(self):
        """Debe ignorar archivos de caché corruptos y volver a la red."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            os.makedirs(cache_dir, exist_ok=True)

            # Escribir caché corrupto
            cache_file = os.path.join(cache_dir, "info_test.json")
            with open(cache_file, "w") as f:
                f.write("no es json válido")

            respuesta = {"id": "test", "name": "Test"}
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = json.dumps(respuesta).encode()
                mopen.return_value.__enter__.return_value.status = 200

                info = PH.obtener_info("test", cache_dir=cache_dir)
                self.assertEqual(info["name"], "Test")
                self.assertEqual(mopen.call_count, 1)


class RutasParaBlender(unittest.TestCase):
    """Pruebas de conversión de assets a rutas listas para Blender."""

    def test_hdri_a_world(self):
        """HDRI debe mapearse a nodo World de Blender."""
        info = {
            "id": "test_hdri",
            "type": "hdris",
            "files": {
                "hdri": {
                    "4k": {"url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/4k/test.exr"},
                    "1k": {"url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/1k/test.exr"}
                }
            }
        }
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.descargar_archivo") as mdescarga:
                mdescarga.return_value = os.path.join(cache_dir, "test_hdri_4k.exr")

                rutas = PH.preparar_para_blender(info, cache_dir=cache_dir, resolucion="4k")

                self.assertIn("world", rutas)
                self.assertTrue(rutas["world"].endswith(".exr"))
                self.assertEqual(rutas["tipo"], "hdri")
                self.assertEqual(rutas["licencia"], "CC0")
                self.assertIn("polyhaven.com/a/test_hdri", rutas["url_origen"])

    def test_textura_a_principled(self):
        """Textura PBR debe mapearse a nodos Principled BSDF."""
        info = {
            "id": "test_texture",
            "type": "textures",
            "files": {
                "diffuse": {"4k": {"url": "https://example.com/diff_4k.png"}},
                "normal": {"4k": {"url": "https://example.com/norm_4k.png"}},
                "roughness": {"4k": {"url": "https://example.com/rough_4k.png"}},
                "metalness": {"4k": {"url": "https://example.com/metal_4k.png"}},
                "displacement": {"4k": {"url": "https://example.com/disp_4k.png"}}
            }
        }
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.descargar_archivo") as mdescarga:
                def lado_descarga(url, cache_dir):
                    nombre = os.path.basename(url)
                    return os.path.join(cache_dir, nombre)
                mdescarga.side_effect = lado_descarga

                rutas = PH.preparar_para_blender(info, cache_dir=cache_dir, resolucion="4k")

                self.assertIn("principled", rutas)
                principled = rutas["principled"]
                self.assertIn("Base Color", principled)
                self.assertIn("Normal", principled)
                self.assertIn("Roughness", principled)
                self.assertIn("Metallic", principled)
                self.assertIn("Displacement", principled)
                self.assertEqual(rutas["tipo"], "texture")
                self.assertEqual(rutas["licencia"], "CC0")

    def test_modelo_a_collection(self):
        """Modelo 3D debe mapearse a Collection de Blender."""
        info = {
            "id": "test_model",
            "type": "models",
            "files": {
                "gltf": {"url": "https://example.com/model.glb"},
                "blend": {"url": "https://example.com/model.blend"}
            }
        }
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.descargar_archivo") as mdescarga:
                def lado_descarga(url, cache_dir):
                    nombre = os.path.basename(url)
                    return os.path.join(cache_dir, nombre)
                mdescarga.side_effect = lado_descarga

                rutas = PH.preparar_para_blender(info, cache_dir=cache_dir)

                self.assertIn("collection", rutas)
                self.assertTrue(rutas["collection"].endswith(".blend") or rutas["collection"].endswith(".glb"))
                self.assertEqual(rutas["tipo"], "model")
                self.assertEqual(rutas["licencia"], "CC0")

    def test_anota_licencia_cc0_y_url(self):
        """Debe anotar licencia CC0 y URL de origen en el resultado."""
        info = {"id": "test", "type": "hdris", "files": {"hdri": {"1k": {"url": "https://example.com/test.exr"}}}}
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.descargar_archivo", return_value=os.path.join(cache_dir, "test.exr")):
                rutas = PH.preparar_para_blender(info, cache_dir=cache_dir)
                self.assertEqual(rutas["licencia"], "CC0")
                self.assertIn("polyhaven.com", rutas["url_origen"])


class DescargaArchivos(unittest.TestCase):
    """Pruebas de descarga de archivos con caché."""

    def test_descarga_y_cachea(self):
        """Debe descargar y guardar en caché."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            url = "https://example.com/test.exr"
            contenido = b"fake exr content"

            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = contenido
                mopen.return_value.__enter__.return_value.status = 200

                ruta = PH.descargar_archivo(url, cache_dir)
                self.assertTrue(os.path.exists(ruta))
                with open(ruta, "rb") as f:
                    self.assertEqual(f.read(), contenido)

    def test_no_vuelve_a_descargar_si_existe(self):
        """No debe volver a descargar si el archivo ya existe en caché."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            url = "https://example.com/test.exr"
            contenido = b"fake exr content"
            os.makedirs(cache_dir, exist_ok=True)
            archivo_cache = os.path.join(cache_dir, "test.exr")
            with open(archivo_cache, "wb") as f:
                f.write(contenido)

            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = b"diferente"
                mopen.return_value.__enter__.return_value.status = 200

                ruta = PH.descargar_archivo(url, cache_dir)
                self.assertEqual(ruta, archivo_cache)
                self.assertEqual(mopen.call_count, 0)

    def test_maneja_errores_descarga(self):
        """Debe manejar errores de descarga."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.side_effect = PH.urllib.error.HTTPError("url", 404, "Not Found", {}, None)

                with self.assertRaises(PH.PolyHavenError):
                    PH.descargar_archivo("https://example.com/test.exr", cache_dir)


class RitmoModerado(unittest.TestCase):
    """Pruebas de ritmo moderado de peticiones."""

    def test_espera_entre_peticiones(self):
        """Debe esperar entre peticiones para no saturar la API."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = b'{}'
                mopen.return_value.__enter__.return_value.status = 200

                inicio = time.time()
                PH.obtener_info("a", cache_dir=cache_dir, ritmo_segundos=0.1)
                PH.obtener_info("b", cache_dir=cache_dir, ritmo_segundos=0.1)
                duracion = time.time() - inicio

                # Debe haber esperado al menos 0.1s entre peticiones
                self.assertGreaterEqual(duracion, 0.09)


class FormaRealDeLaApi(unittest.TestCase):
    """La API real devuelve {id: asset}: no se debe perder el id (HGF1129Fc)."""

    def test_assets_dict_conserva_id(self):
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            respuesta = {"playa": {"name": "Playa", "categories": ["outdoor"]}}
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = json.dumps(respuesta).encode()
                mopen.return_value.__enter__.return_value.status = 200

                assets = PH.obtener_assets("hdris", "outdoor", cache_dir=cache_dir)

            self.assertEqual(len(assets), 1)
            self.assertEqual(assets[0]["id"], "playa")
            self.assertEqual(assets[0]["name"], "Playa")

    def test_buscar_y_preparar_une_info_y_files(self):
        """/info no trae URLs de descarga: se deben unir las de /files."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.obtener_assets", return_value=[{"id": "test_hdri"}]), \
                 mock.patch("polyhaven.obtener_info", return_value={"id": "test_hdri", "type": "hdris"}), \
                 mock.patch("polyhaven.obtener_archivos", return_value={
                     "hdri": {"4k": {"url": "https://example.com/test.exr"}}
                 }), \
                 mock.patch("polyhaven.descargar_archivo", return_value=os.path.join(cache_dir, "test.exr")):
                resultados = PH.buscar_y_preparar("hdris", cache_dir=cache_dir)

            self.assertEqual(len(resultados), 1)
            self.assertEqual(resultados[0]["tipo"], "hdri")
            self.assertEqual(resultados[0]["world"], os.path.join(cache_dir, "test.exr"))


if __name__ == "__main__":
    unittest.main()