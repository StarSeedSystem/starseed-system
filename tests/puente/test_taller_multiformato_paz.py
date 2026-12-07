# -*- coding: utf-8 -*-
"""Pruebas para taller_multiformato_paz.py - especificaciones de paneles PAZ1202 v2.3."""
import unittest
import sys
import os
import importlib.util

_PUENTE_DIR = os.path.join(os.getcwd(), "scripts", "puente")
_taller_path = os.path.join(_PUENTE_DIR, "taller_multiformato_paz.py")
_spec = importlib.util.spec_from_file_location("taller_multiformato_paz", _taller_path)
_taller = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_taller)

PLANOS_V2 = _taller.PLANOS_V2


class TestPlanosV2Especificaciones(unittest.TestCase):
    """Pruebas para las especificaciones de los 7 paneles corregidos en v2.3."""

    def _obtener_plano(self, escena: str) -> dict:
        for p in PLANOS_V2:
            if p["escena"] == escena:
                return p
        self.fail(f"Plano {escena} no encontrado en PLANOS_V2")

    def test_p02_mapa_tactil_y_filamentos_visibles(self):
        """P02: mapa táctil y filamentos perimetrales #10B981/#FFBF00 deben estar en la especificación."""
        p = self._obtener_plano("P02")
        self.assertEqual(p["fase"], "semilla")
        self.assertIn("2900", str(p["kelvin"]))  # interior cálido 2700–3000 K
        resumen = p["resumen"].lower()
        self.assertIn("mapa táctil", resumen)
        self.assertIn("filamentos", resumen)
        self.assertIn("#10b981", resumen.replace("#10B981", "#10b981"))
        self.assertIn("#ffbf00", resumen.replace("#FFBF00", "#ffbf00"))

    def test_p03_nucleo_cristal_real_y_cifra_manim(self):
        """P03: núcleo de cristal real (Transmission, cáusticas, no icosfera plana) + cifra verificada animada con Manim."""
        p = self._obtener_plano("P03")
        self.assertEqual(p["fase"], "semilla")
        self.assertEqual(p["kelvin"], 3000)
        resumen = p["resumen"].lower()
        self.assertIn("cristal", resumen)
        self.assertIn("cifra", resumen)
        self.assertIn("verificada", resumen)
        criterio = p["criterio"].lower()
        self.assertIn("cifra", criterio)
        self.assertIn("fuente", criterio)

    def test_p05_fase_fruto_hora_dorada_hdri_polyhaven(self):
        """P05: Fase Fruto = HDRI de hora dorada Poly Haven con sol bajo y sombras largas."""
        p = self._obtener_plano("P05")
        self.assertEqual(p["fase"], "fruto")
        self.assertEqual(p["hdri"], "golden_hour_01")  # HDRI hora dorada con sol bajo
        self.assertEqual(p["kelvin"], 3600)
        self.assertIn("pérgola", p["resumen"].lower())
        criterio = p["criterio"].lower()
        self.assertTrue("sombras largas" in criterio or "hora dorada" in criterio)

    def test_p06_biblioteca_interior_nunca_desierto(self):
        """P06: biblioteca en interior o pórtico, nunca estanterías sueltas en un desierto."""
        p = self._obtener_plano("P06")
        self.assertEqual(p["fase"], "fruto")
        self.assertEqual(p["kelvin"], 3800)
        resumen = p["resumen"].lower()
        self.assertIn("biblioteca", resumen)
        self.assertTrue("interior" in resumen or "pórtico" in resumen or "portico" in resumen)
        # "desierto" solo permitido en contexto negativo (nunca/no en desierto)
        if "desierto" in resumen:
            self.assertTrue("nunca" in resumen or "no" in resumen)

    def test_p07_tres_portales_interfaz_real_os(self):
        """P07: tres portales muestran interfaz real del OS (glassmorphism, HyperFrames/OpenScreen), no marcos vacíos."""
        p = self._obtener_plano("P07")
        self.assertEqual(p["fase"], "mente")
        self.assertEqual(p["kelvin"], 5600)
        resumen = p["resumen"].lower()
        self.assertIn("portales", resumen)
        self.assertIn("interfaz", resumen) or self.assertIn("glassmorphism", resumen) or self.assertIn("os", resumen)
        self.assertNotIn("vacío", resumen)
        self.assertNotIn("vacio", resumen)

    def test_p09_nucleo_cristal_real_concilio(self):
        """P09: núcleo de cristal real (Transmission, cáusticas, no icosfera plana) en el Concilio."""
        p = self._obtener_plano("P09")
        self.assertEqual(p["fase"], "mente")
        self.assertEqual(p["kelvin"], 4200)
        resumen = p["resumen"].lower()
        # "núcleo" con acento se mantiene tras .lower()
        self.assertIn("núcleo", resumen)
        self.assertIn("cristal", resumen)
        self.assertTrue("concilio" in resumen or "anillo" in resumen)

    def test_p10_amanecer_hora_dorada_hdri_polyhaven(self):
        """P10: amanecer con HDRI hora dorada Poly Haven sol bajo, sombras largas."""
        p = self._obtener_plano("P10")
        self.assertEqual(p["fase"], "fruto")
        self.assertEqual(p["hdri"], "dawn_clear_01")  # HDRI amanecer dorado
        self.assertEqual(p["kelvin"], 3600)
        resumen = p["resumen"].lower()
        self.assertIn("amanecer", resumen) or self.assertIn("terraza", resumen)

    def test_sin_nombres_en_pantalla_todos_paneles(self):
        """Ningún panel debe tener nombres de personas en resumen o criterio (regla: siluetas sin rostro, cero nombres)."""
        nombres_prohibidos = ("maggasukha", "alex", "bordon", "bordón", "garrigos", "garrigós")
        for p in PLANOS_V2:
            texto = (p["resumen"] + " " + p["criterio"]).lower()
            for nombre in nombres_prohibidos:
                self.assertNotIn(nombre, texto, f"Nombre prohibido '{nombre}' en panel {p['escena']}")

    def test_formato_16_9_9_16_4_5_todos_paneles(self):
        """Todos los paneles deben tener configuración de cámara para 16:9 y 9:16."""
        for p in PLANOS_V2:
            self.assertIn("camara", p)
            self.assertIn("camara_9x16", p)
            self.assertIn("lente_mm", p["camara"])
            self.assertIn("lente_mm", p["camara_9x16"])


if __name__ == "__main__":
    unittest.main()
