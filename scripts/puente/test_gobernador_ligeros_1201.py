"""Pruebas puras para trabajadores ligeros (GOB1201L).

Un escritor remoto (agy, opencode con API) usa 40–300 MB; lo pesado son las
puertas (tsc/vitest), que ya van de una en una por turno_pesado.
En decidir(): separa el tope en «pesados» (como hoy) y «ligeros»:
con swap < 95 % y RAM pura > 120 MB permite hasta +2 trabajadores ligeros
si sus escritores son remotos, y nunca más de 5 en total;
con swap llena o RAM pura < 120 MB vuelve al tope actual.
"""
import importlib.util
import os
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


gob = _cargar("gobernador_recursos", os.path.join(AQUI, "gobernador-recursos.py"))


class TrabajadoresLigeros(unittest.TestCase):
    """GOB1201L: tope separado en pesados y ligeros."""

    def test_sin_escritores_remotos_solo_pesados(self):
        """Sin bandera de remotos, el tope ligero es 0 (comportamiento actual)."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=4000, swap_mb=1000, maximo=3,
            ram_pura_mb=2000, swap_total_mb=8192, escritores_remotos=0
        )
        self.assertEqual(d["trabajadores"], 3)
        self.assertEqual(d.get("ligeros", 0), 0)
        self.assertEqual(d.get("pesados", 3), 3)

    def test_con_escritores_remotos_y_recursos_holgados_da_ligeros(self):
        """Swap < 95 % y RAM pura > 120 MB → hasta +2 ligeros, tope 5."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=4000, swap_mb=4000, maximo=3,
            ram_pura_mb=2000, swap_total_mb=8192, escritores_remotos=2
        )
        self.assertEqual(d["trabajadores"], 5)
        self.assertEqual(d.get("pesados"), 3)
        self.assertEqual(d.get("ligeros"), 2)

    def test_ligeros_nunca_pasan_de_dos(self):
        """Aunque haya muchos remotos, máx +2 ligeros."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=8000, swap_mb=1000, maximo=3,
            ram_pura_mb=5000, swap_total_mb=8192, escritores_remotos=5
        )
        self.assertEqual(d["trabajadores"], 5)
        self.assertEqual(d.get("ligeros"), 2)

    def test_total_nunca_pasa_de_cinco(self):
        """Tope absoluto de 5 trabajadores en total."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=8000, swap_mb=1000, maximo=4,
            ram_pura_mb=5000, swap_total_mb=8192, escritores_remotos=3
        )
        self.assertEqual(d["trabajadores"], 5)
        self.assertEqual(d.get("pesados"), 4)
        self.assertEqual(d.get("ligeros"), 1)

    def test_swap_alta_vuelve_a_tope_actual(self):
        """Swap ≥ 95 % → sin ligeros, solo pesados (tope actual)."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=4000, swap_mb=7800, maximo=3,
            ram_pura_mb=2000, swap_total_mb=8192, escritores_remotos=2
        )
        self.assertEqual(d["trabajadores"], 3)
        self.assertEqual(d.get("ligeros"), 0)

    def test_ram_pura_baja_vuelve_a_tope_actual(self):
        """RAM pura < 120 MB → sin ligeros, solo pesados (tope actual)."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=4000, swap_mb=1000, maximo=3,
            ram_pura_mb=100, swap_total_mb=8192, escritores_remotos=2
        )
        self.assertEqual(d["trabajadores"], 3)
        self.assertEqual(d.get("ligeros"), 0)

    def test_sin_ram_pura_medida_vuelve_a_tope_actual(self):
        """RAM pura None → conservador: sin ligeros."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=4000, swap_mb=1000, maximo=3,
            ram_pura_mb=None, swap_total_mb=8192, escritores_remotos=2
        )
        self.assertEqual(d["trabajadores"], 3)
        self.assertEqual(d.get("ligeros"), 0)

    def test_sin_swap_total_medida_vuelve_a_tope_actual(self):
        """swap_total_mb None → conservador: sin ligeros."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=4000, swap_mb=1000, maximo=3,
            ram_pura_mb=2000, swap_total_mb=None, escritores_remotos=2
        )
        self.assertEqual(d["trabajadores"], 3)
        self.assertEqual(d.get("ligeros"), 0)

    def test_motivo_incluye_ligeros_cuando_hay(self):
        """El motivo explica cuántos ligeros y por qué."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=4000, swap_mb=4000, maximo=3,
            ram_pura_mb=2000, swap_total_mb=8192, escritores_remotos=2
        )
        self.assertIn("ligeros", d["motivo"])
        self.assertIn("2", d["motivo"])

    def test_motivo_explica_sin_ligeros_por_swap(self):
        """Motivo explica que no hay ligeros por swap alta."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=4000, swap_mb=7800, maximo=3,
            ram_pura_mb=2000, swap_total_mb=8192, escritores_remotos=2
        )
        self.assertIn("swap", d["motivo"].lower())

    def test_motivo_explica_sin_ligeros_por_ram_pura(self):
        """Motivo explica que no hay ligeros por RAM pura baja."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=4000, swap_mb=1000, maximo=3,
            ram_pura_mb=100, swap_total_mb=8192, escritores_remotos=2
        )
        self.assertIn("ram pura", d["motivo"].lower())

    def test_colapso_ram_roja_sigue_quitando_uno_sin_ligeros(self):
        """Colapso por RAM roja: quita 1 del tope pesado, ligeros = 0."""
        d = gob.decidir(
            idle_s=1800, ram_libre_mb=90, swap_mb=100, maximo=3,
            ram_pura_mb=50, swap_total_mb=8192, escritores_remotos=2
        )
        self.assertEqual(d["trabajadores"], 2)
        self.assertEqual(d.get("ligeros"), 0)
        self.assertIn("límite", d["motivo"])

    def test_escritores_remotos_cero_es_igual_a_no_pasar_parametro(self):
        """escritores_remotos=0 o ausente → mismo resultado (compatibilidad)."""
        d1 = gob.decidir(1800, 4000, 1000, 3, ram_pura_mb=2000, swap_total_mb=8192)
        d2 = gob.decidir(1800, 4000, 1000, 3, ram_pura_mb=2000, swap_total_mb=8192, escritores_remotos=0)
        self.assertEqual(d1["trabajadores"], d2["trabajadores"])
        self.assertEqual(d1.get("ligeros"), d2.get("ligeros"))


if __name__ == "__main__":
    unittest.main()
