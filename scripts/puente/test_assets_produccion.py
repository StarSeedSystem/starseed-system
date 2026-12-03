# -*- coding: utf-8 -*-
"""Pruebas de assets_produccion.py: descarga de assets de Poly Haven a la Maggabox con licencias e índice."""
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import assets_produccion as AP  # noqa: E402


class AssetsProduccionTests(unittest.TestCase):
    """Pruebas de assets_produccion sin red."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.cache_dir = os.path.join(self.tmp.name, "polyhaven")
        self.maggabox_root = os.path.join(self.tmp.name, "Maggabox")
        self.drive_root = os.path.join(self.tmp.name, "Drive")
        os.makedirs(self.maggabox_root, exist_ok=True)
        os.makedirs(self.drive_root, exist_ok=True)

    def tearDown(self):
        self.tmp.cleanup()

    def test_pasada_hook_existe(self):
        """El módulo debe exportar una función pasada()."""
        self.assertTrue(hasattr(AP, "pasada"))
        self.assertTrue(callable(AP.pasada))

    def test_pasada_maneja_excepciones(self):
        """pasada() debe capturar excepciones y no propagarlas."""
        with mock.patch("assets_produccion._procesar_etapa_cerrada", side_effect=RuntimeError("fallo simulado")):
            try:
                AP.pasada()
            except Exception:
                self.fail("pasada() no debería propagar excepciones")

    def test_leer_inventario_desde_manifiesto(self):
        """Debe leer la lista de assets desde el manifiesto de la etapa 06."""
        man = {
            "polyhaven": [
                {"slug": "kiara_1_dawn", "tipo": "hdris", "res": "2k", "escena": "esc01", "uso": "fondo"},
                {"slug": "wooden_table_02", "tipo": "models", "res": "1k", "escena": "esc02", "uso": "mesa"},
                {"slug": "paving_stones_01", "tipo": "textures", "res": "1k", "escena": "esc03", "uso": "suelo"},
            ],
            "tipografias": [{"familia": "Inter", "licencia": "SIL OFL 1.1", "uso": "UI"}],
            "audio": [{"descripcion": "música ambiental", "fuente_sugerida": "Epidemic Sound", "licencia": "comercial", "escena": "esc01"}],
        }
        with tempfile.TemporaryDirectory() as d:
            man_path = os.path.join(d, "manifiesto.json")
            with open(man_path, "w", encoding="utf-8") as f:
                json.dump(man, f)

            polyhaven_list, no_cc0 = AP.leer_inventario(man_path)
            self.assertEqual(len(polyhaven_list), 3)
            self.assertEqual(polyhaven_list[0]["slug"], "kiara_1_dawn")
            self.assertEqual(polyhaven_list[1]["tipo"], "models")
            self.assertEqual(polyhaven_list[2]["tipo"], "textures")
            self.assertIn("tipografias", no_cc0)
            self.assertIn("audio", no_cc0)

    def test_descargar_polyhaven_cc0_con_mock(self):
        """Debe descargar assets CC0 de Poly Haven usando el cliente polyhaven.py con mock."""
        with tempfile.TemporaryDirectory() as d:
            cache_dir = os.path.join(d, "cache")
            destino = os.path.join(d, "polyhaven")
            os.makedirs(destino, exist_ok=True)

            # Mock del cliente polyhaven
            with mock.patch("assets_produccion.PH.obtener_assets") as m_assets, \
                 mock.patch("assets_produccion.PH.obtener_info") as m_info, \
                 mock.patch("assets_produccion.PH.obtener_archivos") as m_files, \
                 mock.patch("assets_produccion.PH.descargar_archivo") as m_descarga, \
                 mock.patch("assets_produccion.PH.preparar_para_blender") as m_preparar:

                m_assets.return_value = [{"id": "test_hdri", "name": "Test HDRI", "categories": ["outdoor"]}]
                m_info.return_value = {
                    "id": "test_hdri",
                    "type": "hdris",
                    "files": {"hdri": {"2k": {"url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/2k/test_hdri.exr"}}}
                }
                m_files.return_value = {"hdri": {"2k": {"url": "https://dl.polyhaven.org/file/ph-assets/HDRIs/exr/2k/test_hdri.exr"}}}
                m_descarga.return_value = os.path.join(cache_dir, "test_hdri_2k.exr")
                m_preparar.return_value = {
                    "id": "test_hdri",
                    "tipo": "hdri",
                    "licencia": "CC0",
                    "url_origen": "https://polyhaven.com/a/test_hdri",
                    "world": os.path.join(cache_dir, "test_hdri_2k.exr")
                }

                pedidos = [{"slug": "test_hdri", "tipo": "hdris", "res": "2k", "escena": "esc01", "uso": "fondo"}]
                resultados = AP.descargar_assets_polyhaven(pedidos, destino, cache_dir=cache_dir)

                self.assertEqual(len(resultados), 1)
                self.assertEqual(resultados[0]["slug"], "test_hdri")
                self.assertEqual(resultados[0]["tipo"], "hdri")
                self.assertEqual(resultados[0]["licencia"], "CC0 1.0")

    def test_escribir_licencias_json(self):
        """Debe escribir licencias.json con licencia CC0 y URL de origen."""
        with tempfile.TemporaryDirectory() as d:
            licencias = [
                {"slug": "test_hdri", "licencia": "CC0 1.0", "fuente": "https://polyhaven.com/a/test_hdri"},
                {"slug": "test_model", "licencia": "CC0 1.0", "fuente": "https://polyhaven.com/a/test_model"},
            ]
            AP.escribir_licencias(licencias, d)
            lic_path = os.path.join(d, "licencias.json")
            self.assertTrue(os.path.exists(lic_path))
            with open(lic_path, encoding="utf-8") as f:
                data = json.load(f)
            self.assertEqual(len(data), 2)
            self.assertEqual(data[0]["licencia"], "CC0 1.0")

    def test_crear_indice_drive_con_miniaturas(self):
        """Debe crear índice en Drive con miniaturas ligeras y CSV/JSON."""
        with tempfile.TemporaryDirectory() as d:
            drive_out = os.path.join(d, "drive")
            os.makedirs(drive_out, exist_ok=True)

            hechos = [
                {"slug": "kiara_1_dawn", "tipo": "hdri", "res": "2k", "escena": "esc01", "uso": "fondo", "ruta": "hdris/kiara_1_dawn", "archivos": 1},
                {"slug": "wooden_table_02", "tipo": "model", "res": "1k", "escena": "esc02", "uso": "mesa", "ruta": "models/wooden_table_02", "archivos": 1},
            ]
            with mock.patch("assets_produccion.bajar_miniatura") as m_mini:
                m_mini.return_value = True
                AP.crear_indice_drive(hechos, drive_out, "PAZ1202", 3, "06 Assets")

            # Verificar archivos generados
            self.assertTrue(os.path.exists(os.path.join(drive_out, "inventario.json")))
            self.assertTrue(os.path.exists(os.path.join(drive_out, "inventario.csv")))
            self.assertTrue(os.path.exists(os.path.join(drive_out, "licencias.json")))
            self.assertTrue(os.path.exists(os.path.join(drive_out, "indice.md")))

            with open(os.path.join(drive_out, "inventario.json"), encoding="utf-8") as f:
                inv = json.load(f)
            self.assertEqual(len(inv), 2)

    def test_escribir_pendientes_md_con_no_cc0(self):
        """Debe escribir pendientes.md listando assets no-CC0 para decisión de Maggasukha."""
        with tempfile.TemporaryDirectory() as d:
            no_cc0 = {
                "tipografias": [{"familia": "CustomFont", "licencia": "Comercial", "uso": "títulos"}],
                "audio": [{"descripcion": "música épica", "fuente_sugerida": "Artlist", "licencia": "Suscripción", "escena": "esc01"}],
                "capturas_os": [{"pantalla": "Dashboard", "accion": "navegar", "escena": "esc02"}],
            }
            AP.escribir_pendientes(no_cc0, d)
            pend_path = os.path.join(d, "pendientes.md")
            self.assertTrue(os.path.exists(pend_path))
            with open(pend_path, encoding="utf-8") as f:
                content = f.read()
            self.assertIn("CustomFont", content)
            self.assertIn("Artlist", content)
            self.assertIn("Dashboard", content)
            self.assertIn("Maggasukha", content)  # Debe mencionar que decide Maggasukha

    def test_estructura_carpeta_maggabox(self):
        """Debe crear la estructura correcta en la Maggabox: <proyecto>/06 Assets…/polyhaven/<tipo>/<nombre>."""
        with tempfile.TemporaryDirectory() as d:
            proyecto = "PAZ1202"
            caso = 3
            etapa = "06 Assets"
            base = AP.ruta_maggabox(proyecto, caso, etapa, d)
            expected = os.path.join(d, "PAZ1202", "03", "06 Assets", "Material de producción", "polyhaven")
            self.assertEqual(base, expected)

    def test_filtrar_solo_cc0(self):
        """Debe separar assets CC0 (Poly Haven) de los que no lo son."""
        man = {
            "polyhaven": [{"slug": "test", "tipo": "hdris", "res": "2k"}],
            "tipografias": [{"familia": "Font", "licencia": "OFL"}],
            "audio": [{"descripcion": "music", "licencia": "Commercial"}],
        }
        polyhaven, no_cc0 = AP.separar_cc0(man)
        self.assertEqual(len(polyhaven), 1)
        self.assertIn("tipografias", no_cc0)
        self.assertIn("audio", no_cc0)
        self.assertNotIn("polyhaven", no_cc0)


class UtilidadesPurasTests(unittest.TestCase):
    """Pruebas de funciones puras (sin I/O ni red)."""

    def test_seguro_nombre_archivo(self):
        """Nombres de archivo seguros para rutas."""
        self.assertEqual(AP.seguro("Kiara 1 Dawn!"), "Kiara_1_Dawn")
        self.assertEqual(AP.seguro("wooden_table_02"), "wooden_table_02")
        self.assertEqual(AP.seguro(""), "x")

    def test_normalizar_tipo_api(self):
        """Normalización de tipos de API a canónicos."""
        self.assertEqual(AP._normalizar_tipo("hdris"), "hdri")
        self.assertEqual(AP._normalizar_tipo("textures"), "texture")
        self.assertEqual(AP._normalizar_tipo("models"), "model")
        self.assertEqual(AP._normalizar_tipo("otro"), "otro")


if __name__ == "__main__":
    unittest.main()
