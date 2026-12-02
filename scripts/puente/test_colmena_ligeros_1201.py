"""Pruebas puras para agentes ligeros en colmena (COL1201F) — sin red, sin SSH, sin credenciales."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import colmena_logica as C  # noqa: E402

HERR = {h: True for h in C.HERRAMIENTAS}


def aparato(**k):
    base = {"so": "linux", "medio_app": "terminal", "herramientas": HERR, "ram_total_mb": 8192,
            "nucleos": 4, "disco_libre_gb": 40}
    base.update(k)
    return base


class AgentesLigeros(unittest.TestCase):
    """Dispositivos con < 6 GB RAM: agentes ligeros que no necesitan tsc."""

    def test_maggabox_3_9_gb_apto_con_dos_ligeros(self):
        """Maggabox (Debian 13, 4 núcleos, 3,9 GB RAM) → apto con 2 agentes ligeros."""
        r = C.capacidad_contenedor(aparato(ram_total_mb=3900, nucleos=4, disco_libre_gb=20))
        self.assertTrue(r["apto"])
        self.assertEqual(r["agentes"], 2)
        self.assertIn("ligeros", r["motivo"].lower())
        self.assertEqual(r["tipos_tarea"], ["scripts/**/*.py", "*.md", "*.json", "*.sh"])

    def test_1_gb_no_apto(self):
        """1 GB RAM → no apto (ni para agentes ligeros)."""
        r = C.capacidad_contenedor(aparato(ram_total_mb=1024))
        self.assertFalse(r["apto"])
        self.assertEqual(r["agentes"], 0)

    def test_2_5_gb_un_ligero(self):
        """2,5 GB RAM → 1 agente ligero (1 por cada 1,2 GB libres)."""
        r = C.capacidad_contenedor(aparato(ram_total_mb=2500, nucleos=2))
        self.assertTrue(r["apto"])
        self.assertEqual(r["agentes"], 1)
        self.assertIn("ligero", r["motivo"].lower())

    def test_4_8_gb_dos_ligeros_maximo(self):
        """4,8 GB RAM → 2 agentes ligeros (máximo 2)."""
        r = C.capacidad_contenedor(aparato(ram_total_mb=4800, nucleos=4))
        self.assertTrue(r["apto"])
        self.assertEqual(r["agentes"], 2)

    def test_6_gb_o_mas_usa_regla_normal(self):
        """6 GB o más → usa la regla normal (no agentes ligeros)."""
        r = C.capacidad_contenedor(aparato(ram_total_mb=6144, nucleos=4))
        self.assertTrue(r["apto"])
        self.assertGreaterEqual(r["agentes"], 2)
        self.assertNotIn("ligero", r["motivo"].lower())

    def test_tipos_tarea_incluye_solo_los_permitidos(self):
        """La lista de tipos de tarea solo incluye archivos que no necesitan tsc."""
        r = C.capacidad_contenedor(aparato(ram_total_mb=3900))
        self.assertEqual(r["tipos_tarea"], ["scripts/**/*.py", "*.md", "*.json", "*.sh"])

    def test_motivo_en_una_frase(self):
        """El motivo es una frase explicativa."""
        r = C.capacidad_contenedor(aparato(ram_total_mb=3900))
        self.assertIsInstance(r["motivo"], str)
        self.assertGreater(len(r["motivo"]), 10)
        self.assertTrue(r["motivo"].endswith(".") or r["motivo"].endswith("."))

    def test_falta_vacia_para_maggabox(self):
        """Maggabox con herramientas completas → falta vacía."""
        r = C.capacidad_contenedor(aparato(ram_total_mb=3900))
        self.assertEqual(r["falta"], [])


if __name__ == "__main__":
    unittest.main()
