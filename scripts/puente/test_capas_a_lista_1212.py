# -*- coding: utf-8 -*-
"""De punta a punta (dirección, 12-12): la autopublicación deja la compilación nativa en la cola con
`versiones_capas.pedir_compilacion` y el director de pruebas NO la lanza: la junta en la lista, pregunta una vez a
Maggasukha y solo al aprobarla él sale UNA compilación del último commit. Todo en disco temporal y con dobles."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import versiones_capas as VC  # noqa: E402
from test_director_pruebas_lista import SHA, SHA2, PuntaAPunta  # noqa: E402


class DeLaPublicacionALaLista(PuntaAPunta):
    def test_la_peticion_de_la_autopublicacion_espera_la_aprobacion_del_dueno(self):
        self.m.t += 1
        VC.pedir_compilacion(self.tmp, SHA, ["permiso nuevo de la cámara"], ahora=self.m.t)
        self.paso()
        self.assertEqual(self.m.lanzados, [])                              # nadie compila sin su palabra
        lista = self.estado_json()["lista_compilaciones"]
        self.assertEqual(lista["estado"], "esperando-aprobacion")
        self.assertEqual(lista["cambios"], ["permiso nuevo de la cámara"])
        self.assertEqual(len(self.m.avisos_principal), 1)                  # una pregunta, con el cambio
        self.assertIn("permiso nuevo de la cámara", self.m.avisos_principal[0])

        self.m.t += 1
        VC.pedir_compilacion(self.tmp, SHA2, ["icono nuevo"], ahora=self.m.t)  # otro lote publicado después
        self.paso()
        lista = self.estado_json()["lista_compilaciones"]
        self.assertEqual((lista["n_peticiones"], lista["cambios"]), (2, ["permiso nuevo de la cámara", "icono nuevo"]))
        self.assertEqual(self.m.lanzados, [])
        self.assertEqual(len(self.m.avisos_principal), 1)                  # mismo grupo: no vuelve a preguntar

        self.orden("aprobar-compilacion", grupo=lista["id"])
        self.paso(); self.paso()
        self.assertEqual(len(self.m.lanzados), 1)                          # una sola, la del commit más reciente
        self.assertEqual(self.estado_json()["lista_compilaciones"]["estado"], "sin-grupo")


if __name__ == "__main__":
    unittest.main()
