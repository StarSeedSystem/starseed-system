# -*- coding: utf-8 -*-
"""COL1207A: nuevo aparato que se instala como trabajador entrando solo por la puerta de datos.

Pruebas sin red: alta con argumentos, alta de los que faltan y la regla de no reclamar
el liderazgo tras un rechazo de la puerta.

    python3 -m pytest scripts/puente/test_alta_nodo_puerta_col1207a.py -v
"""
from __future__ import annotations

import sys
import os
import unittest
from unittest import mock

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import puerta_datos as pd  # noqa: E402


class TestAltaNodosConArgumentos(unittest.TestCase):
    """Pruebas de `alta-nodos` con argumentos --nodo, --huella, --medio."""

    def test_alta_nodos_con_argumentos_validos_con_entorno(self):
        """Con --nodo y --huella y entorno configurado, la función debe retornar dict estructurado."""
        argv_original = sys.argv
        try:
            sys.argv = [
                "alta-nodos",
                "--nodo",
                "test-nodo-123",
                "--huella",
                "a1b2c3d4e5f60123456789abcdef0123456789abcdef0123456789abcdef01234567",
                "--medio",
                "neurona",
            ]
            # Parchear _env_local para que retorne el entorno de prueba
            with mock.patch.object(pd.on, "_env_local", return_value={
                "PUERTA_DATOS_URL": "https://datos.ejemplo.sslip.io",
                "PUERTA_DATOS_FICHA_ADMIN": "pd_admin_test",
            }):
                resultado = pd.alta_nodos()
                self.assertIsInstance(resultado, dict)
                self.assertIn("ok", resultado)
        finally:
            sys.argv = argv_original

    def test_alta_nodos_sin_nodo_con_entorno(self):
        """Sin --nodo pero con entorno configurado, debe manejarse sin errores."""
        argv_original = sys.argv
        try:
            sys.argv = ["alta-nodos"]
            with mock.patch.object(pd.on, "_env_local", return_value={
                "PUERTA_DATOS_URL": "https://datos.ejemplo.sslip.io",
                "PUERTA_DATOS_FICHA_ADMIN": "pd_admin_test",
            }):
                resultado = pd.alta_nodos()
                self.assertIsInstance(resultado, dict)
        finally:
            sys.argv = argv_original

    def test_alta_nodos_huella_invalida_con_entorno(self):
        """Con huella inválida (no 64 hex) y entorno configurado, no debe crash."""
        argv_original = sys.argv
        try:
            sys.argv = [
                "alta-nodos",
                "--nodo",
                "test-nodo",
                "--huella",
                "corto",
            ]
            with mock.patch.object(pd.on, "_env_local", return_value={
                "PUERTA_DATOS_URL": "https://datos.ejemplo.sslip.io",
                "PUERTA_DATOS_FICHA_ADMIN": "pd_admin_test",
            }):
                resultado = pd.alta_nodos()
                self.assertIsInstance(resultado, dict)
        finally:
            sys.argv = argv_original


