"""TPR1201C: pruebas para montaje_referencia.py (sin red).

Tests con vitest-style en Python (unittest) para el montaje de bloques y cápsulas 9:16.
"""
import json
import os
import tempfile
import unittest
from unittest import mock

import montaje_referencia as MR


class TestFiltros(unittest.TestCase):
    def test_es_9_16_devuelve_true_para_formato_vertical(self):
        self.assertTrue(MR.es_9_16("9:16"))
        self.assertTrue(MR.es_9_16("9x16"))
        self.assertTrue(MR.es_9_16("portrait"))

    def test_es_9_16_devuelve_false_para_otros_formatos(self):
        self.assertFalse(MR.es_9_16("16:9"))
        self.assertFalse(MR.es_9_16("1:1"))
        self.assertFalse(MR.es_9_16("4:5"))

    def test_es_vertical_devuelve_true_para_9_16(self):
        self.assertTrue(MR.es_vertical("9:16"))
        self.assertTrue(MR.es_vertical("portrait"))

    def test_es_vertical_devuelve_false_para_16_9(self):
        self.assertFalse(MR.es_vertical("16:9"))


class TestBloques(unittest.TestCase):
    def test_filtrar_bloques_16_9(self):
        guion = {
            "bloques": [
                {"id": "B01", "formato": "16:9", "duracion_s": 10, "titulo": "Introducción"},
                {"id": "B02", "formato": "9:16", "duracion_s": 8, "titulo": "Capsula 1"},
            ]
        }
        filtrados = MR.filtrar_bloques(guion.get("bloques", []), include_9_16=False)
        self.assertEqual(len(filtrados), 1)
        self.assertEqual(filtrados[0]["id"], "B01")

    def test_filtrar_bloques_con_9_16(self):
        guion = {
            "bloques": [
                {"id": "B01", "formato": "16:9", "duracion_s": 10},
                {"id": "B02", "formato": "9:16", "duracion_s": 8},
            ]
        }
        filtrados = MR.filtrar_bloques(guion.get("bloques", []), include_9_16=True)
        self.assertEqual(len(filtrados), 2)


class TestCapsulas(unittest.TestCase):
    def test_es_capsula_valida_devuelve_true_para_9_16(self):
        bloque = {"formato": "9:16", "duracion_s": 60, "titulo": "Capsula 1"}
        self.assertTrue(MR.es_capsula_valida(bloque))

    def test_es_capsula_valida_devuelve_true_para_16_9_con_menos_de_60s(self):
        bloque = {"formato": "16:9", "duracion_s": 30, "titulo": "Bloque corto"}
        self.assertTrue(MR.es_capsula_valida(bloque))

    def test_es_capsula_valida_devuelve_false_para_9_16_con_menos_de_60s_sin_intro(self):
        bloque = {"formato": "9:16", "duracion_s": 30, "titulo": "Capsula corta"}
        self.assertFalse(MR.es_capsula_valida(bloque))


class TestIntroCanonica(unittest.TestCase):
    def test_debes_poniendo_intro_para_9_16_con_60_s(self):
        """Las cápsulas 9:16 con >= 60s deben incluir intro canónica."""
        bloques_9_16 = [
            {"id": "C01", "formato": "9:16", "duracion_s": 60, "archivo": "c01.mp4"},
        ]
        intro = {"archivo": "intro.mp4", "duracion_s": 29}
        resultado = MR.agregar_intro_si_necesario(bloques_9_16, intro)
        self.assertEqual(len(resultado), 2)
        self.assertEqual(resultado[0]["id"], "intro")
        self.assertEqual(resultado[0]["formato"], "9:16")

    def test_no_debes_poniendo_intro_para_9_16_corto(self):
        bloques_16_9 = [
            {"id": "B01", "formato": "16:9", "duracion_s": 30, "archivo": "b01.mp4"},
        ]
        intro = {"archivo": "intro.mp4", "duracion_s": 29}
        resultado = MR.agregar_intro_si_necesario(bloques_16_9, intro)
        self.assertEqual(len(resultado), 1)
        self.assertEqual(resultado[0]["id"], "B01")

    def test_no_debes_poniendo_intro_para_16_9(self):
        """Los bloques 16:9 no reciben intro automáticamente (son montaje de referencia)."""
        bloques_16_9 = [
            {"id": "B01", "formato": "16:9", "duracion_s": 60, "archivo": "b01.mp4"},
        ]
        intro = {"archivo": "intro.mp4", "duracion_s": 29}
        resultado = MR.agregar_intro_si_necesario(bloques_16_9, intro)
        self.assertEqual(len(resultado), 1)
        self.assertEqual(resultado[0]["id"], "B01")


class TestConcatenar(unittest.TestCase):
    def test_concatenar_con_txt(self):
        archivo_txt = tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False)
        archivo_txt.write("file 'a.mp4'\nfile 'b.mp4'\n")
        archivo_txt.close()

        salida = tempfile.mktemp(suffix='.mp4')
        with mock.patch('subprocess.run') as mock_run:
            mock_run.return_value = mock.Mock(returncode=0, stderr='')
            MR.concatenar_con_lista(archivo_txt.name, salida)
            args = mock_run.call_args[0][0]
            self.assertIn('ffmpeg', args[0])
            self.assertIn('-f', args)
            self.assertIn('concat', args)
            self.assertIn('copy', args)
        os.unlink(archivo_txt.name)
        if os.path.exists(salida):
            os.unlink(salida)

    def test_concatenar_con_intro(self):
        intro_mp4 = tempfile.NamedTemporaryFile(mode='w', suffix='.mp4', delete=False)
        intro_mp4.write("")
        intro_mp4.close()

        bloque_mp4 = tempfile.NamedTemporaryFile(mode='w', suffix='.mp4', delete=False)
        bloque_mp4.write("")
        bloque_mp4.close()

        salida = tempfile.mktemp(suffix='.mp4')
        with mock.patch('subprocess.run') as mock_run:
            mock_run.return_value = mock.Mock(returncode=0, stderr='')
            MR.concatenar_con_intro(
                intro_mp4.name, bloque_mp4.name, salida, duracion_total=90
            )
            args = mock_run.call_args[0][0]
            self.assertIn('ffmpeg', args[0])
            self.assertIn('-i', args)
        os.unlink(intro_mp4.name)
        os.unlink(bloque_mp4.name)
        if os.path.exists(salida):
            os.unlink(salida)


