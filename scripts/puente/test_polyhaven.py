# -*- coding: utf-8 -*-
"""Pruebas de polyhaven.py (HGF1129Fb-d2).

Cliente de https://api.polyhaven.com con User-Agent identificable, ritmo
moderado, caché local en la Maggabox y conversión de HDRI, texturas y modelos a
rutas listas para Blender (World, nodos Principled, Collection), anotando
licencia CC0 y URL de origen. Sin red: todas las respuestas son falsas.
"""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import polyhaven as PH  # noqa: E402


def _respuesta(datos):
    """Doble de urlopen que devuelve `datos` como JSON con estado 200."""
    abierto = mock.MagicMock()
    abierto.__enter__.return_value.read.return_value = json.dumps(datos).encode("utf-8")
    abierto.__enter__.return_value.status = 200
    return abierto


class ApiPolyHaven(unittest.TestCase):
    """Llamadas a /types, /assets, /info y /files con respuestas falsas."""

    def test_user_agent_identificable(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.Request") as mrequest, \
             mock.patch("polyhaven.urllib.request.urlopen", return_value=_respuesta({"hdris": []})):
            PH.obtener_tipos(cache_dir=os.path.join(d, "polyhaven"))
        _, kwargs = mrequest.call_args
        self.assertEqual(
            kwargs.get("headers", {}).get("User-Agent"),
            "StarSeed-MetaGenesis/1.0 (+https://starseed-os.vercel.app)",
        )

    def test_obtener_tipos(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        return_value=_respuesta({"hdris": [], "textures": [], "models": []})):
            tipos = PH.obtener_tipos(cache_dir=os.path.join(d, "polyhaven"))
        self.assertEqual(set(tipos), {"hdris", "textures", "models"})

    def test_obtener_assets_filtra_por_tipo_y_categoria(self):
        lista = [{"id": "a"}, {"id": "b"}]
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen", return_value=_respuesta(lista)) as mopen:
            assets = PH.obtener_assets("hdris", "outdoor", cache_dir=os.path.join(d, "polyhaven"))
            url = mopen.call_args[0][0].full_url
        self.assertEqual(len(assets), 2)
        self.assertIn("t=hdris", url)
        self.assertIn("c=outdoor", url)

    def test_obtener_info(self):
        info = {"id": "estudio", "type": "hdris"}
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen", return_value=_respuesta(info)):
            self.assertEqual(PH.obtener_info("estudio", cache_dir=os.path.join(d, "polyhaven")), info)

    def test_obtener_archivos(self):
        archivos = {"hdri": {"4k": {"url": "https://dl.polyhaven.org/x.exr"}}}
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen", return_value=_respuesta(archivos)):
            res = PH.obtener_archivos("estudio", cache_dir=os.path.join(d, "polyhaven"))
        self.assertEqual(res["hdri"]["4k"]["url"], "https://dl.polyhaven.org/x.exr")

    def test_error_http_se_convierte_en_polyhaven_error(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        side_effect=PH.urllib.error.HTTPError("url", 404, "Not Found", mock.MagicMock(), None)):
            with self.assertRaises(PH.PolyHavenError) as ctx:
                PH.obtener_info("inexistente", cache_dir=os.path.join(d, "polyhaven"))
        self.assertIn("404", str(ctx.exception))

    def test_timeout_se_convierte_en_polyhaven_error(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen", side_effect=TimeoutError("timeout")):
            with self.assertRaises(PH.PolyHavenError) as ctx:
                PH.obtener_info("test", cache_dir=os.path.join(d, "polyhaven"))
        self.assertIn("timeout", str(ctx.exception).lower())


class CachePolyHaven(unittest.TestCase):
    """Caché local en ~/StarSeed-almacen/pesados/polyhaven (aquí, temporal)."""

    def test_reutiliza_la_cache_sin_volver_a_la_red(self):
        info = {"id": "test", "type": "hdris"}
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen", return_value=_respuesta(info)) as mopen:
            cache = os.path.join(d, "polyhaven")
            primera = PH.obtener_info("test", cache_dir=cache)
            segunda = PH.obtener_info("test", cache_dir=cache)
        self.assertEqual(primera, segunda)
        self.assertEqual(mopen.call_count, 1)

    def test_cache_caducada_se_refresca(self):
        with tempfile.TemporaryDirectory() as d:
            cache = os.path.join(d, "polyhaven")
            os.makedirs(cache, exist_ok=True)
            with open(os.path.join(cache, "info_test.json"), "w", encoding="utf-8") as f:
                json.dump({"timestamp": 0, "data": {"id": "viejo"}}, f)
            with mock.patch("polyhaven.urllib.request.urlopen",
                            return_value=_respuesta({"id": "nuevo"})) as mopen:
                info = PH.obtener_info("test", cache_dir=cache, ttl_segundos=86400)
        self.assertEqual(info["id"], "nuevo")
        self.assertEqual(mopen.call_count, 1)

    def test_cache_corrupta_se_ignora(self):
        with tempfile.TemporaryDirectory() as d:
            cache = os.path.join(d, "polyhaven")
            os.makedirs(cache, exist_ok=True)
            with open(os.path.join(cache, "info_test.json"), "w", encoding="utf-8") as f:
                f.write("no es json")
            with mock.patch("polyhaven.urllib.request.urlopen",
                            return_value=_respuesta({"id": "test"})) as mopen:
                info = PH.obtener_info("test", cache_dir=cache)
        self.assertEqual(info["id"], "test")
        self.assertEqual(mopen.call_count, 1)


class RutasParaBlender(unittest.TestCase):
    """Conversión de assets a rutas listas para Blender con licencia CC0."""

    def test_hdri_se_prepara_para_el_world(self):
        info = {
            "id": "estudio",
            "type": "hdris",
            "files": {"hdri": {"4k": {"url": "https://dl.polyhaven.org/estudio.exr"}}},
        }
        with tempfile.TemporaryDirectory() as d:
            cache = os.path.join(d, "polyhaven")
            with mock.patch.object(PH, "descargar_archivo",
                                   return_value=os.path.join(cache, "estudio_4k.exr")):
                rutas = PH.preparar_para_blender(info, cache_dir=cache, resolucion="4k")
        self.assertIn("world", rutas)
        self.assertEqual(rutas["tipo"], "hdri")
        self.assertEqual(rutas["licencia"], "CC0")
        self.assertIn("polyhaven.com/a/estudio", rutas["url_origen"])

    def test_textura_se_prepara_para_principled(self):
        info = {
            "id": "madera",
            "type": "textures",
            "files": {
                "diffuse": {"4k": {"url": "https://x/diff.png"}},
                "normal": {"4k": {"url": "https://x/norm.png"}},
                "roughness": {"4k": {"url": "https://x/rough.png"}},
                "metalness": {"4k": {"url": "https://x/metal.png"}},
                "displacement": {"4k": {"url": "https://x/disp.png"}},
            },
        }
        with tempfile.TemporaryDirectory() as d:
            cache = os.path.join(d, "polyhaven")
            with mock.patch.object(PH, "descargar_archivo",
                                   side_effect=lambda url, cache_dir: os.path.join(cache_dir, os.path.basename(url))):
                rutas = PH.preparar_para_blender(info, cache_dir=cache, resolucion="4k")
        self.assertEqual(rutas["tipo"], "texture")
        principled = rutas["principled"]
        self.assertIn("Base Color", principled)
        self.assertIn("Normal", principled)
        self.assertIn("Roughness", principled)
        self.assertIn("Metallic", principled)
        self.assertIn("Displacement", principled)

    def test_modelo_se_prepara_como_collection(self):
        info = {"id": "silla", "type": "models",
                "files": {"blend": {"url": "https://x/silla.blend"}}}
        with tempfile.TemporaryDirectory() as d:
            cache = os.path.join(d, "polyhaven")
            with mock.patch.object(PH, "descargar_archivo",
                                   return_value=os.path.join(cache, "silla.blend")):
                rutas = PH.preparar_para_blender(info, cache_dir=cache)
        self.assertEqual(rutas["tipo"], "model")
        self.assertIn("collection", rutas)
        self.assertEqual(rutas["licencia"], "CC0")
        self.assertIn("polyhaven.com/a/silla", rutas["url_origen"])


class DescargaArchivos(unittest.TestCase):
    """Descarga de archivos con caché local."""

    def test_descarga_y_guarda(self):
        with tempfile.TemporaryDirectory() as d:
            cache = os.path.join(d, "polyhaven")
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                mopen.return_value.__enter__.return_value.read.return_value = b"contenido exr"
                mopen.return_value.__enter__.return_value.status = 200
                ruta = PH.descargar_archivo("https://dl.polyhaven.org/test.exr", cache)
            with open(ruta, "rb") as f:
                self.assertEqual(f.read(), b"contenido exr")

    def test_no_vuelve_a_descargar_si_ya_existe(self):
        with tempfile.TemporaryDirectory() as d:
            cache = os.path.join(d, "polyhaven")
            os.makedirs(cache, exist_ok=True)
            destino = os.path.join(cache, "test.exr")
            with open(destino, "wb") as f:
                f.write(b"ya estaba")
            with mock.patch("polyhaven.urllib.request.urlopen") as mopen:
                ruta = PH.descargar_archivo("https://dl.polyhaven.org/test.exr", cache)
                mopen.assert_not_called()
            self.assertEqual(ruta, destino)

    def test_error_de_descarga_se_reporta(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen",
                        side_effect=PH.urllib.error.HTTPError("url", 404, "Not Found",
                                                              mock.MagicMock(), None)):
            with self.assertRaises(PH.PolyHavenError):
                PH.descargar_archivo("https://dl.polyhaven.org/no.exr", os.path.join(d, "polyhaven"))


class RitmoModerado(unittest.TestCase):
    """Ritmo moderado entre peticiones a la API."""

    def test_espera_entre_peticiones(self):
        with tempfile.TemporaryDirectory() as d, \
             mock.patch("polyhaven.urllib.request.urlopen", return_value=_respuesta({"id": "x"})), \
             mock.patch("polyhaven.time.sleep") as mdormir:
            cache = os.path.join(d, "polyhaven")
            PH.obtener_info("a", cache_dir=cache, ritmo_segundos=0.5)
            PH.obtener_info("b", cache_dir=cache, ritmo_segundos=0.5)
        mdormir.assert_called()
        self.assertGreater(mdormir.call_args[0][0], 0)


class BuscarYPreparar(unittest.TestCase):
    """Búsqueda de assets y preparación en una sola llamada."""

    def test_busca_y_prepara_cada_asset(self):
        assets = [{"id": "uno"}, {"id": "dos"}]
        with mock.patch.object(PH, "obtener_assets", return_value=assets), \
             mock.patch.object(PH, "obtener_info", side_effect=lambda aid, **kw: {"id": aid}), \
             mock.patch.object(PH, "preparar_para_blender",
                               side_effect=lambda info, **kw: {"id": info["id"]}) as mprep:
            resultados = PH.buscar_y_preparar("hdris", "outdoor", cache_dir="/tmp/polyhaven")
        self.assertEqual([r["id"] for r in resultados], ["uno", "dos"])
        self.assertEqual(mprep.call_count, 2)


if __name__ == "__main__":
    unittest.main()
