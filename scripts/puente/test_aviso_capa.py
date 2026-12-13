#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de los textos y del aviso al canal Principal (sin red ni canal real)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import aviso_capa as A  # noqa: E402
import capas_lote as C  # noqa: E402

ASUNTOS = ["OLA · T%d: cambio número %d" % (i, i) for i in range(10)] + ["salvavidas · T1: trabajo"]


class Textos(unittest.TestCase):
    def test_aplicada_dice_el_medio_y_corta(self):
        clas = C.capas_de_archivos(["src/app/x.tsx", "scripts/puente/y.py"])
        t = A.texto_aplicada(clas, ASUNTOS, "c" * 40)
        self.assertIn("Actualización aplicada", t)
        self.assertIn("la web (GitHub → Vercel) y la pantalla de MetaGenesis", t)
        self.assertIn("servicios de MetaGenesis", t)
        self.assertIn("10 cambios", t)
        self.assertIn("… y 4 más", t)
        self.assertIn("no hace falta reinstalar nada", t)
        self.assertNotIn("salvavidas", t)
        self.assertNotIn("OLA ·", t)
        self.assertLessEqual(len(t), 600)

    def test_aplicada_con_nativa_no_promete_reinstalar_nada(self):
        clas = C.capas_de_archivos(["src/app/x.tsx", "native/src-tauri/x.rs"])
        t = A.texto_aplicada(clas, ["A · X1: uno"], "d" * 40)
        self.assertIn("espera en la lista", t)
        self.assertNotIn("no hace falta reinstalar", t)
        self.assertIn("1 cambio:", t)

    def test_solo_nativa_sigue_diciendo_el_medio(self):
        t = A.texto_aplicada(C.capas_de_archivos(["native/src-tauri/x.rs"]), ["A · X1: uno"], "")
        self.assertIn("capa nativa", t)
        self.assertIn("web", t)

    def test_en_lista_pregunta_y_dice_el_medio(self):
        t = A.texto_en_lista(3, ASUNTOS[:3])
        self.assertIn("3 cambios", t)
        self.assertIn("compilación de prueba", t)
        self.assertIn("compilación de las apps", t)
        self.assertIn("¿Apruebas compilarla", t)
        self.assertLessEqual(len(t), 600)
        self.assertIn("1 cambio que solo llega ", A.texto_en_lista(1, []))
        self.assertIn("¿la compilamos ya", A.texto_en_lista(2, [], importante=True))

    def test_largos_se_cortan_a_600(self):
        largos = ["OLA · T%d: %s" % (i, "palabra " * 40) for i in range(30)]
        self.assertLessEqual(len(A.texto_aplicada(C.capas_de_archivos(["src/a.ts"]), largos, "e" * 40)), 600)
        self.assertLessEqual(len(A.texto_en_lista(30, largos, True)), 600)


class Avisar(unittest.TestCase):
    def test_inyectado(self):
        vistos = []
        self.assertTrue(A.avisar("hola", publicar=lambda t: vistos.append(t) or {"ok": True}))
        self.assertEqual(vistos, ["hola"])
        self.assertFalse(A.avisar("x", publicar=lambda t: {"ok": False}))

    def test_nunca_lanza(self):
        def malo(_t):
            raise RuntimeError("canal caído")
        self.assertFalse(A.avisar("x", publicar=malo))


if __name__ == "__main__":
    unittest.main()
