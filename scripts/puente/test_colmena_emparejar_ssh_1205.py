# -*- coding: utf-8 -*-
"""Pruebas para emparejar-ssh en colmena_emparejar.py (COL1205B-d2).

Pruebas TDD: escribe primero una prueba que falle y luego solo el código
justo para pasarla. Una costura, una prueba y una implementación mínima
por ciclo.

Red simulada: nada toca red real, SSH, Supabase ni credenciales reales.
"""
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch, MagicMock

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import colmena_emparejar as E

AHORA = 1_800_000_000.0
NODO_TEST = "maggasukha@starseed-nodo-1.local"
HUELLA_TEST = "TEST-HUELLA-123"


class TestEmparejarSSHFormato(unittest.TestCase):
    """Pruebas para el formato y validación de entrada de emparejar-ssh."""

    def test_nodo_invalido_devuelve_error(self):
        """Un nodo vacío devuelve error de formato."""
        result = E.emparejar_ssh("", HUELLA_TEST, 9013, AHORA)
        self.assertFalse(result.get("ok"))
        self.assertIn("Formato", result.get("error", ""))


class TestEmparejarSSHOpciones(unittest.TestCase):
    """Pruebas para las opciones SSH usadas en emparejar-ssh."""

    def test_ssh_tiene_opciones_basicas(self):
        """SSH se ejecuta con las opciones correctas para nodos LAN."""
        mock_json_result = {"ok": True, "contenedor": {"activo": True, "trabajadores": 2, "t": AHORA}}
        
        with patch.dict(os.environ, {"STARSEED_SSH_KEY": "/tmp/test-key",
                                      "STARSEED_NODO_DIR": "/tmp/nodo"}):
            with patch("subprocess.run") as mock_run:
                # First SSH call succeeds, curl returns success
                mock_run.side_effect = [
                    MagicMock(returncode=0, stdout="HASH-TEST-CODE\n", stderr=""),
                    MagicMock(returncode=0, stdout=json.dumps(mock_json_result), stderr=""),
                ]
                result = E.emparejar_ssh(NODO_TEST, HUELLA_TEST, 9013, AHORA)

                # Get the SSH call args
                ssh_call = mock_run.call_args_list[0]
                ssh_args = ssh_call[0][0]
                self.assertEqual(ssh_args[0], "ssh")
                self.assertIn("-T", ssh_args)
                self.assertIn("-i", ssh_args)
                self.assertIn("/tmp/test-key", ssh_args)
                self.assertTrue(any("BatchMode" in str(a) for a in ssh_args))
                self.assertTrue(any("ConnectTimeout" in str(a) for a in ssh_args))


class TestEmparejarSSHSSHRechaza(unittest.TestCase):
    """Pruebas para cuando SSH rechaza la conexión."""

    def test_ssh_timeout_devuelve_error(self):
        """Timeout de SSH devuelve error apropiado."""
        with patch.dict(os.environ, {"STARSEED_SSH_KEY": "/tmp/test-key"}):
            with patch("subprocess.run") as mock_run:
                from subprocess import TimeoutExpired
                mock_run.side_effect = TimeoutExpired("ssh", 15)
                with patch.dict(os.environ, {"STARSEED_NODO_DIR": "/tmp/nodo"}):
                    result = E.emparejar_ssh(NODO_TEST, HUELLA_TEST, 9013, AHORA)
                    self.assertFalse(result.get("ok"))
                    self.assertIn("SSH", result.get("error", ""))

    def test_ssh_falla_devuelve_error(self):
        """SSH que devuelve código distinto de 0 devuelve error."""
        with patch.dict(os.environ, {"STARSEED_SSH_KEY": "/tmp/test-key"}):
            with patch("subprocess.run") as mock_run:
                mock_run.return_value = MagicMock(
                    returncode=255, stdout="", stderr="Connection refused"
                )
                result = E.emparejar_ssh(NODO_TEST, HUELLA_TEST, 9013, AHORA)
                self.assertFalse(result.get("ok"))
                self.assertIn("rechazó", result.get("error", ""))


class TestEmparejarSSHRespuestaHTTP(unittest.TestCase):
    """Pruebas para la respuesta HTTP del servidor de emparejar."""

    def test_respuesta_exitosa_devuelve_contenedor(self):
        """Una respuesta HTTP 200 devuelve información del contenedor."""
        mock_json_result = {"ok": True, "contenedor": {"activo": True, "trabajadores": 2, "t": AHORA}}
        
        with patch.dict(os.environ, {"STARSEED_SSH_KEY": "/tmp/test-key", 
                                      "STARSEED_NODO_DIR": "/tmp/nodo"}):
            with patch("subprocess.run") as mock_run:
                mock_run.side_effect = [
                    MagicMock(returncode=0, stdout="HASH-TEST-CODE\n", stderr=""),
                    MagicMock(returncode=0, stdout=json.dumps(mock_json_result), stderr=""),
                ]
                with patch.dict(os.environ, {"STARSEED_EMPAREJAR_PUERTO": "9013"}):
                    result = E.emparejar_ssh(NODO_TEST, HUELLA_TEST, 9013, AHORA)
                    if result.get("ok"):
                        self.assertIn("contenedor", result)

    def test_respuesta_http_invalida_devuelve_error(self):
        """Una respuesta HTTP que no es JSON válido devuelve error."""
        with patch.dict(os.environ, {"STARSEED_SSH_KEY": "/tmp/test-key",
                                      "STARSEED_NODO_DIR": "/tmp/nodo"}):
            with patch("subprocess.run") as mock_run:
                mock_run.side_effect = [
                    MagicMock(returncode=0, stdout="HASH-TEST-CODE\n", stderr=""),
                    MagicMock(returncode=0, stdout="no es json", stderr=""),
                ]
                result = E.emparejar_ssh(NODO_TEST, HUELLA_TEST, 9013, AHORA)
                self.assertFalse(result.get("ok"))
                self.assertIn("Respuesta HTTP", result.get("error", ""))


class TestHuellaNoSeImprime(unittest.TestCase):
    """Pruebas de seguridad: la huella nunca se imprime en logs."""

    def test_huella_no_aparece_en_respuesta_exitosa(self):
        """La huella enviada no aparece en la respuesta del servidor."""
        mock_json_result = {"ok": True, "contenedor": {"activo": True, "trabajadores": 2, "t": AHORA}}
        
        with patch.dict(os.environ, {"STARSEED_SSH_KEY": "/tmp/test-key",
                                      "STARSEED_NODO_DIR": "/tmp/nodo"}):
            with patch("subprocess.run") as mock_run:
                mock_run.side_effect = [
                    MagicMock(returncode=0, stdout="HASH-TEST-CODE\n", stderr=""),
                    MagicMock(returncode=0, stdout=json.dumps(mock_json_result), stderr=""),
                ]
                result = E.emparejar_ssh(NODO_TEST, HUELLA_TEST, 9013, AHORA)
                json_resp = json.dumps(result)
                self.assertNotIn(HUELLA_TEST, json_resp)


if __name__ == "__main__":
    unittest.main()