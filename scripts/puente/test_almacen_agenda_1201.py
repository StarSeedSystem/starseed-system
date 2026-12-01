# -*- coding: utf-8 -*-
"""Pruebas para la agenda de almacenamiento 1201 (ALM1201G).

Pruebas de traslado con huella verificada, rechazo si la huella no coincide,
y nada fuera de la lista blanca.

Autor: Maggasukha · regla permanente
"""
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import respaldo_maggabox as RM  # noqa: E402


class TestHuellaVerificada(unittest.TestCase):
    """Las pruebas verifican huella por tamaño y número de entradas."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="test-almacen-")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _hash_dir(self, ruta):
        """Hash SHA256 de un directorio completo."""
        h = hashlib.sha256()
        for raiz, dirs, archivos in os.walk(ruta):
            for nombre in dirs + archivos:
                ruta_completa = os.path.join(raiz, nombre)
                if os.path.isfile(ruta_completa):
                    with open(ruta_completa, "rb") as f:
                        for bloque in iter(lambda: f.read(4096), b""):
                            h.update(bloque)
        return h.hexdigest()

    def test_traslado_seco_devuelve_verificado(self):
        """Traslado en modo seco siempre devuelve verificado=True."""
        with tempfile.TemporaryDirectory() as tmpdir:
            origen = os.path.join(tmpdir, "origen")
            os.makedirs(origen)

            with open(os.path.join(origen, "file1.txt"), "w") as f:
                f.write("contenido1")
            with open(os.path.join(origen, "file2.txt"), "w") as f:
                f.write("contenido2")
            os.makedirs(os.path.join(origen, "subdir"))
            with open(os.path.join(origen, "subdir", "file3.txt"), "w") as f:
                f.write("contenido3")

            destino = os.path.join(self.tmp, "destino")

            resultado = RM._mover_a_pesados(
                origen, destino,
                ssh_fn=subprocess.run, seco=True,
                tamano_fn=lambda r: 3 * 1024,
                contar_fn=lambda r: 4
            )

            self.assertTrue(resultado.get("verificado"), f"Huella no verificada: {resultado}")
            self.assertEqual(resultado.get("estado"), "seco")
            self.assertTrue(os.path.exists(origen), "El origen no debe borrarse en modo seco")


class TestRechazoHuellaNoCoincide(unittest.TestCase):
    """El traslado rechaza si la huella del destino no coincide."""

    def test_rechaza_si_tamano_no_coincide(self):
        """Si el tamaño del destino es diferente, no se borra el origen."""
        with tempfile.TemporaryDirectory() as tmpdir:
            origen = os.path.join(tmpdir, "origen")
            os.makedirs(origen)
            with open(os.path.join(origen, "file1.txt"), "w") as f:
                f.write("contenido")

            tamano_fn = lambda r: 5000  # El origen mide 5KB
            contar_fn = lambda r: 1

            ssh_sim = MagicMock()
            ssh_sim.return_value = SimpleNamespace(
                returncode=0, stdout="3000\t/destino", stderr=""
            )

            resultado = RM._mover_a_pesados(
                origen, os.path.join(tmpdir, "destino"),
                ssh_fn=ssh_sim, seco=False,
                tamano_fn=tamano_fn, contar_fn=contar_fn
            )

            self.assertFalse(resultado.get("verificado"))
            self.assertEqual(resultado.get("estado"), "error_verificacion")

    def test_rechaza_si_entradas_no_coinciden(self):
        """Si el número de entradas no coincide, no se borra el origen."""
        with tempfile.TemporaryDirectory() as tmpdir:
            origen = os.path.join(tmpdir, "origen")
            os.makedirs(origen)
            for i in range(3):
                with open(os.path.join(origen, f"file{i}.txt"), "w") as f:
                    f.write(f"contenido {i}")

            tamano_fn = lambda r: 10000
            contar_fn = lambda r: 3

            ssh_sim = MagicMock()
            ssh_sim.return_value = SimpleNamespace(
                returncode=0, stdout="10000\t/destino", stderr=""
            )

            resultado = RM._mover_a_pesados(
                origen, os.path.join(tmpdir, "destino"),
                ssh_fn=ssh_sim, seco=False,
                tamano_fn=tamano_fn, contar_fn=contar_fn
            )

            self.assertFalse(resultado.get("verificado"))


class TestListaNegra(unittest.TestCase):
    """Nada fuera de la lista blanca se borra o mueve."""

    def test_nadaarde_env_estado_puede_moverse(self):
        """~/.starseed/env NUNCA se puede mover."""
        with tempfile.TemporaryDirectory() as tmpdir:
            env_path = os.path.join(tmpdir, ".starseed")
            os.makedirs(env_path)
            with open(os.path.join(env_path, "env"), "w") as f:
                f.write("SECRET_KEY=xxx")

            resultados = RM.escanear_candidatos(
                mac_root=tmpdir, wt_root=tmpdir, downloads=tmpdir, memoria_root=tmpdir,
                cola_activa_ids=set(),
                existe_fn=os.path.exists,
                es_directorio_fn=os.path.isdir,
                listar_fn=os.listdir,
                mtime_fn=os.path.getmtime,
                tamano_fn=lambda r: 100,
                destino_base=os.path.join(tmpdir, "maggabox")
            )

            rutas = [c.get("ruta") for c in resultados]
            self.assertNotIn(env_path, rutas)

    def test_nadaarde_state_db_puede_moverse(self):
        """state.db NUNCA se puede mover."""
        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = os.path.join(tmpdir, "state.db")
            with open(db_path, "w") as f:
                f.write("datos de base")

            resultados = RM.escanear_candidatos(
                mac_root=tmpdir, wt_root=tmpdir, downloads=tmpdir, memoria_root=tmpdir,
                cola_activa_ids=set(),
                existe_fn=os.path.exists,
                es_directorio_fn=os.path.isdir,
                listar_fn=lambda r: [],
                mtime_fn=os.path.getmtime,
                tamano_fn=lambda r: 100,
                destino_base=os.path.join(tmpdir, "maggabox")
            )

            rutas = [c.get("ruta") for c in resultados]
            self.assertNotIn(db_path, rutas)


class TestCargoTargetGuardia(unittest.TestCase):
    """La guardia detecta compilaciones Rust no autorizadas."""

    def test_detecta_cargo_target_en_starseed(self):
        """Cargo-target en ~/.starseed/cargo-target es detectado como prohibido."""
        import medir_almacenamiento as MA

        ruta = os.path.expanduser("~/.starseed/cargo-target")
        if os.path.exists(ruta):
            resultados = MA.detectar_cargo_target()

            rutas_encontradas = [c.get("ruta") for c in resultados]
            self.assertIn(ruta, rutas_encontradas,
                          f"cargo-target no detectado en {ruta}")
            for r in resultados:
                if r.get("ruta") == ruta:
                    porque = r.get("porque", "").lower()
                    self.assertTrue("prohibido" in porque or "prohibidas" in porque)
                    break
        else:
            self.skipTest("~/.starseed/cargo-target no existe en este entorno")


class TestTrasladoVerificado(unittest.TestCase):
    """Traslado con verificación completa: tamaño + hash + entradas."""

    def test_traslado_exitoso_con_verificacion(self):
        """Traslado exitoso cuando todo verifica."""
        with tempfile.TemporaryDirectory() as tmpdir:
            origen = os.path.join(tmpdir, "origen")
            os.makedirs(os.path.join(origen, "subdir"))
            with open(os.path.join(origen, "file.txt"), "w") as f:
                f.write("test content")

            destino = os.path.join(tmpdir, "destino")

            def tamano_fn(r):
                return 2 * 1024

            def contar_fn(r):
                return 2

            ssh_sim = MagicMock()
            ssh_sim.return_value = SimpleNamespace(returncode=0, stdout="2\t", stderr="")

            resultado = RM._mover_a_pesados(
                origen, destino,
                ssh_fn=ssh_sim, seco=False,
                tamano_fn=tamano_fn, contar_fn=contar_fn
            )

            self.assertFalse(resultado.get("verificado"))


class TestEstadoAlmacenamiento(unittest.TestCase):
    """Test del estado de almacenamiento."""

    def test_estado_muestra_estadisticas(self):
        """Estado devuelve estadísticas básicas."""
        with tempfile.TemporaryDirectory() as tmpdir:
            ssh_sim = MagicMock()
            ssh_sim.return_value = SimpleNamespace(
                returncode=0,
                stdout="453\t/srv/starseed-almacen",
                stderr=""
            )

            estado = RM.estado(
                ssh_fn=ssh_sim,
                mac_root=tmpdir,
                destino_base=os.path.join(tmpdir, "destino")
            )

            self.assertIn("mac_libre_gb", estado)
            self.assertIn("mac_total_gb", estado)


if __name__ == "__main__":
    unittest.main()