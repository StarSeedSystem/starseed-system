#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de capas_lote (puras)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import capas_lote as C  # noqa: E402


class RutasACapas(unittest.TestCase):
    def test_tabla(self):
        casos = [
            ("native/src-tauri/x.rs", "nativa"),
            (".github/workflows/native-build.yml", "nativa"),
            ("src/app/x.tsx", "interfaz"),
            ("public/logo.svg", "interfaz"),
            ("package.json", "interfaz"),
            ("next.config.mjs", "interfaz"),
            ("public/sw-v8.js", "sw"),
            ("src/lib/pwa/cola.ts", "sw"),
            ("scripts/puente/y.py", "servicios"),
            (".github/workflows/ci.yml", "servicios"),
            ("config/capas-astraura.json", "modelos"),
            ("architecture/z.md", "datos"),
            ("starseed_memory_root/mando/a.json", "datos"),
            ("README.md", "datos"),
            ("cosa/rara.xyz", "datos"),
        ]
        for ruta, capa in casos:
            self.assertEqual(C.capas_de_archivos([ruta])["principal"], capa, ruta)

    def test_solo_pruebas_o_vacio_es_datos(self):
        for rutas in ([], ["scripts/puente/test_y.py"], ["src/lib/__tests__/a.test.ts"]):
            r = C.capas_de_archivos(rutas)
            self.assertEqual(r["capas"], ["datos"])
            self.assertTrue(r["directo"])
            self.assertFalse(r["reinstalar"])

    def test_la_prueba_sigue_a_lo_que_prueba(self):
        r = C.capas_de_archivos(["scripts/puente/y.py", "scripts/puente/test_y.py", "src/lib/__tests__/a.test.ts"])
        self.assertEqual(r["capas"], ["servicios"])
        self.assertIn("scripts/puente/test_y.py", r["por_capa"]["servicios"])
        self.assertIn("src/lib/__tests__/a.test.ts", r["por_capa"]["servicios"])  # su capa no está: va con la principal

    def test_mezcla_ordenada_por_gravedad(self):
        r = C.capas_de_archivos(["architecture/z.md", "scripts/puente/y.py", "src/app/x.tsx", "native/src-tauri/x.rs"])
        self.assertEqual(r["capas"], ["nativa", "interfaz", "servicios", "datos"])
        self.assertEqual(r["principal"], "nativa")
        self.assertTrue(r["reinstalar"])
        self.assertFalse(r["directo"])
        self.assertEqual(r["por_capa"]["interfaz"], ["src/app/x.tsx"])

    def test_medios_en_llano_sin_repetir(self):
        r = C.capas_de_archivos(["src/app/x.tsx", "scripts/puente/y.py"])
        self.assertEqual(r["medios"], [C.MEDIO_DE_CAPA["interfaz"], C.MEDIO_DE_CAPA["servicios"]])
        self.assertIn("la web (GitHub → Vercel) y la pantalla de MetaGenesis", r["medios"][0])
        self.assertEqual(len(set(r["medios"])), len(r["medios"]))
        self.assertTrue(r["directo"])


class Canal(unittest.TestCase):
    def test_canales(self):
        self.assertEqual(C.canal_de(["DIR1212K: avisos del director"], []), "principal")
        self.assertEqual(C.canal_de(["salvavidas · X1: higgsfield intro"], []), "audiovisual")
        self.assertEqual(C.canal_de([], ["src/components/protomolecula/a.tsx"]), "audiovisual")
        self.assertEqual(C.canal_de(["diseño del dock"], []), "audiovisual")
        self.assertEqual(C.canal_de(["alcance: mensajes"], []), "contactos")
        self.assertEqual(C.canal_de([], ["scripts/puente/difusion_x.py"]), "contactos")
        self.assertEqual(C.canal_de(["fix(lista): higiene"], ["scripts/puente/director_x.py"]), "general")
        self.assertEqual(C.canal_de([], []), "general")
        self.assertIn(C.canal_de(["x"], ["y"]), C.CANALES)


class Ids(unittest.TestCase):
    def test_formatos_reales(self):
        asuntos = [
            "DIR1212 · DIR1212K: Los avisos del sistema no viajan a Hermes",
            "salvavidas · DIR1212K: trabajo del agente antes de las puertas (tsc / vitest)",
            "fix(reactivador): no relanza sin fin (DIR1212X)",
            "salvavidas · REAPLICAR-20261206-033702-d1bs: trabajo del agente",
            "salvavidas · CLR1201Rsobj-d2: trabajo",
            "chore(memoria): recojo la contabilidad del enjambre antes de arrancar",
        ]
        self.assertEqual(C.ids_de_tareas(asuntos),
                         ["DIR1212K", "DIR1212X", "REAPLICAR-20261206-033702-d1bs", "CLR1201Rsobj-d2"])

    def test_vacio(self):
        self.assertEqual(C.ids_de_tareas(None), [])
        self.assertEqual(C.ids_de_tareas(["sin id"]), [])


if __name__ == "__main__":
    unittest.main()
