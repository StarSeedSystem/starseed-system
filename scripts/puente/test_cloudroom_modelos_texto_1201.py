"""DIR1201G: Cloudroom no abre hilos con modelos que no escriben texto."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_modelos as C  # noqa: E402


class TestModeloDeTexto(unittest.TestCase):
    def test_imagen_fuera(self):
        for m in ("nvidia/black-forest-labs/flux_1-kontext-dev", "nvidia/black-forest-labs/flux_2-klein-4b",
                  "nvidia/google/diffusiongemma-26b-a4b-it", "nvidia/nvidia/llama-3.2-nv-embedqa", "nvidia/meta/llama-guard-4"):
            self.assertFalse(C.es_modelo_de_texto(m), m)

    def test_texto_dentro(self):
        for m in ("nvidia/deepseek-ai/deepseek-v4.1-flash", "nvidia/nvidia/nemotron-3-ultra-550b-a55b", "nvidia/qwen/qwen3-coder"):
            self.assertTrue(C.es_modelo_de_texto(m), m)

    def test_vacio(self):
        self.assertFalse(C.es_modelo_de_texto(""))


if __name__ == "__main__":
    unittest.main()
