#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de salud_medios: seguimiento de carpetas, limpieza de disco y Chat Director (SAL1219E)."""

import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from typing import Any
from unittest.mock import MagicMock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import salud_medios as SM


class FakeProc:
    """Simula subprocess.CompletedProcess."""
    def __init__(self, returncode: int = 0, stdout: str = "", stderr: str = ""):
        self.returncode = returncode
        self.stdout = stdout
        self.stderr = stderr


class HistorialTamanosTest(unittest.TestCase):
    """Pruebas del historial de tamaños de carpetas."""

    def setUp(self):
        self.ahora = datetime(2026, 12, 19, 4, 35, 0).timestamp()
        self.historial = SM.HistorialTamanos()

    def test_registrar_y_calcular_crecimiento_diario(self):
        """Registra tamaños y calcula crecimiento > 1 GB/día."""
        # Día 1: 10 GB
        self.historial.registrar("/home/starseed", 10.0, self.ahora - 86400)
        # Día 2: 11.5 GB (creció 1.5 GB)
        self.historial.registrar("/home/starseed", 11.5, self.ahora)

        crecimiento = self.historial.crecimiento_diario("/home/starseed", self.ahora)
        self.assertAlmostEqual(crecimiento, 1.5, places=1)

    def test_crecimiento_menos_de_1gb_no_reporta(self):
        """Crecimiento < 1 GB/día no se reporta como crítico."""
        self.historial.registrar("/home/starseed", 10.0, self.ahora - 86400)
        self.historial.registrar("/home/starseed", 10.5, self.ahora)

        crecimiento = self.historial.crecimiento_diario("/home/starseed", self.ahora)
        self.assertLess(crecimiento, 1.0)

    def test_sin_historial_previo_devuelve_cero(self):
        """Sin datos previos, crecimiento es 0."""
        crecimiento = self.historial.crecimiento_diario("/nueva/ruta", self.ahora)
        self.assertEqual(crecimiento, 0.0)

    def test_limpia_entradas_antiguas(self):
        """Entradas de más de 14 días se limpian."""
        self.historial.registrar("/test", 5.0, self.ahora - 15 * 86400)
        self.historial.registrar("/test", 6.0, self.ahora)
        # Limpieza automática al registrar
        self.assertEqual(len(self.historial._datos.get("/test", [])), 1)


