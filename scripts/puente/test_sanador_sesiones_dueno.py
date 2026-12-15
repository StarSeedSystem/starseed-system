#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""NotebookLM se comprueba primero en su dueño (el A1, por SSH); la Mac no abre ventanas si el A1 está viva.

Todo simulado: subprocess.run y el HOME son falsos; no hay red, SSH real ni Terminal.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sanador_sesiones as SS

CFG = {"notebooklm": {"activo": True, "ssh_host": "starseed-a1", "usuario": "starseed",
                      "orden": "~/.starseed/venvs/notebooklm/bin/notebooklm auth check --test",
                      "timeout_s": 60, "ventana_horas": 24}}
AHORA = datetime(2026, 12, 14, 12, 0)


class DuenoTest(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.TemporaryDirectory()
        base = Path(self.t.name)
        self.home = base / "home"
        self.home.mkdir()
        self.cfg = base / "duenos.json"
        self.cfg.write_text(json.dumps(CFG), encoding="utf-8")
        self.estado = base / "estado.json"
        self.log = base / "sesiones.jsonl"
        self.ssh = []
        self.ventanas = []
        self.respuesta = SimpleNamespace(returncode=0, stdout="Authentication is valid\n", stderr="")
        ps = [patch.object(SS, "DUENOS_DEF", self.cfg),
              patch.object(SS.Path, "home", return_value=self.home),
              patch.object(SS, "_resolver_binario", return_value=None),
              patch.object(SS.subprocess, "run", side_effect=self._run)]
        for p in ps:
            p.start()
            self.addCleanup(p.stop)

    def tearDown(self):
        self.t.cleanup()

    def _run(self, argv, **kw):
        if argv and argv[0] == "ssh":
            self.ssh.append((argv, kw.get("timeout")))
            if isinstance(self.respuesta, Exception):
                raise self.respuesta
            return self.respuesta
        raise AssertionError(f"subprocess inesperado: {argv}")

    def _sanador(self):
        s = SS.SanadorSesiones(log_file=self.log, estado_file=self.estado, ahora_fn=lambda: AHORA,
                               iniciar_fn=self._iniciar)
        recetas = [lambda: {"ok": False, "motivo": "no sirve"}, SS._receta_notebooklm_pedir_mac]
        s.registrar("notebooklm", SS._comprobar_notebooklm, recetas, "notebooklm")
        return s

    def _iniciar(self, sesion, motivo):
        self.ventanas.append(sesion)
        return {"ok": True, "detalle": "ventana"}

    def _pedir_mac_falso(self):
        return patch.object(SS.subprocess, "run", side_effect=self._run_con_buzon)

    def _run_con_buzon(self, argv, **kw):
        if "encargos_buzon" in " ".join(map(str, argv)):
            self.ventanas.append("receta5")
            return SimpleNamespace(returncode=0, stdout="", stderr="")
        return self._run(argv, **kw)

    def test_a1_viva_sin_ventanas_ni_recetas(self):
        s = self._sanador()
        r = s.comprobar("notebooklm")
        self.assertTrue(r["ok"])
        self.assertEqual(r["detalle"], "viva (en el A1)")
        self.assertEqual(len(self.ssh), 1)
        argv, timeout = self.ssh[0]
        self.assertEqual(timeout, 60)
        self.assertIn("starseed-a1", argv)
        self.assertIn("sudo -n -u starseed bash -lc", argv[-1])
        self.assertIn("auth check --test", argv[-1])
        with self._pedir_mac_falso():
            res = s.reparar("notebooklm")
        self.assertTrue(res["ok"])
        self.assertEqual(self.ventanas, [])
        est = s.actualizar_estado_agregado()
        self.assertEqual(est["detalle"]["notebooklm"]["estado"], "viva")

    def test_a1_caida_pide_una_vez(self):
        self.respuesta = SimpleNamespace(returncode=1, stdout="Authentication expired", stderr="")
        s = self._sanador()
        self.assertFalse(s.comprobar("notebooklm")["ok"])
        with self._pedir_mac_falso():
            s.reparar("notebooklm")
            self.assertEqual(self.ventanas.count("notebooklm"), 1)
            self.assertEqual(self.ventanas.count("receta5"), 1)
            # segundo ciclo, 5 min después: nada nuevo
            s.ahora_fn = lambda: AHORA + timedelta(minutes=5)
            s.reparar("notebooklm")
        self.assertEqual(self.ventanas.count("notebooklm"), 1)
        self.assertEqual(self.ventanas.count("receta5"), 1)
        self.assertIn("notebooklm", json.loads(self.estado.read_text())["ultimo_inicio"])

    def test_ventana_de_hace_3_horas_no_se_repite(self):
        self.respuesta = SimpleNamespace(returncode=1, stdout="Authentication expired", stderr="")
        s = self._sanador()
        s._ultimo_inicio["notebooklm"] = (AHORA - timedelta(hours=3)).isoformat()
        with self._pedir_mac_falso():
            res = s.reparar("notebooklm")
        self.assertEqual(self.ventanas, [])
        self.assertEqual(res.get("escalado"), "inicio_ya_avisado")

    def test_ventana_de_hace_25_horas_si_se_repite(self):
        self.respuesta = SimpleNamespace(returncode=1, stdout="Authentication expired", stderr="")
        s = self._sanador()
        s._ultimo_inicio["notebooklm"] = (AHORA - timedelta(hours=25)).isoformat()
        with self._pedir_mac_falso():
            s.reparar("notebooklm")
        self.assertEqual(self.ventanas.count("notebooklm"), 1)

    def test_a1_timeout_cuenta_caida_sin_repetir_ventana(self):
        self.respuesta = subprocess.TimeoutExpired("ssh", 60)
        s = self._sanador()
        r = s.comprobar("notebooklm")
        self.assertFalse(r["ok"])
        self.assertIn("no respondió", r["motivo"])
        s._ultimo_inicio["notebooklm"] = (AHORA - timedelta(hours=10)).isoformat()
        with self._pedir_mac_falso():
            s.reparar("notebooklm")
        self.assertEqual(self.ventanas, [])

    def test_desactivado_por_config_no_usa_ssh(self):
        self.cfg.write_text(json.dumps({"notebooklm": dict(CFG["notebooklm"], activo=False)}), encoding="utf-8")
        s = self._sanador()
        r = s.comprobar("notebooklm")
        self.assertEqual(self.ssh, [])
        self.assertTrue(r.get("no_instalado"))
        self.assertEqual(s._horas_ventana("notebooklm"), SS.AVISO_INICIO_HORAS)

    def test_desactivado_por_entorno(self):
        with patch.dict(os.environ, {"STARSEED_SANADOR_DUENO": "0"}):
            self._sanador().comprobar("notebooklm")
        self.assertEqual(self.ssh, [])

    def test_config_del_repo_es_valida(self):
        cfg = SS._cargar_config_dueno("notebooklm", Path(__file__).parent.parent.parent / "config" / "sesiones-duenos.json")
        self.assertEqual(cfg["ssh_host"], "starseed-a1")
        self.assertEqual(cfg["ventana_horas"], 24)


if __name__ == "__main__":
    unittest.main()
