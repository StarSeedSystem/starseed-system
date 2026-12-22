# -*- coding: utf-8 -*-
"""Pruebas de medios_publicos (CON1222C): extracción pura de contactos publicados. Sin red, sin reloj."""
import os, sys, unittest
D = os.path.dirname(os.path.abspath(__file__))
if D not in sys.path: sys.path.insert(0, D)
import contactos_medios as CM


class TestMediosPublicos(unittest.TestCase):
    def test_vacio(self):
        self.assertEqual(CM.medios_publicos([]), [])
        self.assertEqual(CM.medios_publicos([{"url": "https://e.com", "html": ""}]), [])
        self.assertEqual(CM.medios_publicos([{"url": "https://e.com", "html": None}]), [])

    def test_formulario_contacto(self):
        h = '<form action="/enviar" method="post"><textarea></textarea></form>'
        r = CM.medios_publicos([{"url": "https://p.org/c", "html": h}])
        self.assertEqual(len(r), 1)
        self.assertEqual(r[0]["medio"], "formulario")
        self.assertEqual(r[0]["valor"], "https://p.org/enviar")

    def test_correo_publicado(self):
        h = '<a href="mailto:hola@p.org">hola@p.org</a>'
        r = CM.medios_publicos([{"url": "https://p.org/s", "html": h}])
        self.assertEqual(r[0]["medio"], "email")
        self.assertEqual(r[0]["valor"], "hola@p.org")

    def test_foro_publico(self):
        h = '<a href="https://foro.p.org">foro</a>'
        r = CM.medios_publicos([{"url": "https://p.org/c", "html": h}])
        self.assertEqual(r[0]["medio"], "foro")
        self.assertEqual(r[0]["valor"], "https://foro.p.org")

    def test_github_discussions(self):
        h = '<a href="https://github.com/o/r/discussions">Disc</a>'
        r = CM.medios_publicos([{"url": "https://github.com/o/r", "html": h}])
        self.assertEqual(r[0]["medio"], "github_discussion")
        self.assertEqual(r[0]["repo"], "o/r")

    def test_chat_asistido_matrix(self):
        h = '<a href="https://matrix.to/#/#s:matrix.org">#s:matrix.org</a>'
        r = CM.medios_publicos([{"url": "https://p.org/c", "html": h}])
        self.assertEqual(r[0]["medio"], "asistido")
        self.assertEqual(r[0]["lugar"], "#s:matrix.org")

    def test_descarta_correo_de_commit(self):
        h = '<a href="mailto:a@github.com">a</a> <a href="https://github.com/o/r/commit/x">c</a>'
        self.assertEqual(CM.medios_publicos([{"url": "https://github.com/o/r/commit/x", "html": h}]), [])

    def test_descarta_issues_y_pr(self):
        h = '<a href="https://github.com/o/r/issues">i</a> <a href="https://github.com/o/r/pulls">p</a>'
        self.assertEqual(CM.medios_publicos([{"url": "https://github.com/o/r", "html": h}]), [])

    def test_descarta_telefono_y_direccion(self):
        h = 'Tel: +34 123 456 789\nDir: Calle Falsa 123'
        self.assertEqual(CM.medios_publicos([{"url": "https://p.org/c", "html": h}]), [])

    def test_ni_buscadores_ni_correos_de_clientes(self):
        """Una tienda con boletín y reseñas: solo vale el correo que publica ella (22-12, piloto)."""
        h = ('<form action="/search"><input name="q"></form><form action="/contact"><input name="email"></form>'
             '<p>Make one for me: cliente@example.net</p><a href="mailto:hola@tienda.example">Support</a>')
        r = CM.medios_publicos([{"url": "https://tienda.example/", "html": h}])
        self.assertEqual([(m["medio"], m["valor"]) for m in r], [("email", "hola@tienda.example")])

    def test_ordena_formulario_antes_que_email(self):
        h = '<a href="mailto:a@b.c">a</a><form action="/c"><textarea></textarea></form>'
        self.assertEqual([m["medio"] for m in CM.medios_publicos([{"url": "https://p.org", "html": h}])], ["formulario", "email"])

    def test_texto_plano_sin_html(self):
        r = CM.medios_publicos([{"url": "https://p.org/r", "html": "Contacto: a@p.org\nForo: https://foro.p.org"}])
        self.assertEqual(len(r), 2)
        self.assertIn("email", {m["medio"] for m in r})
        self.assertIn("foro", {m["medio"] for m in r})

    def test_multiples_paginas(self):
        r = CM.medios_publicos([{"url": "https://p.org/p1", "html": '<form action="/c"><textarea></textarea></form>'},
                                {"url": "https://p.org/p2", "html": '<a href="mailto:o@p.org">o</a>'}])
        self.assertEqual([m["fuente_url"] for m in r], ["https://p.org/p1", "https://p.org/p2"])


if __name__ == "__main__":
    unittest.main()
