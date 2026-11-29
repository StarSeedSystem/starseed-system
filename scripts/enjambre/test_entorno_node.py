# -*- coding: utf-8 -*-
"""ENT1129A: NODE_ENV=production no llega a npm/npx y node_modules se repara si faltan vitest/tsc."""
import unittest

import entorno_node as en


class SanearEnvTest(unittest.TestCase):
    def test_production_pasa_a_development(self):
        self.assertEqual(
            en.sanear_env({"NODE_ENV": "production", "A": "1"}),
            {"NODE_ENV": "development", "A": "1"},
        )

    def test_no_toca_otros_valores_ni_muta_la_entrada(self):
        original = {"NODE_ENV": "test", "PATH": "/x"}
        self.assertEqual(en.sanear_env(original), original)
        prod = {"NODE_ENV": " Production "}
        en.sanear_env(prod)
        self.assertEqual(prod["NODE_ENV"], " Production ")

    def test_quita_omit_dev_de_npm(self):
        e = en.sanear_env(
            {"npm_config_omit": "dev", "NPM_CONFIG_PRODUCTION": "true", "npm_config_otra": "dev"}
        )
        self.assertNotIn("npm_config_omit", e)
        self.assertNotIn("NPM_CONFIG_PRODUCTION", e)
        self.assertIn("npm_config_otra", e)


class ReparoTest(unittest.TestCase):
    def existen(self, *nombres):
        return lambda ruta: any(ruta.endswith("/.bin/" + n) for n in nombres)

    def test_faltan_ambas(self):
        self.assertEqual(en.faltan_herramientas("/r", self.existen()), ["vitest", "tsc"])

    def test_todo_presente_no_repara(self):
        llamadas = []
        r = en.reparar("/r", lambda c, d: llamadas.append(c), self.existen("vitest", "tsc"))
        self.assertIsNone(r)
        self.assertEqual(llamadas, [])

    def test_repara_con_orden_offline_y_dev(self):
        estado = {"ok": False}

        def ejecutar(cmd, cwd):
            estado["ok"] = True
            self.assertEqual(cwd, "/r")
            for flag in ("--offline", "--ignore-scripts", "--include=dev", "--include=optional"):
                self.assertIn(flag, cmd)
            return 0, "listo"

        r = en.reparar("/r", ejecutar, lambda ruta: estado["ok"])
        self.assertEqual(r["faltaban"], ["vitest", "tsc"])
        self.assertTrue(r["ok"])

    def test_fallo_si_sigue_faltando(self):
        r = en.reparar("/r", lambda c, d: (0, ""), self.existen())
        self.assertFalse(r["ok"])

    def test_excepcion_no_tumba(self):
        def boom(c, d):
            raise FileNotFoundError("npm")

        r = en.reparar("/r", boom, self.existen())
        self.assertFalse(r["ok"])
        self.assertIn("FileNotFoundError", r["salida"])


if __name__ == "__main__":
    unittest.main()
