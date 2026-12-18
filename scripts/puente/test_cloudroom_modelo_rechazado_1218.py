"""(CLR1218A) Un modelo de la rueda que Cloudroom rechaza al abrir el hilo se enfría y se prueba el siguiente.

Medido el 18-12: «sueños: 30 pendiente(s): no se pudo abrir ningún hilo: SIN12187: Error: Failed to create thread:
HTTP 400: Model "opencode/tidepool-alpha-free" i…». La rueda (CLR1217A) daba ese modelo a la tarea, el alta fallaba y
la tarea se devolvía sin probar los otros dos modelos de su rueda; en la siguiente pasada volvía a tocar el mismo.
Todo simulado: ni room-cli, ni red, ni la carpeta real del hogar."""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import test_cloudroom_suenos_creditos_1214 as B  # noqa: E402

C, S = B.C, B.S
AHORA = B.AHORA
RECHAZO = 'Error: Failed to create thread: HTTP 400: Model "%s" is not available for this provider'


class ModeloRechazado(B.Base):
    def setUp(self):
        super().setUp()
        p = mock.patch.object(C, "ENFRIADOS", os.path.join(self.dir, "enfriados.json"))
        p.start()
        self.addCleanup(p.stop)

    def test_es_rechazo_de_modelo(self):
        self.assertTrue(C.es_rechazo_de_modelo(RECHAZO % "opencode/x"))
        self.assertFalse(C.es_rechazo_de_modelo("HTTP 409: thread limit"))
        self.assertFalse(C.es_rechazo_de_modelo(""))

    def test_el_sueno_prueba_el_siguiente_modelo_y_enfria_el_rechazado(self):
        self.poner(B.sueno("A"))

        def spawn(orden):
            modelo = self.campo(orden, "--model")
            if modelo == "opencode/malo":
                return B.Hecho(rc=1, err=RECHAZO % modelo)
            return B.Hecho(out='{"thread": {"id": "h-A-ok"}}')

        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": "opencode/malo|opencode/bueno"}):
            with mock.patch.object(C, "modelos_maquina", return_value=[("acp-opencode", "opencode/malo", "rueda"),
                                                                       ("acp-opencode", "opencode/bueno", "rueda")]):
                r = S.lanzar_suenos(medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=self.cli([], spawn=spawn),
                                    raiz=self.raiz, uso={"repo_nube_ok": "2027-01-15"})
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertEqual([self.campo(o, "--model") for o in self.spawns()], ["opencode/malo", "opencode/bueno"])
        self.assertIn("opencode/malo", C.leer_enfriados())
        self.assertEqual(S.leer_registro()[0]["modelo"], "opencode/bueno")


if __name__ == "__main__":
    unittest.main()
