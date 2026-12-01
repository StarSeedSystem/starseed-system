#!/usr/bin/env python3
"""Tests para revisor_almacenamiento_v2.py."""
from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import revisor_almacenamiento_v2 as R


class TestEspacioLibre(unittest.TestCase):
    def test_espacio_libre_devuelve_float_o_none(self):
        libre = R.espacio_libre_gb("/tmp")
        self.assertTrue(libre is None or isinstance(libre, float))
        if libre is not None:
            self.assertGreater(libre, 0)


class TestListarCachés(unittest.TestCase):
    def test_lista_cachés_con_mock(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = os.path.join(tmp, "home")
            caches = os.path.join(home, "Library", "Caches")
            os.makedirs(caches)
            
            for nombre in R.REGENERABLES[:2]:
                ruta = os.path.join(caches, nombre)
                os.makedirs(ruta)
                with open(os.path.join(ruta, "archivo.dat"), "w") as f:
                    f.write("x" * 1000)
            
            cachés = R.listar_cachés(home)
            self.assertTrue(any(c["ruta"].endswith(nombre) for c in cachés for nombre in R.REGENERABLES[:2]))


class TestDetectarCargoTarget(unittest.TestCase):
    def test_no_detecta_cuando_no_existe(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = os.path.join(tmp, "raiz")
            result = R.detectar_cargo_target(raiz)
            self.assertIsNone(result)
    
    def test_detecta_cuando_existe(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = os.path.join(tmp, "raiz")
            native = os.path.join(raiz, "native", "src-tauri")
            target = os.path.join(native, "target")
            os.makedirs(target)
            
            result = R.detectar_cargo_target(raiz)
            self.assertIsNotNone(result)
            result_dict = result if isinstance(result, dict) else {}
            self.assertEqual(result_dict.get("ruta"), target)
            self.assertIn("alerta", result_dict)


class TestListarStateDb(unittest.TestCase):
    def test_lista_state_db_vacia_cuando_no_hay(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = os.path.join(tmp, "home")
            result = R.listar_state_db(home=home)
            self.assertEqual(result, [])
    
    def test_lista_state_db_con_archivos(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = os.path.join(tmp, "home")
            hermes = os.path.join(home, ".hermes")
            os.makedirs(hermes)
            
            # Escribir un archivo suficientemente grande para que tamanio_gb lo detecte
            backup = os.path.join(hermes, "state.db.pre-update-emergency-2026-11-29.bak")
            with open(backup, "wb") as f:
                f.write(b"x" * 10_000_000)  # 10 MB
            
            # state.db con contenido suficiente para pasar el filtro de 0.1 GB
            state_db = os.path.join(hermes, "state.db")
            with open(state_db, "wb") as f:
                f.write(b"y" * 150_000_000)  # 150 MB > 0.1 GB
            
            result = R.listar_state_db(home=home)
            rutas = [r.get("ruta", "") for r in result] if result else []
            self.assertTrue(any(ruta == backup for ruta in rutas), f"Backup no encontrado en: {result}")
            # state.db incluye es_activo=True en el resultado
            self.assertTrue(len(result) >= 2, f"Esperábamos al menos 2 resultados, tuvimos: {result}")


class TestHashSha256(unittest.TestCase):
    def test_hash_de_archivo_consistente(self):
        with tempfile.NamedTemporaryFile(delete=False, mode="wb") as f:
            f.write(b"contenido de prueba")
            f.flush()
            nombre = f.name
        try:
            hash1 = R.hash_sha256(nombre)
            self.assertIsNotNone(hash1)
            hash2 = R.hash_sha256(nombre)
            self.assertEqual(hash1, hash2)
            if hash1 is not None:
                self.assertEqual(len(hash1), 64)  # SHA256 = 64 hex chars
        finally:
            os.unlink(nombre)
    
    def test_hash_none_cuando_no_existe(self):
        result = R.hash_sha256("/ruta/que/no/existe")
        self.assertIsNone(result)


class TestVerificarHuella(unittest.TestCase):
    def test_verifica_cuando_mismo_tamano_y_hash(self):
        with tempfile.TemporaryDirectory() as tmp:
            origen = os.path.join(tmp, "origen")
            destino = os.path.join(tmp, "destino")
            
            contenido = b"contenido verificable"
            with open(origen, "wb") as f:
                f.write(contenido)
            with open(destino, "wb") as f:
                f.write(contenido)
            
            self.assertTrue(R.verificar_huella(origen, destino))
    
    def test_no_verifica_cuando_diferente_hash(self):
        with tempfile.TemporaryDirectory() as tmp:
            origen = os.path.join(tmp, "origen")
            destino = os.path.join(tmp, "destino")
            
            with open(origen, "wb") as f:
                f.write(b"contenido origen")
            with open(destino, "wb") as f:
                f.write(b"contenido destino")
            
            self.assertFalse(R.verificar_huella(origen, destino))
    
    def test_no_verifica_cuando_no_existe(self):
        self.assertFalse(R.verificar_huella("/no/existe", "/tampoco/existe"))


class TestFiltrarPorUrgencia(unittest.TestCase):
    def test_filtra_correctamente(self):
        candidatos = [
            {"ruta": "/a", "gb": 1, "porque": "x", "regenerable": True, "accion": "borrar"},
            {"ruta": "/b", "gb": 1, "porque": "y", "regenerable": False, "accion": "trasladar"},
        ]
        
        # Con 2.0 GB libre (< 3 GB crítico) todo es urgente
        result = R.filtrar_por_urgencia(candidatos, 2.0)
        self.assertEqual(result["urgente"], candidatos)
        self.assertEqual(result["aviso"], [])
        self.assertEqual(result["normal"], [])
        
        # Con 6.0 GB libre (entre 3 y 10 GB) es aviso
        result = R.filtrar_por_urgencia(candidatos, 6.0)
        self.assertEqual(result["urgente"], [])
        self.assertEqual(result["aviso"], candidatos)
        self.assertEqual(result["normal"], [])
        
        # Con 15.0 GB libre (> 10 GB aviso) todo es normal
        result = R.filtrar_por_urgencia(candidatos, 15.0)
        self.assertEqual(result["urgente"], [])
        self.assertEqual(result["aviso"], [])
        self.assertEqual(result["normal"], candidatos)
    
    def test_urgente_bajo_3_gb(self):
        candidatos = [
            {"ruta": "/a", "gb": 1, "porque": "x", "regenerable": True, "accion": "borrar"},
        ]
        result = R.filtrar_por_urgencia(candidatos, 2.0)
        self.assertEqual(result["urgente"], candidatos)
        
        result = R.filtrar_por_urgencia(candidatos, 6.0)
        self.assertEqual(result["aviso"], candidatos)
    
    def test_sin_libre_gb_devuelve_todo_normal(self):
        candidatos = [
            {"ruta": "/a", "gb": 1, "porque": "x", "regenerable": True, "accion": "borrar"},
        ]
        result = R.filtrar_por_urgencia(candidatos, None)
        self.assertEqual(result["urgente"], [])
        self.assertEqual(result["aviso"], [])
        self.assertEqual(result["normal"], candidatos)


class TestGenerarPlan(unittest.TestCase):
    def test_plan_incluye_candidatos(self):
        with mock.patch.object(R, "listar_cachés", return_value=[]):
            with mock.patch.object(R, "listar_state_db", return_value=[]):
                with mock.patch.object(R, "espacio_libre_gb", return_value=20.0):
                    plan = R.generar_plan(libre_gb=4.0)
                    self.assertIn("candidatos", plan)
                    self.assertIsInstance(plan["candidatos"], list)
    
    def test_plan_detecta_cargo_target(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = os.path.join(tmp, "raiz")
            native = os.path.join(raiz, "native", "src-tauri")
            os.makedirs(os.path.join(native, "target"))
            
            with mock.patch.object(R, "RAIZ", raiz):
                with mock.patch.object(R, "listar_cachés", return_value=[]):
                    with mock.patch.object(R, "listar_state_db", return_value=[]):
                        with mock.patch.object(R, "detectar_cargo_target", return_value={"alerta": "test", "ruta": "/test/path"}):
                            plan = R.generar_plan(libre_gb=4.0)
                            self.assertIsNotNone(plan["cargo_target_alerta"])
    
    def test_plan_sin_cargo_target(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = os.path.join(tmp, "raiz")
            
            with mock.patch.object(R, "RAIZ", raiz):
                with mock.patch.object(R, "listar_cachés", return_value=[]):
                    with mock.patch.object(R, "listar_state_db", return_value=[]):
                        with mock.patch.object(R, "detectar_cargo_target", return_value=None):
                            with mock.patch.object(R, "espacio_libre_gb", return_value=20.0):
                                plan = R.generar_plan(libre_gb=20.0)
                                self.assertIsNone(plan["cargo_target_alerta"])


if __name__ == "__main__":
    unittest.main()