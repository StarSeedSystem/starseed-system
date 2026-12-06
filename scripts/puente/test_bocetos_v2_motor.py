"""Tests TDD para bocetos_v2_motor.py (ARS1205F2-d1).

Correcciones de dirección para P02, P03, P05, P06, P07, P09, P10.
"""
import json
import os
import math
import unittest
from unittest import mock

import bocetos_v2_motor as B


class TestParametrosEscapes(unittest.TestCase):
    def test_kelvin_rgb_devuelve_color_valido(self):
        """La tabla KELVIN debe devolver colores RGB válidos entre 0 y 1."""
        for k in [1900, 2700, 2800, 3000, 3600, 4200, 5200, 5600, 6200]:
            r, g, b = B.kelvin_rgb(k)
            self.assertTrue(0 <= r <= 1, f"R={r} para K={k}")
            self.assertTrue(0 <= g <= 1, f"G={g} para K={k}")
            self.assertTrue(0 <= b <= 1, f"B={b} para K={k}")

    def test_fortuna_horarios_sunrise_alanea(self):
        """P05 y P10 usan HDRI con hora dorada (sunrise/sunrise golden hour)."""
        hdri_fruto = "sunrise_golden_hour_01"
        self.assertTrue(
            B.verificar_hdri_hora_dorada(hdri_fruto, "P05"),
            "P05 debe usar HDRI de hora dorada para amanecer"
        )

    def test_fortuna_horarios_interior_caleido(self):
        """P02 usan luz interior cálida 2700-3000K."""
        mat_papel = B.crear_material_principled("papel", "#F3EDE0")
        B.agregar_luz_interior_caleida(
            mat=mat_papel,
            kelvin=2800,
            nombre="luz_semilla_2800K"
        )
        emission = B.obtener_emision_luz(mat_papel)
        self.assertIsNotNone(emission)


class TestCoherenciaLugar(unittest.TestCase):
    def test_p06_biblioteca_en_interior(self):
        """P06 biblioteca debe estar en interior o pórtico, no estanterías sueltas."""
        escena = B.escena_fruto_biblioteca({}, "")
        biblioteca_pos = B.obtener_posicion_principal(escena)
        z_min = biblioteca_pos.get("z_min", 10)
        techo = biblioteca_pos.get("techo", 0)
        self.assertGreaterEqual(
            z_min, 0.5,
            "P06: biblioteca debe estar sobre el suelo, no flotando"
        )
        self.assertGreater(
            techo - z_min, 1.0,
            "P06: debe tener techo o techo de pórtico"
        )


class TestPortalesP07(unittest.TestCase):
    def test_portales_muestran_interfaz_real(self):
        """P07: los tres portales deben mostrar contenido real del OS, no marcos vacíos."""
        sc = mock.MagicMock()
        escena = B.escena_mente_trinidad({}, "", con_contenido_os=True)
        portales = B.listar_portales(escena)
        self.assertEqual(len(portales), 3, "P07 debe tener 3 portales")
        for portal in portales:
            self.assertTrue(
                portal.get("contiene_contenido"),
                f"Portal {portal.get('nombre')} no debe estar vacío"
            )
            self.assertIn(
                portal.get("material_nucleo", ""),
                ["cristal_real", "glassmorphism_contenido"],
                f"Portal {portal.get('nombre')} debe usar cristal real con contenido"
            )


class TestNucleoCristalReal(unittest.TestCase):
    def test_p03_nucleo_transmission_cauticas(self):
        """P03: núcleo de cristal debe usar Transmission y cáusticas, no icosfera plana."""
        mat = B.crear_material_principio_transmission(
            "nucleo_p03",
            color="#7C3AED",
            transmission=0.65,
            transmission_ior=1.45
        )
        self.assertTrue(
            B.verificar_transmission_cautica(mat),
            "P03 nucleo debe tener Transmission activado"
        )
        self.assertTrue(
            B.verificar_caracteristicas_cristal(mat),
            "P03 nucleo debe tener características de cristal real (causticas, IOR)"
        )

    def test_p09_nucleo_transmission_cauticas(self):
        """P09: núcleo de cristal similar a P03."""
        mat = B.crear_material_principio_transmission(
            "nucleo_p09",
            color="#007FFF",
            transmission=0.80,
            transmission_ior=1.48
        )
        self.assertTrue(
            B.verificar_transmission_cautica(mat),
            "P09 nucleo debe tener Transmission activado"
        )


class TestFiltrosHamilton(unittest.TestCase):
    def test_mapa_tactil_visible(self):
        """P02: mapa táctil y filamentos deben verse en la escena."""
        sc = mock.MagicMock()
        escena = B.escena_semilla_estudio({}, "")
        objetos_visibles = B.obtener_objetos_visibles(escena)
        nombres_visibles = [o.get("nombre") for o in objetos_visibles]
        self.assertIn("mapa_tactil", nombres_visibles,
                      "P02 debe tener mapa táctil visible")
        self.assertIn("filamento_1", nombres_visibles,
                      "P02 debe tener filamento visible")
        self.assertIn("filamento_2", nombres_visibles,
                      "P02 debe tener segundo filamento visible")


class TestSiluetaSinNombre(unittest.TestCase):
    def test_sin_nombres_en_texto_en_geometria(self):
        """Ningún panel debe mostrar nombres de personas en pantalla."""
        for panel_id in ["P02", "P03", "P05", "P06", "P07", "P09", "P10"]:
            escena = B.obtener_escena_corregida(panel_id)
            nombres_en_texto = B.buscar_nombres_en_geometria(escena)
            self.assertEqual(
                len(nombres_en_texto), 0,
                f"{panel_id}: No debe haber nombres de personas en geometría 3D"
            )

    def test_maniquies_sin_rostro(self):
        """Maniquíes/articulaciones deben ser siluetas sin rostro ni rasgos personales."""
        for panel_id in ["P02", "P03", "P05", "P06", "P07", "P09", "P10"]:
            maniquies = B.extraer_maniquies_escena(panel_id)
            for m in maniquies:
                self.assertIsNone(
                    m.get("texture_facial"),
                    f"{panel_id}: maniquí no debe tener textura facial"
                )
                self.assertNotIn(
                    "cara", m.get("nombre", "").lower(),
                    f"{panel_id}: nombre no debe ser 'cara' ni derivado"
                )


class TestFormatosResolucion(unittest.TestCase):
    def test_dimensiones_16x9_p02_p10(self):
        """P02 y P10 en formato 16:9 (landscape)."""
        for panel_id in ["P02", "P10"]:
            dim = B.obtener_dimensiones_panel(panel_id)
            ratio = dim[0] / dim[1]
            self.assertAlmostEqual(ratio, 16/9, places=1,
                                   msg=f"{panel_id} debe ser 16:9")

    def test_dimensiones_9x16_p06_p07(self):
        """P06, P07 en formato 9:16 (portrait)."""
        for panel_id in ["P06", "P07"]:
            dim = B.obtener_dimensiones_panel(panel_id)
            ratio = dim[1] / dim[0]
            self.assertAlmostEqual(ratio, 9/16, places=1,
                                   msg=f"{panel_id} debe ser 9:16")

    def test_dimensiones_4_5_p03_p05_p09(self):
        """P03, P05, P09 en formato 4:5 (vertical cuadrado)."""
        for panel_id in ["P03", "P05", "P09"]:
            dim = B.obtener_dimensiones_panel(panel_id)
            ratio = dim[1] / dim[0]
            self.assertAlmostEqual(ratio, 4/5, places=1,
                                   msg=f"{panel_id} debe ser 4:5")


if __name__ == "__main__":
    unittest.main()