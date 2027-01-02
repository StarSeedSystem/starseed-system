#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""REP2-BUMBLEBEE · pruebas del escáner de paquetes, sin bumblebee ni red."""
import contextlib
import io
import json
import tempfile
import unittest
from types import SimpleNamespace
from unittest import mock

import escaner_paquetes as E
import escaner_paquetes_instalar as I


def hallazgo(**extra):
    return json.dumps(dict({"record_type": "finding", "severity": "high", "package_name": "malo", "version": "1.0.0",
                            "ecosystem": "npm", "catalog_name": "aviso", "source_file": "/tmp/p/a/lock.json"}, **extra))


FIN = json.dumps({"record_type": "scan_summary", "status": "complete", "timed_out": False})


class Pruebas(unittest.TestCase):
    def revisar(self, salida, codigo=0):
        with tempfile.TemporaryDirectory() as d:
            return E.revisar(d, catalogo=d, ejecutable="bumblebee",
                             correr=lambda *a, **k: SimpleNamespace(stdout=salida, returncode=codigo))

    def test_agrupa_por_gravedad_y_no_repite(self):
        codigo, texto = self.revisar("\n".join([hallazgo(), hallazgo(), hallazgo(severity="critical"), "ruido", FIN]))
        self.assertEqual(codigo, 2)
        self.assertLess(texto.index("Gravedad crítica: 1"), texto.index("Gravedad alta: 1"))
        self.assertNotIn("INCOMPLETA", texto)

    def test_sin_rutas_personales_ni_credenciales(self):
        self.assertEqual(E.ruta_segura("/tmp/p/a/lock.json", "/tmp/p"), "a/lock.json")
        self.assertEqual(E.ruta_segura("/Users/ana/x/lock.json", "/"), "Users/<usuario>/x/lock.json")
        self.assertEqual(E.ruta_segura("/home/ana/lock.json", "/tmp/p"), "lock.json")
        url = "git+https://usuario:clave@ejemplo.invalid/x"
        self.assertNotIn("clave", self.revisar(hallazgo(version=url) + "\n" + FIN)[1])

    def test_limpia_solo_si_termino(self):
        self.assertIn("Sin hallazgos", self.revisar(FIN)[1])
        for texto in (self.revisar("")[1], self.revisar(FIN.replace("false", "true"))[1]):
            self.assertIn("INCOMPLETA", texto)
            self.assertNotIn("Sin hallazgos", texto)
        self.assertIn("Sin revisar", self.revisar("", codigo=2)[1])

    def test_sin_instalar_lo_dice_y_no_falla(self):
        with tempfile.TemporaryDirectory() as d, mock.patch.object(E, "programa", return_value=None):
            codigo, texto = E.revisar(d)
        self.assertEqual(codigo, 0)
        self.assertIn("no está instalado", texto)

    def test_instalar_no_descarga_sin_confirmar(self):
        correr = mock.Mock()
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            self.assertEqual(I.instalar(False, correr=correr), 0)
        correr.assert_not_called()
        self.assertIn("MB", salida.getvalue())

    def test_si_no_cabe_remite_a_otro_aparato(self):
        correr = mock.Mock()
        salida = io.StringIO()
        with mock.patch.object(I.shutil, "disk_usage", return_value=SimpleNamespace(free=0)), \
                contextlib.redirect_stdout(salida):
            I.instalar(True, correr=correr)
        correr.assert_not_called()
        self.assertIn("otro aparato o servidor", salida.getvalue())


if __name__ == "__main__":
    unittest.main()
