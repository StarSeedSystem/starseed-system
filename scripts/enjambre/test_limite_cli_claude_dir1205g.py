# -*- coding: utf-8 -*-
"""(2026-12-05, DIR1205G) Cuando el CLI de Claude dice «You've hit your 5-hour limit», eso ES la lectura.

A las 14:04 nadie lo apuntó: cada tarea volvía a probar con Claude, salía «sin cambios» y el revisor la
partía en trozos que empezaban de cero. Herméticas: el archivo de lecturas es uno temporal; nunca el
`~/.starseed/limites-claude.json` de la Mac, ni el CLI, ni la red, ni ninguna cuenta.
"""
import importlib.util
import json
import os
import shutil
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
_ESPEC = importlib.util.spec_from_file_location(
    "escritor_claude_plan_dir1205g", os.path.join(AQUI, "escritor_claude_plan.py"))
E = importlib.util.module_from_spec(_ESPEC)
_ESPEC.loader.exec_module(E)

UTC = timezone.utc
AHORA = datetime(2026, 12, 5, 20, 4, tzinfo=UTC)          # 14:04 CST del 05-12
AVISO = "You've hit your 5-hour limit · resets 4:30pm (America/Mexico_City)"


class LimiteEnSalida(unittest.TestCase):
    def test_el_aviso_real_del_05_12(self):
        lim = E.limite_en_salida(AVISO, AHORA)
        self.assertEqual(lim["campo"], "sesion")
        self.assertEqual(lim["reinicio"].astimezone(UTC), datetime(2026, 12, 5, 22, 30, tzinfo=UTC))

    def test_la_hora_ya_pasada_es_la_de_manana(self):
        lim = E.limite_en_salida("You've hit your 5-hour limit · resets 9am (America/Mexico_City)", AHORA)
        self.assertEqual(lim["reinicio"].astimezone(UTC), datetime(2026, 12, 6, 15, 0, tzinfo=UTC))

    def test_el_de_la_semana_y_el_que_no_dice_hora(self):
        self.assertEqual(E.limite_en_salida("You've hit your weekly limit · resets 4am", AHORA)["campo"], "semana")
        sin_hora = E.limite_en_salida("You've hit your usage limit", AHORA)
        self.assertEqual((sin_hora["campo"], sin_hora["reinicio"]), ("sesion", None))

    def test_una_zona_que_no_existe_no_rompe(self):
        lim = E.limite_en_salida("You've hit your 5-hour limit · resets 4:30pm (Marte/Olympus)", AHORA)
        self.assertEqual((lim["campo"], lim["reinicio"]), ("sesion", None))

    def test_lo_que_no_es_el_aviso(self):
        for salida in ("", None, "Hecho: cambié 3 archivos y las pruebas pasan.", "TIMEOUT",
                       "rate limit del proveedor"):
            self.assertIsNone(E.limite_en_salida(salida, AHORA), salida)

    def test_una_respuesta_larga_que_cita_la_frase_no_apaga_a_claude(self):
        larga = "Añadí la detección de la frase «%s» en el escritor.\n" % AVISO + "Detalle del cambio. " * 40
        self.assertIsNone(E.limite_en_salida(larga, AHORA))


