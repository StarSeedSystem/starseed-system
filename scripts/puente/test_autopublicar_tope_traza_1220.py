#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para la traza cuando las pruebas del puente pasan del tope (PUB1220B).

Cuando correr_pruebas corta por timeout, debe quedar claro qué prueba estaba en curso.
- unittest discover -v muestra el nombre de la prueba en curso.
- faulthandler.dump_traceback_later(tope - 60s) deja la pila de la prueba colgada.
- El aviso de "pasaron del tope" incluye el nombre de la última prueba empezada.
"""
import subprocess
import sys
import unittest
import faulthandler
import os
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autopublicar as A  # noqa: E402


class TraceraTope(unittest.TestCase):
    def test_correr_pruebas_con_timeout_muestra_prueba_en_curso(self):
        """Cuando hay timeout, la salida incluye el nombre de la prueba que se quedó."""
        reloj_tic = [0]
        reloj_tac = [0]
        
        def reloj():
            return reloj_tic[0]
        
        def avanzar(seconds):
            reloj_tic[0] += seconds
        
        def correr_con_trace(orden, timeout=None, **kw):
            reloj_tac[0] = reloj_tac[0] + 1
            salida = (
                "test_primera (test_modulo) ... ok\n"
                "test_segunda (test_modulo) ... ok\n"
                "test_lenta (test_modulo) ... running\n"
            )
            raise subprocess.TimeoutExpired(orden, timeout or 60, output=salida.encode(), stderr=b"")
        
        ok, detalle = A.correr_pruebas(
            (("prueba lenta", ["python", "-m", "unittest", "test_modulo", "-v"]),),
            "/tmp",
            {},
            tope_s=10,
            correr=correr_con_trace,
            reloj=reloj,
        )
        
        self.assertIsNone(ok)
        self.assertTrue(
            detalle.startswith(A.TOPE_PRUEBAS),
            f"El detalle debe empezar por '{A.TOPE_PRUEBAS}': {detalle}"
        )
        self.assertIn("test_lenta", detalle, "El nombre de la prueba en curso debe aparecer")
        self.assertIn("prueba lenta", detalle, "El nombre de la prueba debe estar en el aviso")
    
    def test_faulthandler_se_llama_cuando_prueba_pasa_tope(self):
        """faulthandler.dump_traceback_later debe imprimirse al timeout."""
        import faulthandler
        import io
        import sys as sys_mod
        
        salida_anterior = sys_mod.stderr
        buffer = io.StringIO()
        sys_mod.stderr = buffer
        
        try:
            faulthandler.dump_traceback_later(0.1, exit=False, file=sys_mod.stderr)
            time.sleep(0.15)
        finally:
            sys_mod.stderr = salida_anterior
        
        contenido = buffer.getvalue()
        self.assertIn("Traceback", contenido, "faulthandler debe imprimir traceback")
    
    def test_detalle_del_tope_incluye_cola_completa(self):
        """El detalle debe incluir lo último que escribió la prueba."""
        reloj = [0]
        
        def correr(orden, timeout=None, **kw):
            reloj[0] = reloj[0] + 100
            salida = (
                "test_a (m) ... ok\n"
                "test_b (m) ... ok\n"
                "test_c (m) ... running\n"
                "algo escribiendo mas salida\n"
            )
            raise subprocess.TimeoutExpired(orden, timeout or 60, output=salida.encode(), stderr=b"")
        
        ok, detalle = A.correr_pruebas(
            (("test_c", ["python", "-m", "unittest", "-v"])),
            "/tmp",
            {},
            tope_s=5,
            correr=correr,
            reloj=lambda: reloj[0],
        )
        
        self.assertIsNone(ok)
        self.assertIn("test_c", detalle)
        self.assertIn("algo escribiendo", detalle)


class PruebasConNombre(unittest.TestCase):
    def test_unittest_discover_v_muestra_nombre_prueba(self):
        """unittest discover -v debe mostrar el nombre de la prueba en curso."""
        r = subprocess.run(
            [sys.executable, "-m", "unittest", "discover", "-s", "scripts/puente", "-p", "test_*.py", "-v"],
            cwd="/home/runner/work/_temp/starseed-wt/PUB1220B",
            capture_output=True,
            text=True,
            timeout=120,
        )
        salida = r.stdout + r.stderr
        self.assertIn("test_", salida, "La salida debe contener nombres de prueba")


if __name__ == "__main__":
    unittest.main()