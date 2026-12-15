"""SUP1215A · Las pruebas que aíslan el registro de hilos de Cloudroom no leen el registro de sueños de la Mac.

Medido el 15-12: con un sueño vivo en la Maggabox (`~/.starseed/cloudroom-suenos.json`, SIN12081), 12 pruebas de
reparto (test_cloudroom_reparto_1212, test_cloudroom_dir1212_ag4 y test_cloudroom_lanzar), que solo movían
`cloudroom_lanzar.REGISTRO` a un temporal, veían la máquina llena (`hueco_maquina` = 0, CLR1214B) y la
autopublicación se frenó con «pruebas del puente en rojo» de las 08:35 a las 10:58, mientras duró el sueño.
Arreglo: `ruta_suenos()` (resuelta al llamar) busca el de sueños al lado del de hilos cuando solo se movió este.
"""
import importlib
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cloudroom_lanzar as C  # noqa: E402
import cloudroom_suenos as S  # noqa: E402

SUENO = {"tarea": "SA1", "hilo": "hs1", "t": 1, "medio": "maquina", "maquina": "starseed-maggabox"}

#: Pruebas que caían el 15-12 con un sueño vivo en la Maggabox (una de cada archivo).
CAIAN = ("test_cloudroom_reparto_1212.MaquinasPropias.test_tope_mensual_usa_maggabox_y_a1_en_orden",
         "test_cloudroom_dir1212_ag4.Lanzar.test_repo_sin_vincular_sigue_usando_las_maquinas_propias",
         "test_cloudroom_lanzar.Maquina.test_lanzar_con_cupo_nube_cero_usa_maquina_conectada_sin_gasto")


def _existe(nombre):
    modulo, clase, metodo = nombre.split(".")
    try:
        m = importlib.import_module(modulo)
    except ImportError:
        return False
    return callable(getattr(getattr(m, clase, None), metodo, None))


class Base(unittest.TestCase):
    """Una «Mac» de mentira en un temporal: sus dos registros por defecto, con un sueño vivo en la Maggabox."""

    def setUp(self):
        self.mac = tempfile.mkdtemp(prefix="sup1215a-mac-")
        self.prueba = tempfile.mkdtemp(prefix="sup1215a-prueba-")
        self.addCleanup(shutil.rmtree, self.mac, True)
        self.addCleanup(shutil.rmtree, self.prueba, True)
        self.hilos_mac = os.path.join(self.mac, "cloudroom-hilos.json")
        self.suenos_mac = os.path.join(self.mac, "cloudroom-suenos.json")
        with open(self.suenos_mac, "w", encoding="utf-8") as f:
            json.dump([SUENO], f)
        with open(self.suenos_mac, "rb") as f:
            self.bytes_mac = f.read()
        # create=True: con el módulo de antes del arreglo estas dos no existen y la prueba cae por lo que hace.
        for p in (mock.patch.object(C, "_REGISTRO_DEFECTO", self.hilos_mac, create=True),
                  mock.patch.object(C, "_REGISTRO_SUENOS_DEFECTO", self.suenos_mac, create=True),
                  mock.patch.object(C, "REGISTRO", self.hilos_mac),
                  mock.patch.object(C, "REGISTRO_SUENOS", self.suenos_mac),
                  mock.patch.object(C.traer_nube, "CERROJOS", self.prueba)):
            p.start()
            self.addCleanup(p.stop)

    def mover_hilos(self):
        p = mock.patch.object(C, "REGISTRO", os.path.join(self.prueba, "hilos.json"))
        p.start()
        self.addCleanup(p.stop)


class SoloSeMovioElDeHilos(Base):
    def test_no_lee_los_suenos_de_la_mac(self):
        self.mover_hilos()
        self.assertEqual(C._filas_suenos(), [])
        self.assertEqual(S.leer_registro(), [])

    def test_la_maggabox_tiene_hueco(self):
        self.mover_hilos()
        self.assertEqual(C.hueco_maquina("starseed-maggabox", [], env={}), 1)

    def test_lo_que_anota_cloudroom_suenos_va_al_temporal(self):
        self.mover_hilos()
        S._registrar(lambda reg: reg.append({"tarea": "SA2", "hilo": "hs2", "t": 2}))
        with open(self.suenos_mac, "rb") as f:
            self.assertEqual(f.read(), self.bytes_mac)
        with open(os.path.join(self.prueba, "cloudroom-suenos.json"), encoding="utf-8") as f:
            self.assertEqual([x["tarea"] for x in json.load(f)], ["SA2"])


class EnLaMacNadaCambia(Base):
    def test_sin_mover_nada_lee_el_de_la_mac(self):
        self.assertEqual(len(C._filas_suenos()), 1)
        self.assertEqual(C.hueco_maquina("starseed-maggabox", [], env={}), 0)

    def test_una_ruta_de_suenos_explicita_manda(self):
        self.mover_hilos()
        otra = os.path.join(self.prueba, "otro.json")
        with open(otra, "w", encoding="utf-8") as f:
            json.dump([SUENO], f)
        with mock.patch.object(C, "REGISTRO_SUENOS", otra):
            self.assertEqual(len(C._filas_suenos()), 1)
            self.assertEqual(C.hueco_maquina("starseed-maggabox", [], env={}), 0)


class LasQueCaianYaNoLeenLaMac(Base):
    """Las pruebas que cayeron el 15-12, corridas con un sueño vivo en el registro por defecto de la «Mac»."""

    def test_pasan_con_un_sueno_vivo_en_la_maggabox(self):
        for nombre in CAIAN:
            with self.subTest(prueba=nombre):
                if not _existe(nombre):  # renombrada o quitada: no frena la publicación
                    continue
                caso = unittest.defaultTestLoader.loadTestsFromName(nombre)
                salida = io.StringIO()
                r = unittest.TextTestRunner(stream=salida, verbosity=0).run(caso)
                self.assertEqual(r.testsRun, 1, salida.getvalue()[-800:])
                self.assertTrue(r.wasSuccessful(), salida.getvalue()[-1500:])
        with open(self.suenos_mac, "rb") as f:
            self.assertEqual(f.read(), self.bytes_mac)


if __name__ == "__main__":
    unittest.main()
