"""test_boceto_storyboard · pruebas unitarias para boceto_html y guardar."""
import os
import tempfile
import unittest

from scripts.puente.boceto_html import boceto_html, guardar


class BocetoHTML(unittest.TestCase):
    def test_boceto_html_dos_escenas_dos_sections(self):
        """Dos escenas generan dos <section> en el HTML."""
        storyboard = {
            "titulo": "Test Storyboard",
            "escenas": [
                {"n": 1, "duracion_s": 5, "plano": "Plano general", "texto": "Hola mundo"},
                {"n": 2, "duracion_s": 10, "plano": "Primer plano", "texto": "Adiós mundo"},
            ],
        }
        html_out = boceto_html(storyboard)
        self.assertIn("<section", html_out)
        self.assertEqual(html_out.count("<section class=\"scene\">"), 2)

    def test_total_duraciones_en_html(self):
        """La suma de duraciones aparece en el HTML."""
        storyboard = {
            "titulo": "Test",
            "escenas": [
                {"n": 1, "duracion_s": 5, "plano": "P1", "texto": "Texto 1"},
                {"n": 2, "duracion_s": 10, "plano": "P2", "texto": "Texto 2"},
            ],
        }
        html_out = boceto_html(storyboard)
        self.assertIn("15 segundos", html_out)

    def test_texto_script_escapado(self):
        """Un texto con <script> sale escapado en la salida."""
        storyboard = {
            "titulo": "Test",
            "escenas": [
                {
                    "n": 1,
                    "duracion_s": 3,
                    "plano": "P1",
                    "texto": "<script>alert('hack')</script>",
                },
            ],
        }
        html_out = boceto_html(storyboard)
        self.assertIn("&lt;script&gt;", html_out)
        self.assertNotIn("<script>", html_out)

    def test_sin_http_en_salida(self):
        """No hay etiquetas <script> ni http:// en la salida."""
        storyboard = {
            "titulo": "Test",
            "escenas": [
                {
                    "n": 1,
                    "duracion_s": 3,
                    "plano": "P1",
                    "texto": "Ver http://ejemplo.com y <script>no</script>",
                },
            ],
        }
        html_out = boceto_html(storyboard)
        self.assertNotIn("http://", html_out)
        self.assertNotIn("<script>", html_out)

    def test_scenas_sin_duracion_usan_3s(self):
        """Escenas sin duración usan 3 s por defecto."""
        storyboard = {
            "titulo": "Test",
            "escenas": [
                {"n": 1, "plano": "P1", "texto": "Sin duracion"},
            ],
        }
        html_out = boceto_html(storyboard)
        self.assertIn("3 s", html_out)

    def test_mas_de_40_scenas_se_recortan(self):
        """Más de 40 escenas se recortan con aviso visible."""
        escenas = [
            {"n": i, "duracion_s": 3, "plano": f"P{i}", "texto": f"Texto {i}"}
            for i in range(1, 50)
        ]
        storyboard = {"titulo": "Test", "escenas": escenas}
        html_out = boceto_html(storyboard)
        self.assertIn("Se muestran solo las primeras 40", html_out)
        self.assertEqual(html_out.count("<section class=\"scene\">"), 40)

    def test_guardar_escribe_archivo(self):
        """guardar escribe el archivo correctamente."""
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "test_boceto.html")
            storyboard = {
                "titulo": "Guardar Test",
                "escenas": [
                    {"n": 1, "duracion_s": 5, "plano": "P1", "texto": "Hola"},
                ],
            }
            guardar(storyboard, ruta)
            self.assertTrue(os.path.exists(ruta))
            with open(ruta, encoding="utf-8") as f:
                contenido = f.read()
            self.assertIn("Guardar Test", contenido)
            self.assertIn("5 segundos", contenido)


if __name__ == "__main__":
    unittest.main()