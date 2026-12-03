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


class TrabajadoresLigerosRemotos(unittest.TestCase):
    """GOB1201L: más trabajadores ligeros cuando los escritores son remotos (Antigravity, APIs)."""

    def test_escritor_remoto_suma_dos_hasta_tope_cinco(self):
        # Con RAM pura > 120 MB y swap < 95 %, máximo 3 → 5
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=3,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 5)
        self.assertIn("+ 2 trabajadores ligeros (escritores remotos)", d["motivo"])

    def test_escritor_remoto_no_pasa_de_cinco(self):
        # Con máximo 4, +2 = 6 pero tope es 5
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=4,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 5)

    def test_escritor_remoto_con_maximo_ya_cinco_no_suma(self):
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=5,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 5)

    def test_sin_escritor_remoto_no_suma_ligeros(self):
        # Mismas condiciones pero escritor_remoto=False
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=3,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=False,
        )
        self.assertEqual(d["trabajadores"], 3)
        self.assertNotIn("ligeros", d["motivo"])

    def test_ram_pura_baja_no_da_ligeros_aun_con_escritor_remoto(self):
        # RAM pura = 100 MB (≤ 120)
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=3,
            ram_pura_mb=100,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 3)

    def test_ram_pura_exacta_120_no_da_ligeros(self):
        # Límite exacto: > 120, no ≥ 120
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=3,
            ram_pura_mb=120,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 3)

    def test_ram_pura_121_da_ligeros(self):
        # Justo por encima del umbral
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=3,
            ram_pura_mb=121,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 5)

    def test_swap_al_95_porciento_no_da_ligeros(self):
        # swap = 9500, total = 10000 → 95 % exacto (no < 95 %)
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=9500,
            maximo=3,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 3)

    def test_swap_94_porciento_da_ligeros(self):
        # swap = 9400, total = 10000 → 94 % (< 95 %)
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=9400,
            maximo=3,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 5)

    def test_sin_swap_total_no_da_ligeros(self):
        # swap_total_mb = None
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=3,
            ram_pura_mb=500,
            swap_total_mb=None,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 3)

    def test_swap_total_cero_no_da_ligeros(self):
        # swap_total_mb = 0
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=0,
            maximo=3,
            ram_pura_mb=500,
            swap_total_mb=0,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 3)

    def test_sin_ram_pura_no_da_ligeros(self):
        # ram_pura_mb = None
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=3,
            ram_pura_mb=None,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 3)

    def test_interactivo_con_escritor_remoto_tambien_suma(self):
        # Usuario activo (idle_s < 300) + escritor remoto
        d = gob.decidir(
            idle_s=10,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=3,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 5)
        self.assertTrue(d["interactivo"])
        self.assertIn("Maggasukha al teclado", d["motivo"])
        self.assertIn("ligeros", d["motivo"])

    def test_colapso_ram_quita_uno_antes_de_sumar_ligeros(self):
        # RAM en rojo (149 MB < 150) → quita uno, no suma ligeros
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=149,
            swap_mb=1000,
            maximo=3,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 2)
        self.assertIn("límite", d["motivo"])

    def test_colapso_swap_quita_uno_antes_de_sumar_ligeros(self):
        # swap al 96 % + RAM pura baja → colapso
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=1000,
            swap_mb=9600,
            maximo=3,
            ram_pura_mb=100,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 2)
        self.assertIn("límite", d["motivo"])


class BordeTopeCinco(unittest.TestCase):
    """Verificar que el tope de 5 se respeta en todas las combinaciones."""

    def test_maximo_1_mas_2_ligeros_da_3(self):
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=1,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 3)

    def test_maximo_2_mas_2_ligeros_da_4(self):
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=2,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 4)

    def test_maximo_3_mas_2_ligeros_da_5(self):
        d = gob.decidir(
            idle_s=1800,
            ram_libre_mb=3000,
            swap_mb=1000,
            maximo=3,
            ram_pura_mb=500,
            swap_total_mb=10000,
            escritor_remoto=True,
        )
        self.assertEqual(d["trabajadores"], 5)


if __name__ == "__main__":
    unittest.main()
