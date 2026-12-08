# -*- coding: utf-8 -*-
"""Pruebas de la limpieza de temporales de pruebas (TMP1205B, parte 2).

Todo va sobre `tempfile` y dobles inyectados: nunca se mira ni se toca el temporal real
del usuario. La limpieza solo borra `tmp[a-z0-9_]{8}` con más de 12 h, sin nadie abierto y
cuyo contenido sea vacío o sintético de pruebas; ante la duda, no se borra nada.
"""
import json
import os
import sys
import types
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import autocuracion_mando as A  # noqa: E402
import limpieza_caches as L  # noqa: E402

H = 3600.0
AHORA = 1_000_000.0
RUTA = "/tmp/tmp12345678"


def _respuesta(datos):
    class _Resp:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

        def read(self):
            return json.dumps(datos).encode("utf-8")

    return _Resp()


def _modulos(aliviar=None, publicar=None):
    respaldo = types.ModuleType("respaldo_maggabox")
    setattr(respaldo, "aliviar", aliviar or (lambda: {}))
    chat = types.ModuleType("director_chat")
    setattr(chat, "publicar", publicar or (lambda *a, **k: None))
    return {"respaldo_maggabox": respaldo, "director_chat": chat}


class TemporalesDePruebas(unittest.TestCase):
    """(TMP1205B · a) qué carpetas `tmp*` se pueden soltar y cuánto liberan."""

    def test_nombre_temporal_de_pruebas(self):
        for bueno in ("tmp12345678", "tmpabcdefgh", "tmpabcde_fg", "tmp00000000"):
            self.assertTrue(L.TEMP_PRUEBAS.match(bueno), bueno)
        for malo in ("tmp1234567", "tmp123456789", "tmpABC12345", "otro12345678",
                     "tmp-1234567", "tmp 1234567", ""):
            self.assertFalse(L.TEMP_PRUEBAS.match(malo), malo)

    def test_archivo_sintetico_por_prefijo_o_por_mib_redondo(self):
        for nombre in ("maggabox-datos.bin", "capas_privadas", "potenciar-pruebas-x",
                       "cupo-codex", "memvid-origen-1"):
            self.assertTrue(L._archivo_sintetico(nombre, 3), nombre)
        self.assertTrue(L._archivo_sintetico("cualquiera.bin", 2 * L.MIB))
        self.assertTrue(L._archivo_sintetico("vacio.bin", 0))
        self.assertFalse(L._archivo_sintetico("tesis.bin", L.MIB - 1))
        self.assertFalse(L._archivo_sintetico("normal.txt", 12345))

    def _contenido(self, entradas, tamanos, dirs=()):
        listar = lambda r: entradas.get(r, [])  # noqa: E731
        tam = lambda r: tamanos[r]  # noqa: E731
        with mock.patch.object(L.os.path, "isdir", side_effect=lambda p: p in set(dirs)):
            return L._contenido_sintetico(RUTA, listar, tam)

    def test_contenido_vacio_o_sintetico_se_borra(self):
        self.assertTrue(self._contenido({}, {}))  # carpeta vacía
        entradas = {RUTA: ["maggabox"], RUTA + "/maggabox": ["capa.bin"]}
        self.assertTrue(self._contenido(entradas, {RUTA + "/maggabox/capa.bin": 2 * L.MIB},
                                       dirs={RUTA + "/maggabox"}))
        self.assertTrue(self._contenido({RUTA: ["cualquiera.bin"]},
                                        {RUTA + "/cualquiera.bin": L.MIB}))

    def test_contenido_con_datos_reales_o_ilegible_no_se_borra(self):
        self.assertFalse(self._contenido({RUTA: ["tesis.bin"]}, {RUTA + "/tesis.bin": 12345}))
        mezcla = {RUTA: ["maggabox", "tesis.bin"], RUTA + "/maggabox": []}
        self.assertFalse(self._contenido(mezcla, {RUTA + "/tesis.bin": 12345},
                                         dirs={RUTA + "/maggabox"}))
        self.assertFalse(L._contenido_sintetico(RUTA, lambda r: ["a.bin"], lambda r: None))

    def test_contenido_ilegible_devuelve_none_y_no_se_borra(self):
        def listar_roto(_ruta):
            raise OSError("sin permiso")

        def tam_roto(_ruta):
            raise OSError("sin permiso")

        self.assertIsNone(L._contenido_sintetico(RUTA, listar_roto, lambda r: 0))
        with mock.patch.object(L.os.path, "isdir", return_value=False):
            self.assertIsNone(L._contenido_sintetico(RUTA, lambda r: ["a.bin"], tam_roto))

    def test_temporales_borra_solo_las_viejas_sin_uso_y_sinteticas(self):
        reciente = "/tmp/tmpreciente"
        viva = "/tmp/tmpvivo1234"
        sin_fecha = "/tmp/tmpsinfecha"
        con_datos = "/tmp/tmpcondatos"
        corta = "/tmp/tmp1234567"  # 7 caracteres: ni se mira la fecha
        mt = {RUTA: AHORA - 13 * H, reciente: AHORA - H, viva: AHORA - 20 * H,
              sin_fecha: None, con_datos: AHORA - 20 * H}
        entradas = {con_datos: ["tesis.bin"]}
        tamanos = {con_datos + "/tesis.bin": 12345}
        mb = {RUTA: 12.34, reciente: 1, viva: 1, sin_fecha: 1, con_datos: 1}
        acciones = L.temporales_de_pruebas(
            [RUTA, corta, reciente, viva, sin_fecha, con_datos],
            lambda r: mt[r], AHORA, lambda r: r == viva,
            lambda r: entradas.get(r, []), lambda r: tamanos[r], lambda r: mb[r])
        self.assertEqual(acciones, [{
            "accion": "borrar", "ruta": RUTA, "mb": 12.3,
            "por_que": ("temporal de pruebas de más de 12 h (vacío o sintético de pruebas, "
                        "sin nadie abierto)"),
            "temporal_pruebas": True,
        }])

    def test_temporales_ante_la_duda_o_sin_fecha_no_borra(self):
        with mock.patch.object(L.os.path, "isdir", return_value=False):
            def listar_roto(_ruta):
                raise OSError("sin permiso")

            def mtime_roto(_ruta):
                raise OSError("sin fecha")

            self.assertEqual(L.temporales_de_pruebas(
                [RUTA], mtime_roto, AHORA, lambda r: False, lambda r: [], lambda r: 0,
                lambda r: 1), [])
            self.assertEqual(L.temporales_de_pruebas(
                [RUTA], lambda r: AHORA - 20 * H, AHORA, lambda r: False, listar_roto,
                lambda r: 0, lambda r: 1), [])

    def test_temporales_redondea_y_no_deja_mb_negativos(self):
        otra = "/tmp/tmp98765432"
        acciones = L.temporales_de_pruebas(
            [RUTA, otra], lambda r: AHORA - 20 * H, AHORA, lambda r: False,
            lambda r: [], lambda r: 0, lambda r: -3.0 if r == RUTA else 0.14)
        self.assertEqual([a["mb"] for a in acciones], [0.0, 0.1])
        self.assertEqual(L.temporales_de_pruebas([], lambda r: 0, AHORA, lambda r: False,
                                                 lambda r: [], lambda r: 0, lambda r: 0), [])


