#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas TDD para emparejar-ssh de colmena_emparejar.py (COL1205A).

Pruebas de comportamiento por la interfaz pública:
- colmena_emparejar.emparejar_ssh(): emparejar un nodo por SSH
- colmena_emparejar Estado de nodos SSH aptos (sin emparejar)
- instalar_trabajador.sh --si: modo sin interactivo

No toca red real, credenciales reales ni carpetas reales.
"""
import json
import os
import sys
import unittest
from pathlib import Path
from typing import Any, Dict, List, Optional

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


class TestEstadoNodosSSH(unittest.TestCase):
    def test_estado_nodos_ssh_devuelve_nodos_activos(self):
        """estado_nodos_ssh lista solo los nodos con contenedor activo."""
        import colmena_emparejar as CE

        with Path("/tmp/test_nodos_estado.json").open("w", encoding="utf-8") as f:
            json.dump({
                "maggabox-test": {
                    "huella": "abc123",
                    "contenedor": {"activo": True, "trabajadores": 2, "t": 1700000000},
                    "registrado": 1700000000,
                }
            }, f)

        estados = CE.estado_nodos_ssh(Path("/tmp/test_nodos_estado.json"))
        self.assertEqual(len(estados), 1)
        self.assertEqual(estados[0]["id"], "maggabox-test")
        self.assertEqual(estados[0]["agentes"], 2)

    def test_estado_nodos_ssh_ignora_inactivos(self):
        """Los nodos con contenedor inactivo no aparecen."""
        import colmena_emparejar as CE

        with Path("/tmp/test_nodos_estado2.json").open("w", encoding="utf-8") as f:
            json.dump({
                "activo": {"huella": "abc", "contenedor": {"activo": True, "trabajadores": 2}, "registrado": 1},
                "inactivo": {"huella": "def", "contenedor": {"activo": False, "trabajadores": 0}, "registrado": 1},
            }, f)

        estados = CE.estado_nodos_ssh(Path("/tmp/test_nodos_estado2.json"))
        ids = [e["id"] for e in estados]
        self.assertIn("activo", ids)
        self.assertNotIn("inactivo", ids)

    def test_estado_nodos_ssh_archivo_inexistente(self):
        """Devuelve lista vacía si el archivo no existe."""
        import colmena_emparejar as CE
        estados = CE.estado_nodos_ssh(Path("/tmp/no_existe_nodos_ssh.json"))
        self.assertEqual(estados, [])


class TestProcesarEmparejarSSH(unittest.TestCase):
    def test_procesar_emparejar_ssh_codigo_valido_huella_correcta(self):
        """Un código válido y huella coincidente empareja el nodo."""
        import colmena_emparejar as CE

        ahora = 1700000000.0
        codigo = CE.generar_codigo()
        CE.guardar_codigo(codigo, Path("/tmp/test_proc_codigos.json"), ahora)

        resultado = CE._procesar_emparejar_ssh(
            codigo=codigo,
            nodo="maggabox-ssh-node",
            huella="deadbeef1234",
            archivo_codigos=Path("/tmp/test_proc_codigos.json"),
            archivo_nodos=Path("/tmp/test_proc_nodos.json"),
            ahora=ahora,
            ssh_fn=lambda *a, **k: (0, "Nodo test · huella de su llave: deadbeef1234", ""),
        )
        self.assertTrue(resultado["ok"])
        self.assertIn("contenedor", resultado)

    def test_procesar_emparejar_ssh_huella_incorrecta_falla(self):
        """Si la huella no coincide, falla."""
        import colmena_emparejar as CE

        ahora = 1700000000.0
        codigo = CE.generar_codigo()
        CE.guardar_codigo(codigo, Path("/tmp/test_proc_huella.json"), ahora)

        resultado = CE._procesar_emparejar_ssh(
            codigo=codigo,
            nodo="maggabox-test",
            huella="huella_esperada",
            archivo_codigos=Path("/tmp/test_proc_huella.json"),
            archivo_nodos=Path("/tmp/test_proc_nodos2.json"),
            ahora=ahora,
            ssh_fn=lambda *a, **k: (0, "Nodo test · huella de su llave: huella_diferente", ""),
        )
        self.assertFalse(resultado["ok"])
        self.assertIn("error", resultado)

    def test_procesar_emparejar_ssh_codigo_expirado(self):
        """Un código expirado no permite emparejar."""
        import colmena_emparejar as CE

        ahora = 1700000000.0
        codigo = CE.generar_codigo()
        CE.guardar_codigo(codigo, Path("/tmp/test_proc_expira.json"), ahora)

        resultado = CE._procesar_emparejar_ssh(
            codigo=codigo,
            nodo="maggabox-test",
            huella="abc123",
            archivo_codigos=Path("/tmp/test_proc_expira.json"),
            archivo_nodos=Path("/tmp/test_proc_nodos3.json"),
            ahora=ahora + CE.EXPIRACION_S + 1,
            ssh_fn=lambda *a, **k: (0, "Nodo test · huella de su llave: abc123", ""),
        )
        self.assertFalse(resultado["ok"])


class TestComandoEmparejarSSH(unittest.TestCase):
    def test_comando_emparejar_ssh_lee_codigo_del_archivo(self):
        """comando_emparejar_ssh lee el código del archivo si no se pasa explícitamente."""
        import colmena_emparejar as CE

        ahora = 1700000000.0
        codigo = CE.generar_codigo()
        CE.guardar_codigo(codigo, Path("/tmp/test_cmd_codigos.json"), ahora)

        # Mock SSH que devuelve la huella correcta como CompletedProcess
        class MockResult:
            returncode = 0
            stdout = "Nodo · huella de su llave: abc123"
            stderr = ""

        def mock_ssh(cmd, **k):
            return MockResult()

        resultado = CE.comando_emparejar_ssh(
            nodo="test-node",
            huella="abc123",
            archivo_codigos=Path("/tmp/test_cmd_codigos.json"),
            archivo_nodos=Path("/tmp/test_cmd_nodos.json"),
            ahora=ahora,
            ssh_fn=mock_ssh,
        )
        self.assertTrue(resultado["ok"])

    def test_comando_emparejar_ssh_error_sin_codigo(self):
        """Fallar si no hay archivo de códigos o está vacío."""
        import colmena_emparejar as CE

        resultado = CE.comando_emparejar_ssh(
            nodo="test-node",
            huella="abc123",
            archivo_codigos=Path("/tmp/no_existe_codigos.json"),
        )
        self.assertFalse(resultado["ok"])
        self.assertIn("código", resultado.get("error", "").lower())


class TestSinPodman(unittest.TestCase):
    def test_sin_podman_el_contenedor_cuenta_como_no_apto(self):
        """Si el nodo no tiene Podman instalado, cuenta como 'no_disponible'."""
        import medios_disponibles as MD

        sondear_fn = lambda: {"discoLibreGb": 100, "ramLibreMb": 2000, "cpu": 4, "contenedores": False}
        medio = MD.clasificar_maggabox(sondear_fn)
        self.assertEqual(medio["estado"], "no_disponible")
        self.assertIn("Podman", medio["detalle"])


class TestInstalarTrabajadorSI(unittest.TestCase):
    def test_flag_si_acepta_copia_existente(self):
        """--si acepta usar y poner al día una copia existente sin preguntar."""
        import tempfile
        import subprocess
        import shutil

        script = Path(__file__).parent / "instalar_trabajador.sh"
        if not script.exists():
            self.skipTest("instalar_trabajador.sh no encontrado")

        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp) / "home"
            home.mkdir()

            mods = Path(tmp) / "mods"
            mods.mkdir()
            (mods / "colmena_logica.py").write_text(
                "TOPE_AGENTES = 4\nHERRAMIENTAS = ('git', 'node', 'python3', 'opencode')",
                encoding="utf-8"
            )

            result = subprocess.run(
                ["bash", str(script), "--seco", "--si"],
                env={
                    **dict(os.environ),
                    "HOME": str(home),
                    "FALSO_UID": "1000",
                    "FALSO_UNAME": "Linux",
                },
                capture_output=True,
                text=True,
                timeout=30,
                cwd=tmp,
            )
            self.assertEqual(result.returncode, 0)
            self.assertIn("Ya hay una copia", result.stdout)

    def test_flag_si_no_interactivo_no_pide_confirmacion(self):
        """--si nunca pide entrada, incluso con copia existente."""
        import tempfile
        import subprocess

        script = Path(__file__).parent / "instalar_trabajador.sh"
        if not script.exists():
            self.skipTest("instalar_trabajador.sh no encontrado")

        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp) / "home"
            home.mkdir()

            result = subprocess.run(
                ["bash", str(script), "--seco", "--si"],
                env={
                    **dict(os.environ),
                    "HOME": str(home),
                    "FALSO_UID": "1000",
                    "FALSO_UNAME": "Linux",
                },
                capture_output=True,
                text=True,
                timeout=30,
                stdin=subprocess.DEVNULL,
                cwd=tmp,
            )
            self.assertEqual(result.returncode, 0)
            self.assertNotIn("¿La uso", result.stdout)


if __name__ == "__main__":
    unittest.main()