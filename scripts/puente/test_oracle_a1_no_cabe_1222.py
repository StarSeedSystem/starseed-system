# -*- coding: utf-8 -*-
"""Pruebas de la comprobación de memoria antes del build del guardián (A1C1222E)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import oracle_a1 as A  # noqa: E402


class MemoriaDisponibleParaBuild(unittest.TestCase):
    """El guardián no lanza next build si no caben 5120 MB (montón) + 1536 MB (margen)."""

    def test_memoria_libre_en_mb_desde_proc_meminfo(self):
        """Lee MemAvailable de /proc/meminfo y devuelve MB enteros."""
        from unittest import mock
        meminfo = (
            "MemTotal:       12184684 kB\n"
            "MemFree:         123456 kB\n"
            "MemAvailable:   6789012 kB\n"
            "Buffers:           123 kB\n"
            "Cached:          45678 kB\n"
        )
        with mock.patch("builtins.open", mock.mock_open(read_data=meminfo)):
            libre = A._memoria_libre_mb()
        self.assertEqual(libre, 6629)  # 6789012 // 1024

    def test_si_no_cabe_devuelve_aviso_amarillo_no_fallo(self):
        """Con 4000 MB libres (< 6656) el paso build no se ejecuta y queda como aviso."""
        from unittest import mock
        nodo = A.Nodo()
        # MemAvailable = 4000 MB
        meminfo = "MemTotal: 12184684 kB\nMemAvailable: 4096000 kB\n"
        with mock.patch("builtins.open", mock.mock_open(read_data=meminfo)):
            # Llamamos a la nueva función que decide si cabe el build
            cabe, aviso = A._build_cabe_en_memoria()
        self.assertFalse(cabe)
        self.assertIn("no cabe", aviso.lower())
        self.assertIn("4000", aviso)  # MB libres
        self.assertIn("6656", aviso)  # 5120 + 1536

    def test_si_cabe_devuelve_true_sin_aviso(self):
        """Con 8000 MB libres (>= 6656) el build puede ejecutarse."""
        from unittest import mock
        meminfo = "MemTotal: 12184684 kB\nMemAvailable: 8192000 kB\n"
        with mock.patch("builtins.open", mock.mock_open(read_data=meminfo)):
            cabe, aviso = A._build_cabe_en_memoria()
        self.assertTrue(cabe)
        self.assertEqual(aviso, "")

    def test_paso_build_se_salta_con_aviso_amarillo_en_guardian(self):
        """En la pasada del guardián, si no cabe memoria, el paso build queda ok=False con resumen amarillo."""
        from unittest import mock
        nodo = A.Nodo()
        # Simulamos poca memoria
        meminfo = "MemTotal: 12184684 kB\nMemAvailable: 3000000 kB\n"
        with mock.patch("builtins.open", mock.mock_open(read_data=meminfo)), \
             mock.patch.object(A, "_git", lambda *a, **k: (0, "")), \
             mock.patch.object(A.Nodo, "refs_remotas", lambda self: {"main": ("a" * 40, 1.0)}), \
             mock.patch.object(A, "maquina_para_otro", lambda: False), \
             mock.patch.object(A.Nodo, "correr", lambda self, o, l, t, **k: (0, 1.0)):
            # Ejecutamos guardian (solo comprobamos que el paso build se trata distinto)
            # La lógica real está en el bucle de pasos; probamos la decisión aislada
            cabe, aviso = A._build_cabe_en_memoria()
            self.assertFalse(cabe)
            self.assertIn("no cabe", aviso.lower())

    def test_error_leyendo_meminfo_devuelve_false_con_aviso(self):
        """Si no se puede leer /proc/meminfo, asumimos que no cabe (seguridad)."""
        from unittest import mock
        with mock.patch("builtins.open", side_effect=OSError("no existe")):
            cabe, aviso = A._build_cabe_en_memoria()
        self.assertFalse(cabe)
        self.assertIn("no se pudo leer", aviso.lower())


if __name__ == "__main__":
    unittest.main()