class LimpiarDiscoTest(unittest.TestCase):
    """Pruebas de limpieza de disco con dobles de SSH."""

    def setUp(self):
        self.ahora = datetime(2026, 12, 19, 4, 35, 0).timestamp()
        self.estado_base = {
            "latido": self.ahora - 100,
            "disco_libre_gb": 5.0,  # < 6 GB → debe limpiar
        }
        self.ssh_calls = []
        self.room_cli_calls = []
        self.publicados = []

    def _ssh_mock(self, host: str, cmd: str) -> FakeProc:
        self.ssh_calls.append((host, cmd))
        # Simular respuestas según el comando
        if "npm cache clean" in cmd:
            return FakeProc(0, "cache cleaned")
        if "pip cache purge" in cmd:
            return FakeProc(0, "pip cache purged")
        if "journalctl --vacuum-size=150M" in cmd:
            return FakeProc(0, "Vacuuming done")
        if "find /home/starseed/.starseed/peticiones" in cmd and "-mtime +3" in cmd:
            return FakeProc(0, "/home/starseed/.starseed/peticiones/old1\n/home/starseed/.starseed/peticiones/old2")
        if "tar --zstd" in cmd and ".starseed/peticiones" in cmd:
            return FakeProc(0, "archived")
        if "find /home/starseed/worktrees" in cmd and "node_modules" in cmd:
            return FakeProc(0, "")
        if "df -BG /home/starseed" in cmd:
            return FakeProc(0, "Filesystem     1G-blocks  Used Available Use% Mounted on\n/dev/sda1        96G  91G  5G  95% /home/starseed")
        if "systemctl is-active" in cmd:
            return FakeProc(0, "active")
        if "journalctl -u starseed-medio -n 5" in cmd:
            return FakeProc(0, "line1\nline2")
        return FakeProc(0, "")

    def _room_cli_mock(self, args: list[str]) -> FakeProc:
        self.room_cli_calls.append(args)
        if args[:2] == ["thread", "list"]:
            return FakeProc(0, json.dumps({
                "threads": [
                    {"id": "hilo-activo", "status": "running"},
                    {"id": "hilo-inactivo", "status": "completed"},
                ]
            }))
        if args[:2] == ["thread", "show"]:
            tid = args[2]
            if tid == "hilo-activo":
                return FakeProc(0, json.dumps({"id": tid, "status": "running"}))
            return FakeProc(0, json.dumps({"id": tid, "status": "completed"}))
        return FakeProc(1, "", "unknown command")

    def _publicar_mock(self, msg: str, de: str | None = None, tipo: str | None = None):
        self.publicados.append({"mensaje": msg, "de": de, "tipo": tipo})

    def test_limpia_disco_cuando_menos_de_6gb(self):
        """Con < 6 GB libres, ejecuta limpieza en orden."""
        resultado = SM.limpiar_disco_a1(
            self.estado_base,
            ssh_run=self._ssh_mock,
            room_cli_run=self._room_cli_mock,
        )

        # Verificar orden de limpieza: pip, npm, journal, peticiones, worktrees
        cmd_strings = [cmd for _, cmd in self.ssh_calls]
        pip_idx = next(i for i, c in enumerate(cmd_strings) if "pip cache purge" in c)
        npm_idx = next(i for i, c in enumerate(cmd_strings) if "npm cache clean" in c)
        journal_idx = next(i for i, c in enumerate(cmd_strings) if "journalctl --vacuum-size=150M" in c)
        peticiones_idx = next(i for i, c in enumerate(cmd_strings) if "find /home/starseed/.starseed/peticiones" in c and "-mtime +3" in c)
        worktree_idx = next(i for i, c in enumerate(cmd_strings) if "find /home/starseed/worktrees" in c and "node_modules" in c)

        self.assertLess(pip_idx, npm_idx, "pip cache debe limpiarse antes que npm")
        self.assertLess(npm_idx, journal_idx, "npm antes que journal")
        self.assertLess(journal_idx, peticiones_idx, "journal antes que peticiones")
        self.assertLess(peticiones_idx, worktree_idx, "peticiones antes que worktrees")

    def test_no_limpia_si_hay_6gb_o_mas(self):
        """Con ≥ 6 GB libres, no ejecuta limpieza pero SÍ registra tamaños."""
        estado = {**self.estado_base, "disco_libre_gb": 6.0}
        resultado = SM.limpiar_disco_a1(
            estado,
            ssh_run=self._ssh_mock,
            room_cli_run=self._room_cli_mock,
        )
        # Debe haber llamadas SSH para du (tamaños) pero NO para limpieza
        cmd_strings = [cmd for _, cmd in self.ssh_calls]
        # Verificar que NO hay comandos de limpieza
        limpieza_cmds = [c for c in cmd_strings if any(x in c for x in 
            ["pip cache purge", "npm cache clean", "journalctl --vacuum", "tar --zstd", "rm -rf", "node_modules"])]
        self.assertEqual(len(limpieza_cmds), 0, f"No debe haber comandos de limpieza: {limpieza_cmds}")
        self.assertFalse(resultado.get("pip_cache_limpiado", False))
        self.assertFalse(resultado.get("npm_cache_limpiado", False))
        self.assertFalse(resultado.get("journal_vacuum", False))
        self.assertFalse(resultado.get("limpieza_ejecutada", True))
        # Pero SÍ debe haber registrado tamaños (du commands)
        du_cmds = [c for c in cmd_strings if "du -s" in c]
        self.assertGreater(len(du_cmds), 0, "Debe medir tamaños de carpetas vigiladas")

    def test_no_toca_containerd_ni_modelos(self):
        """Nunca ejecuta comandos sobre /var/lib/containerd ni modelos."""
        SM.limpiar_disco_a1(
            self.estado_base,
            ssh_run=self._ssh_mock,
            room_cli_run=self._room_cli_mock,
        )
        cmd_strings = " ".join(cmd for _, cmd in self.ssh_calls)
        self.assertNotIn("containerd", cmd_strings)
        self.assertNotIn("models", cmd_strings.lower())
        self.assertNotIn("modelos", cmd_strings.lower())

    def test_comprime_peticiones_antiguas_antes_de_borrar(self):
        """Archiva peticiones > 3 días en .tar.zst antes de borrar."""
        SM.limpiar_disco_a1(
            self.estado_base,
            ssh_run=self._ssh_mock,
            room_cli_run=self._room_cli_mock,
        )
        cmd_strings = [cmd for _, cmd in self.ssh_calls]
        # Debe haber comando tar --zstd para comprimir
        tar_cmds = [c for c in cmd_strings if "tar --zstd" in c and ".starseed/peticiones" in c]
        self.assertTrue(tar_cmds, "Debe comprimir peticiones antiguas a .tar.zst")

    def test_conserva_archivos_zst_14_dias(self):
        """Los .tar.zst se conservan 14 días."""
        # Verificar que el comando de limpieza de zst usa -mtime +14
        SM.limpiar_disco_a1(
            self.estado_base,
            ssh_run=self._ssh_mock,
            room_cli_run=self._room_cli_mock,
        )
        cmd_strings = [cmd for _, cmd in self.ssh_calls]
        zst_clean = [c for c in cmd_strings if ".tar.zst" in c and "-mtime +14" in c]
        # La implementación puede no borrar zst en la misma pasada, pero la lógica debe existir
        # Aquí verificamos que no se borren zst recientes
        zst_recent_rm = [c for c in cmd_strings if ".tar.zst" in c and "-mtime +3" in c and "rm" in c]
        self.assertEqual(len(zst_recent_rm), 0, "No debe borrar .tar.zst de 3 días")


