#!/usr/bin/env python3
"""Pruebas de capacidad_contenedor con agentes ligeros para aparatos con <6 GB RAM (COL1201F)."""
import json
import os
import sys
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import colmena_logica as L  # noqa: E402


class TestCapacidadLigeros(unittest.TestCase):
    """Pruebas para capacidad_contenedor con agentes ligeros."""

    def test_maggabox_3_9gb_ram_tarea_ligera(self):
        """Maggabox Debian 13, 4 núcleos, 3.9 GB RAM con tarea ligera debe ser apto con 1 agente."""
        cap = {
            "so": "linux",
            "ram_total_mb": 3900,
            "nucleos": 4,
            "disco_libre_gb": 50,
            "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
            "archivos": [
                {"nombre": "tarea.py", "ruta": "scripts/test.py"},
                {"nombre": "README.md", "ruta": "docs/README.md"},
            ]
        }
        d = L.capacidad_contenedor(cap)
        self.assertEqual(d["apto"], True, f"Expected apto=True, got: {d}")
        self.assertEqual(d["agentes"], 1, f"Expected 1 agente, got: {d}")
        self.assertIn("ligero", d["motivo"], f"Expected motivo to mention 'ligero', got: {d}")

    def test_maggabox_3_9gb_ram_tarea_no_ligera(self):
        """Maggabox con 3.9 GB RAM y tarea que necesita tsc debe NO ser apto."""
        cap = {
            "so": "linux",
            "ram_total_mb": 3900,
            "nucleos": 4,
            "disco_libre_gb": 50,
            "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
            "archivos": [
                {"nombre": "componente.tsx", "ruta": "src/lib/component.tsx"},
                {"nombre": "page.tsx", "ruta": "src/app/page.tsx"},
            ]
        }
        d = L.capacidad_contenedor(cap)
        self.assertEqual(d["apto"], False, f"Expected apto=False, got: {d}")
        self.assertIn("6 GB", d["motivo"], f"Expected motivo to mention '6 GB', got: {d}")

    def test_maggabox_3_9gb_ram_solo_sh_files(self):
        """Maggabox con tareas solo .sh debe ser apto con agentes ligeros."""
        cap = {
            "so": "linux",
            "ram_total_mb": 3900,
            "nucleos": 4,
            "disco_libre_gb": 50,
            "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
            "archivos": [
                {"nombre": "setup.sh", "ruta": "scripts/setup.sh"},
                {"nombre": "start.sh", "ruta": "scripts/start.sh"},
            ]
        }
        d = L.capacidad_contenedor(cap)
        self.assertEqual(d["apto"], True, f"Expected apto=True, got: {d}")
        self.assertEqual(d["agentes"], 1, f"Expected 1 agente, got: {d}")

    def test_maggabox_3_9gb_ram_solo_json(self):
        """Maggabox con tareas solo .json debe ser apto con agentes ligeros."""
        cap = {
            "so": "linux",
            "ram_total_mb": 3900,
            "nucleos": 4,
            "disco_libre_gb": 50,
            "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
            "archivos": [
                {"nombre": "datos.json", "ruta": "config/datos.json"},
            ]
        }
        d = L.capacidad_contenedor(cap)
        self.assertEqual(d["apto"], True, f"Expected apto=True, got: {d}")
        self.assertEqual(d["agentes"], 1, f"Expected 1 agente, got: {d}")

    def test_maggabox_3_9gb_ram_con_md_files(self):
        """Maggabox con tareas .md debe ser apto con agentes ligeros."""
        cap = {
            "so": "linux",
            "ram_total_mb": 3900,
            "nucleos": 4,
            "disco_libre_gb": 50,
            "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
            "archivos": [
                {"nombre": "CHANGELOG.md", "ruta": "docs/CHANGELOG.md"},
            ]
        }
        d = L.capacidad_contenedor(cap)
        self.assertEqual(d["apto"], True, f"Expected apto=True, got: {d}")
        self.assertEqual(d["agentes"], 1, f"Expected 1 agente, got: {d}")

    def test_1gb_ram_no_ligera_ino_apto(self):
        """1 GB RAM con tarea no ligera debe NO ser apto."""
        cap = {
            "so": "linux",
            "ram_total_mb": 1024,
            "nucleos": 2,
            "disco_libre_gb": 50,
            "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
            "archivos": [
                {"nombre": "componente.tsx", "ruta": "src/lib/component.tsx"},
            ]
        }
        d = L.capacidad_contenedor(cap)
        self.assertEqual(d["apto"], False, f"Expected apto=False, got: {d}")

    def test_5gb_ram_con_tareas_ligeras(self):
        """5 GB RAM con tareas ligeras debe ser apto con agentes ligeros."""
        cap = {
            "so": "linux",
            "ram_total_mb": 5000,
            "nucleos": 4,
            "disco_libre_gb": 50,
            "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
            "archivos": [
                {"nombre": "script.py", "ruta": "scripts/script.py"},
            ]
        }
        d = L.capacidad_contenedor(cap)
        self.assertEqual(d["apto"], True, f"Expected apto=True, got: {d}")
        self.assertIn("ligero", d["motivo"], f"Expected motivo to mention 'ligero', got: {d}")

    def test_8gb_ram_tarea_normal_sigue_siendo_3_agentes(self):
        """8 GB RAM (8192 MB) con tarea normal sigue siendo 3 agentes (sin cambio en caso normal)."""
        cap = {
            "so": "linux",
            "ram_total_mb": 8192,
            "nucleos": 8,
            "disco_libre_gb": 100,
            "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
            "archivos": [
                {"nombre": "componente.tsx", "ruta": "src/lib/component.tsx"},
            ]
        }
        d = L.capacidad_contenedor(cap)
        self.assertEqual(d["apto"], True, f"Expected apto=True, got: {d}")
        self.assertEqual(d["agentes"], 3, f"Expected 3 agentes, got: {d}")

    def test_maggabox_android_1_agente_ligero(self):
        """Android con 3.9 GB RAM y tarea ligera debe tener 1 agente ligero."""
        cap = {
            "so": "android",
            "ram_total_mb": 3900,
            "nucleos": 4,
            "disco_libre_gb": 50,
            "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
            "archivos": [
                {"nombre": "tarea.py", "ruta": "scripts/tarea.py"},
            ]
        }
        d = L.capacidad_contenedor(cap)
        self.assertEqual(d["apto"], True, f"Expected apto=True, got: {d}")
        self.assertEqual(d["agentes"], 1, f"Expected 1 agente, got: {d}")
        self.assertIn("Android", d["motivo"], f"Expected motivo to mention 'Android', got: {d}")

    def test_maggabox_sin_archivos_tarea_ligera_por_defecto(self):
        """Maggabox sin especificar archivos debe considerar la tarea como ligera por defecto."""
        cap = {
            "so": "linux",
            "ram_total_mb": 3900,
            "nucleos": 4,
            "disco_libre_gb": 50,
            "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
        }
        d = L.capacidad_contenedor(cap)
        self.assertEqual(d["apto"], True, f"Expected apto=True, got: {d}")
        self.assertEqual(d["agentes"], 1, f"Expected 1 agente, got: {d}")


if __name__ == "__main__":
    unittest.main()
