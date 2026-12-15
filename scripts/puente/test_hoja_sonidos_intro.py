"""Pruebas para la hoja de sonidos de la intro (hoja_sonidos_intro.py)."""
from __future__ import annotations

import unittest
from hoja_sonidos_intro import hoja_de_sonidos, con_avisos, a_csv


class TestHojaSonidosIntro(unittest.TestCase):
    def test_mapeo_basico_y_simbolo(self):
        animaciones = [
            {"tipo": "fluido", "inicio_s": 0.0, "duracion_s": 2.0},
            {"tipo": "simbolo", "inicio_s": 2.0, "duracion_s": 1.5},
            {"tipo": "fusion", "inicio_s": 3.5, "duracion_s": 1.0},
        ]
        res = hoja_de_sonidos(animaciones)
        self.assertEqual(len(res), 3)
        self.assertEqual(res[0]["señal"], "agua cristalina continua")
        self.assertEqual(res[0]["volumen_db"], -18)
        self.assertEqual(res[1]["señal"], "06 Semilla estelar")
        self.assertEqual(res[1]["volumen_db"], -10)
        self.assertEqual(res[2]["señal"], "barrido ascendente")
        self.assertEqual(res[2]["volumen_db"], -14)

    def test_orden_por_inicio(self):
        animaciones = [
            {"tipo": "salida", "inicio_s": 5.0, "duracion_s": 1.0},
            {"tipo": "entrada", "inicio_s": 0.0, "duracion_s": 1.0},
        ]
        res = hoja_de_sonidos(animaciones)
        self.assertEqual(res[0]["inicio_s"], 0.0)
        self.assertEqual(res[0]["señal"], "aparición suave")
        self.assertEqual(res[1]["inicio_s"], 5.0)
        self.assertEqual(res[1]["señal"], "caída lenta")

    def test_tipo_desconocido_genera_aviso(self):
        animaciones = [
            {"tipo": "desconocido_raro", "inicio_s": 1.0, "duracion_s": 1.0},
            {"tipo": "fluido", "inicio_s": 2.0, "duracion_s": 1.0},
        ]
        filas, avisos = con_avisos(animaciones)
        self.assertEqual(len(filas), 1)
        self.assertEqual(filas[0]["señal"], "agua cristalina continua")
        self.assertEqual(len(avisos), 1)
        self.assertIn("desconocido_raro", avisos[0])

    def test_solapamiento_volumen_alto(self):
        # Dos señales fuertes (>-14 dB, ej -10 dB y -12 dB) a menos de 0.5s: la segunda baja 3 dB.
        # "simbolo" es -10 dB, "transformacion" es -12 dB. Ambas son > -14 dB.
        animaciones = [
            {"tipo": "simbolo", "inicio_s": 1.0, "duracion_s": 1.0},
            {"tipo": "transformacion", "inicio_s": 1.3, "duracion_s": 1.0}, # distancia 0.3s < 0.5s
        ]
        res = hoja_de_sonidos(animaciones)
        self.assertEqual(res[0]["volumen_db"], -10)
        # La segunda deberia bajar 3 dB: -12 - 3 = -15
        self.assertEqual(res[1]["volumen_db"], -15)

    def test_a_csv(self):
        filas = [
            {"inicio_s": 0.0, "duracion_s": 1.0, "señal": "aparición suave", "descripcion": "desc", "volumen_db": -20}
        ]
        csv_str = a_csv(filas)
        self.assertIn("inicio_s,duracion_s,señal,descripcion,volumen_db", csv_str)
        self.assertIn("aparición suave", csv_str)


if __name__ == "__main__":
    unittest.main()
