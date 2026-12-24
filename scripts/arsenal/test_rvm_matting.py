"""Pruebas de las comprobaciones previas de rvm_matting · sin onnxruntime, ffmpeg ni modelo."""
import contextlib
import io
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rvm_matting as M


class Comprobaciones(unittest.TestCase):
    def _falla(self, *args):
        err = io.StringIO()
        with contextlib.redirect_stderr(err), self.assertRaises(SystemExit) as c:
            M.main(["entrada.mp4", "salida.mov", *args])
        self.assertNotEqual(c.exception.code, 0)
        return err.getvalue()

    def test_sin_modelo_dice_la_ruta_y_de_donde_sale(self):
        err = self._falla("--modelo", "/no/existe/rvm.onnx")
        self.assertIn("/no/existe/rvm.onnx", err)
        self.assertIn("RobustVideoMatting", err)

    def test_fondo_malo_se_rechaza_con_las_opciones(self):
        for malo in ("rojo", "#12345", "#GGGGGG", "/no/existe.png", ""):
            err = self._falla("--fondo", malo)
            self.assertIn("transparente, verde, #RRGGBB", err)

    def test_fondos_buenos(self):
        with tempfile.NamedTemporaryFile(suffix=".png") as f:
            for bueno in ("transparente", "verde", "#00ffAA", f.name):
                self.assertIsNone(M.error_fondo(bueno))


if __name__ == "__main__":
    unittest.main()
