# -*- coding: utf-8 -*-
"""Pruebas sin red de investigacion_web.py (MAT1201C): citas literales ≤ 25 palabras, verificación
en la página, lectura de respuestas largas de Hermes en state.db y JSON estándar del paso."""

import json
import os
import sqlite3
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import investigacion_web as IW


class Citas(unittest.TestCase):
    def test_normaliza_comillas_espacios_y_mayusculas(self):
        self.assertEqual(IW.normalizar('  «Hola   MUNDO»  '), "hola mundo")
        self.assertEqual(IW.normalizar("“Otra” 'frase'"), "otra frase")

    def test_solo_citas_de_25_palabras_o_menos_sin_repetir(self):
        corta = "una cita corta con diez palabras justas para probar bien"
        larga = " ".join(["palabra"] * 26)
        texto = '«%s» «%s» «%s»' % (corta, larga, corta)
        self.assertEqual(IW.citas_literales(texto), [corta])

    def test_verifica_url_viva_y_cita_hallada(self):
        texto = ("- «El nuevo plan incluye 46 actuaciones y más de 3,5 millones de euros» — Ajuntament, 2026-11-20 "
                 "https://ejemplo.org/plan\n"
                 "- Dato inventado «esta frase no existe en ninguna parte del mundo real» https://ejemplo.org/otra")
        paginas = {
            "https://ejemplo.org/plan": (200, "<p>El nuevo plan incluye 46 actuaciones y más de 3,5 millones de euros.</p>"),
            "https://ejemplo.org/otra": (200, "<p>nada</p>"),
        }
        filas, resumen = IW.verificar_citas(texto, bajar=lambda u: paginas[u])
        self.assertEqual(filas[0][1], "verificada")
        self.assertEqual(filas[1][1], "url viva, cita por verificar")
        self.assertIn("1 de 2", resumen)

    def test_url_caida_queda_por_verificar(self):
        texto = "- «una cita suficientemente larga para verificar aquí» https://ejemplo.org/rota"

        def caida(_url):
            raise OSError("sin red")

        filas, resumen = IW.verificar_citas(texto, bajar=caida)
        self.assertIn("por verificar", filas[0][1])
        self.assertIn("0 de 1", resumen)

    def test_fuentes_estructuradas_con_medio_fecha_url_y_consulta(self):
        texto = ("- «Un dato literal que aparece en la fuente oficial» — Ayuntamiento, 2026-10-03 "
                 "https://ejemplo.org/dato")
        filas, fuentes, resumen = IW.analizar(
            texto, bajar=lambda _u: (200, "<p>Un dato literal que aparece en la fuente oficial.</p>"), ahora=1796000000)
        self.assertIn("1 de 1", resumen)
        self.assertEqual(fuentes[0]["url"], "https://ejemplo.org/dato")
        self.assertEqual(fuentes[0]["medio"], "Ayuntamiento")
        self.assertEqual(fuentes[0]["fecha_publicacion"], "2026-10-03")
        self.assertEqual(fuentes[0]["estado"], "verificada")
        self.assertTrue(fuentes[0]["fecha_consulta"])
        self.assertEqual(fuentes[0]["citas"][0]["texto"], "Un dato literal que aparece en la fuente oficial")
        self.assertTrue(fuentes[0]["citas"][0]["hallada"])

    def test_fuentes_de_texto_no_toca_la_red(self):
        texto = "- «Cita de prueba para la fuente estructurada» https://ejemplo.org/a"
        fuentes = IW.fuentes_de_texto(texto, filas=[("https://ejemplo.org/a", "verificada", 1, 1)], ahora=1796000000)
        self.assertEqual(fuentes[0]["estado"], "verificada")
        self.assertEqual(len(fuentes[0]["citas"]), 1)


class Respuestas(unittest.TestCase):
    def test_lee_la_ultima_respuesta_del_asistente_en_state_db(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = os.path.join(tmp, "state.db")
            con = sqlite3.connect(db)
            con.execute("CREATE TABLE messages (id INTEGER PRIMARY KEY, role TEXT, content TEXT)")
            con.execute("INSERT INTO messages (role, content) VALUES ('user', 'pregunta')")
            con.execute("INSERT INTO messages (role, content) VALUES ('assistant', 'respuesta larga')")
            con.commit()
            con.close()
            self.assertEqual(IW.leer_respuesta_hermes(db), "respuesta larga")

    def test_state_db_inexistente_devuelve_vacio(self):
        self.assertEqual(IW.leer_respuesta_hermes("/no/existe/state.db"), "")

    def test_propuestas_de_texto_acepta_json_y_markdown(self):
        self.assertEqual(IW.propuestas_de_texto('{"propuestas":[{"titulo":"a","cuerpo":"b"}]}')[0]["cuerpo"], "b")
        self.assertEqual(IW.propuestas_de_texto("sin json"), [])


class Proceso(unittest.TestCase):
    def _run(self, salida):
        import types
        return lambda *a, **k: types.SimpleNamespace(returncode=0, stdout=salida, stderr="")

    def _verificar(self, _texto):
        return ([("https://x.org/a", "verificada", 1, 1)],
                "1 de 1 fuentes verificadas (URL viva y cita literal hallada en la página)")

    def test_trabajo_escribe_el_json_estandar_del_paso(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = os.path.join(tmp, "t.json")
            tarea = {"tid": "PAZ1202-03-05-INV", "salida": "salidas/paz1202-03-05-inv.json", "agente": "investigador",
                     "prompt": "P", "estado": "en_curso"}
            IW._escribir(ruta, tarea)
            salida = json.dumps({"propuestas": [{"titulo": "Hallazgos", "cuerpo":
                                   "«una cita bastante larga para verificar aquí» https://x.org/a"}]})
            codigo = IW.trabajo(ruta, IW._leer(ruta, {}), repo=tmp, run=self._run(salida),
                                verificar=self._verificar, hermes_bin="/falso/hermes")
            self.assertEqual(codigo, 0)
            doc = IW._leer(os.path.join(tmp, "salidas/paz1202-03-05-inv.json"))
            self.assertEqual(doc["formato"], "starseed-imaginacion-agentes")
            self.assertEqual(doc["modelo"], "hermes/web")
            self.assertEqual(doc["motor"], "hermes")
            self.assertEqual(doc["propuestas"][-1]["titulo"], "Verificación de fuentes y citas (MetaGenesis)")
            self.assertEqual(doc["fuentes"][0]["estado"], "verificada")
            estado = IW._leer(ruta)
            self.assertEqual(estado["estado"], "informe")
            self.assertNotIn("prompt", estado)

    def test_sin_texto_lee_la_respuesta_larga_de_state_db(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = os.path.join(tmp, "state.db")
            con = sqlite3.connect(db)
            con.execute("CREATE TABLE messages (id INTEGER PRIMARY KEY, role TEXT, content TEXT)")
            con.execute("INSERT INTO messages (role, content) VALUES ('assistant', ?)",
                        (json.dumps({"propuestas": [{"titulo": "H", "cuerpo": "«cita de la base de datos» https://x.org/b"}]}),))
            con.commit()
            con.close()
            ruta = os.path.join(tmp, "t.json")
            IW._escribir(ruta, {"tid": "IDA1201-14-01-INV", "salida": "salida.json", "prompt": "P", "estado": "en_curso"})
            codigo = IW.trabajo(ruta, IW._leer(ruta, {}), repo=tmp, run=self._run(""), verificar=self._verificar,
                                hermes_bin="/falso/hermes", db_path=db)
            self.assertEqual(codigo, 0)
            self.assertTrue(os.path.exists(os.path.join(tmp, "salida.json")))
