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
        """faulthandler.dump_traceback_later funciona con archivo real."""
        import faulthandler
        import tempfile
        
        with tempfile.NamedTemporaryFile(mode='a+', suffix='.log') as tmp:
            # (2026-12-21, SUP1221B) Antes dormía 0,15 s para un temporizador de 0,1 s: con la Mac cargada el
            # hilo de faulthandler no llegó a escribir y la publicación de b1c2e2584f salió roja. Se espera a
            # que escriba (hasta 10 s) y se cancela siempre.
            # (2026-12-24, SUP1224A) Se lee por un descriptor PROPIO. faulthandler escribe en el descriptor de `tmp`
            # y comparte su posición: el `tmp.seek(0)` de antes la devolvía al principio y el resto de la traza
            # pisaba la cabecera («Timeout» quedaba reducido a «T…»). Con la Mac cargada eso tumbó la tanda
            # c94ae4bd1f de la autopublicación.
            faulthandler.dump_traceback_later(0.1, exit=False, file=tmp)
            try:
                limite = time.time() + 10
                contenido = ""
                while time.time() < limite and "most recent call" not in contenido:
                    time.sleep(0.05)
                    with open(tmp.name, encoding="utf-8", errors="replace") as lector:
                        contenido = lector.read()
            finally:
                faulthandler.cancel_dump_traceback_later()
        
        self.assertIn("Timeout", contenido, "faulthandler debe imprimir timeout y stack")
        self.assertIn("most recent call", contenido, "faulthandler debe imprimir traceback")
    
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
        import tempfile
        import os
        
        with tempfile.TemporaryDirectory() as tmpdir:
            src = os.path.join(tmpdir, "test_sub.py")
            with open(src, "w") as f:
                f.write("""
import unittest
class TestEjemplo(unittest.TestCase):
    def test_prueba_1(self):
        self.assertTrue(True)
    def test_prueba_2(self):
        self.assertEqual(1, 1)
""")
            r = subprocess.run(
                [sys.executable, "-m", "unittest", "discover", "-s", tmpdir, "-p", "test_*.py", "-v"],
                capture_output=True,
                text=True,
                timeout=30,
            )
            salida = r.stdout + r.stderr
            self.assertIn("test_prueba_1", salida, "La salida debe contener nombres de prueba")
            self.assertIn("test_prueba_2", salida, "La salida debe contener nombres de prueba")



class PruebaEnCursoPorStderr(unittest.TestCase):
    """(SUP1220A) `unittest -v` escribe los nombres en stderr, no en stdout: el 20-12 los cuatro avisos
    del tope decían «Prueba: .» sin nombre."""

    def test_el_nombre_sale_de_stderr(self):
        def correr(orden, timeout=None, **kw):
            err = ("test_a (test_m.C.test_a) ... ok\n"
                   "test_colgada (test_m.C.test_colgada) ... ")
            raise subprocess.TimeoutExpired(orden, timeout or 60, output=b"", stderr=err.encode())

        ok, detalle = A.correr_pruebas((("el unittest", ["python", "-m", "unittest", "discover"]),),
                                       "/tmp", {}, tope_s=10, correr=correr, reloj=lambda: 0)
        self.assertIsNone(ok)
        self.assertIn("test_m.C.test_colgada", detalle)
        self.assertNotIn("Prueba: .", detalle)


if __name__ == "__main__":
    unittest.main()