class TestMontajePorBloques(unittest.TestCase):
    def test_crear_montaje_de_bloques(self):
        guion = {
            "bloques": [
                {"id": "B01", "formato": "16:9", "duracion_s": 15, "titulo": "Acto I"},
                {"id": "B02", "formato": "16:9", "duracion_s": 12, "titulo": "Acto II"},
            ]
        }
        intro = {"archivo": "intro.mp4", "duracion_s": 29}

        with tempfile.TemporaryDirectory() as tmpdir:
            material = os.path.join(tmpdir, "material")
            os.makedirs(material)

            b01 = os.path.join(material, "B01.mp4")
            b02 = os.path.join(material, "B02.mp4")
            intro_file = os.path.join(material, "intro.mp4")
            for f in [b01, b02, intro_file]:
                open(f, 'w').close()

            with mock.patch('os.listdir', return_value=['B01.mp4', 'B02.mp4', 'intro.mp4']):
                montaje = MR.crear_montaje_bloques(guion, intro, material)

            self.assertIsNotNone(montaje)


class TestCapsulas9_16(unittest.TestCase):
    def test_crear_capsulas_de_9_16(self):
        guion = {
            "bloques": [
                {"id": "B01", "formato": "16:9", "duracion_s": 15, "titulo": "Referencia"},
            ],
            "capsulas": [
                {"id": "C01", "bloque_referencia": "B01", "duracion_s": 55, "titulo": "Capsula 1"},
            ]
        }
        intro = {"archivo": "intro.mp4", "duracion_s": 29}

        with tempfile.TemporaryDirectory() as tmpdir:
            material = os.path.join(tmpdir, "material")
            os.makedirs(material)

            b01 = os.path.join(material, "B01.mp4")
            intro_file = os.path.join(material, "intro.mp4")
            for f in [b01, intro_file]:
                open(f, 'w').close()

            capsulas = MR.crear_capsulas_9_16(guion, intro, material)

            self.assertIsNotNone(capsulas)
            self.assertEqual(len(capsulas), 1)

    def test_capsula_con_intro_para_60_s(self):
        """Una cápsula 9:16 con >= 60s debe tener intro aplicado."""
        bloques_9_16 = [
            {"id": "C01", "formato": "9:16", "duracion_s": 60, "archivo": "c01.mp4"},
        ]
        intro = {"archivo": "intro.mp4", "duracion_s": 29}

        resultado = MR.agregar_intro_si_necesario(bloques_9_16, intro)
        self.assertEqual(len(resultado), 2)
        self.assertEqual(resultado[0]["id"], "intro")


class TestFormatosSalida(unittest.TestCase):
    def test_obtener_resolucion_16_9(self):
        res = MR.obtener_resolucion("16:9")
        self.assertEqual(res, (1920, 1080))

    def test_obtener_resolucion_9_16(self):
        res = MR.obtener_resolucion("9:16")
        self.assertEqual(res, (1080, 1920))

    def test_obtener_resolucion_1_1(self):
        res = MR.obtener_resolucion("1:1")
        self.assertEqual(res, (1080, 1080))


class TestGuionValidacion(unittest.TestCase):
    def test_validar_guion_sin_bloques(self):
        self.assertFalse(MR.validar_guion({}))
        self.assertFalse(MR.validar_guion({"bloques": []}))

    def test_validar_guion_con_bloques_validos(self):
        guion = {
            "bloques": [
                {"id": "B01", "formato": "16:9", "duracion_s": 10}
            ]
        }
        self.assertTrue(MR.validar_guion(guion))

    def test_validar_guion_con_capsulas(self):
        guion = {
            "cápsulas": [
                {"id": "C01", "duracion_s": 55}
            ]
        }
        self.assertTrue(MR.validar_guion(guion))


class TestInfoMontaje(unittest.TestCase):
    def test_info_montaje_devuelve_diccionario(self):
        guion = {
            "bloques": [
                {"id": "B01", "formato": "16:9", "duracion_s": 10, "titulo": "Título"},
            ]
        }
        intro = {"archivo": "intro.mp4", "duracion_s": 29}
        info = MR.info_montaje(guion, intro)

        self.assertIsInstance(info, dict)
        self.assertIn("bloques", info)
        self.assertIn("cápsulas", info)
        self.assertIn("total_bloques", info)

    def test_info_montaje_cuenta_capsulas_validas(self):
        guion = {
            "bloques": [
                {"id": "B01", "formato": "16:9", "duracion_s": 70, "titulo": "Capsula"},
                {"id": "B02", "formato": "16:9", "duracion_s": 30, "titulo": "Bloque corto"},
            ]
        }
        intro = {"archivo": "intro.mp4", "duracion_s": 29}
        info = MR.info_montaje(guion, intro)

        self.assertEqual(info["total_bloques"], 2)


if __name__ == "__main__":
    unittest.main()