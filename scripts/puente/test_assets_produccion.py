"""MAT1201A: pruebas de assets_produccion.py (descarga Poly Haven a Maggabox, licencias.json, índice).

Pruebas sin red: se inyectan los mocks de la API de Poly Haven.
"""
import json
import os
import tempfile
import unittest
from unittest import mock

import assets_produccion as AP


class TestInventarioAssets(unittest.TestCase):
    """Las tareas cerradas indican qué assets bajar."""

    def test_extraer_hdri_del_plan_06(self):
        """Un plan con '06 Assets' puede listar HDRI a bajar."""
        plan = {
            "etapas": [0, 1, 2, 3, 6],
            "entregables": {
                "06": {
                    "hdri": ["venice_sunset_4k", "forest_ambience_2k"],
                    "texturas": [],
                    "modelos": []
                }
            }
        }
        inventario = AP.inventario_de(plan, "hdri")
        self.assertEqual(len(inventario), 2)
        self.assertIn("venice_sunset_4k", inventario)
        self.assertIn("forest_ambience_2k", inventario)

    def test_extraer_texturas_del_plan_06(self):
        """Los assets de texturas incluyen el nombre y resolución."""
        plan = {
            "entregables": {
                "06": {
                    "hdri": [],
                    "texturas": [
                        {"id": "concrete_floor_1k", "tipo": "texture"},
                        {"id": "brick_wall_2k", "tipo": "texture"}
                    ],
                    "modelos": []
                }
            }
        }
        inventario = AP.inventario_de(plan, "texturas")
        self.assertEqual(len(inventario), 2)

    def test_extraer_modelos_del_plan_06(self):
        """Los assets de modelos incluyen los IDs a bajar."""
        plan = {
            "entregables": {
                "06": {
                    "hdri": [],
                    "texturas": [],
                    "modelos": ["chair_poly_4k", "table_wood_2k"]
                }
            }
        }
        inventario = AP.inventario_de(plan, "modelos")
        self.assertEqual(len(inventario), 2)

    def test_plan_sin_06_assets_devuelve_vacio(self):
        """Si el plan no incluye '06 Assets', el inventario está vacío."""
        plan = {"etapas": [0, 1, 2, 3]}
        inventario = AP.inventario_de(plan, "hdris")
        self.assertEqual(inventario, [])


class TestLicenciasJSON(unittest.TestCase):
    """Licencias.json con metadata de cada asset descargado."""

    def test_crear_licencias_json(self):
        """Se crea licencias.json con entradas para cada asset."""
        with tempfile.TemporaryDirectory() as d:
            assets_info = [
                {
                    "id": "test_hdri",
                    "tipo": "hdri",
                    "licencia": "CC0",
                    "url_origen": "https://polyhaven.com/a/test_hdri",
                    "archivos": {"hdri.exr": "/ruta/test_hdri.exr"}
                }
            ]
            ruta = AP.crear_licencias_json(assets_info, d)
            self.assertTrue(ruta.endswith("licencias.json"))
            with open(ruta, encoding="utf-8") as f:
                data = json.load(f)
            self.assertIn("assets", data)
            self.assertEqual(len(data["assets"]), 1)
            self.assertEqual(data["assets"][0]["id"], "test_hdri")
            self.assertEqual(data["assets"][0]["licencia"], "CC0")
            self.assertEqual(data["assets"][0]["url_origen"], "https://polyhaven.com/a/test_hdri")
            self.assertIn("creado", data)
            self.assertIn("assets", data)

    def test_licencias_incluye_categoria(self):
        """Cada entrada incluye la categoría del asset."""
        with tempfile.TemporaryDirectory() as d:
            assets_info = [
                {"id": "hdri_1", "tipo": "hdri", "licencia": "CC0", "url_origen": "https://polyhaven.com/a/hdri_1",
                 "archivos": {}, "categoria": "outdoor"}
            ]
            ruta = AP.crear_licencias_json(assets_info, d)
            with open(ruta, encoding="utf-8") as f:
                data = json.load(f)
            self.assertEqual(data["assets"][0]["categoria"], "outdoor")


class TestIndexDrive(unittest.TestCase):
    """Índice con miniaturas ligeras para Drive."""

    def test_crear_indice_con_assets(self):
        """El índice lista todos los assets con sus rutas y miniaturas."""
        with tempfile.TemporaryDirectory() as d:
            assets_descargados = [
                {
                    "id": "test_hdri",
                    "tipo": "hdri",
                    "ruta_local": os.path.join(d, "polyhaven/hdri/test_hdri.exr"),
                    "miniatura": os.path.join(d, "miniaturas/test_hdri.jpg")
                }
            ]
            # Crear archivos de prueba
            os.makedirs(os.path.join(d, "polyhaven/hdri"), exist_ok=True)
            os.makedirs(os.path.join(d, "miniaturas"), exist_ok=True)
            open(assets_descargados[0]["ruta_local"], "w").close()
            open(assets_descargados[0]["miniatura"], "w").close()

            indice = AP.crear_indice(assets_descargados, d)
            self.assertIn("assets", indice)
            self.assertEqual(len(indice["assets"]), 1)
            self.assertEqual(indice["assets"][0]["id"], "test_hdri")
            self.assertIn("ruta", indice["assets"][0])

    def test_indice_sin_assets(self):
        """El índice vacío tiene lista de assets vacía."""
        with tempfile.TemporaryDirectory() as d:
            indice = AP.crear_indice([], d)
            self.assertEqual(indice["assets"], [])


