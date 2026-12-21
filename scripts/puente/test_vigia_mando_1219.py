"""SAL1219B (2026-12-19): el vigía del Mando reinicia lo justo, lo cuenta y nunca se pone a dar vueltas.

Sin red, sin launchctl y con un reloj de mentira: la primera versión de esta prueba anulaba `time.sleep` y dejaba el
reloj de verdad, y cada vez que corría se comía 7 GB de memoria de la Mac."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import agenda_directores  # noqa: E402
import autocuracion_mando  # noqa: E402
import vigia_mando as V  # noqa: E402

AHORA = 1_800_000_000.0
VIEJO = {"edad_s": 8 * 3600, "mb": 700, "conexiones": False}


class Doble:
    """Un Mando de mentira: `contesta` sigue el guion y repite lo último."""

    def __init__(self, *guion, servidor=VIEJO, launchctl=""):
        self.guion, self._servidor, self.launchctl = list(guion), servidor, launchctl
        self.reinicios, self.avisos = 0, []

    def contesta(self, tope=20):
        bien = self.guion.pop(0) if len(self.guion) > 1 else self.guion[0]
        return (True, "") if bien else (False, "sin respuesta: timeout")

    def servidor(self):
        return dict(self._servidor)

    def reiniciar(self):
        self.reinicios += 1
        return self.launchctl

    def intercambio(self):
        return "5.5 GB"

    def avisar(self, texto):
        self.avisos.append(texto)


class Reloj:
    def __init__(self):
        self.t, self.pausas = 0.0, 0

    def __call__(self):
        return self.t

    def dormir(self, s):
        self.t += s
        self.pausas += 1


class Pasadas(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.ruta = os.path.join(self.dir.name, "estado.json")

    def pasar(self, medios, ahora=AHORA, aplicar=True):
        reloj = Reloj()
        return V.revisar(aplicar, medios, ahora, self.ruta, espera=lambda m: V.esperar(m, reloj=reloj, dormir=reloj.dormir))

    def test_dos_fallos_seguidos_un_reinicio_y_un_aviso_con_el_motivo(self):
        m = Doble(False, False, False, True)
        self.assertEqual((self.pasar(m)["accion"], m.reinicios), ("nada", 0))
        self.assertEqual((self.pasar(m, AHORA + 180)["accion"], m.reinicios), ("reiniciar", 1))
        self.assertEqual(len(m.avisos), 1)
        for trozo in ("2 comprobaciones seguidas", "sin respuesta: timeout", "5.5 GB", "contesta otra vez"):
            self.assertIn(trozo, m.avisos[0])
        with open(self.ruta, encoding="utf-8") as f:
            self.assertEqual(json.load(f)["fallos"], 0)

    def test_un_fallo_suelto_no_cuenta_para_el_siguiente(self):
        m = Doble(False, True, False, False)
        for i in range(3):
            self.pasar(m, AHORA + 180 * i)
        self.assertEqual(m.reinicios, 0)

    def test_como_mucho_un_reinicio_cada_quince_minutos(self):
        m = Doble(False)
        for i in range(6):  # 0, 3, 6, 9, 12 y 15 min sin contestar nunca
            self.pasar(m, AHORA + 180 * i)
        self.assertEqual((m.reinicios, len(m.avisos)), (1, 1))
        self.assertIn("sigue sin contestar", m.avisos[0])
        self.pasar(m, AHORA + 180 + 15 * 60)
        self.assertEqual(m.reinicios, 2)

    def test_un_servidor_arrancando_no_cuenta_como_fallo(self):
        m = Doble(False, servidor={"edad_s": 60, "mb": None, "conexiones": None})
        for i in range(3):
            self.assertIn("arrancando", self.pasar(m, AHORA + 60 * i)["motivo"])
        with open(self.ruta, encoding="utf-8") as f:
            self.assertEqual((m.reinicios, json.load(f)["fallos"]), (0, 0))

    def test_por_memoria_solo_si_nadie_lo_usa_y_se_sabe(self):
        gordo = dict(VIEJO, mb=2700)
        for conexiones, mb, reinicios in ((False, 2700, 1), (True, 2700, 0), (None, 2700, 0), (False, None, 0), (False, 1700, 0)):
            os.path.exists(self.ruta) and os.remove(self.ruta)
            m = Doble(True, servidor=dict(gordo, conexiones=conexiones, mb=mb))
            self.pasar(m)
            self.assertEqual(m.reinicios, reinicios, (conexiones, mb))

    def test_sin_aplicar_no_hace_ni_apunta_nada(self):
        with open(self.ruta, "w", encoding="utf-8") as f:
            json.dump({"fallos": 1}, f)
        m = Doble(False)
        self.assertEqual(self.pasar(m, aplicar=False)["accion"], "reiniciar")
        with open(self.ruta, encoding="utf-8") as f:
            self.assertEqual((m.reinicios, m.avisos, json.load(f)), (0, [], {"fallos": 1}))

    def test_si_launchctl_falla_se_dice_y_no_se_insiste(self):
        with open(self.ruta, "w", encoding="utf-8") as f:
            json.dump({"fallos": 1}, f)
        m = Doble(False, launchctl="Could not find service")
        self.assertIn("launchctl no pudo", self.pasar(m)["motivo"])
        self.pasar(m, AHORA + 180)
        self.pasar(m, AHORA + 360)
        self.assertEqual(m.reinicios, 1)


class Piezas(unittest.TestCase):
    def test_la_espera_se_rinde_a_los_cuatro_minutos_de_su_reloj(self):
        reloj = Reloj()
        self.assertIsNone(V.esperar(Doble(False), reloj=reloj, dormir=reloj.dormir))
        self.assertEqual((reloj.t, reloj.pausas), (240.0, 48))

    def test_etime(self):
        self.assertEqual([V.segundos_de_etime(x) for x in ("00:21", " 08:19:49", "2-01:00:00", "", "x")], [21, 29989, 176400, None, None])

    def test_la_agenda_lo_lanza_de_verdad(self):
        self.assertEqual(agenda_directores.TIPOS_DIRECTOR["vigia_mando"]["ritmo_s"], 180)
        guion, args = autocuracion_mando.ACCIONES_DIRECTOR_EN_FONDO["vigia_mando"][0]
        self.assertTrue(os.path.isfile(os.path.join(os.path.dirname(os.path.abspath(V.__file__)), guion)))
        self.assertEqual(args, ["revisar", "--aplicar"])
        self.assertIn("vigia_mando", autocuracion_mando.PULSOS_DIRECTOR)


if __name__ == "__main__":
    unittest.main()
