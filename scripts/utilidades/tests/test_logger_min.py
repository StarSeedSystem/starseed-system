import pytest
import io
import sys
from scripts.utilidades.logger_min import log


class TestLogFormat:
    def test_imprime_mensaje_con_formato_correcto(self):
        captured = io.StringIO()
        sys.stdout = captured
        try:
            log("mensaje de prueba")
        finally:
            sys.stdout = sys.__stdout__
        
        salida = captured.getvalue().strip()
        assert salida == "[INFO] mensaje de prueba"

    def test_usa_nivel_info_por_defecto(self):
        captured = io.StringIO()
        sys.stdout = captured
        try:
            log("test info por defecto")
        finally:
            sys.stdout = sys.__stdout__
        
        salida = captured.getvalue().strip()
        assert salida.startswith("[INFO]")
        assert "test info por defecto" in salida

    def test_permite_nivel_personalizado(self):
        captured = io.StringIO()
        sys.stdout = captured
        try:
            log("mensaje de error", "ERROR")
        finally:
            sys.stdout = sys.__stdout__
        
        salida = captured.getvalue().strip()
        assert salida == "[ERROR] mensaje de error"