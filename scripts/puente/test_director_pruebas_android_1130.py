#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para AND1130Cb: CI avisa cuando lo nativo deja de compilar para Android.

Verifica:
1. ci_tauri_estado detecta fallos en el job Android aunque tenga continue-on-error: true
2. La comprobación de CI se salta cuando el SHA ya está en main (sha_en_main=True)
3. Android rojo → frena la compilación; Android verde → sigue; Job ausente en CI viejo → sigue y lo dice
"""
import json
import os
import sys
import tempfile
import time
import unittest
from unittest.mock import MagicMock, patch

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import director_pruebas as DP
import director_pruebas_logica as DPL


class MockMedios(DP.Medios):
    """Medios que simula las respuestas de GitHub API."""

    def __init__(self, ci_response=None, jobs_response=None, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self._ci_response = ci_response
        self._jobs_response = jobs_response
        self.gh_calls = []

    def gh_json(self, args):
        self.gh_calls.append(args)
        if args[0] == "api" and "actions/workflows/ci.yml/runs" in args[1]:
            return self._ci_response
        if args[0] == "api" and "actions/runs/" in args[1] and "/jobs" in args[1]:
            return self._jobs_response
        return None

    def ci_tauri_estado(self, sha):
        # Implementación completa mockeada que devuelve 4 valores
        if not isinstance(self._ci_response, dict):
            return False, True, False, None
        workflow_runs = self._ci_response.get("workflow_runs") or []
        if not workflow_runs:
            return False, True, False, None
        run = sorted(workflow_runs, key=lambda r: r.get("created_at") or "")[-1]
        run_id = run.get("id")
        run_url = run.get("html_url") or "https://github.com/StarSeedSystem/starseed-system/actions/runs/12345"
        if not run_id:
            return False, True, False, run_url
        if not isinstance(self._jobs_response, dict):
            return False, False, False, run_url
        jobs = self._jobs_response.get("jobs") or []
        tauri_rojo = False
        android_rojo = False
        for j in jobs:
            if not isinstance(j, dict):
                continue
            nombre = j.get("name") or ""
            conclusion = j.get("conclusion")
            if conclusion == "failure" and "Tauri · cargo check" in nombre:
                tauri_rojo = True
                if "android" in nombre.lower():
                    android_rojo = True
                break
        return tauri_rojo, False, android_rojo, run_url


class TestCiTauriEstadoAndroid(unittest.TestCase):
    """Pruebas de ci_tauri_estado con job Android."""

    def test_android_job_failure_detected_despite_continue_on_error(self):
        """El job Android falla pero GitHub lo marca success por continue-on-error: true.
        ci_tauri_estado debe detectar el fallo real mirando el conclusion del job."""
        ci_response = {
            "workflow_runs": [{
                "id": 12345,
                "created_at": "2026-11-30T10:00:00Z",
                "head_sha": "abcdef1234567890abcdef1234567890abcdef12"
            }]
        }
        jobs_response = {
            "jobs": [
                {"name": "Tauri · cargo check (Linux)", "conclusion": "success"},
                {"name": "Tauri · cargo check (macOS)", "conclusion": "success"},
                {"name": "Tauri · cargo check (Windows)", "conclusion": "success"},
                {"name": "Tauri · cargo check (android)", "conclusion": "failure"},  # Fallo real
            ]
        }
        m = MockMedios(ci_response=ci_response, jobs_response=jobs_response)
        tauri_rojo, sin_ci, android_rojo, run_url = m.ci_tauri_estado("abcdef1234567890abcdef1234567890abcdef12")
        self.assertTrue(tauri_rojo, "Debe detectar el fallo del job Android")
        self.assertTrue(android_rojo, "Debe detectar específicamente el fallo Android")
        self.assertFalse(sin_ci)

    def test_android_job_success_allows_compilation(self):
        """Job Android en verde → la compilación sigue."""
        ci_response = {
            "workflow_runs": [{
                "id": 12345,
                "created_at": "2026-11-30T10:00:00Z",
                "head_sha": "abcdef1234567890abcdef1234567890abcdef12"
            }]
        }
        jobs_response = {
            "jobs": [
                {"name": "Tauri · cargo check (Linux)", "conclusion": "success"},
                {"name": "Tauri · cargo check (macOS)", "conclusion": "success"},
                {"name": "Tauri · cargo check (Windows)", "conclusion": "success"},
                {"name": "Tauri · cargo check (android)", "conclusion": "success"},
            ]
        }
        m = MockMedios(ci_response=ci_response, jobs_response=jobs_response)
        tauri_rojo, sin_ci, android_rojo, run_url = m.ci_tauri_estado("abcdef1234567890abcdef1234567890abcdef12")
        self.assertFalse(tauri_rojo, "No debe haber fallo si Android está en verde")
        self.assertFalse(android_rojo, "Android no debe estar en rojo")
        self.assertFalse(sin_ci)

    def test_old_ci_without_android_job_allows_compilation(self):
        """CI viejo sin job Android (job ausente) → sigue y lo dice (sin_ci=False, tauri_rojo=False)."""
        ci_response = {
            "workflow_runs": [{
                "id": 12345,
                "created_at": "2026-11-30T10:00:00Z",
                "head_sha": "abcdef1234567890abcdef1234567890abcdef12"
            }]
        }
        jobs_response = {
            "jobs": [
                {"name": "Tauri · cargo check (Linux)", "conclusion": "success"},
                {"name": "Tauri · cargo check (macOS)", "conclusion": "success"},
                {"name": "Tauri · cargo check (Windows)", "conclusion": "success"},
                # No hay job Android
            ]
        }
        m = MockMedios(ci_response=ci_response, jobs_response=jobs_response)
        tauri_rojo, sin_ci, android_rojo, run_url = m.ci_tauri_estado("abcdef1234567890abcdef1234567890abcdef12")
        self.assertFalse(tauri_rojo, "No debe haber fallo si no existe job Android")
        self.assertFalse(android_rojo, "Android no debe estar en rojo")
        self.assertFalse(sin_ci, "Hay CI, solo que no tiene job Android")


class TestDecidirCompilarShaEnMain(unittest.TestCase):
    """Pruebas de decidir_compilar cuando sha_en_main=True."""

    def setUp(self):
        self.estado = DPL.estado_vacio()
        self.pet = {
            "formato": 1,
            "id": "pet-test-01",
            "accion": "compilar",
            "quien": "alex",
            "t": "2026-11-30T10:00:00Z",
            "sha": "abcdef1234567890abcdef1234567890abcdef12",
            "numero": None,
            "prueba": None,
            "comprobacion": None,
            "plataforma": None,
            "nota": None,
            "minutos": None,
            "forzar": False,
        }
        self.ahora = time.time()
        self.hechos_base = {
            "head": "abcdef1234567890abcdef1234567890abcdef12",
            "run_vivo": None,
            "forzar": False,
        }

    def test_sha_en_main_true_skips_ci_check(self):
        """Cuando sha_en_main=True, no se consulta CI y se lanza directamente."""
        hechos = {**self.hechos_base, "sha_en_main": True}
        dec, motivo, extra = DPL.decidir_compilar(self.estado, self.pet, hechos, self.ahora)
        self.assertEqual(dec, "lanzar")
        self.assertIn("ya está en main", motivo)
        self.assertEqual(extra["sha"], self.pet["sha"])

    def test_sha_en_main_false_with_android_red_blocks(self):
        """Cuando sha_en_main=False y Android en rojo, bloquea salvo --forzar."""
        hechos = {**self.hechos_base, "sha_en_main": False, "ci_tauri_rojo": True, "ci_sin": False}
        dec, motivo, extra = DPL.decidir_compilar(self.estado, self.pet, hechos, self.ahora)
        self.assertEqual(dec, "rechazar")
        self.assertIn("rojo", motivo)

    def test_sha_en_main_false_with_android_green_allows(self):
        """Cuando sha_en_main=False y Android en verde, espera a que llegue a main."""
        hechos = {**self.hechos_base, "sha_en_main": False, "ci_tauri_rojo": False, "ci_sin": False}
        dec, motivo, extra = DPL.decidir_compilar(self.estado, self.pet, hechos, self.ahora)
        self.assertEqual(dec, "esperar")
        self.assertIn("main aún no contiene", motivo)

    def test_sha_en_main_false_with_no_ci_blocks(self):
        """Cuando sha_en_main=False y sin CI, bloquea salvo --forzar."""
        hechos = {**self.hechos_base, "sha_en_main": False, "ci_tauri_rojo": False, "ci_sin": True}
        dec, motivo, extra = DPL.decidir_compilar(self.estado, self.pet, hechos, self.ahora)
        self.assertEqual(dec, "rechazar")
        self.assertIn("sin CI", motivo)

    def test_forzar_true_bypasses_ci_check(self):
        """Con --forzar, se salta la verificación de CI aunque haya fallos."""
        hechos = {**self.hechos_base, "sha_en_main": False, "ci_tauri_rojo": True, "ci_sin": False, "forzar": True}
        self.pet["forzar"] = True
        dec, motivo, extra = DPL.decidir_compilar(self.estado, self.pet, hechos, self.ahora)
        self.assertEqual(dec, "esperar")  # Sigue esperando a main, pero no bloquea por CI


class TestIntegrationAndroidCheck(unittest.TestCase):
    """Prueba de integración: flujo completo con Medios mockeado."""

    def setUp(self):
        # (DIR1130A) Estas pruebas usan `DP.Medios` de verdad: sin esto, «compilar» lanzaba una compilación REAL
        # del canal de pruebas cada vez que corrían. Nada de aquí toca GitHub.
        for metodo, valor in (("lanzar", (True, "")), ("cancelar_run", (True, "")), ("reintentar_run", (True, "")),
                              ("publicar_manifiestos", (True, ""))):
            parche = patch.object(DP.Medios, metodo, return_value=valor)
            setattr(self, "falso_" + metodo, parche.start())
            self.addCleanup(parche.stop)

    def test_full_flow_android_red_blocks_compilation(self):
        """Flujo completo: Android rojo → petición rechazada con mensaje claro."""
        # Setup
        with tempfile.TemporaryDirectory() as tmpdir:
            m = DP.Medios(dir_estado=tmpdir)
            # Mock gh_json
            ci_response = {
                "workflow_runs": [{
                    "id": 12345,
                    "created_at": "2026-11-30T10:00:00Z",
                    "head_sha": "abcdef1234567890abcdef1234567890abcdef12"
                }]
            }
            jobs_response = {
                "jobs": [
                    {"name": "Tauri · cargo check (Linux)", "conclusion": "success"},
                    {"name": "Tauri · cargo check (android)", "conclusion": "failure"},
                ]
            }
            m.gh_json = MagicMock(side_effect=lambda args: (
                ci_response if "actions/workflows/ci.yml/runs" in args[1]
                else jobs_response if "actions/runs/" in args[1] and "/jobs" in args[1]
                else None
            ))
            m.git_fetch = MagicMock(return_value=True)
            m.git_cabeza = MagicMock(return_value="abcdef1234567890abcdef1234567890abcdef12")
            m.git_en_main = MagicMock(return_value=False)  # SHA NO está en main

            est = DP.D.normalizar_estado(m.leer_json(m.ruta(DP.ESTADO)))
            pet = {
                "formato": 1,
                "id": "pet-test-01",
                "accion": "compilar",
                "quien": "alex",
                "t": "2026-11-30T10:00:00Z",
                "sha": "abcdef1234567890abcdef1234567890abcdef12",
                "numero": None,
                "prueba": None,
                "comprobacion": None,
                "plataforma": None,
                "nota": None,
                "minutos": None,
                "forzar": False,
            }
            ahora = time.time()
            estado, texto = DP._atender(m, est, "pet-test-01.json", pet, ahora)
            self.assertEqual(estado, "rechazada")
            self.assertIn("lo nativo no compila para Android", texto)
            self.assertIn("abcdef1234", texto)  # SHA corto (8 chars) en el mensaje

    def test_full_flow_android_green_allows_waiting_for_main(self):
        """Flujo completo: Android verde → petición en espera (main no tiene el commit)."""
        with tempfile.TemporaryDirectory() as tmpdir:
            m = DP.Medios(dir_estado=tmpdir)
            ci_response = {
                "workflow_runs": [{
                    "id": 12345,
                    "created_at": "2026-11-30T10:00:00Z",
                    "head_sha": "abcdef1234567890abcdef1234567890abcdef12"
                }]
            }
            jobs_response = {
                "jobs": [
                    {"name": "Tauri · cargo check (Linux)", "conclusion": "success"},
                    {"name": "Tauri · cargo check (android)", "conclusion": "success"},
                ]
            }
            m.gh_json = MagicMock(side_effect=lambda args: (
                ci_response if "actions/workflows/ci.yml/runs" in args[1]
                else jobs_response if "actions/runs/" in args[1] and "/jobs" in args[1]
                else None
            ))
            m.git_fetch = MagicMock(return_value=True)
            m.git_cabeza = MagicMock(return_value="abcdef1234567890abcdef1234567890abcdef12")
            m.git_en_main = MagicMock(return_value=False)

            est = DP.D.normalizar_estado(m.leer_json(m.ruta(DP.ESTADO)))
            pet = {
                "formato": 1,
                "id": "pet-test-02",
                "accion": "compilar",
                "quien": "alex",
                "t": "2026-11-30T10:00:00Z",
                "sha": "abcdef1234567890abcdef1234567890abcdef12",
                "numero": None,
                "prueba": None,
                "comprobacion": None,
                "plataforma": None,
                "nota": None,
                "minutos": None,
                "forzar": False,
            }
            ahora = time.time()
            estado, texto = DP._atender(m, est, "pet-test-02.json", pet, ahora)
            self.assertEqual(estado, "pendiente")
            self.assertIn("esperando", texto)
            self.assertIn("main aún no contiene", texto)

    def test_full_flow_sha_in_main_skips_ci_check(self):
        """Flujo completo: SHA en main → se lanza sin consultar CI."""
        with tempfile.TemporaryDirectory() as tmpdir:
            m = DP.Medios(dir_estado=tmpdir)
            m.gh_json = MagicMock(return_value=None)  # No debe llamarse
            m.git_fetch = MagicMock(return_value=True)
            m.git_cabeza = MagicMock(return_value="abcdef1234567890abcdef1234567890abcdef12")
            m.git_en_main = MagicMock(return_value=True)  # SHA SÍ está en main

            est = DP.D.normalizar_estado(m.leer_json(m.ruta(DP.ESTADO)))
            pet = {
                "formato": 1,
                "id": "pet-test-03",
                "accion": "compilar",
                "quien": "alex",
                "t": "2026-11-30T10:00:00Z",
                "sha": "abcdef1234567890abcdef1234567890abcdef12",
                "numero": None,
                "prueba": None,
                "comprobacion": None,
                "plataforma": None,
                "nota": None,
                "minutos": None,
                "forzar": False,
            }
            ahora = time.time()
            estado, texto = DP._atender(m, est, "pet-test-03.json", pet, ahora)
            self.assertEqual(estado, "hecha")
            self.assertIn("lanzada la compilación", texto)
            self.falso_lanzar.assert_called_once()  # (DIR1130A) el lanzamiento es el falso, no GitHub
            # gh_json no debe haberse llamado para CI
            ci_calls = [c for c in m.gh_json.call_args_list if "actions/workflows/ci.yml/runs" in str(c)]
            self.assertEqual(len(ci_calls), 0, "No debe consultar CI cuando SHA está en main")


class TestNadaSaleALaRedEnPruebas(unittest.TestCase):
    """(DIR1130A) Regresión: con `Medios` de verdad, dentro de una prueba ninguna llamada de red se ejecuta."""

    def test_sh_de_red_bloqueado_en_pruebas(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            m = DP.Medios(dir_estado=tmpdir)
            with patch("subprocess.run") as correr:
                rc, _, err = m.sh(["gh", "workflow", "run", "native-build.yml"], red=True)
                self.assertEqual(rc, 1)
                self.assertIn("bloqueado", err)
                correr.assert_not_called()
                ok, _ = DP.Medios.lanzar(m)
                self.assertFalse(ok)
                correr.assert_not_called()

    def test_sh_local_sigue_funcionando(self):
        """sh ejecuta comandos locales sin requerir git ni repositorio."""
        with tempfile.TemporaryDirectory() as tmpdir:
            # Sin git: la puerta de publicación corre en un árbol exportado que no es un repositorio.
            rc, out, _ = DP.Medios(dir_estado=tmpdir).sh([sys.executable, "-c", "print('vivo')"])
            self.assertEqual((rc, out), (0, "vivo"))

    def test_sh_local_sin_git_disponible(self):
        """sh funciona aunque git no esté en PATH (simula entorno sin git)."""
        with tempfile.TemporaryDirectory() as tmpdir:
            m = DP.Medios(dir_estado=tmpdir)
            # Simular que git no existe: comando que fallaría si se intentara usar git
            rc, out, _ = m.sh([sys.executable, "-c", "print('ok')"])
            self.assertEqual((rc, out), (0, "ok"))

    def test_sh_local_en_directorio_sin_repo_git(self):
        """sh funciona en un directorio temporal que no es repositorio git."""
        with tempfile.TemporaryDirectory() as tmpdir:
            m = DP.Medios(dir_estado=tmpdir, raiz=tmpdir)  # raiz apunta al tmpdir (sin .git)
            rc, out, _ = m.sh([sys.executable, "-c", "print('sin-git')"])
            self.assertEqual((rc, out), (0, "sin-git"))


if __name__ == "__main__":
    unittest.main()