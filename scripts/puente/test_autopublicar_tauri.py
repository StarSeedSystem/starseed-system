#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas unitarias para la detección de Tauri · cargo check en rojo (NAT1129C)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autopublicar as A  # noqa: E402


class TestTauriCargoCheckRojo(unittest.TestCase):
    """Pruebas para _tauri_cargo_check_en_rojo: función pura que decide del JSON de jobs."""

    def test_job_tauri_cargo_check_failure(self):
        """Un job 'Tauri · cargo check' con conclusion=failure devuelve True."""
        jobs = [
            {"name": "Tauri · cargo check", "status": "completed", "conclusion": "failure"},
            {"name": "verify", "status": "completed", "conclusion": "success"},
        ]
        self.assertTrue(A._tauri_cargo_check_en_rojo(jobs))

    def test_job_tauri_cargo_check_success_no_es_rojo(self):
        """Un job 'Tauri · cargo check' con conclusion=success NO es rojo."""
        jobs = [
            {"name": "Tauri · cargo check", "status": "completed", "conclusion": "success"},
        ]
        self.assertFalse(A._tauri_cargo_check_en_rojo(jobs))

    def test_job_tauri_cargo_check_linux_failure(self):
        """Un job 'Tauri · cargo check (ubuntu-latest)' con failure devuelve True."""
        jobs = [
            {"name": "Tauri · cargo check (ubuntu-latest)", "status": "completed", "conclusion": "failure"},
        ]
        self.assertTrue(A._tauri_cargo_check_en_rojo(jobs))

    def test_job_tauri_cargo_check_macos_failure(self):
        """Un job 'Tauri · cargo check (macos-latest)' con failure devuelve True."""
        jobs = [
            {"name": "Tauri · cargo check (macos-latest)", "status": "completed", "conclusion": "failure"},
        ]
        self.assertTrue(A._tauri_cargo_check_en_rojo(jobs))

    def test_job_tauri_cargo_check_windows_failure(self):
        """Un job 'Tauri · cargo check (windows-latest)' con failure devuelve True."""
        jobs = [
            {"name": "Tauri · cargo check (windows-latest)", "status": "completed", "conclusion": "failure"},
        ]
        self.assertTrue(A._tauri_cargo_check_en_rojo(jobs))

    def test_otros_jobs_failure_no_afectan(self):
        """Jobs que NO empiezan por 'Tauri · cargo check' no cuentan aunque fallen."""
        jobs = [
            {"name": "verify", "status": "completed", "conclusion": "failure"},
            {"name": "Typecheck · Unit · Mesh · Build", "status": "completed", "conclusion": "failure"},
            {"name": "Tauri · pruebas nativas (Linux)", "status": "completed", "conclusion": "failure"},
        ]
        self.assertFalse(A._tauri_cargo_check_en_rojo(jobs))

    def test_job_sin_completar_no_cuenta(self):
        """Un job 'Tauri · cargo check' que no está completado no cuenta."""
        jobs = [
            {"name": "Tauri · cargo check", "status": "in_progress", "conclusion": "failure"},
        ]
        self.assertFalse(A._tauri_cargo_check_en_rojo(jobs))

    def test_lista_vacia_o_none(self):
        """Lista vacía o None devuelve False."""
        self.assertFalse(A._tauri_cargo_check_en_rojo([]))
        self.assertFalse(A._tauri_cargo_check_en_rojo(None))

    def test_elemento_no_dict(self):
        """Elementos que no son dict se ignoran."""
        jobs = [
            "no es un dict",
            {"name": "Tauri · cargo check", "status": "completed", "conclusion": "failure"},
        ]
        self.assertTrue(A._tauri_cargo_check_en_rojo(jobs))

    def test_job_sin_conclusion(self):
        """Job completado sin conclusion no cuenta como rojo."""
        jobs = [
            {"name": "Tauri · cargo check", "status": "completed", "conclusion": None},
        ]
        self.assertFalse(A._tauri_cargo_check_en_rojo(jobs))

    def test_case_insensitive(self):
        """El matching es case-insensitive (regex IGNORECASE)."""
        jobs = [
            {"name": "tauri · cargo check", "status": "completed", "conclusion": "failure"},
            {"name": "TAURI · CARGO CHECK", "status": "completed", "conclusion": "failure"},
        ]
        self.assertTrue(A._tauri_cargo_check_en_rojo(jobs))

    def test_multiples_jobs_tauri_uno_falla(self):
        """Si hay varios jobs Tauri · cargo check y uno falla, devuelve True."""
        jobs = [
            {"name": "Tauri · cargo check (ubuntu-latest)", "status": "completed", "conclusion": "success"},
            {"name": "Tauri · cargo check (macos-latest)", "status": "completed", "conclusion": "failure"},
            {"name": "Tauri · cargo check (windows-latest)", "status": "completed", "conclusion": "success"},
        ]
        self.assertTrue(A._tauri_cargo_check_en_rojo(jobs))


class TestTauriCargoCheckRegex(unittest.TestCase):
    """Pruebas para el regex _TAURI_CARGO_CHECK_ROJO."""

    def test_regex_coincide_con_prefijo(self):
        """El regex coincide con nombres que empiezan por 'Tauri · cargo check'."""
        self.assertIsNotNone(A._TAURI_CARGO_CHECK_ROJO.match("Tauri · cargo check"))
        self.assertIsNotNone(A._TAURI_CARGO_CHECK_ROJO.match("Tauri · cargo check (ubuntu-latest)"))
        self.assertIsNotNone(A._TAURI_CARGO_CHECK_ROJO.match("Tauri · cargo check (macos-latest)"))
        self.assertIsNotNone(A._TAURI_CARGO_CHECK_ROJO.match("Tauri · cargo check (windows-latest)"))

    def test_regex_no_coincide_con_otros(self):
        """El regex NO coincide con nombres similares pero distintos."""
        self.assertIsNone(A._TAURI_CARGO_CHECK_ROJO.match("Tauri · pruebas nativas (Linux)"))
        self.assertIsNone(A._TAURI_CARGO_CHECK_ROJO.match("verify"))
        self.assertIsNone(A._TAURI_CARGO_CHECK_ROJO.match("cargo check Tauri"))
        self.assertIsNone(A._TAURI_CARGO_CHECK_ROJO.match("Tauri cargo check"))


if __name__ == "__main__":
    unittest.main()