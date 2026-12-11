# -*- coding: utf-8 -*-
"""(VGR-120919) La puerta de Python es una puerta PESADA: corre bajo el turno de tsc y vitest.

Medido el 09-12: cuatro tareas murieron en «TIMEOUT 600s» de una puerta (EFI1205B y
VGR-120712-4d000b en las pruebas de Python; BIB1201Bb-d2 en vitest). La causa no era su
cambio: `_puerta_python` lanzaba pytest SIN `SEM_PESADO` ni `cerrojo("pesado")`, así que N
agentes corrían a la vez las pruebas de Python (que importan el orquestador entero y
levantan procesos) mientras otro hacía tsc o vitest. La Mac de 8 GB se quedaba sin aire y
la puerta agotaba su plazo.

Aquí se fija el comportamiento: dos puertas de Python no se pisan.
"""

import os
import tempfile
import threading
import time
import unittest
from unittest import mock

from test_progreso_irreversible import enjambre


class LaPuertaDePythonEsPesada(unittest.TestCase):
    def test_dos_puertas_de_python_no_corren_a_la_vez(self):
        with tempfile.TemporaryDirectory() as wt:
            os.makedirs(os.path.join(wt, "scripts", "puente"))
            with open(os.path.join(wt, "scripts", "puente", "x.py"), "w", encoding="utf-8") as f:
                f.write("x = 1\n")

            # Mide cuántas pasadas de Python hay a la vez: el pico debe ser 1.
            activas, pico, candado = [], [], threading.Lock()

            def sh_medido(orden, cwd=None, timeout=120, env=None, log=None):
                with candado:
                    activas.append(1)
                    pico.append(len(activas))
                time.sleep(0.2)
                with candado:
                    activas.pop()
                return 0, "OK"

            orden = [["python3", "-m", "unittest", "scripts/puente/x.py"], enjambre.PLAZO_PUERTA_PY_S]
            resultados = []
            arranque = threading.Barrier(3)

            def correr(i):
                arranque.wait()
                resultados.append(enjambre._puerta_python(wt, tid="T%d" % i))

            with mock.patch.object(enjambre, "_tocados_por_la_tarea", return_value=["scripts/puente/x.py"]), \
                    mock.patch.object(enjambre, "_ordenes_puerta_python", return_value=[orden]), \
                    mock.patch.object(enjambre, "_esperar_pruebas_github", return_value=None), \
                    mock.patch.object(enjambre, "_hay_pytest", return_value=True), \
                    mock.patch.object(enjambre, "sh", side_effect=sh_medido), \
                    mock.patch.object(enjambre, "CERROJOS", os.path.join(wt, "cerrojos")), \
                    mock.patch.object(enjambre, "esperar_ronda_aparatos", return_value=0), \
                    mock.patch.object(enjambre, "esperar_disco_pesado", return_value=False):
                os.makedirs(os.path.join(wt, "cerrojos"), exist_ok=True)
                hilos = [threading.Thread(target=correr, args=(i,)) for i in range(3)]
                for h in hilos:
                    h.start()
                for h in hilos:
                    h.join(timeout=30)

        self.assertEqual(len(resultados), 3, "las tres puertas terminaron")
        self.assertTrue(all(rc == 0 for rc, _ in resultados), resultados)
        self.assertEqual(max(pico), 1, "dos puertas de Python corrieron a la vez: la Mac se queda sin aire")
