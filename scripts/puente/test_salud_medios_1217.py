#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para salud_medios.py (SUP1218C).

Pruebas sin red: usa dobles para ssh, oracle_nodo, director_chat y reloj.
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import time
import unittest
from typing import Any
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import salud_medios as SM


def _mock_proc(returncode=0, stdout="", stderr=""):
    """Crea un mock de subprocess.CompletedProcess."""
    m = MagicMock()
    m.returncode = returncode
    m.stdout = stdout
    m.stderr = stderr
    return m


class TestLatidoNodo(unittest.TestCase):
    """Pruebas para la comprobación del latido del nodo A1."""

    def test_latido_reciente_no_dispara(self):
        """Latido < 10 min → no hace nada."""
        ahora = 1000000
        estado = {"latido": ahora - 300}  # 5 min atrás
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            return _mock_proc()
        
        SM.comprobar_latido_nodo(
            estado, 
            ssh_run=fake_ssh,
            ahora=ahora
        )
        # No debe llamar a ssh para systemctl ni journal
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        self.assertEqual(len(ssh_llamadas), 0)

    def test_latido_viejo_dispara_systemctl_y_journal(self):
        """Latido > 10 min → llama systemctl is-active y journalctl -n 5."""
        ahora = 1000000
        estado = {"latido": ahora - 9000}  # 2.5 h atrás (9000 s = 150 min)
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            if "systemctl is-active" in cmd:
                return _mock_proc(returncode=0, stdout="active\n")
            if "journalctl" in cmd:
                return _mock_proc(returncode=0, stdout="línea1\nlínea2\nlínea3\nlínea4\nlínea5\n")
            return _mock_proc()
        
        SM.comprobar_latido_nodo(
            estado,
            ssh_run=fake_ssh,
            ahora=ahora
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        self.assertGreaterEqual(len(ssh_llamadas), 2)
        # Verificar que se llamó a systemctl is-active
        self.assertTrue(any("systemctl is-active starseed-medio" in a[2] for a in ssh_llamadas))
        # Verificar que se llamó a journalctl -n 5
        self.assertTrue(any("journalctl -u starseed-medio -n 5" in a[2] for a in ssh_llamadas))

    def test_latido_viejo_servicio_inactivo_reinicia(self):
        """Latido viejo + servicio inactivo → reinicia con sudo."""
        ahora = 1000000
        estado = {"latido": ahora - 9000}
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            if "systemctl is-active" in cmd:
                return _mock_proc(returncode=3, stdout="inactive\n")
            if "journalctl" in cmd:
                return _mock_proc(returncode=0, stdout="log1\nlog2\n")
            if "systemctl restart" in cmd:
                return _mock_proc(returncode=0)
            return _mock_proc()
        
        SM.comprobar_latido_nodo(
            estado,
            ssh_run=fake_ssh,
            ahora=ahora
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        self.assertTrue(any("sudo -n systemctl restart starseed-medio" in a[2] for a in ssh_llamadas))

    def test_latido_viejo_servicio_activo_no_reinicia(self):
        """Latido viejo + servicio activo → NO reinicia, solo registra journal."""
        ahora = 1000000
        estado = {"latido": ahora - 9000}
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            if "systemctl is-active" in cmd:
                return _mock_proc(returncode=0, stdout="active\n")
            if "journalctl" in cmd:
                return _mock_proc(returncode=0, stdout="log1\nlog2\n")
            return _mock_proc()
        
        SM.comprobar_latido_nodo(
            estado,
            ssh_run=fake_ssh,
            ahora=ahora
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        self.assertFalse(any("systemctl restart" in a[2] for a in ssh_llamadas))


class TestDiscoA1(unittest.TestCase):
    """Pruebas para la limpieza de disco del A1 (compatibilidad: función antigua)."""

    def test_disco_suficiente_no_limpia(self):
        """Disco >= 5 GB → no limpia nada."""
        estado = {"disco_libre_gb": 10.0}
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            return _mock_proc()
        
        def fake_room_cli(args, **_):
            return _mock_proc(stdout=json.dumps({"threads": []}))
        
        SM.limpiar_disco_a1(
            estado,
            ssh_run=fake_ssh,
            room_cli_run=fake_room_cli
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        # No debe llamar a npm cache clean ni rm -rf node_modules
        self.assertFalse(any("npm cache clean" in a[2] for a in ssh_llamadas))
        self.assertFalse(any("rm -rf" in a[2] and "node_modules" in a[2] for a in ssh_llamadas))

    def test_disco_bajo_umbral_antiguo_limpia_npm_cache(self):
        """Disco < 3 GB (umbral antiguo) → ejecuta npm cache clean --force (compatibilidad)."""
        estado = {"disco_libre_gb": 2.0}
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            if "npm cache clean" in cmd:
                return _mock_proc(returncode=0)
            if "room-cli thread show" in cmd:
                return _mock_proc(stdout=json.dumps({"id": "hilo-1", "status": "idle"}))
            return _mock_proc()
        
        def fake_room_cli(args, **_):
            if args[:2] == ["thread", "list"]:
                return _mock_proc(stdout=json.dumps({"threads": [{"id": "hilo-1", "status": "idle"}]}))
            if args[:2] == ["thread", "show"]:
                return _mock_proc(stdout=json.dumps({"id": "hilo-1", "status": "idle"}))
            return _mock_proc(stdout="{}")
        
        SM.limpiar_disco_a1(
            estado,
            ssh_run=fake_ssh,
            room_cli_run=fake_room_cli
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        self.assertTrue(any("npm cache clean --force" in a[2] for a in ssh_llamadas))

    def test_no_toca_codigo_ni_datos(self):
        """Nunca borra código, ramas, datos ni /home/starseed."""
        estado = {"disco_libre_gb": 1.0}
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            return _mock_proc()
        
        def fake_room_cli(args, **_):
            return _mock_proc(stdout=json.dumps({"threads": []}))
        
        SM.limpiar_disco_a1(
            estado,
            ssh_run=fake_ssh,
            room_cli_run=fake_room_cli
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        for _, _, cmd in ssh_llamadas:
            self.assertNotIn("/home/starseed", cmd)
            self.assertNotIn("git branch", cmd)
            self.assertNotIn("rm -rf /home", cmd)


class TestPublicarChatDirector(unittest.TestCase):
    """Pruebas para la publicación en el Chat Director."""

    def test_publica_resumen_acciones(self):
        """Publica en director_chat.publicar con de='director-salud-medios'."""
        acciones = {
            "latido": {"reiniciado": True, "journal": ["log1", "log2"]},
            "disco": {"npm_cache_limpiado": True, "worktrees_limpiados": ["hilo-1", "hilo-2"]}
        }
        capturado = []
        
        def fake_publicar(mensaje, de=None, tipo=None):
            capturado.append({"mensaje": mensaje, "de": de, "tipo": tipo})
        
        SM.publicar_chat_director(acciones, publicar=fake_publicar)
        
        self.assertEqual(len(capturado), 1)
        self.assertEqual(capturado[0]["de"], "director-salud-medios")
        self.assertEqual(capturado[0]["tipo"], "hecho")
        self.assertIn("reiniciado", capturado[0]["mensaje"])
        self.assertIn("npm cache", capturado[0]["mensaje"])

    def test_no_publica_si_nada_hecho(self):
        """Si no hubo acciones, no publica."""
        acciones = {"latido": {}, "disco": {}}
        capturado = []
        
        def fake_publicar(mensaje, de=None, tipo=None):
            capturado.append({"mensaje": mensaje, "de": de, "tipo": tipo})
        
        SM.publicar_chat_director(acciones, publicar=fake_publicar)
        
        self.assertEqual(len(capturado), 0)


class TestMain(unittest.TestCase):
    """Pruebas para la función main() con --una-vez y --seco."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp()
        self.pulso_path = os.path.join(self.temp_dir, "salud-medios.json")
        self.original_pulso = SM.PULSO_RUTA
        SM.PULSO_RUTA = self.pulso_path

    def tearDown(self):
        SM.PULSO_RUTA = self.original_pulso
        import shutil
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def _patch_modules(self):
        """Patch oracle_nodo and director_chat where they're imported in salud_medios."""
        # Create mock modules
        mock_oracle = MagicMock()
        mock_director_chat = MagicMock()
        
        # Patch them in sys.modules so imports inside functions get the mocks
        import sys
        sys.modules['oracle_nodo'] = mock_oracle
        sys.modules['director_chat'] = mock_director_chat
        
        # Also patch the local references in salud_medios if they were already imported
        SM.oracle_nodo = mock_oracle
        SM.director_chat = mock_director_chat
        
        return mock_oracle, mock_director_chat

    def test_main_seco_no_llama_comandos_cambio(self):
        """--seco no llama a ninguna orden que cambie algo."""
        mock_oracle, mock_director_chat = self._patch_modules()
        
        # Configurar oracle_nodo.estado para devolver disco bajo
        mock_oracle.estado.return_value = (
            {},  # estado_a1
            {"latido": time.time() - 100, "disco_libre_gb": 3.7},  # nodo
            []   # servicios
        )
        mock_oracle.ssh.return_value = (0, "")
        
        # Ejecutar main con --seco
        rc = SM.main(["--seco"])
        
        self.assertEqual(rc, 0)
        # oracle_nodo.ssh NO debe haber sido llamado con comandos de limpieza
        for call in mock_oracle.ssh.call_args_list:
            cmd = call[0][0] if call[0] else ""
            self.assertNotIn("npm cache clean", cmd)
            self.assertNotIn("pip cache purge", cmd)
            self.assertNotIn("rm ", cmd)
        # director_chat.publicar no debe haber sido llamado
        mock_director_chat.publicar.assert_not_called()

    def test_main_una_vez_disco_bajo_limpia_y_avisa(self):
        """3.7 GB → limpia una vez (npm y pip) y avisa si sigue bajo."""
        mock_oracle, mock_director_chat = self._patch_modules()
        
        ahora = time.time()
        mock_oracle.estado.return_value = (
            {},
            {"latido": ahora - 100, "disco_libre_gb": 3.7},
            []
        )
        # ssh devuelve éxito para npm y pip
        mock_oracle.ssh.return_value = (0, "")
        
        rc = SM.main(["--una-vez"])
        
        self.assertEqual(rc, 0)
        # Verificar que se llamó a npm cache clean y pip cache purge para starseed y ubuntu
        ssh_calls = [call[0][0] for call in mock_oracle.ssh.call_args_list]
        npm_calls = [c for c in ssh_calls if "npm cache clean" in c]
        pip_calls = [c for c in ssh_calls if "pip cache purge" in c]
        self.assertEqual(len(npm_calls), 2)  # starseed y ubuntu
        self.assertEqual(len(pip_calls), 2)  # starseed y ubuntu
        # Verificar que se publicó aviso (disco sigue bajo tras limpiar)
        mock_director_chat.publicar.assert_called()
        call_args = mock_director_chat.publicar.call_args
        self.assertEqual(call_args[1]["de"], "director-salud-medios")
        self.assertEqual(call_args[1]["tipo"], "aviso")

    def test_main_no_repite_limpieza_antes_de_6h(self):
        """Tras limpiar, no repite antes de 6 h."""
        mock_oracle, mock_director_chat = self._patch_modules()
        
        ahora = time.time()
        # Escribir pulso previo con limpieza reciente
        pulso_previo = {
            "t": ahora - 100,
            "hecho": "disco: limpié cachés npm/pip",
            "disco_libre_gb": 3.7,
            "latido_min": 1.0,
            "ultima_limpieza": ahora - 100,  # hace 100 segundos
            "ultimo_aviso": 0,
        }
        with open(SM.PULSO_RUTA, "w", encoding="utf-8") as f:
            json.dump(pulso_previo, f)
        
        mock_oracle.estado.return_value = (
            {},
            {"latido": ahora - 100, "disco_libre_gb": 3.7},
            []
        )
        mock_oracle.ssh.return_value = (0, "")
        
        rc = SM.main(["--una-vez"])
        
        self.assertEqual(rc, 0)
        # ssh NO debe haber sido llamado con comandos de limpieza
        for call in mock_oracle.ssh.call_args_list:
            cmd = call[0][0] if call[0] else ""
            self.assertNotIn("npm cache clean", cmd)
            self.assertNotIn("pip cache purge", cmd)

    def test_main_aviso_solo_uno_cada_6h(self):
        """Tras limpiar con 4 GB → un aviso, y no otro a los 5 min."""
        mock_oracle, mock_director_chat = self._patch_modules()
        
        ahora = time.time()
        # Escribir pulso previo con aviso reciente
        pulso_previo = {
            "t": ahora - 100,
            "hecho": "disco: limpié cachés npm/pip",
            "disco_libre_gb": 4.0,
            "latido_min": 1.0,
            "ultima_limpieza": ahora - 100,
            "ultimo_aviso": ahora - 100,  # hace 100 segundos
        }
        with open(SM.PULSO_RUTA, "w", encoding="utf-8") as f:
            json.dump(pulso_previo, f)
        
        mock_oracle.estado.return_value = (
            {},
            {"latido": ahora - 100, "disco_libre_gb": 4.0},
            []
        )
        mock_oracle.ssh.return_value = (0, "")
        
        rc = SM.main(["--una-vez"])
        
        self.assertEqual(rc, 0)
        # director_chat.publicar NO debe haber sido llamado (aviso muy reciente)
        mock_director_chat.publicar.assert_not_called()

    def test_main_a1_sin_respuesta_no_hace_nada(self):
        """A1 sin respuesta (oracle_nodo.estado lanza o devuelve vacío) → no hace nada con ese dato."""
        mock_oracle, mock_director_chat = self._patch_modules()
        
        mock_oracle.estado.side_effect = Exception("sin A1")
        mock_oracle.ssh.return_value = (1, "sin A1")
        
        rc = SM.main(["--una-vez"])
        
        self.assertEqual(rc, 0)
        # No debe intentar limpiar ni avisar
        mock_oracle.ssh.assert_not_called()
        mock_director_chat.publicar.assert_not_called()

    def test_main_escribe_pulso_atomico(self):
        """Cada pasada de verdad escribe ~/.starseed/salud-medios.json atómicamente."""
        mock_oracle, mock_director_chat = self._patch_modules()
        
        ahora = time.time()
        mock_oracle.estado.return_value = (
            {},
            {"latido": ahora - 100, "disco_libre_gb": 6.0},  # disco OK
            []
        )
        mock_oracle.ssh.return_value = (0, "")
        
        rc = SM.main(["--una-vez"])
        
        self.assertEqual(rc, 0)
        # Verificar que se escribió el pulso
        self.assertTrue(os.path.exists(SM.PULSO_RUTA))
        with open(SM.PULSO_RUTA, encoding="utf-8") as f:
            pulso = json.load(f)
        self.assertIn("t", pulso)
        self.assertIn("hecho", pulso)
        self.assertIn("disco_libre_gb", pulso)
        self.assertIn("latido_min", pulso)
        self.assertIn("ultima_limpieza", pulso)
        self.assertIn("ultimo_aviso", pulso)
        self.assertIsInstance(pulso["hecho"], str)
        self.assertGreater(len(pulso["hecho"]), 0)

    def test_main_sin_args_muestra_ayuda(self):
        """Sin argumentos muestra ayuda y sale 0."""
        rc = SM.main([])
        self.assertEqual(rc, 0)


class TestNoRmCommands(unittest.TestCase):
    """Verificar que ningún comando contiene 'rm '."""

    def _patch_modules(self):
        mock_oracle = MagicMock()
        mock_director_chat = MagicMock()
        import sys
        sys.modules['oracle_nodo'] = mock_oracle
        sys.modules['director_chat'] = mock_director_chat
        SM.oracle_nodo = mock_oracle
        SM.director_chat = mock_director_chat
        return mock_oracle, mock_director_chat

    def test_no_rm_en_comandos(self):
        """Ninguna orden ejecutada contiene 'rm '."""
        mock_oracle, mock_director_chat = self._patch_modules()
        
        ahora = time.time()
        mock_oracle.estado.return_value = (
            {},
            {"latido": ahora - 100, "disco_libre_gb": 3.7},
            []
        )
        mock_oracle.ssh.return_value = (0, "")
        
        SM.main(["--una-vez"])
        
        for call in mock_oracle.ssh.call_args_list:
            cmd = call[0][0] if call[0] else ""
            self.assertNotIn("rm ", cmd, f"Comando contiene 'rm ': {cmd}")


class TestAccionesDirectorEnFondo(unittest.TestCase):
    """Verificar que ACCIONES_DIRECTOR_EN_FONDO tiene salud_medios."""

    def test_acciones_director_tiene_salud_medios(self):
        """ACCIONES_DIRECTOR_EN_FONDO tiene 'salud_medios' con un guion que existe."""
        import autocuracion_mando as AM
        
        self.assertIn("salud_medios", AM.ACCIONES_DIRECTOR_EN_FONDO)
        acciones = AM.ACCIONES_DIRECTOR_EN_FONDO["salud_medios"]
        self.assertEqual(len(acciones), 1)
        guion, args = acciones[0]
        self.assertEqual(guion, "salud_medios.py")
        self.assertEqual(args, ["--una-vez"])
        # Verificar que el archivo existe
        ruta_guion = os.path.join(os.path.dirname(AM.__file__), guion)
        self.assertTrue(os.path.exists(ruta_guion), f"Guion no existe: {ruta_guion}")


class TestPulsosDirector(unittest.TestCase):
    """Verificar que PULSOS_DIRECTOR tiene salud_medios."""

    def test_pulsos_director_tiene_salud_medios(self):
        """PULSOS_DIRECTOR tiene 'salud_medios' con ruta y claves correctas."""
        import autocuracion_mando as AM
        
        self.assertIn("salud_medios", AM.PULSOS_DIRECTOR)
        ruta, claves = AM.PULSOS_DIRECTOR["salud_medios"]
        self.assertEqual(ruta, os.path.expanduser("~/.starseed/salud-medios.json"))
        self.assertEqual(claves, ("hecho", "t"))


if __name__ == "__main__":
    unittest.main()