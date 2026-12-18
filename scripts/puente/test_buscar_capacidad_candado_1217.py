"""(CAP1217A) «Buscar más capacidad» no hacía nada: candado huérfano desde el 21-11 y búsquedas muertas «en curso».

Medido el 17-12: `~/.starseed/buscar-capacidad.lock` era del 21-11 (pid 99351, muerto). El candado no se soltaba al
terminar bien (solo en el `except`), así que nadie volvió a tomarlo. Cuando una búsqueda moría a medias (la Mac en
swap), el estado quedaba `en_curso` y durante 15 min cada pulsación del botón contestaba «Otra búsqueda en curso…»
sin hacer nada. Nada toca la casa real: rutas temporales.
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import buscar_capacidad as B  # noqa: E402


def pid_muerto():
    p = subprocess.Popen([sys.executable, "-c", "pass"])
    p.wait()
    return p.pid


class Candado(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        p = mock.patch.object(B, "CANDADO", os.path.join(self.d, "buscar.lock"))
        p.start()
        self.addCleanup(p.stop)

    def test_candado_de_un_proceso_muerto_se_retoma(self):
        with open(B.CANDADO, "w") as f:
            f.write(str(pid_muerto()))
        self.assertTrue(B._tomar_candado())
        with open(B.CANDADO) as f:
            self.assertEqual(f.read().strip(), str(os.getpid()))

    def test_candado_de_un_proceso_vivo_no_se_pisa(self):
        vivo = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
        self.addCleanup(vivo.kill)
        with open(B.CANDADO, "w") as f:
            f.write(str(vivo.pid))
        self.assertFalse(B._tomar_candado())

    def test_candado_ilegible_se_retoma(self):
        with open(B.CANDADO, "w") as f:
            f.write("basura")
        self.assertTrue(B._tomar_candado())

    def test_liberar_solo_el_propio(self):
        with open(B.CANDADO, "w") as f:
            f.write("12345678")
        B._liberar_candado()
        self.assertTrue(os.path.exists(B.CANDADO))  # no es mío: no lo quito
        with open(B.CANDADO, "w") as f:
            f.write(str(os.getpid()))
        B._liberar_candado()
        self.assertFalse(os.path.exists(B.CANDADO))


class BusquedaViva(unittest.TestCase):
    def test_en_curso_de_un_proceso_muerto_no_bloquea(self):
        estado = {"en_curso": True, "visto": time.strftime("%Y-%m-%d %H:%M:%S"), "pid": pid_muerto()}
        self.assertFalse(B.busqueda_viva(estado, time.time()))

    def test_en_curso_de_un_proceso_vivo_y_reciente_bloquea(self):
        estado = {"en_curso": True, "visto": time.strftime("%Y-%m-%d %H:%M:%S"), "pid": os.getpid()}
        self.assertTrue(B.busqueda_viva(estado, time.time()))

    def test_en_curso_viejo_no_bloquea(self):
        viejo = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(time.time() - 3600))
        self.assertFalse(B.busqueda_viva({"en_curso": True, "visto": viejo, "pid": os.getpid()}, time.time()))

    def test_estado_parcial_guarda_el_pid(self):
        ruta = os.path.join(tempfile.mkdtemp(), "estado.json")
        with mock.patch.object(B, "ESTADO", ruta):
            B._guardar_estado_parcial({}, ["Buscando capacidad…"], 0, [], None, en_curso=True)
            with open(ruta, encoding="utf-8") as f:
                self.assertEqual(json.load(f)["pid"], os.getpid())


if __name__ == "__main__":
    unittest.main()