class AnotarLimite(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="limite-cli-")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.ruta = os.path.join(self.tmp, "limites-claude.json")
        lec = {"t": (AHORA - timedelta(minutes=46)).isoformat(), "sesion_pct": 42.0,
               "sesion_reinicio": "2026-12-05T16:29:00-06:00", "semana_pct": 13.0,
               "semana_reinicio": "2026-12-12T03:59:00-06:00", "fuente": "lector"}
        with open(self.ruta, "w", encoding="utf-8") as f:
            json.dump({"lecturas": [lec], "umbral_pct": 90}, f)

    def test_antes_claude_podia_y_despues_no_hasta_el_reinicio(self):
        self.assertTrue(E.veredicto_cupo(E.leer_lecturas(self.ruta), AHORA)[0])   # la lectura vieja: 42 %
        self.assertTrue(E.anotar_limite_alcanzado(E.limite_en_salida(AVISO, AHORA), AHORA, self.ruta))
        datos = E.leer_lecturas(self.ruta)
        puede, motivo = E.veredicto_cupo(datos, AHORA + timedelta(minutes=1))
        self.assertFalse(puede)
        self.assertIn("sesión", motivo)
        # Pasadas las 16:30 la ventana se renovó: vuelve solo.
        self.assertTrue(E.veredicto_cupo(datos, datetime(2026, 12, 5, 22, 31, tzinfo=UTC))[0])

    def test_conserva_la_semana_y_el_resto_del_archivo(self):
        E.anotar_limite_alcanzado(E.limite_en_salida(AVISO, AHORA), AHORA, self.ruta)
        datos = E.leer_lecturas(self.ruta)
        self.assertEqual(datos["umbral_pct"], 90)
        self.assertEqual(len(datos["lecturas"]), 2)
        ultima = datos["lecturas"][-1]
        self.assertEqual((ultima["sesion_pct"], ultima["semana_pct"], ultima["fuente"]), (100.0, 13.0, "cli"))
        self.assertEqual(E.pct_declarado(datos, "semana", AHORA), 13.0)

    def test_sin_hora_la_sesion_vuelve_con_el_reinicio_que_ya_se_sabia(self):
        E.anotar_limite_alcanzado({"campo": "sesion", "reinicio": None}, AHORA, self.ruta)
        ultima = E.leer_lecturas(self.ruta)["lecturas"][-1]
        self.assertEqual(ultima["sesion_reinicio"], "2026-12-05T16:29:00-06:00")

    def test_el_limite_de_la_semana_usa_el_dia_de_la_lectura_no_manana(self):
        lim = E.limite_en_salida("You've hit your weekly limit · resets 4am (America/Mexico_City)", AHORA)
        E.anotar_limite_alcanzado(lim, AHORA, self.ruta)
        datos = E.leer_lecturas(self.ruta)
        self.assertEqual(datos["lecturas"][-1]["semana_reinicio"], "2026-12-12T03:59:00-06:00")
        self.assertFalse(E.veredicto_cupo(datos, AHORA + timedelta(days=3))[0])

    def test_sin_archivo_previo_tambien_apunta(self):
        nueva = os.path.join(self.tmp, "otra", "limites.json")
        self.assertTrue(E.anotar_limite_alcanzado(E.limite_en_salida(AVISO, AHORA), AHORA, nueva))
        self.assertFalse(E.veredicto_cupo(E.leer_lecturas(nueva), AHORA)[0])


class EscribirDevuelve126(unittest.TestCase):
    def test_el_aviso_del_cli_es_no_puede_y_no_un_sin_cambios(self):
        tmp = tempfile.mkdtemp(prefix="limite-cli-")
        self.addCleanup(shutil.rmtree, tmp, True)
        ruta = os.path.join(tmp, "limites.json")
        falso = mock.Mock()
        falso.communicate.return_value = (AVISO + "\n", None)
        falso.returncode = 0
        with mock.patch.dict(os.environ, {"STARSEED_LIMITES_CLAUDE": ruta}), \
                mock.patch.object(E, "claude_disponible_ahora", return_value=True), \
                mock.patch.object(E, "orden_claude_escribir", return_value=["claude", "-p"]), \
                mock.patch.object(E, "entorno_claude", return_value={}), \
                mock.patch.object(E.subprocess, "Popen", return_value=falso):
            rc, salida = E.escribir_con_claude("haz algo", "claude/sonnet", tmp, os.path.join(tmp, "t.log"))
        self.assertEqual(rc, E.CODIGO_NO_PUEDE)
        self.assertIn("Claude no escribe aquí", salida)
        self.assertEqual(E.leer_lecturas(ruta)["lecturas"][-1]["sesion_pct"], 100.0)


if __name__ == "__main__":
    unittest.main()
