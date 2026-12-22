# -*- coding: utf-8 -*-
"""AUD1217B-U2: la agenda pasa el parte de uso y avisa una vez de los medios con cupo y sin uso.

Sin red: HOME y la raíz del repo son carpetas temporales y el aviso es un doble."""
import json
import os
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import agenda_directores as AD  # noqa: E402
import autocuracion_mando as AC  # noqa: E402
import uso_medios  # noqa: E402,F401 — se carga aquí para que nada guarde rutas del HOME de mentira

AHORA = time.mktime((2026, 12, 22, 12, 0, 0, 0, 0, -1))
H = 3600


class Agenda(unittest.TestCase):
    def toca(self, **ultimos):
        with tempfile.TemporaryDirectory() as d:
            agenda = AD.DirectorSchedule(os.path.join(d, "no-existe.json"))
        return agenda.schedule("uso_medios", {"ahora": AHORA, "ultimo_disparo": ultimos}).get("disparar")

    def test_primera_vez_y_despues_cada_seis_horas(self):
        self.assertTrue(self.toca())
        self.assertFalse(self.toca(uso_medios=AHORA - 5 * H))
        self.assertTrue(self.toca(uso_medios=AHORA - 6 * H))
        # «periodico» con un ritmo de 6 h mira el último disparo de «lista», no el suyo.
        self.assertFalse(self.toca(uso_medios=AHORA - 2 * H, lista=AHORA - 7 * H))


class Pasada(unittest.TestCase):
    def setUp(self):
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        self.dir, self.avisos = carpeta.name, []
        for parche in (mock.patch.dict(os.environ, {"HOME": self.dir}), mock.patch.object(AC, "RAIZ", self.dir),
                       mock.patch.object(AC.subprocess, "Popen", side_effect=AssertionError("no debe lanzar nada"))):
            parche.start()
            self.addCleanup(parche.stop)

    def poner(self, ruta, datos):
        ruta = os.path.join(self.dir, ruta)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(datos if isinstance(datos, str) else json.dumps(datos))

    def colab(self, horas, ok=True, motivo=""):
        self.poner("starseed_memory_root/salud/colab-trabajos.jsonl", json.dumps({"t": AHORA - horas * H}) + "\n")
        self.poner("starseed_memory_root/salud/colab-verificacion.json", {"ok": ok, "motivo": motivo})

    def cloudroom(self, linea, horas=1, **mas):
        for nombre in ("hilos", "suenos"):
            self.poner(".starseed/cloudroom-%s.json" % nombre, [])
        self.poner(".starseed/cloudroom-uso.json", {})
        visto = time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(AHORA - horas * H))
        self.poner(".starseed/buscar-capacidad.json", dict({"visto": visto, "lineas": ["Mac: 2 de 3", linea]}, **mas))

    def pasar(self):
        r = AC.accion_director("uso_medios", {"ahora": AHORA}, avisar_fn=self.avisos.append)
        self.assertTrue(r["ok"], r)
        with open(os.path.join(self.dir, ".starseed", "uso-medios.json"), encoding="utf-8") as f:
            return json.load(f)

    def test_avisa_una_vez_y_otra_al_cambiar(self):
        self.colab(72)
        self.assertEqual(self.pasar()["sin_uso"], ["colab"])
        self.pasar()
        os.remove(os.path.join(self.dir, "starseed_memory_root/salud/colab-trabajos.jsonl"))
        self.assertEqual(self.pasar()["sin_uso"], ["colab"])  # un registro que falta un rato no es un cambio
        self.assertEqual(len(self.avisos), 1)
        self.assertIn("colab", self.avisos[0])
        self.assertNotIn("\n", self.avisos[0])
        self.colab(1)
        self.assertEqual(self.pasar()["sin_uso"], [])
        self.assertEqual(len(self.avisos), 2)
        self.assertIn("colab (en uso)", self.avisos[1])

    def test_sin_dato_o_con_freno_no_avisa_y_dice_el_motivo(self):
        self.colab(72, ok=False, motivo="Colab sin sesión")
        medios = self.pasar()["medios"]
        self.assertEqual(self.avisos, [])
        self.assertEqual(medios["colab"]["motivo"], "Colab sin sesión")
        self.assertTrue(medios["a1"]["motivo"].startswith("sin dato"))
        self.assertTrue(all(m["motivo"] for m in medios.values()))

    def test_por_que_cloudroom_lanzo_cero_y_si_es_usable(self):
        for linea, mas, usable, motivo in (
                ("Cloudroom: en reposo, app cerrada (no hay tareas que darle)", {}, True, "no hay tareas que darle"),
                ("Cloudroom: sin cupo: 100 de 100 hilos usados", {}, False, "100 de 100"),
                ("Cloudroom: sin cupo hoy", {"horas": 30}, True, "sin parte reciente"),
                ("Buscando capacidad…", {"en_curso": True}, False, "búsqueda de capacidad en curso")):
            with self.subTest(linea):
                self.avisos.clear()
                self.poner(".starseed/uso-medios.json", {})
                self.cloudroom(linea, **mas)
                d = self.pasar()
                self.assertEqual((d["sin_uso"], len(self.avisos)), (["cloudroom:nube"] * usable, int(usable)))
                self.assertIn(motivo, d["medios"]["cloudroom:nube"]["motivo"])
                self.assertTrue(all(motivo in a for a in self.avisos))

    def test_si_no_se_puede_guardar_no_avisa_ni_se_cae(self):
        self.colab(72)
        with mock.patch.object(AD, "_escribir_json", side_effect=OSError("disco lleno")):
            r = AC.accion_director("uso_medios", {"ahora": AHORA}, avisar_fn=self.avisos.append)
        self.assertEqual((r["ok"], self.avisos), (False, []))
        self.assertIn("disco lleno", r["hecho"])

    def test_con_medios_inyectados_no_mide_ni_escribe(self):
        self.colab(72)
        AC.accion_director("uso_medios", {"ahora": AHORA}, real=False, avisar_fn=self.avisos.append)
        self.assertEqual((self.avisos, os.path.exists(os.path.join(self.dir, ".starseed"))), ([], False))


if __name__ == "__main__":
    unittest.main()
