# -*- coding: utf-8 -*-
"""(DIR1206G) Un agente no puede escribir la configuración GLOBAL de git de la máquina.

El 06-12 a las 15:09 uno ejecutó `git config --global url.nopush.pushInsteadOf https://github.com/` y desde entonces no
subía nada de la Mac. Estas pruebas usan un ~/.gitconfig de mentira en un temporal: nunca el de verdad."""
import importlib.util
import os
import subprocess
import sys
import tempfile
import unittest

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_dir1206g", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_dir1206g"] = enjambre
ESPEC.loader.exec_module(enjambre)


class GitGlobalDesechable(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.casa = tmp.name
        self.origen = os.path.join(tmp.name, ".gitconfig")
        self.carpeta = os.path.join(tmp.name, "copias")
        with open(self.origen, "w", encoding="utf-8") as f:
            f.write("[user]\n\tname = Persona de Prueba\n")

    def entorno(self):
        base = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        return enjambre.con_git_global_desechable(dict(base, HOME=self.casa), origen=self.origen, carpeta=self.carpeta)

    def git(self, env, *args):
        return subprocess.run(["git"] + list(args), env=env, cwd=self.casa, capture_output=True, text=True, timeout=20)

    def test_lo_que_escribe_el_agente_no_llega_al_de_verdad(self):
        with open(self.origen, encoding="utf-8") as f:
            antes = f.read()
        env = self.entorno()
        r = self.git(env, "config", "--global", "url.nopush.pushInsteadOf", "https://github.com/")
        self.assertEqual(r.returncode, 0, r.stderr)
        with open(self.origen, encoding="utf-8") as f:
            self.assertEqual(f.read(), antes)
        self.assertIn("nopush", self.git(env, "config", "--global", "--list").stdout)  # solo lo ve él
        self.assertNotIn("nopush", self.git(self.entorno(), "config", "--global", "--list").stdout)  # ni el siguiente

    def test_la_copia_trae_lo_que_habia(self):
        self.assertEqual(self.git(self.entorno(), "config", "user.name").stdout.strip(), "Persona de Prueba")

    def test_no_cambia_el_entorno_recibido(self):
        env = {"A": "1"}
        salida = enjambre.con_git_global_desechable(env, origen=self.origen, carpeta=self.carpeta)
        self.assertEqual(env, {"A": "1"})
        self.assertTrue(salida["GIT_CONFIG_GLOBAL"].startswith(self.carpeta))

    def test_sin_gitconfig_tambien_aisla(self):
        os.remove(self.origen)
        env = self.entorno()
        self.assertEqual(self.git(env, "config", "--global", "a.b", "c").returncode, 0)
        self.assertFalse(os.path.exists(self.origen))

    def test_si_no_se_puede_copiar_el_agente_sale_igual(self):
        with open(self.carpeta, "w", encoding="utf-8") as f:
            f.write("un archivo donde iría la carpeta")
        self.assertEqual(enjambre.con_git_global_desechable({"A": "1"}, origen=self.origen, carpeta=self.carpeta), {"A": "1"})

    def test_las_copias_viejas_se_retiran(self):
        vieja = self.entorno()["GIT_CONFIG_GLOBAL"]
        os.utime(vieja, (1, 1))
        nueva = self.entorno()["GIT_CONFIG_GLOBAL"]
        self.assertEqual(os.listdir(self.carpeta), [os.path.basename(nueva)])

    def test_los_lanzamientos_de_agente_la_llevan(self):
        with open(RUTA, encoding="utf-8") as f:
            trozos = f.read().split("def ")
        for nombre in ("opencode(prompt", "escribir_con_codex("):
            cuerpo = next(t for t in trozos if t.startswith(nombre))
            self.assertIn("con_git_global_desechable(entorno_sin_push(", cuerpo)


if __name__ == "__main__":
    unittest.main()
