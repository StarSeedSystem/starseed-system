import unittest
from unittest.mock import patch
import io
from scripts.utilidades.logger_min import log

class TestLoggerMin(unittest.TestCase):
    @patch('sys.stdout', new_callable=io.StringIO)
    def test_log_default_level(self, mock_stdout):
        log("Mensaje de prueba")
        self.assertEqual(mock_stdout.getvalue().strip(), "[INFO] Mensaje de prueba")

    @patch('sys.stdout', new_callable=io.StringIO)
    def test_log_custom_level(self, mock_stdout):
        log("Alerta importante", nivel="WARN")
        self.assertEqual(mock_stdout.getvalue().strip(), "[WARN] Alerta importante")

    @patch('sys.stdout', new_callable=io.StringIO)
    def test_log_lowercase_level(self, mock_stdout):
        log("Error critico", nivel="error")
        self.assertEqual(mock_stdout.getvalue().strip(), "[ERROR] Error critico")

if __name__ == '__main__':
    unittest.main()