class DiscoBajo(unittest.TestCase):
    """(TMP1205B · b) el disparador limpia en orden, vuelve a medir y publica una sola línea."""

    def test_por_encima_del_umbral_no_toca_nada(self):
        with mock.patch.object(A, "espacio_libre_gb") as libre, \
                mock.patch.object(L, "temporales_de_pruebas") as temporales, \
                mock.patch("urllib.request.urlopen") as url:
            for gb in (8.0, 9.5, 100.0):
                self.assertEqual(A.decidir_disco_bajo(gb), (False, 0, ""))
            libre.assert_not_called()
            temporales.assert_not_called()
            url.assert_not_called()

    def test_limpia_en_orden_suma_y_publica_una_linea(self):
        avisos = []
        publicar = lambda *a, **k: avisos.append((a, k))  # noqa: E731
        temporales = [{"mb": 100.0}, {"mb": 50.5}]
        with mock.patch.object(A, "espacio_libre_gb", return_value=9.0), \
                mock.patch.object(L, "temporales_de_pruebas", return_value=temporales), \
                mock.patch("os.listdir", return_value=["tmp12345678"]), \
                mock.patch("urllib.request.urlopen",
                           return_value=_respuesta({"limpiados": [{"mb": 200}, {"mb": 0.0}]})), \
                mock.patch.dict(sys.modules, _modulos(
                    aliviar=lambda: {"libre_gb": 3.0, "anterior_libre_gb": 1.0},
                    publicar=publicar)):
            accion, mb, mensaje = A.decidir_disco_bajo(1.5)
        self.assertEqual((accion, mb), (True, 352.5))
        self.assertIn("temporales: 150", mensaje)
        self.assertIn("limpiables: 200", mensaje)
        self.assertIn("maggabox: 2", mensaje)
        self.assertIn("ahora libres ≈9 GB", mensaje)
        self.assertEqual(len(avisos), 1)

    def test_si_sigue_bajo_pide_ayuda_a_maggasukha(self):
        avisos = []
        publicar = lambda *a, **k: avisos.append((a, k))  # noqa: E731
        with mock.patch.object(A, "espacio_libre_gb", return_value=5.0), \
                mock.patch.object(L, "temporales_de_pruebas", return_value=[]), \
                mock.patch("os.listdir", return_value=[]), \
                mock.patch("urllib.request.urlopen", return_value=_respuesta({"limpiados": []})), \
                mock.patch.dict(sys.modules, _modulos(publicar=publicar)):
            accion, mb, mensaje = A.decidir_disco_bajo(4.0)
        self.assertEqual((accion, mb), (True, 0.0))
        self.assertIn("liberaron ≈0 MB", mensaje)
        self.assertEqual(len(avisos), 2)
        self.assertIn("Maggasukha", avisos[1][0][0])
        self.assertIn("5.0 GB", avisos[1][0][0])

    def test_un_fallo_de_limpiables_no_rompe_ni_oculta_lo_demas(self):
        avisos = []
        publicar = lambda *a, **k: avisos.append((a, k))  # noqa: E731
        with mock.patch.object(A, "espacio_libre_gb", return_value=9.0), \
                mock.patch.object(L, "temporales_de_pruebas", return_value=[{"mb": 42.0}]), \
                mock.patch("os.listdir", return_value=[]), \
                mock.patch("urllib.request.urlopen", side_effect=OSError("mando caído")), \
                mock.patch.dict(sys.modules, _modulos(publicar=publicar)):
            accion, mb, mensaje = A.decidir_disco_bajo(2.0)
        self.assertEqual((accion, mb), (True, 42.0))
        self.assertIn("limpiables: 0", mensaje)
        self.assertIn("temporales: 42", mensaje)
        self.assertEqual(len(avisos), 1)


if __name__ == "__main__":
    unittest.main()
