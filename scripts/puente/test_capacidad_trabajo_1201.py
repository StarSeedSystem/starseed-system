# -*- coding: utf-8 -*-
"""DIR1201L · paso «trabajo» de Buscar más capacidad: si faltan tareas listas, crear.

Pruebas PURAS (sin red, GitHub, Telegram, Supabase, room-cli, agy ni credenciales): las
dependencias de disco/planificador se inyectan con dobles.
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import buscar_capacidad as B  # noqa: E402


class Huecos(unittest.TestCase):
    def test_suma_los_cuatro_medios(self):
        medios = {"mac": {"libres": 2}, "nube": {"libres": 3},
                  "cloudroom": {"libres": 1}, "maggabox": {"libres": 4}}
        self.assertEqual(B.huecos_de_medios(medios), 10)

    def test_ignora_negativos_y_vacios(self):
        self.assertEqual(B.huecos_de_medios({"mac": {"libres": -2}, "nube": None}), 0)
        self.assertEqual(B.huecos_de_medios({}), 0)


class Cadenas(unittest.TestCase):
    def test_dependencia_sin_cambios_reabre(self):
        tareas = {"A": {"id": "A", "depende": ["D"]}}
        c = B.cadenas_atascadas(tareas, {"D": {"estado": "sin_cambios"}})
        self.assertEqual(c, [{"tid": "A", "muertas": ["D"], "accion": "reabrir"}])

    def test_dependencia_rechazada_reabre(self):
        tareas = {"A": {"id": "A", "depende": ["D"]}}
        c = B.cadenas_atascadas(tareas, {"D": {"estado": "rechazada"}})
        self.assertEqual(c[0]["accion"], "reabrir")

    def test_sustituida_sin_sucesora_reescribe(self):
        tareas = {"A": {"id": "A", "depende": ["D"]}}
        c = B.cadenas_atascadas(tareas, {"D": {"estado": "sustituida"}})
        self.assertEqual(c, [{"tid": "A", "muertas": ["D"], "accion": "reescribir"}])

    def test_sustituida_con_sucesora_viva_no_esta_atascada(self):
        tareas = {"A": {"id": "A", "depende": ["D"]}, "Db": {"id": "Db", "depende": []}}
        c = B.cadenas_atascadas(tareas, {"D": {"estado": "sustituida"}})
        self.assertEqual(c, [])

    def test_dependencia_viva_no_esta_atascada(self):
        tareas = {"A": {"id": "A", "depende": ["D"]}}
        c = B.cadenas_atascadas(tareas, {"D": {"estado": "pendiente"}})
        self.assertEqual(c, [])

    def test_mezcla_de_muerta_y_viva_no_esta_atascada(self):
        tareas = {"A": {"id": "A", "depende": ["D", "E"]}}
        c = B.cadenas_atascadas(tareas, {"D": {"estado": "sin_cambios"}, "E": {"estado": "pendiente"}})
        self.assertEqual(c, [])


class Listas(unittest.TestCase):
    def test_cuenta_solo_las_cogibles(self):
        colas = [("cola-x.json", [
            {"id": "A"},
            {"id": "B", "depende": ["A"]},
            {"id": "C", "depende": ["D"]},
            {"id": "E"},
        ])]
        progreso = {"D": {"estado": "pendiente"}, "E": {"estado": "commit"}}
        self.assertEqual(B.contar_listas(colas, progreso), 1)

    def test_dependencia_cumplida_cuenta(self):
        colas = [("cola-x.json", [{"id": "B", "depende": ["A"]}])]
        self.assertEqual(B.contar_listas(colas, {"A": {"estado": "commit"}}), 1)


class Encargos(unittest.TestCase):
    def test_descarta_dependientes_y_archivos_repetidos(self):
        candidatos = [
            {"id": "N1", "titulo": "uno", "archivos": ["src/lib/a.ts"]},
            {"id": "N2", "titulo": "dos", "archivos": ["src/lib/a.ts"]},
            {"id": "N3", "titulo": "tres", "archivos": ["src/lib/b.ts"], "depende": ["N1"]},
            {"id": "N4", "titulo": "cuatro", "archivos": ["src/lib/c.ts"]},
        ]
        nuevos = B.encargos_nuevos(candidatos, [], 8)
        self.assertEqual([t["id"] for t in nuevos], ["N1", "N4"])
        self.assertEqual(nuevos[0]["depende"], [])

    def test_no_duplica_ids_ni_titulos_existentes(self):
        existentes = [{"id": "N1", "titulo": "Uno"}, {"id": "X", "titulo": "otro"}]
        candidatos = [
            {"id": "N1", "titulo": "nuevo", "archivos": ["a.ts"]},
            {"id": "N2", "titulo": "  UNO ", "archivos": ["b.ts"]},
            {"id": "N3", "titulo": "tercero", "archivos": ["c.ts"]},
        ]
        self.assertEqual([t["id"] for t in B.encargos_nuevos(candidatos, existentes, 8)], ["N3"])

    def test_tope_de_ocho_por_pasada(self):
        candidatos = [{"id": "N%d" % i, "titulo": "t%d" % i, "archivos": ["f%d.ts" % i]}
                      for i in range(20)]
        self.assertEqual(len(B.encargos_nuevos(candidatos, [], 20, 8)), 8)


class Plan(unittest.TestCase):
    def test_sin_deficit_no_actua(self):
        p = B.plan_trabajo(listas=5, huecos=3)
        self.assertFalse(p["actuar"])
        self.assertEqual(p["crear"], 0)

    def test_con_deficit_crea_lo_que_falta(self):
        p = B.plan_trabajo(listas=2, huecos=7)
        self.assertTrue(p["actuar"])
        self.assertEqual(p["falta"], 5)
        self.assertEqual(p["crear"], 5)

    def test_reabrir_cadenas_cubre_parte_del_hueco(self):
        cadenas = [{"tid": "A", "muertas": ["D"], "accion": "reabrir"}]
        p = B.plan_trabajo(listas=0, huecos=4, cadenas=cadenas)
        self.assertEqual(p["reabrir"], ["A"])
        self.assertEqual(p["crear"], 3)

    def test_tope_de_encargos(self):
        self.assertEqual(B.plan_trabajo(listas=0, huecos=50)["crear"], 8)


class Texto(unittest.TestCase):
    def test_frase_exacta(self):
        self.assertEqual(
            B.texto_trabajo(3, 5, 2),
            "creé 3 encargos porque había 5 huecos y 2 listas",
        )

    def test_sin_aplicar_dice_lo_que_haria(self):
        self.assertTrue(B.texto_trabajo(0, 5, 2, aplicado=False).startswith("crearía"))

    def test_incluye_reabiertas(self):
        t = B.texto_trabajo(1, 3, 1, ["A", "B"])
        self.assertIn("reabrí 2 cadenas atascada(s) (A, B)", t)


class PromptYParseo(unittest.TestCase):
    def test_prompt_pide_n_y_ensenia_fuentes(self):
        p = B.prompt_planificador([{"nombre": "plan-x.md", "texto": "contenido"}], 4,
                                  [{"id": "VIEJA", "archivos": ["src/lib/viejo.ts"]}])
        self.assertIn("4 encargos", p)
        self.assertIn("plan-x.md", p)
        self.assertIn("VIEJA", p)
        self.assertIn("src/lib/viejo.ts", p)

    def test_parsea_json_con_prosa_y_cercas(self):
        texto = 'claro:\n```json\n[{"id": "N1", "titulo": "uno"}]\n```\nfin'
        self.assertEqual(B.parsear_encargos(texto), [{"id": "N1", "titulo": "uno"}])

    def test_texto_sin_lista_devuelve_vacio(self):
        self.assertEqual(B.parsear_encargos("no hay json"), [])


class TrabajoAplicado(unittest.TestCase):
    def _colas(self):
        return [("cola-x.json", [
            {"id": "A", "depende": ["D"]},
            {"id": "VIEJA", "titulo": "vieja", "archivos": ["src/lib/vieja.ts"]},
        ])]

    def test_reabre_cadena_y_escribe_encargos_sin_red(self):
        corregidas, escritas = [], []

        def corregir(tid, campos):
            corregidas.append((tid, campos))

        def escribir(ruta, nuevos):
            escritas.append((ruta, nuevos))

        def planificador(prompt, n):
            return [
                {"id": "N1", "titulo": "uno", "archivos": ["src/lib/n1.ts"]},
                {"id": "N2", "titulo": "dos", "archivos": ["src/lib/n2.ts"]},
            ]

        r = B.trabajo(
            aplicar=True, listas=0, huecos=3, colas=self._colas(),
            progreso={"D": {"estado": "sin_cambios"}}, candidatos=None,
            escribir=escribir, corregir=corregir, planificador=planificador,
        )

        self.assertEqual([c[0] for c in corregidas], ["A"])
        self.assertEqual(corregidas[0][1]["estado"], "pendiente")
        self.assertEqual(corregidas[0][1]["quitar_dependencias"], ["D"])
        self.assertEqual([t["id"] for t in escritas[0][1]], ["N1", "N2"])
        self.assertEqual(r["linea"], "creé 2 encargos porque había 3 huecos y 0 listas; "
                                     "reabrí 1 cadena atascada(s) (A)")

    def test_sin_aplicar_no_toca_disco_ni_planificador(self):
        tocado = []
        r = B.trabajo(
            aplicar=False, listas=1, huecos=4, colas=self._colas(), progreso={},
            candidatos=None,
            escribir=lambda *a: tocado.append("escribir"),
            corregir=lambda *a: tocado.append("corregir"),
            planificador=lambda *a: tocado.append("planificar") or [],
        )
        self.assertEqual(tocado, [])
        self.assertTrue(r["linea"].startswith("crearía"))
        self.assertEqual(r["plan"]["crear"], 3)

    def test_sin_deficit_no_hace_nada(self):
        r = B.trabajo(aplicar=True, listas=5, huecos=2, colas=self._colas(), progreso={})
        self.assertFalse(r["actuar"])
        self.assertEqual(r["creados"], [])
        self.assertEqual(r["linea"], "")


if __name__ == "__main__":
    unittest.main()
