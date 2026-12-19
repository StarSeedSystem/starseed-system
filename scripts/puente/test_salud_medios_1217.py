#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para salud_medios.py (SUP1217Z1).

Pruebas sin red: usa dobles para ssh y room-cli.
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from typing import Any
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import salud_medios as SM


class TestLatidoNodo(unittest.TestCase):
    """Pruebas para la comprobación del latido del nodo A1."""

    def test_latido_reciente_no_dispara(self):
        """Latido < 10 min → no hace nada."""
        ahora = 1000000
        estado = {"latido": ahora - 300}  # 5 min atrás
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            return MagicMock(returncode=0, stdout="", stderr="")
        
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
                return MagicMock(returncode=0, stdout="active\n", stderr="")
            if "journalctl" in cmd:
                return MagicMock(returncode=0, stdout="línea1\nlínea2\nlínea3\nlínea4\nlínea5\n", stderr="")
            return MagicMock(returncode=0, stdout="", stderr="")
        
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
                return MagicMock(returncode=3, stdout="inactive\n", stderr="")
            if "journalctl" in cmd:
                return MagicMock(returncode=0, stdout="log1\nlog2\n", stderr="")
            if "systemctl restart" in cmd:
                return MagicMock(returncode=0, stdout="", stderr="")
            return MagicMock(returncode=0, stdout="", stderr="")
        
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
                return MagicMock(returncode=0, stdout="active\n", stderr="")
            if "journalctl" in cmd:
                return MagicMock(returncode=0, stdout="log1\nlog2\n", stderr="")
            return MagicMock(returncode=0, stdout="", stderr="")
        
        SM.comprobar_latido_nodo(
            estado,
            ssh_run=fake_ssh,
            ahora=ahora
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        self.assertFalse(any("systemctl restart" in a[2] for a in ssh_llamadas))


class TestDiscoA1(unittest.TestCase):
    """Pruebas para la limpieza de disco del A1."""

    def test_disco_suficiente_no_limpia(self):
        """Disco > 3 GB → no limpia nada."""
        estado = {"disco_libre_gb": 10.0}
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            return MagicMock(returncode=0, stdout="", stderr="")
        
        SM.limpiar_disco_a1(
            estado,
            ssh_run=fake_ssh,
            room_cli_run=lambda *a, **k: MagicMock(returncode=0, stdout=json.dumps({"threads": []}), stderr="")
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        # No debe llamar a npm cache clean ni rm -rf node_modules
        self.assertFalse(any("npm cache clean" in a[2] for a in ssh_llamadas))
        self.assertFalse(any("rm -rf" in a[2] and "node_modules" in a[2] for a in ssh_llamadas))

    def test_disco_bajo_limpia_npm_cache(self):
        """Disco < 3 GB → ejecuta npm cache clean --force."""
        estado = {"disco_libre_gb": 2.0}
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            if "npm cache clean" in cmd:
                return MagicMock(returncode=0, stdout="", stderr="")
            if "room-cli thread show" in cmd:
                return MagicMock(returncode=0, stdout=json.dumps({"id": "hilo-1", "status": "idle"}), stderr="")
            return MagicMock(returncode=0, stdout="", stderr="")
        
        def fake_room_cli(args, **_):
            if args[:2] == ["thread", "list"]:
                return MagicMock(returncode=0, stdout=json.dumps({"threads": [{"id": "hilo-1", "status": "idle"}]}), stderr="")
            if args[:2] == ["thread", "show"]:
                return MagicMock(returncode=0, stdout=json.dumps({"id": "hilo-1", "status": "idle"}), stderr="")
            return MagicMock(returncode=0, stdout="{}", stderr="")
        
        SM.limpiar_disco_a1(
            estado,
            ssh_run=fake_ssh,
            room_cli_run=fake_room_cli
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        self.assertTrue(any("npm cache clean --force" in a[2] for a in ssh_llamadas))

    def test_disco_bajo_borra_node_modules_worktrees_inactivos(self):
        """Disco < 3 GB → borra node_modules de worktrees de hilos INACTIVOS."""
        estado = {"disco_libre_gb": 1.5}
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            if "npm cache clean" in cmd:
                return MagicMock(returncode=0, stdout="", stderr="")
            if "room-cli thread show" in cmd:
                # Hilo ACTIVO - no se borra
                if "hilo-activo" in cmd:
                    return MagicMock(returncode=0, stdout=json.dumps({"id": "hilo-activo", "status": "running"}), stderr="")
                # Hilo INACTIVO - se borra
                if "hilo-inactivo" in cmd:
                    return MagicMock(returncode=0, stdout=json.dumps({"id": "hilo-inactivo", "status": "completed"}), stderr="")
            if "rm -rf" in cmd and "node_modules" in cmd:
                return MagicMock(returncode=0, stdout="", stderr="")
            return MagicMock(returncode=0, stdout="", stderr="")
        
        def fake_room_cli(args, **_):
            if args[:2] == ["thread", "list"]:
                return MagicMock(returncode=0, stdout=json.dumps({
                    "threads": [
                        {"id": "hilo-activo", "status": "running"},
                        {"id": "hilo-inactivo", "status": "completed"}
                    ]
                }), stderr="")
            return MagicMock(returncode=0, stdout="{}", stderr="")
        
        SM.limpiar_disco_a1(
            estado,
            ssh_run=fake_ssh,
            room_cli_run=fake_room_cli
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        # Debe borrar node_modules del hilo inactivo
        self.assertTrue(any("rm -rf" in a[2] and "hilo-inactivo" in a[2] and "node_modules" in a[2] for a in ssh_llamadas))
        # NO debe borrar node_modules del hilo activo
        self.assertFalse(any("rm -rf" in a[2] and "hilo-activo" in a[2] and "node_modules" in a[2] for a in ssh_llamadas))

    def test_no_toca_codigo_ni_datos(self):
        """Nunca borra código, ramas, datos ni /home/starseed."""
        estado = {"disco_libre_gb": 1.0}
        acciones = []
        
        def fake_ssh(host, cmd, **_):
            acciones.append(("ssh", host, cmd))
            return MagicMock(returncode=0, stdout="", stderr="")
        
        def fake_room_cli(args, **_):
            return MagicMock(returncode=0, stdout=json.dumps({"threads": []}), stderr="")
        
        SM.limpiar_disco_a1(
            estado,
            ssh_run=fake_ssh,
            room_cli_run=fake_room_cli
        )
        
        ssh_llamadas = [a for a in acciones if a[0] == "ssh"]
        for _, _, cmd in ssh_llamadas:
            # Medir (du) es lectura; borrar solo en rutas permitidas y que se rehacen.
            if "rm " in cmd or "-delete" in cmd or "-exec rm" in cmd:
                self.assertTrue(
                    "/home/starseed/.starseed/peticiones" in cmd
                    or "/home/starseed/worktrees" in cmd
                    or "node_modules" in cmd
                    or "/home/ubuntu/.cloudroom-machines" in cmd
                    or "/home/starseed/.cache" in cmd
                    or "/.cache/" in cmd,
                    f"borrado fuera de lo permitido: {cmd}",
                )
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


class TestEjecutarSaludMedios(unittest.TestCase):
    """Prueba de integración: ejecutar_salud_medios orquesta todo."""

    def test_orquesta_latido_y_disco(self):
        """Llama a ambas comprobaciones y publica resultado."""
        ahora = 1000000
        estado = {
            "latido": ahora - 9000,  # viejo
            "disco_libre_gb": 2.0    # bajo
        }
        acciones_ssh = []
        acciones_room = []
        capturado = []
        
        def fake_ssh(host, cmd, **_):
            acciones_ssh.append(("ssh", host, cmd))
            if "systemctl is-active" in cmd:
                return MagicMock(returncode=3, stdout="inactive\n", stderr="")
            if "journalctl" in cmd:
                return MagicMock(returncode=0, stdout="log1\n", stderr="")
            if "systemctl restart" in cmd:
                return MagicMock(returncode=0, stdout="", stderr="")
            if "npm cache clean" in cmd:
                return MagicMock(returncode=0, stdout="", stderr="")
            if "room-cli thread show" in cmd:
                return MagicMock(returncode=0, stdout=json.dumps({"id": "hilo-x", "status": "completed"}), stderr="")
            if "rm -rf" in cmd:
                return MagicMock(returncode=0, stdout="", stderr="")
            return MagicMock(returncode=0, stdout="", stderr="")
        
        def fake_room_cli(args, **_):
            acciones_room.append(args)
            if args[:2] == ["thread", "list"]:
                return MagicMock(returncode=0, stdout=json.dumps({"threads": [{"id": "hilo-x", "status": "completed"}]}), stderr="")
            return MagicMock(returncode=0, stdout="{}", stderr="")
        
        def fake_publicar(mensaje, de=None, tipo=None):
            capturado.append({"mensaje": mensaje, "de": de, "tipo": tipo})
        
        SM.ejecutar_salud_medios(
            estado,
            ssh_run=fake_ssh,
            room_cli_run=fake_room_cli,
            publicar=fake_publicar,
            ahora=ahora
        )
        
        # Verificar que se ejecutaron ambas comprobaciones
        self.assertTrue(any("systemctl is-active" in a[2] for a in acciones_ssh))
        self.assertTrue(any("npm cache clean" in a[2] for a in acciones_ssh))
        # Verificar publicación
        self.assertEqual(len(capturado), 1)
        self.assertEqual(capturado[0]["de"], "director-salud-medios")


if __name__ == "__main__":
    unittest.main()
