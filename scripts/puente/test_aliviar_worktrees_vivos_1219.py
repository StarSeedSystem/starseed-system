"""(ALM1219A) «aliviar» no puede proponer mover el worktree de una tarea que se está escribiendo.

Medido el 19-12 a las 05:00: `respaldo_maggabox.py aliviar --seco` daba como «worktree terminado» SAL1219A y SAL1219C, que
estaban «en_curso» con opencode escribiendo dentro. `_tarea_esta_pendiente` buscaba `progreso["olas"][…]["tareas"]` y el estado
«en_marcha», pero progreso.json es plano ({id: {"estado": …}}) y el estado real es «en_curso»: todo worktree parecía terminado,
y «aliviar» sin --seco lo habría copiado a la Maggabox y BORRADO de la Mac con el agente trabajando.
Sin red ni disco real."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import respaldo_maggabox as R  # noqa: E402

PROGRESO = {
    "SAL1219A": {"estado": "en_curso"},
    "SAL1219D": {"estado": "reasignada"},
    "CAL1218C": {"estado": "integrada"},
    "MNU1217M": {"estado": "esperando_aprobacion"},
    "DCK1217C": {"estado": "pendiente_aprobacion"},
    "NUEVA": {"estado": "pendiente"},
    "HECHA": {"estado": "commit"},
    "PARTIDA": {"estado": "sustituida"},
}


class Vivos(unittest.TestCase):
    def test_progreso_plano(self):
        for vivo in ("SAL1219A", "SAL1219D", "CAL1218C", "MNU1217M", "DCK1217C", "NUEVA"):
            self.assertTrue(R._tarea_esta_pendiente(vivo, PROGRESO), vivo)
        for muerto in ("HECHA", "PARTIDA", "DESCONOCIDA"):
            self.assertFalse(R._tarea_esta_pendiente(muerto, PROGRESO), muerto)

    def test_formato_viejo_sigue_valiendo(self):
        viejo = {"olas": {"x": {"tareas": [{"id": "A", "estado": "en_marcha"}]}}}
        self.assertTrue(R._tarea_esta_pendiente("A", viejo))


if __name__ == "__main__":
    unittest.main()
