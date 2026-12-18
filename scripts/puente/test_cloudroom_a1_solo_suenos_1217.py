"""(CLR1217D) El código de Cloudroom no va al A1: solo sueños.

Medido el 17-12: los hilos de código abiertos en el A1 hicieron cada uno su `npm ci` (2 GB por worktree), llenaron el
disco (96 de 96 GB), un `npm ci` tumbó la memoria (OOM y reinicio a las 20:14) y el medio del enjambre del A1
(starseed-medio) quedó en bucle con «No space left on device». Todo simulado: ni room-cli ni red.
"""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import test_cloudroom_suenos_creditos_1214 as B  # noqa: E402

C, S = B.C, B.S


class SoloSuenos(unittest.TestCase):
    def test_por_defecto_el_a1(self):
        self.assertEqual(C.maquinas_solo_suenos({}), {"starseed-a1"})
        self.assertEqual(C.maquinas_solo_suenos({"STARSEED_CLOUDROOM_SOLO_SUENOS": ""}), set())
        self.assertEqual(C.maquinas_solo_suenos({"STARSEED_CLOUDROOM_SOLO_SUENOS": "a, b"}), {"a", "b"})


class Lanzar(B.Base):
    def test_el_codigo_no_va_al_a1(self):
        self.poner(B.codigo("A"), B.codigo("B"))
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": ""}):
            os.environ.pop("STARSEED_CLOUDROOM_SOLO_SUENOS", None)
            C.lanzar(["A", "B"], medio={"estado": "usable"}, ahora=B.AHORA, cli="room-cli",
                     uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli([]))
        maquinas = {self.campo(o, "--machine") for o in self.spawns()}
        self.assertNotIn("starseed-a1", maquinas)
        self.assertIn("starseed-maggabox", maquinas)

    def test_los_suenos_si_van_al_a1(self):
        self.poner(B.sueno("A"), B.sueno("B"))
        os.environ.pop("STARSEED_CLOUDROOM_SOLO_SUENOS", None)
        S.lanzar_suenos(medio={"estado": "usable"}, ahora=B.AHORA, cli="room-cli", run=self.cli([]), raiz=self.raiz,
                        uso={"repo_nube_ok": "2027-01-15"})
        self.assertIn("starseed-a1", {self.campo(o, "--machine") for o in self.spawns()})


if __name__ == "__main__":
    unittest.main()
