"""SUP1215B · Dueño de servicio: el nodo que decide está vivo aunque aún no tenga latido.

Medido el 15-12: desde las 21:24 del 14-12 el director de la nube de la Mac (respaldo; dueño «maggabox» sin latido)
repetía «espero: dueño maggabox callado, ningún respaldo vivo (incluyéndome)» cada 240 s. Su latido solo se escribe
cuando corre, así que no corría nunca: ni GitHub Actions ni la devolución de 50 tareas «reasignada · nube» de runs ya
terminados, y el enjambre se quedó sin trabajo. El dueño tenía el mismo nudo al arrancar sin latido.
"""
import os
import shutil
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import dueno_servicio as DS  # noqa: E402

AHORA = 1_800_000_000.0
CFG = {"director-nube": {"dueno": "maggabox", "respaldo": ["mac"], "silencio_min": 10, "activo": True}}
DOS = {"director-nube": {"dueno": "maggabox", "respaldo": ["a1", "mac"], "silencio_min": 10, "activo": True}}


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="sup1215b-")
        self.addCleanup(shutil.rmtree, self.dir, True)

    def latido(self, nodo, hace_s):
        DS.latido("director-nube", nodo, self.dir)
        ruta = os.path.join(self.dir, "director-nube__%s.json" % nodo)
        self.assertTrue(os.path.exists(ruta), "el latido no está donde lo leo: %s" % os.listdir(self.dir))
        DS._escribir_atomico(DS.Path(ruta), {"servicio": "director-nube", "nodo": nodo, "ts": AHORA - hace_s})

    def decide(self, nodo, cfg=CFG):
        return DS.decidir("director-nube", nodo, AHORA, cfg, self.dir)


class ElRespaldoSinLatido(Base):
    def test_corre_si_el_dueno_calla_aunque_nadie_tenga_latido(self):
        r = self.decide("mac")
        self.assertTrue(r["corro"], r["motivo"])
        self.assertIn("respaldo", r["motivo"])

    def test_corre_si_el_latido_del_dueno_es_viejo(self):
        self.latido("maggabox", 20 * 60)
        self.assertTrue(self.decide("mac")["corro"])

    def test_espera_si_el_dueno_esta_vivo(self):
        self.latido("maggabox", 60)
        self.assertFalse(self.decide("mac")["corro"])

    def test_con_dos_respaldos_el_primero_vivo_manda(self):
        self.latido("a1", 60)
        self.assertFalse(self.decide("mac", DOS)["corro"])
        self.assertTrue(self.decide("a1", DOS)["corro"])

    def test_con_dos_respaldos_callados_corre_el_que_decide(self):
        self.assertTrue(self.decide("a1", DOS)["corro"])
        self.assertTrue(self.decide("mac", DOS)["corro"])  # cada uno solo: el a1 no escribe latido aquí


class ElDuenoSinLatido(Base):
    def test_vuelve_si_ningun_respaldo_lo_lleva(self):
        r = self.decide("maggabox")
        self.assertTrue(r["corro"], r["motivo"])

    def test_no_se_lo_quita_a_un_respaldo_vivo(self):
        self.latido("mac", 120)
        r = self.decide("maggabox")
        self.assertFalse(r["corro"])
        self.assertIn("callé", r["motivo"])


class NuncaDosALaVez(Base):
    """Dos nodos con la misma carpeta de latidos, como el bucle de director-nube: decide y, si corre, late."""

    def ronda(self, orden, cfg=CFG):
        corren = []
        for nodo in orden:
            if DS.decidir("director-nube", nodo, AHORA, cfg, self.dir)["corro"]:
                corren.append(nodo)
                self.latido(nodo, 0)
        return corren

    def test_arranque_en_frio_el_dueno_primero(self):
        self.assertEqual(self.ronda(["maggabox", "mac"]), ["maggabox"])
        self.assertEqual(self.ronda(["mac", "maggabox"]), ["maggabox"])

    def test_arranque_en_frio_el_respaldo_primero(self):
        self.assertEqual(self.ronda(["mac", "maggabox"]), ["mac"])
        self.assertEqual(self.ronda(["maggabox", "mac"]), ["mac"])


if __name__ == "__main__":
    unittest.main()
