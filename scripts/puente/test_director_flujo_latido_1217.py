# -*- coding: utf-8 -*-
"""FLU1217A · el director de flujo lee bien el latido del orquestador.

Hecho (17-12): `latidos-<cola>.json` guarda `"t": "2026-12-17 01:25:30"` (texto, hora local). El
director solo aceptaba un número en `mtime`/`t`, así que desde el 12-12 veía SIEMPRE «latido=False»
y cada 5 min hacía `launchctl kickstart -k com.starseed.vigilante` (268 veces), con el orquestador
vivo y latiendo. Estas pruebas no tocan launchd ni carpetas reales: un temporal hace de `olas/`.
"""
import json
import os
import sys
import tempfile
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import director_flujo as D  # noqa: E402


def _escribir(carpeta, nombre, datos, mtime=None):
    ruta = os.path.join(carpeta, nombre)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f)
    if mtime is not None:
        os.utime(ruta, (mtime, mtime))
    return ruta


class LatidoOrquestador(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.olas = self.tmp.name
        self.ahora = time.time()

    def tearDown(self):
        self.tmp.cleanup()

    def test_texto_de_hora_local_reciente_es_fresco(self):
        t = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(self.ahora - 30))
        _escribir(self.olas, "latidos-cola-auto-1217-012255.json", {"t": t, "tareas": {}}, mtime=self.ahora - 30)
        self.assertTrue(D.latido_orquestador_fresco(self.olas, self.ahora))

    def test_texto_viejo_no_es_fresco_aunque_el_archivo_se_toque(self):
        t = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(self.ahora - 3600))
        _escribir(self.olas, "latidos-cola-x.json", {"t": t}, mtime=self.ahora)
        self.assertFalse(D.latido_orquestador_fresco(self.olas, self.ahora))

    def test_numero_de_epoca_sigue_valiendo(self):
        _escribir(self.olas, "latidos-cola-y.json", {"mtime": self.ahora - 10})
        self.assertTrue(D.latido_orquestador_fresco(self.olas, self.ahora))
        _escribir(self.olas, "latidos-cola-y.json", {"t": self.ahora - 9999})
        self.assertFalse(D.latido_orquestador_fresco(self.olas, self.ahora))

    def test_sin_hora_legible_usa_la_fecha_del_archivo(self):
        _escribir(self.olas, "latidos-cola-z.json", {"t": "no es una hora"}, mtime=self.ahora - 20)
        self.assertTrue(D.latido_orquestador_fresco(self.olas, self.ahora))
        _escribir(self.olas, "latidos-cola-z.json", {}, mtime=self.ahora - 9999)
        self.assertFalse(D.latido_orquestador_fresco(self.olas, self.ahora))

    def test_otros_archivos_y_carpeta_ausente_no_cuentan(self):
        _escribir(self.olas, "cola-auto-1.json", {"t": self.ahora}, mtime=self.ahora)
        self.assertFalse(D.latido_orquestador_fresco(self.olas, self.ahora))
        self.assertFalse(D.latido_orquestador_fresco(os.path.join(self.olas, "no-existe"), self.ahora))


if __name__ == "__main__":
    unittest.main()