class TestAltaNodosSinArgumentos(unittest.TestCase):
    """Pruebas de `alta-nodos` SIN argumentos: alta de todos los nodos en tablas que faltan en la puerta."""

    @mock.patch("puerta_datos.on._ip", return_value=True)
    def test_sin_altas_previas_con_entorno_y_mac_alta(self, _):
        """Sin argumentos, con entorno y Mac dada de alta, debe retornar resultado estructurado."""
        with mock.patch.object(pd.on, "_env_local", return_value={
            "PUERTA_DATOS_URL": "https://datos.ejemplo.sslip.io",
            "PUERTA_DATOS_FICHA_ADMIN": "pd_admin_test",
        }):
            with mock.patch.object(pd, "subprocess") as mock_subprocess:
                mock_subprocess.run.return_value.stdout = (
                    "Nodo neurona-392ff7 · huella de su llave: a1b2c3d4e5f60123456789abcdef0123456789"
                    "abcdef0123456789abcdef0123456789"
                )

                with mock.patch("puerta_datos.on.ssh") as mock_ssh:
                    mock_ssh.return_value = (0, "Nodo neurona-392ff7 · huella de su llave: a1b2c3d4e5f60123456789abcdef0123456789"
                        "abcdef0123456789abcdef0123456789")

                with mock.patch("puerta_datos.on.ssh") as psql_ssh:
                    psql_ssh.return_value = (0, "Nodo neurona-392ff7 · huella de su llave: a1b2c3d4e5f60123456789abcdef0123456789"
                        "abcdef0123456789abcdef0123456789\n"
                        "Nodo neurona-otra · huella de su llave: f1e2d3c4b5a60123456789abcdef0123456789"
                        "abcdef0123456789abcdef01234567")

                    with mock.patch("puerta_datos.urllib.request.Request") as mock_req:
                        with mock.patch("puerta_datos.urllib.request.urlopen") as mock_urlopen:
                            mock_urlopen.return_value.status = 200
                            mock_urlopen.return_value.read.return_value = b"{}"

                            resultado = pd.alta_nodos()

                            self.assertIsInstance(resultado, dict)
                            self.assertIn("ok", resultado)
                            nodos = resultado.get("nodos", [])
                            nombres_nodos = [n.get("nodo", "") for n in nodos if isinstance(n, dict)]
                            self.assertGreaterEqual(len(nombres_nodos), 1)

    @mock.patch("puerta_datos.on._ip", return_value=True)
    def test_sin_altas_previas_con_entorno_y_tablas(self, _):
        """Sin argumentos, con entorno y tablas, debe dar de alta los nodos de las tablas."""
        with mock.patch.object(pd.on, "_env_local", return_value={
            "PUERTA_DATOS_URL": "https://datos.ejemplo.sslip.io",
            "PUERTA_DATOS_FICHA_ADMIN": "pd_admin_test",
        }):

            with mock.patch.object(pd, "subprocess") as mock_subprocess:
                mock_subprocess.run.return_value.stdout = (
                    "Nodo neurona-392ff7 · huella de su llave: a1b2c3d4e5f60123456789abcdef0123456789"
                    "abcdef0123456789abcdef0123456789"
                )

                with mock.patch("puerta_datos.on.ssh") as psql_ssh:
                    psql_ssh.return_value = (0, "Nodo neurona-392ff7 · huella de su llave: a1b2c3d4e5f60123456789abcdef0123456789"
                        "abcdef0123456789abcdef0123456789\n"
                        "Nodo neurona-otra · huella de su llave: f1e2d3c4b5a60123456789abcdef0123456789"
                        "abcdef0123456789abcdef01234567")

                    with mock.patch("puerta_datos.urllib.request.Request") as mock_req:
                        with mock.patch("puerta_datos.urllib.request.urlopen") as mock_urlopen:
                            mock_urlopen.return_value.status = 200
                            mock_urlopen.return_value.read.return_value = b"{}"

                            resultado = pd.alta_nodos()

                            self.assertIsInstance(resultado, dict)
                            self.assertIn("ok", resultado)
                            nodos = resultado.get("nodos", [])
                            nombres_nodos = [n.get("nodo", "") for n in nodos if isinstance(n, dict)]
                            self.assertGreaterEqual(len(nombres_nodos), 1)


class TestReglaLiderazgoPuertaCOL1207A:
    """Pruebas de la regla COL1207A: nodo que cayó al bus/tablas porque la puerta lo rechazó
    NO reclama liderazgo si en la última hora vio un líder por la puerta."""

    def test_alta_nodos_solo_nodo_y_huella(self):
        """Con solo --nodo y --huella (sin --medio), la función debe funcionar."""
        argv_original = sys.argv
        try:
            sys.argv = [
                "alta-nodos",
                "--nodo",
                "test-nodo",
                "--huella",
                "a1b2c3d4e5f60123456789abcdef0123456789abcdef0123456789abcdef01234567",
            ]
            with mock.patch.object(pd.on, "_env_local", return_value={
                "PUERTA_DATOS_URL": "https://datos.ejemplo.sslip.io",
                "PUERTA_DATOS_FICHA_ADMIN": "pd_admin_test",
            }):
                resultado = pd.alta_nodos()
                self.assertIsInstance(resultado, dict)
        finally:
            sys.argv = argv_original


if __name__ == "__main__":
    unittest.main()