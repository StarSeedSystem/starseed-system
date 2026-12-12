import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from medio_cloudroom import clasificar_error_cloudroom as C


class ClasificarError(unittest.TestCase):
    def test_codigo_dentro_de_numero_no_cuenta(self):
        self.assertEqual(C("used 1500 tokens")["tipo"], "otro")
        self.assertEqual(C("modelo x-4040 falló")["tipo"], "otro")

    def test_http_reales(self):
        self.assertEqual(C("HTTP 500 Internal")["tipo"], "transitorio")
        self.assertEqual(C("HTTP 404 model_retired")["tipo"], "retirado")
        self.assertEqual(C("HTTP 410 end of life")["tipo"], "retirado")
        self.assertEqual(C("HTTP 429")["tipo"], "cupo")

    def test_sin_clave_gana_a_not_found(self):
        self.assertEqual(C("No API key found for gemini")["tipo"], "clave")

    def test_timeout_es_transitorio(self):
        self.assertEqual(C("TimeoutExpired")["tipo"], "transitorio")


if __name__ == "__main__":
    unittest.main()
