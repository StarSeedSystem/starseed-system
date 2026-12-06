import io
import sys
from scripts.utilidades.logger_min import log


class TestLog:
    def test_formato_nivel_info(self):
        captured = io.StringIO()
        sys.stdout = captured
        log("mensaje de prueba", "INFO")
        sys.stdout = sys.__stdout__
        output = captured.getvalue().strip()
        assert output == "[INFO] mensaje de prueba"

    def test_formato_nivel_error(self):
        captured = io.StringIO()
        sys.stdout = captured
        log("fallo crítico", "ERROR")
        sys.stdout = sys.__stdout__
        output = captured.getvalue().strip()
        assert output == "[ERROR] fallo crítico"

    def test_formato_nivel_default(self):
        captured = io.StringIO()
        sys.stdout = captured
        log("mensaje sin nivel")
        sys.stdout = sys.__stdout__
        output = captured.getvalue().strip()
        assert output == "[INFO] mensaje sin nivel"