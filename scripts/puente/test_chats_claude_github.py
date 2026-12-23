"""Pruebas de `chats_claude_github.py` (POT1223D). Sin red: GitHub se sustituye por una función."""
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import alta_capacidad_nube_logica as L  # noqa: E402
import chats_claude_github as C  # noqa: E402

AHORA = 1_798_000_000.0


def hace(minutos):
    return datetime.fromtimestamp(AHORA - minutos * 60, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def rama(nombre, minutos, titulo=None, asunto="un cambio"):
    return {"rama": nombre, "fecha": hace(minutos), "asunto": asunto, "titulo": titulo}


def github(cuantas, llamadas, minutos=5):
    """Un GitHub con `cuantas` ramas, paginado desde las dos puntas como la consulta real."""
    nombres = ["r%04d" % i for i in range(cuantas)]

    def lado(orden, cursor):
        desde = int(cursor or 0)
        return {"totalCount": cuantas, "pageInfo": {"endCursor": str(desde + 100)}, "nodes": [
            {"name": n, "target": {"committedDate": hace(minutos), "messageHeadline": "x"},
             "associatedPullRequests": {"nodes": [{"title": "Propuesta " + n}]}} for n in orden[desde:desde + 100]]}

    def gh(cursores):
        llamadas.append(dict(cursores))
        return {"data": {"repository": {"inicio": lado(nombres, cursores.get("a")),
                                        "final": lado(nombres[::-1], cursores.get("z"))}}}
    return gh


def caido(_cursores):
    raise RuntimeError("GitHub no dio los datos")


class Decidir(unittest.TestCase):
    def test_activo_hasta_30_minutos_y_visible_hasta_24_horas(self):
        chats = C.decidir([rama("claude/vieja", 25 * 60), rama("claude/quieta", 31), rama("claude/viva", 30, "Mi  título\n")], AHORA)
        self.assertEqual([(c["rama"], c["activo"]) for c in chats], [("claude/viva", True), ("claude/quieta", False)])
        self.assertEqual(chats[0]["titulo"], "Mi título")
        self.assertIsNone(chats[1]["titulo"])
        self.assertEqual(chats[0]["ultimaActividadMs"], int((AHORA - 1800) * 1000))

    def test_una_fecha_muy_futura_no_cuenta(self):
        self.assertEqual([c["rama"] for c in C.decidir([rama("claude/a", -600), rama("claude/b", -2)], AHORA)], ["claude/b"])

    def test_no_cuenta_las_sesiones_del_carril_de_alta_capacidad(self):
        with open(os.path.join(os.path.dirname(C.__file__), "plantillas", "alta-capacidad-nube.md"), encoding="utf-8") as f:
            self.assertIn(C.ASUNTO_CARRIL, f.read())
        propias = [rama(L.rama_parada("ABC1", AHORA), 1),
                   rama("claude/sesion-x1", 1, asunto="Ola 1 · %s · ABC1: algo" % C.ASUNTO_CARRIL)]
        self.assertEqual(C.decidir(propias, AHORA), [])


class Pasada(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.ruta = os.path.join(d.name, "direccion", "chats.json")

    def archivo(self):
        with open(self.ruta, encoding="utf-8") as f:
            return json.load(f)

    def test_una_llamada_si_caben_y_dos_como_mucho(self):
        for cuantas, llamadas_esperadas, leidas, parcial in ((150, 1, 150, False), (222, 2, 222, False), (900, 2, 400, True)):
            llamadas = []
            d = C.pasada(github(cuantas, llamadas), self.ruta, AHORA)
            self.assertEqual((len(llamadas), d["activos"], d["parcial"]), (llamadas_esperadas, leidas, parcial))
        self.assertEqual(self.archivo(), d)
        self.assertEqual(os.listdir(os.path.dirname(self.ruta)), ["chats.json"])

    def test_sin_github_conserva_lo_anterior_con_su_edad(self):
        antes = C.pasada(github(3, []), self.ruta, AHORA)
        C.pasada(caido, self.ruta, AHORA + 600)
        d = C.pasada(caido, self.ruta, AHORA + 1500)
        self.assertEqual((d["chats"], d["activos"], d["leidoMs"]), (antes["chats"], 3, antes["leidoMs"]))
        self.assertEqual((d["edadMin"], d["error"]), (25, "GitHub no dio los datos"))
        self.assertIsNone(C.pasada(github(3, []), self.ruta, AHORA)["error"])

    def test_sin_ninguna_lectura_no_dice_cero(self):
        for respuesta in (caido, lambda _c: {"data": {"repository": None}, "errors": []}, lambda _c: []):
            d = C.pasada(respuesta, self.ruta, AHORA)
            self.assertEqual((d["activos"], d["chats"], d["leidoMs"], d["edadMin"]), (None, None, None, None))
            self.assertTrue(d["error"])

    def test_cero_solo_si_github_contesto(self):
        d = C.pasada(github(0, []), self.ruta, AHORA)
        self.assertEqual((d["activos"], d["chats"], d["error"]), (0, [], None))


if __name__ == "__main__":
    unittest.main()
