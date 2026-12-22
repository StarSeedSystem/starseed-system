#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de A1C1222A: si la build no cabe en el A1, se dice «no cabe» y NO se compila.

El 20-12 el sistema mató la build del A1 («Killed») porque, agotada la espera de memoria, se
compilaba igual con el piso. Aquí se ejecuta el guion de verdad con un /proc/meminfo, un `npx` y un
`sleep` de mentira: sin red, sin ssh y sin esperar."""
from __future__ import annotations

import os
import shlex
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import compilar_en_a1 as C  # noqa: E402

HACEN_FALTA = 5120 + 1536


class NoCabe(unittest.TestCase):
    def setUp(self):
        temporal = tempfile.TemporaryDirectory()
        self.addCleanup(temporal.cleanup)
        self.d = temporal.name
        self.meminfo = os.path.join(self.d, "meminfo")
        self.dist = os.path.join(self.d, C.DIST_BUILD)
        os.makedirs(self.dist)
        with open(os.path.join(self.dist, "previo"), "w", encoding="utf-8") as f:
            f.write("build anterior")
        self._programa("npx", 'echo "COMPILO $NODE_OPTIONS"')
        self._programa("sleep", "exit 0")

    def _programa(self, nombre, cuerpo):
        ruta = os.path.join(self.d, "bin", nombre)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("#!/bin/sh\n%s\n" % cuerpo)
        os.chmod(ruta, 0o755)

    def _libres(self, mb):
        with open(self.meminfo, "w", encoding="utf-8") as f:
            f.write("MemTotal: 12211460 kB\nMemAvailable: %d kB\n" % (mb * 1024))

    def _correr(self, envolver=lambda guion: guion):
        guion = envolver(C.guion_compilar(self.d)).replace("/proc/meminfo", shlex.quote(self.meminfo))
        entorno = dict(os.environ, PATH=os.path.join(self.d, "bin") + os.pathsep + os.environ["PATH"])
        return subprocess.run(["sh", "-c", guion], capture_output=True, text=True, timeout=60, env=entorno)

    def test_sin_memoria_tras_la_espera_sale_sin_compilar(self):
        self._libres(5600)  # el 20-12: con esto se compilaba igual y el sistema la mataba
        r = self._correr()
        self.assertEqual(r.returncode, C.NO_CABE, r.stdout + r.stderr)
        self.assertIn("no cabe: 5600 MB disponibles, hacen falta %d\n" % HACEN_FALTA, r.stdout)
        self.assertNotIn("COMPILO", r.stdout)
        self.assertTrue(os.path.exists(os.path.join(self.dist, "previo")))  # el build anterior no se borra
        self.assertEqual(C.motivo_fallo(r.stdout),
                         "no cabe en el A1 (5600 MB libres, hacen falta %d MB)" % HACEN_FALTA)

    def test_con_lo_justo_compila_y_un_mb_menos_no(self):
        self._libres(HACEN_FALTA)
        r = self._correr()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("COMPILO --max-old-space-size=5120", r.stdout)
        self._libres(HACEN_FALTA - 1)
        self.assertEqual(self._correr().returncode, C.NO_CABE)

    def test_si_la_memoria_se_libera_en_la_espera_compila(self):
        self._libres(900)
        self._programa("sleep", 'echo "MemAvailable: %d kB" > %s' % (7000 * 1024, shlex.quote(self.meminfo)))
        r = self._correr()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("espero memoria: 900 MB", r.stdout)
        self.assertIn("COMPILO --max-old-space-size=5464", r.stdout)
        self.assertNotIn("no cabe", r.stdout)

    def test_sin_meminfo_compila_con_el_piso(self):
        r = self._correr()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("COMPILO --max-old-space-size=5120", r.stdout)

    def test_con_turno_da_el_mismo_codigo_y_suelta_el_cerrojo(self):
        self._libres(900)
        cerrojo = os.path.join(self.d, "cerrojos", "pesado.lock")
        r = self._correr(lambda g: C.guion_turno(g, 5, fase=os.path.join(self.d, "estado.json"),
                                                 cerrojo=cerrojo, tsc_vivo="false"))
        self.assertEqual(r.returncode, C.NO_CABE, r.stdout + r.stderr)
        self.assertFalse(os.path.exists(cerrojo))

    def test_codigo_propio_y_sin_comillas_simples(self):
        self.assertNotIn(C.NO_CABE, (0, 1, C.SIN_TURNO))
        self.assertLess(C.NO_CABE, 126)  # de 126 en adelante hablan el shell y las señales
        self.assertNotIn("'", C.frag_no_cabe())  # viaja dentro de `sh -c '…'` (orden_compilar)
        self.assertNotIn("no cabe", C.guion_compilar("/r", heap=5000))  # un montón fijado a mano manda


class MontonYMotivo(unittest.TestCase):
    def test_heap_para_con_los_valores_nuevos(self):
        self.assertEqual((C.HEAP_PISO_MB, C.HEAP_MARGEN_MB), (5120, 1536))
        for libres, monton in ((7000, 5464), (9000, 6144), (HACEN_FALTA, 5120), (3000, 5120), (None, 5120)):
            self.assertEqual(C.heap_para(libres), monton)

    def test_motivo_distingue_no_cabe_killed_y_monton_agotado(self):
        self.assertEqual(C.motivo_fallo("heap=5120 MB\nno cabe: 800 MB disponibles, hacen falta 6656\n"),
                         "no cabe en el A1 (800 MB libres, hacen falta 6656 MB)")
        self.assertIn("Killed", C.motivo_fallo("heap=5120 MB\nKilled\n"))
        self.assertIn("montón de V8", C.motivo_fallo("heap=5120 MB\nJavaScript heap out of memory\n"))

    def test_el_veredicto_lleva_el_motivo(self):
        registro = "no cabe: 800 MB disponibles, hacen falta 6656\n"
        with mock.patch.object(C.oracle_nodo, "ssh", return_value=(0, registro)):
            rc, detalle = C._veredicto(C.NO_CABE, "", "next build en el A1", sin_turno=True)
        self.assertIsNone(rc)
        self.assertTrue(detalle.startswith("next build en el A1: no cabe en el A1 (800 MB libres"), detalle)


if __name__ == "__main__":
    unittest.main()
