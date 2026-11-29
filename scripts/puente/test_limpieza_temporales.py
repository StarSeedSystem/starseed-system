#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para limpieza_temporales.py (MNT1128A).

Pruebas con carpeta temporal de ensayo: qué borra, qué respeta por reciente,
qué respeta por patrón, qué respeta por proceso vivo.
"""
import os
import shutil
import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import limpieza_temporales as LT


class TestLimpiezaTemporales(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)

    def _crear_go_build(self, nombre: str, edad_horas: float = 0) -> Path:
        """Crea un directorio go-build* con mtime ajustado."""
        ruta = self.base / nombre
        ruta.mkdir()
        if edad_horas > 0:
            t = time.time() - edad_horas * 3600
            os.utime(ruta, (t, t))
        return ruta

    def _crear_next_build(self, id_21: str, edad_horas: float = 0) -> Path:
        """Crea un directorio <21 chars>/web/ con mtime ajustado."""
        ruta = self.base / id_21 / "web"
        ruta.mkdir(parents=True)
        if edad_horas > 0:
            t = time.time() - edad_horas * 3600
            os.utime(ruta, (t, t))
            os.utime(ruta.parent, (t, t))
        return ruta.parent  # devuelve el directorio ID (padre de web/)

    def test_borra_go_build_viejo(self):
        """go-build* de más de 6h se borra."""
        self._crear_go_build("go-build123", edad_horas=7)
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=lambda p: 10.0)
        self.assertEqual(res["go_build_borrados"], 1)
        self.assertEqual(res["next_build_borrados"], 0)
        self.assertAlmostEqual(res["mb_liberados"], 10.0, places=1)
        self.assertFalse((self.base / "go-build123").exists())

    def test_respeta_go_build_reciente(self):
        """go-build* de menos de 6h NO se borra."""
        self._crear_go_build("go-build456", edad_horas=2)
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=lambda p: 10.0)
        self.assertEqual(res["go_build_borrados"], 0)
        self.assertEqual(len(res["omitidos"]), 1)
        self.assertIn("reciente", res["omitidos"][0])
        self.assertTrue((self.base / "go-build456").exists())

    def test_borra_next_build_viejo(self):
        """Next build ID (21 chars)/web de más de 6h se borra."""
        id_valido = "a" * 21
        self._crear_next_build(id_valido, edad_horas=7)
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=lambda p: 37.0)
        self.assertEqual(res["go_build_borrados"], 0)
        self.assertEqual(res["next_build_borrados"], 1)
        self.assertAlmostEqual(res["mb_liberados"], 37.0, places=1)
        self.assertFalse((self.base / id_valido).exists())

    def test_respeta_next_build_reciente(self):
        """Next build ID de menos de 6h NO se borra."""
        id_valido = "b" * 21
        self._crear_next_build(id_valido, edad_horas=2)
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=lambda p: 37.0)
        self.assertEqual(res["next_build_borrados"], 0)
        self.assertEqual(len(res["omitidos"]), 1)
        self.assertIn("reciente", res["omitidos"][0])
        self.assertTrue((self.base / id_valido).exists())

    def test_respeta_patron_invalido_go_build(self):
        """Directorios que NO empiezan por 'go-build' no se tocan."""
        (self.base / "go-otro").mkdir()
        (self.base / "build-go").mkdir()
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=lambda p: 10.0)
        self.assertEqual(res["go_build_borrados"], 0)
        self.assertTrue((self.base / "go-otro").exists())
        self.assertTrue((self.base / "build-go").exists())

    def test_respeta_patron_invalido_next_build(self):
        """Directorios que NO son <21 chars alfanum>/web no se tocan."""
        # ID de 20 chars
        (self.base / ("c" * 20) / "web").mkdir(parents=True)
        # ID de 22 chars
        (self.base / ("d" * 22) / "web").mkdir(parents=True)
        # ID con guión
        (self.base / ("e-" + "f" * 19) / "web").mkdir(parents=True)
        # web en nivel incorrecto
        (self.base / "web").mkdir()
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=lambda p: 37.0)
        self.assertEqual(res["next_build_borrados"], 0)

    def test_respeta_proceso_vivo_go_build(self):
        """go-build* con proceso vivo (lsof) NO se borra."""
        self._crear_go_build("go-build789", edad_horas=7)
        def lsof_falso(ruta):
            return "go-build789" in ruta
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             lsof_fn=lsof_falso,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=lambda p: 10.0)
        self.assertEqual(res["go_build_borrados"], 0)
        self.assertEqual(len(res["omitidos"]), 1)
        self.assertIn("proceso vivo", res["omitidos"][0])
        self.assertTrue((self.base / "go-build789").exists())

    def test_respeta_proceso_vivo_next_build(self):
        """Next build con proceso vivo NO se borra."""
        id_valido = "g" * 21
        self._crear_next_build(id_valido, edad_horas=7)
        def lsof_falso(ruta):
            return id_valido in ruta
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             lsof_fn=lsof_falso,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=lambda p: 37.0)
        self.assertEqual(res["next_build_borrados"], 0)
        self.assertEqual(len(res["omitidos"]), 1)
        self.assertIn("proceso vivo", res["omitidos"][0])
        self.assertTrue((self.base / id_valido).exists())

    def test_solo_en_temporal_usuario(self):
        """La limpieza solo opera en la carpeta base dada, nunca fuera."""
        otra = Path(tempfile.mkdtemp())
        self.addCleanup(lambda: shutil.rmtree(otra, ignore_errors=True))
        self._crear_go_build("go-build999", edad_horas=7)
        # Crear uno en otra carpeta (simulando que no está en base)
        (otra / "go-build-otro").mkdir()
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=lambda p: 10.0)
        self.assertEqual(res["go_build_borrados"], 1)
        # El de 'otra' no debería tocarse (no está en base)
        self.assertTrue((otra / "go-build-otro").exists())

    def test_dry_run_no_borra(self):
        """Dry-run (borrar_fn que no borra) reporta pero no elimina."""
        self._crear_go_build("go-build-dry", edad_horas=7)
        def no_borrar(p): pass
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=no_borrar,
                                             tamano_fn=lambda p: 10.0)
        self.assertEqual(res["go_build_borrados"], 1)
        self.assertAlmostEqual(res["mb_liberados"], 10.0, places=1)
        # Pero el archivo sigue ahí porque no_borrar no hace nada
        self.assertTrue((self.base / "go-build-dry").exists())

    def test_resumen_detalle(self):
        """El resultado incluye detalle legible con tamaños."""
        self._crear_go_build("go-build-det", edad_horas=7)
        id_valido = "h" * 21
        self._crear_next_build(id_valido, edad_horas=7)
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=lambda p: 15.0 if "go-build" in str(p) else 40.0)
        self.assertEqual(len(res["detalle"]), 2)
        self.assertTrue(any("go-build" in d for d in res["detalle"]))
        self.assertTrue(any("next-build" in d for d in res["detalle"]))

    def test_mb_liberados_suma(self):
        """mb_liberados es la suma de lo borrado."""
        self._crear_go_build("go-build-suma1", edad_horas=7)
        self._crear_go_build("go-build-suma2", edad_horas=7)
        def tamano(p):
            if "suma1" in str(p): return 100.0
            if "suma2" in str(p): return 200.0
            return 0.0
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=lambda p: shutil.rmtree(p),
                                             tamano_fn=tamano)
        self.assertAlmostEqual(res["mb_liberados"], 300.0, places=1)

    def test_omitidos_incluye_errores(self):
        """Errores al borrar se registran en omitidos."""
        self._crear_go_build("go-build-error", edad_horas=7)
        def falla_borrar(p):
            raise OSError("permiso denegado")
        res = LT.limpiar_temporales_enjambre(self.base, antigüedad_minima_s=6*3600,
                                             borrar_fn=falla_borrar,
                                             tamano_fn=lambda p: 10.0)
        self.assertEqual(res["go_build_borrados"], 0)
        self.assertEqual(len(res["omitidos"]), 1)
        self.assertIn("error al borrar", res["omitidos"][0].lower())


class TestUtilidades(unittest.TestCase):
    def test_es_directorio_valido_go_build(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d)
            (base / "go-build123").mkdir()
            self.assertTrue(LT._es_directorio_valido_go_build(base / "go-build123"))
            (base / "go-otro").mkdir()
            self.assertFalse(LT._es_directorio_valido_go_build(base / "go-otro"))
            (base / "archivo.txt").write_text("x")
            self.assertFalse(LT._es_directorio_valido_go_build(base / "archivo.txt"))

    def test_es_directorio_valido_next_build(self):
        with tempfile.TemporaryDirectory() as d:
            base = Path(d)
            # Válido: 21 chars alfanum/web
            (base / ("a" * 21) / "web").mkdir(parents=True)
            self.assertTrue(LT._es_directorio_valido_next_build(base / ("a" * 21) / "web"))
            # Inválido: 20 chars
            (base / ("b" * 20) / "web").mkdir(parents=True)
            self.assertFalse(LT._es_directorio_valido_next_build(base / ("b" * 20) / "web"))
            # Inválido: 22 chars
            (base / ("c" * 22) / "web").mkdir(parents=True)
            self.assertFalse(LT._es_directorio_valido_next_build(base / ("c" * 22) / "web"))
            # Inválido: con guión
            (base / ("d-" + "e" * 19) / "web").mkdir(parents=True)
            self.assertFalse(LT._es_directorio_valido_next_build(base / ("d-" + "e" * 19) / "web"))
            # Inválido: web en raíz
            (base / "web").mkdir()
            self.assertFalse(LT._es_directorio_valido_next_build(base / "web"))

    def test_temporal_usuario(self):
        ruta = LT._temporal_usuario()
        self.assertTrue(ruta.exists())
        self.assertTrue(ruta.is_dir())


if __name__ == "__main__":
    unittest.main()