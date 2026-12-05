"""DIR1205C (2026-12-05): el director de capacidad ya no fabrica trabajo de relleno.

Del 02 al 05-12 `trabajo()` pidió «encargos independientes» a Antigravity y el planificador escribió
colas `capa-capacidad-1002-*`, módulos inventados y un `vitest.config.ts` recortado directamente en la
copia principal. Sin red, sin `agy` y sin tocar carpetas reales: todo inyectado.
"""
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import buscar_capacidad as BC  # noqa: E402

MEDIOS = [{"id": "mac", "huecos": 4, "libres": 4, "estado": "trabajando"}]


def _trabajo(**kw):
    base = dict(aplicar=True, ahora=1_796_480_000, medios=MEDIOS, listas=0, raiz="/no/existe",
                corregir=lambda tid, campos: None, tareas={}, progreso={}, existentes=[], titulos=[], ids=[])
    base.update(kw)
    return BC.trabajo(**base)


class SinRelleno(unittest.TestCase):
    def test_sin_permiso_no_llama_al_planificador_ni_escribe_colas(self):
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("STARSEED_ENCARGOS_RELLENO", None)
            with mock.patch.object(BC, "huecos_por_medio", return_value=(4, {"mac": 4})), \
                    mock.patch.object(BC, "_pendientes_capacidad_hoy", return_value=[]), \
                    mock.patch.object(BC, "_pedir_encargos_agy", side_effect=AssertionError("no debe llamarse")) as agy, \
                    mock.patch.object(BC, "_escribir_cola_capacidad", side_effect=AssertionError("no debe escribirse")):
                salida = _trabajo()
        agy.assert_not_called()
        self.assertIsNone(salida["error"])
        self.assertEqual(salida["creados"], 0)
        self.assertEqual(salida["crear"], 0)
        self.assertEqual(salida.get("relleno_apagado"), 4)

    def test_con_planificador_inyectado_sigue_como_dir1201l(self):
        llamadas = []

        def plan_falso(prompt, crear, ahora):
            llamadas.append(crear)
            return ""

        with mock.patch.object(BC, "huecos_por_medio", return_value=(4, {"mac": 4})), \
                mock.patch.object(BC, "_pendientes_capacidad_hoy", return_value=[]), \
                mock.patch.object(BC, "_leer_fuentes_plan", return_value=""), \
                mock.patch.object(BC, "_escribir_cola_capacidad") as escribir:
            salida = _trabajo(pedir_plan=plan_falso)
        self.assertEqual(llamadas, [4])
        self.assertIsNone(salida["error"])
        self.assertNotIn("relleno_apagado", salida)
        escribir.assert_not_called()  # el planificador falso no propuso nada


if __name__ == "__main__":
    unittest.main()
