import unittest
import pasarelas as P
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from renovador_pasarelas import google_gratuitos

class TestGoogleGratuitos(unittest.TestCase):
    def test_filtra_gratis_con_herramientas(self):
        datos = {
            "data": [
                {"id": "gemini-1.5-flash", "pricing": {"prompt": "0", "completion": "0"}, "supported_parameters": ["tools"]},
                {"id": "gemini-1.5-pro", "pricing": {"prompt": "0.1", "completion": "0.2"}},
                {"id": "gemini-pro-free", "free": True, "supported_parameters": ["tools"]},
                {"id": "model-sin-herramientas", "pricing": {"prompt": "0", "completion": "0"}}
            ]
        }
        ids = google_gratuitos(datos)
        self.assertIn("gemini-1.5-flash", ids)
        self.assertIn("gemini-pro-free", ids)
        self.assertNotIn("gemini-1.5-pro", ids)
        self.assertNotIn("model-sin-herramientas", ids)

if __name__ == "__main__":
    unittest.main()