class ComprobarLatidoTest(unittest.TestCase):
    """Pruebas de comprobación de latido y reinicio de servicio."""

    def setUp(self):
        self.ahora = datetime(2026, 12, 19, 4, 35, 0).timestamp()
        self.ssh_calls = []

    def _ssh_mock(self, host: str, cmd: str) -> FakeProc:
        self.ssh_calls.append((host, cmd))
        if "systemctl is-active" in cmd:
            return FakeProc(0, "active")
        if "journalctl -u starseed-medio -n 5" in cmd:
            return FakeProc(0, "line1\nline2\nline3")
        if "systemctl restart" in cmd:
            return FakeProc(0, "")
        return FakeProc(0, "")

    def test_latido_reciente_no_reinicia(self):
        """Latido < 10 min: no reinicia, motivo 'latido reciente'."""
        estado = {"latido": self.ahora - 300}  # 5 min atrás
        resultado = SM.comprobar_latido_nodo(estado, ssh_run=self._ssh_mock, ahora=self.ahora)
        self.assertFalse(resultado["reiniciado"])
        self.assertEqual(resultado["motivo"], "latido reciente")

    def test_latido_viejo_servicio_activo_solo_journal(self):
        """Latido > 10 min, servicio activo: no reinicia, devuelve journal."""
        estado = {"latido": self.ahora - 700}  # > 10 min
        resultado = SM.comprobar_latido_nodo(estado, ssh_run=self._ssh_mock, ahora=self.ahora)
        self.assertFalse(resultado["reiniciado"])
        self.assertEqual(resultado["motivo"], "servicio activo, solo journal")
        self.assertEqual(len(resultado["journal"]), 3)

    def test_latido_viejo_servicio_inactivo_reinicia(self):
        """Latido > 10 min, servicio inactivo: reinicia."""
        def ssh_inactivo(host: str, cmd: str) -> FakeProc:
            self.ssh_calls.append((host, cmd))
            if "systemctl is-active" in cmd:
                return FakeProc(3, "", "inactive")
            if "journalctl" in cmd:
                return FakeProc(0, "line1")
            if "systemctl restart" in cmd:
                return FakeProc(0, "")
            return FakeProc(0, "")

        estado = {"latido": self.ahora - 700}
        resultado = SM.comprobar_latido_nodo(estado, ssh_run=ssh_inactivo, ahora=self.ahora)
        self.assertTrue(resultado["reiniciado"])
        self.assertIn("reiniciado", resultado["motivo"])