class TestRutasMaggabox(unittest.TestCase):
    """Rutas en Maggabox: <proyecto>/06 Assets/polyhaven/<tipo>/<nombre>."""

    def test_ruta_para_hdri_en_maggabox(self):
        """HDRI van a polyhaven/hdri/<nombre>."""
        ruta = AP.ruta_maggabox("/maggabox", 3, "hdri", "test_hdri")
        self.assertIn("03", ruta)
        self.assertIn("06 Assets", ruta)
        self.assertIn("polyhaven/hdri", ruta)
        self.assertIn("test_hdri", ruta)

    def test_ruta_para_textura_en_maggabox(self):
        """Texturas van a polyhaven/texture/<nombre>."""
        ruta = AP.ruta_maggabox("/maggabox", 3, "texture", "concrete_floor")
        self.assertIn("polyhaven/texture", ruta)

    def test_ruta_para_modelo_en_maggabox(self):
        """Modelos van a polyhaven/model/<nombre>."""
        ruta = AP.ruta_maggabox("/maggabox", 3, "model", "chair_poly")
        self.assertIn("polyhaven/model", ruta)


class TestDescargaConGancho(unittest.TestCase):
    """Pasada() con try/except para manejar fallos de red."""

    def test_pasada_descarga_assets_exitosa(self):
        """Una pasada descarga todos los assets del inventario."""
        with tempfile.TemporaryDirectory() as d:

            def mock_descargar(url):
                nombre = os.path.basename(url.split("?")[0])
                ruta = os.path.join(d, nombre)
                with open(ruta, "w") as f:
                    f.write("fake content")
                return ruta

            mock_polyhaven = {
                "obtener_info": mock.Mock(side_effect=lambda x: {
                    "id": x, "type": "hdris", "name": f"HDRI {x}",
                    "files": {"hdri": {"1k": {"url": f"https://test.com/{x}.exr"}}},
                    "categories": ["outdoor"]
                }),
                "obtener_archivos": mock.Mock(return_value={"hdri": {"1k": {"url": "https://test.com/hdri.exr"}}}),
                "descargar_archivo": mock_descargar
            }

            resultados = AP.pasar_a_maggabox(
                inventario=["hdri_1", "hdri_2"],
                tipo="hdri",
                proyecto=3,
                capa_mb=d,
                resolucion="1k",
                polyhaven=mock_polyhaven
            )

            self.assertEqual(len(resultados["exitosos"]), 2)
            self.assertEqual(len(resultados["fallidos"]), 0)


class TestProduccionAssets(unittest.TestCase):
    """Integración: pasar etapa 06 → descargar assets → crear licencias.json e índice."""

    def test_pasar_06_cierra_con_licencias_y_indice(self):
        """Al cerrar '06 Assets', se genera licencias.json e índice."""
        with tempfile.TemporaryDirectory() as d:
            plan = {
                "casos": [3],
                "etapas": [0, 1, 2, 3, 6],
                "entregables": {
                    "06": {
                        "hdri": ["test_hdri"],
                        "texturas": [],
                        "modelos": []
                    }
                }
            }

            def mock_descargar(url):
                nombre = os.path.basename(url.split("?")[0])
                ruta = os.path.join(d, nombre)
                with open(ruta, "w") as f:
                    f.write("fake content")
                return ruta

            mock_polyhaven = {
                "obtener_info": mock.Mock(return_value={
                    "id": "test_hdri", "type": "hdris", "name": "Test HDRI",
                    "files": {"hdri": {"1k": {"url": "https://test.com/test_hdri.exr"}}},
                    "categories": ["outdoor"]
                }),
                "obtener_archivos": mock.Mock(return_value={"hdri": {"1k": {"url": "https://test.com/test_hdri.exr"}}}),
                "descargar_archivo": mock_descargar
            }

            resultados = AP.pasar_a_maggabox(
                inventario=plan["entregables"]["06"]["hdri"],
                tipo="hdri",
                proyecto=3,
                capa_mb=d,
                resolucion="1k",
                polyhaven=mock_polyhaven
            )

            self.assertEqual(len(resultados["exitosos"]), 1)
            self.assertTrue(resultados["licencias_path"].endswith("licencias.json"))


if __name__ == "__main__":
    unittest.main()