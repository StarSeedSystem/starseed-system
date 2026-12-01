#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de a1_bonsai (SRV1201B): el servidor Bonsai de la malla en la A1.

Simulación TOTAL: sin red, sin Hugging Face, sin SSH, sin la A1, sin systemd, sin credos.
Solo se prueban las costuras PURAS (memoria, sugerencia 27B, decisión, salud, argumentos,
unidad systemd) y que el lanzador escucha solo en 127.0.0.1 y no escribe claves.
"""
import os
import re
import sys
import unittest

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import a1_bonsai as B  # noqa: E402


class MemoriaLibre(unittest.TestCase):
    def test_memavailable_en_gb(self):
        self.assertAlmostEqual(B.memoria_libre_gb("MemTotal: 12 GB\nMemAvailable: 4194304 kB\n"), 4.0)

    def test_sin_memavailable_es_cero(self):
        self.assertEqual(B.memoria_libre_gb("MemTotal: 12 GB\n"), 0.0)


class BonsaiActualizada(unittest.TestCase):
    def test_2_de_noviembre_2026_esta_actualizada(self):
        self.assertTrue(B.modelo_actualizado("2 (2026-11-04)"))

    def test_anterior_a_noviembre_no(self):
        self.assertFalse(B.modelo_actualizado("2 (2026-09-23)"))

    def test_sin_fecha_no_se_inventa(self):
        self.assertFalse(B.modelo_actualizado("2"))


class Sugerencia27B(unittest.TestCase):
    def test_con_10_gb_sugiere_27b_desde_el_almacen(self):
        s = B.sugerencia(10.0)
        self.assertEqual(s["accion"], "sugerir-27b")
        self.assertEqual(s["modelo"], B.MODELO_27B)
        self.assertEqual(s["origen"], B.ALMACEN_27B)

    def test_con_9_9_gb_no_sugiere(self):
        self.assertIsNone(B.sugerencia(9.9))


class Decision(unittest.TestCase):
    def test_falta_binario_prepara(self):
        self.assertEqual(B.decidir(8.0, True, False)["accion"], "preparar")

    def test_falta_modelo_prepara(self):
        self.assertEqual(B.decidir(8.0, False, True)["accion"], "preparar")

    def test_poca_ram_no_arranca(self):
        self.assertEqual(B.decidir(3.0, True, True)["accion"], "no-arranca")

    def test_suficiente_ram_arranca(self):
        self.assertEqual(B.decidir(4.0, True, True)["accion"], "arrancar")


class Salud(unittest.TestCase):
    def test_salud_con_datos(self):
        s = B.salud({"tokens_s": 42.5, "ram_mb": 2560, "version": "b6", "vivo": True})
        self.assertEqual((s["tokens_s"], s["ram_mb"], s["version"], s["vivo"]), (42.5, 2560, "b6", True))

    def test_salud_sin_datos_no_revienta(self):
        self.assertEqual(B.salud(None), {"tokens_s": None, "ram_mb": None, "version": None, "vivo": False})


class Argumentos(unittest.TestCase):
    def test_solo_127_y_lista(self):
        a = B.args_llanta_server("/m.gguf")
        self.assertIsInstance(a, list)
        self.assertIn("--host", a)
        self.assertEqual(a[a.index("--host") + 1], "127.0.0.1")
        self.assertNotIn("0.0.0.0", a)


class UnidadYLanzador(unittest.TestCase):
    def test_solo_escucha_en_127(self):
        self.assertIn("127.0.0.1", B.LANZADOR_SH)
        self.assertNotIn("0.0.0.0", B.LANZADOR_SH + B.UNIDAD_TXT)

    def test_servicio_acotado_y_de_usuario(self):
        self.assertIn("MemoryMax=3500M", B.UNIDAD_TXT)
        self.assertIn("Restart=always", B.UNIDAD_TXT)
        self.assertIn("WantedBy=default.target", B.UNIDAD_TXT)

    def test_sin_claves_escritas(self):
        self.assertIsNone(re.search(r"(sk-|nvapi-|AIza|hf_)[A-Za-z0-9]{8,}", B.LANZADOR_SH + B.UNIDAD_TXT))


if __name__ == "__main__":
    unittest.main()