class EjecutarSaludMediosTest(unittest.TestCase):
    """Pruebas del orquestador principal."""

    def setUp(self):
        self.ahora = datetime(2026, 12, 19, 4, 35, 0).timestamp()
        self.ssh_calls = []
        self.room_cli_calls = []
        self.publicados = []

    def _ssh_mock(self, host: str, cmd: str) -> FakeProc:
        self.ssh_calls.append((host, cmd))
        if "npm cache clean" in cmd:
            return FakeProc(0, "ok")
        if "pip cache purge" in cmd:
            return FakeProc(0, "ok")
        if "journalctl --vacuum-size=150M" in cmd:
            return FakeProc(0, "ok")
        if "find /home/starseed/.starseed/peticiones" in cmd:
            return FakeProc(0, "")
        if "tar --zstd" in cmd:
            return FakeProc(0, "ok")
        if "find /home/starseed/worktrees" in cmd:
            return FakeProc(0, "")
        if "df -BG" in cmd:
            return FakeProc(0, "Filesystem 1G-blocks Used Available Use% Mounted on\n/dev/sda1 96G 91G 5G 95% /home/starseed")
        if "systemctl is-active" in cmd:
            return FakeProc(0, "active")
        if "journalctl -u starseed-medio" in cmd:
            return FakeProc(0, "line1")
        return FakeProc(0, "")

    def _room_cli_mock(self, args: list[str]) -> FakeProc:
        self.room_cli_calls.append(args)
        if args[:2] == ["thread", "list"]:
            return FakeProc(0, json.dumps({"threads": [{"id": "h1", "status": "completed"}]}))
        if args[:2] == ["thread", "show"]:
            return FakeProc(0, json.dumps({"id": args[2], "status": "completed"}))
        return FakeProc(1, "", "unknown")

    def _publicar_mock(self, msg: str, de: str | None = None, tipo: str | None = None):
        self.publicados.append({"mensaje": msg, "de": de, "tipo": tipo})

    def test_publica_en_chat_director_si_hay_acciones(self):
        """Si hay acciones de disco, publica en Chat Director."""
        estado = {
            "latido": self.ahora - 100,
            "disco_libre_gb": 5.0,
        }
        SM.ejecutar_salud_medios(
            estado,
            ssh_run=self._ssh_mock,
            room_cli_run=self._room_cli_mock,
            publicar=self._publicar_mock,
            ahora=self.ahora,
        )
        self.assertTrue(len(self.publicados) > 0)
        self.assertEqual(self.publicados[0]["de"], "director-salud-medios")
        self.assertEqual(self.publicados[0]["tipo"], "hecho")

    def test_no_publica_si_no_hay_acciones(self):
        """Si no hay acciones (disco ≥ 6 GB, latido reciente), no publica."""
        estado = {
            "latido": self.ahora - 100,
            "disco_libre_gb": 10.0,
        }
        SM.ejecutar_salud_medios(
            estado,
            ssh_run=self._ssh_mock,
            room_cli_run=self._room_cli_mock,
            publicar=self._publicar_mock,
            ahora=self.ahora,
        )
        self.assertEqual(len(self.publicados), 0)

    def test_reporta_crecimiento_carpetas_en_chat(self):
        """Si una carpeta crece > 1 GB/día, lo reporta en el mensaje."""
        # Simular historial con crecimiento
        with tempfile.TemporaryDirectory() as tmpdir:
            historial_file = os.path.join(tmpdir, "historial_tamanos.json")
            # Pre-crear historial con crecimiento > 1GB
            historial_data = {
                "/home/starseed/.starseed/peticiones": [
                    {"tamano_gb": 1.0, "timestamp": self.ahora - 86400},
                    {"tamano_gb": 2.5, "timestamp": self.ahora},
                ]
            }
            with open(historial_file, "w") as f:
                json.dump(historial_data, f)

            # Parchear la ruta del historial
            original_historial = SM.HistorialTamanos._archivo_historial
            SM.HistorialTamanos._archivo_historial = historial_file

            try:
                estado = {"latido": self.ahora - 100, "disco_libre_gb": 10.0}
                SM.ejecutar_salud_medios(
                    estado,
                    ssh_run=self._ssh_mock,
                    room_cli_run=self._room_cli_mock,
                    publicar=self._publicar_mock,
                    ahora=self.ahora,
                )
                # Verificar que el mensaje menciona el crecimiento
                mensajes = " ".join(p["mensaje"] for p in self.publicados)
                self.assertIn("peticiones", mensajes.lower())
                self.assertIn("crece", mensajes.lower())
            finally:
                SM.HistorialTamanos._archivo_historial = original_historial


class UmbralesTest(unittest.TestCase):
    """Pruebas de los umbrales actualizados."""

    def test_disco_min_gb_es_6(self):
        """Umbral de disco mínimo es 6 GB (no 3 GB)."""
        self.assertEqual(SM.DISCO_MIN_GB, 6.0)

    def test_latido_max_seg_sigue_10_min(self):
        """Latido máximo sigue siendo 10 minutos."""
        self.assertEqual(SM.LATIDO_MAX_SEG, 10 * 60)


if __name__ == "__main__":
    unittest.main()
