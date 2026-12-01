#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de instalar_higgsfield.py (HGF1129H).
HOME temporal, binarios falsos (echo), sin red, sin sudo.
Verifica: guardia instalada, CLI falso instalado, proyectos.json y cuenta.json creados,
paso de login impreso, y la guardia pasa su --autoprueba.
"""
import importlib.util, json, os, subprocess, sys, tempfile, unittest
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RUTA = AQUI / "instalar_higgsfield.py"


def cargar_modulo(casa: Path):
    """Carga el módulo con HOME temporal."""
    os.environ["HOME"] = str(casa)
    # Recalcular paths globales del módulo
    espec = importlib.util.spec_from_file_location("instalar_higgsfield", RUTA)
    if espec is None or espec.loader is None:
        raise RuntimeError("No se pudo crear el spec del módulo")
    modulo = importlib.util.module_from_spec(espec)
    # Inyectar HOME temporal antes de ejecutar
    import builtins
    builtins.home = lambda: casa  # type: ignore
    try:
        espec.loader.exec_module(modulo)
    except SystemExit:
        pass
    return modulo


class PruebasInstalacion(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.casa = Path(self.tmp.name)
        self.addCleanup(self.tmp.cleanup)
        self.mod = cargar_modulo(self.casa)

    def test_instala_guardia_y_cli_falso(self):
        """Instala guardia y CLI falso en directorio temporal."""
        res = self.mod.instalar(usar_falso=True)
        self.assertTrue(res["ok"])
        self.assertTrue((self.casa / ".local" / "bin" / "higgsfield").exists())
        self.assertTrue((self.casa / ".local" / "bin" / "higgsfield-cli").exists())
        self.assertTrue((self.casa / ".starseed" / "produccion" / "higgsfield" / "proyectos.json").exists())
        self.assertTrue((self.casa / ".starseed" / "produccion" / "higgsfield" / "cuenta.json").exists())

        # Verificar contenido de proyectos.json
        proyectos = json.loads((self.casa / ".starseed" / "produccion" / "higgsfield" / "proyectos.json").read_text())
        self.assertIn("proyectos", proyectos)
        self.assertIn("p1", proyectos["proyectos"])

        # Verificar contenido de cuenta.json (sin credenciales)
        cuenta = json.loads((self.casa / ".starseed" / "produccion" / "higgsfield" / "cuenta.json").read_text())
        self.assertIn("perfil", cuenta)
        self.assertEqual(cuenta["perfil"]["usuario"], "maggasukha")
        self.assertEqual(cuenta["perfil"]["creditos_mes"], 1000)
        self.assertNotIn("api_key", json.dumps(cuenta))
        self.assertNotIn("token", json.dumps(cuenta))

    def test_cli_falso_ejecutable(self):
        """El CLI falso imprime sus argumentos."""
        self.mod.instalar(usar_falso=True)
        cli = self.casa / ".local" / "bin" / "higgsfield-cli"
        res = subprocess.run([str(cli), "generate", "test"], capture_output=True, text=True)
        self.assertEqual(res.returncode, 0)
        self.assertIn("higgsfield-falso: generate test", res.stdout)

    def test_guardia_autoprueba_pasa(self):
        """La guardia instalada pasa su --autoprueba."""
        self.mod.instalar(usar_falso=True)
        guardia = self.casa / ".local" / "bin" / "higgsfield"
        res = subprocess.run([str(guardia), "--autoprueba"], capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, f"Guardia autoprueba falló: {res.stderr}")
        self.assertIn("passed", res.stdout)

    def test_guardia_bloquea_generate_sin_aprobacion(self):
        """La guardia bloquea 'generate' sin HIGGSFIELD_APROBACION (código 3)."""
        self.mod.instalar(usar_falso=True)
        guardia = self.casa / ".local" / "bin" / "higgsfield"
        cli_falso = self.casa / ".local" / "bin" / "higgsfield-cli"
        env = os.environ.copy()
        env["HIGGSFIELD_REAL"] = str(cli_falso)
        res = subprocess.run([str(guardia), "generate", "seedance_2_0", "--duration", "5"], capture_output=True, text=True, env=env)
        self.assertEqual(res.returncode, 3)
        self.assertIn("falta HIGGSFIELD_APROBACION", res.stderr)

    def test_guardia_pasa_comandos_libres(self):
        """La guardia deja pasar comandos que no gastan (account, workspace, etc.)."""
        self.mod.instalar(usar_falso=True)
        guardia = self.casa / ".local" / "bin" / "higgsfield"
        cli_falso = self.casa / ".local" / "bin" / "higgsfield-cli"
        env = os.environ.copy()
        env["HIGGSFIELD_REAL"] = str(cli_falso)
        for cmd in [
            ["account", "status", "--json"],
            ["workspace", "list"],
            ["model", "list"],
            ["generate", "cost", "--model", "magi_2"],
        ]:
            with self.subTest(cmd=cmd):
                res = subprocess.run([str(guardia)] + cmd, capture_output=True, text=True, env=env)
                self.assertEqual(res.returncode, 0, f"Comando libre bloqueado: {cmd} -> {res.stderr}")
                self.assertIn("higgsfield-falso:", res.stdout)

    def test_solo_guardia_no_instala_cli(self):
        """Con --solo-guardia solo instala la guardia, no el CLI ni config."""
        res = self.mod.instalar(usar_falso=True, solo_guardia=True)
        self.assertTrue(res["ok"])
        self.assertTrue((self.casa / ".local" / "bin" / "higgsfield").exists())
        self.assertFalse((self.casa / ".local" / "bin" / "higgsfield-cli").exists())
        self.assertFalse((self.casa / ".starseed" / "produccion" / "higgsfield").exists())

    def test_paso_login_impreso(self):
        """El resultado incluye las instrucciones de login con túnel."""
        res = self.mod.instalar(usar_falso=True)
        pasos = " ".join(res["pasos"])
        self.assertIn("PASO MANUAL REQUERIDO", pasos)
        self.assertIn("Maggasukha", pasos)
        self.assertIn("ssh -R 8765", pasos)
        self.assertIn("higgsfield auth login", pasos)
        self.assertIn("higgsfield workspace set", pasos)
        self.assertIn("HIGGSFIELD_APROBACION", pasos)

    def test_detectar_plataforma(self):
        """_detectar_plataforma devuelve string válido."""
        plat = self.mod._detectar_plataforma()
        self.assertIn(plat, ["mac-x64", "mac-arm64", "linux-x64", "linux-arm64", "windows-x64", "windows-arm64"])


class PruebasCLI(unittest.TestCase):
    """Pruebas de la interfaz de línea de comandos del script."""

    def test_autoprueba_integrada(self):
        """python3 instalar_higgsfield.py --autoprueba pasa."""
        res = subprocess.run([sys.executable, str(RUTA), "--autoprueba"], capture_output=True, text=True, timeout=30)
        self.assertEqual(res.returncode, 0, f"Autoprueba CLI falló: {res.stderr}\n{res.stdout}")
        self.assertIn("Autoprueba interna pasada", res.stdout)

    def test_falso_crea_todo(self):
        """python3 instalar_higgsfield.py --falso crea todo en HOME temporal."""
        with tempfile.TemporaryDirectory() as tmp:
            env = os.environ.copy()
            env["HOME"] = tmp
            res = subprocess.run([sys.executable, str(RUTA), "--falso"], capture_output=True, text=True, env=env, timeout=30)
            self.assertEqual(res.returncode, 0, f"CLI --falso falló: {res.stderr}\n{res.stdout}")
            data = json.loads(res.stdout.strip())
            self.assertTrue(data["ok"])
            casa = Path(tmp)
            self.assertTrue((casa / ".local" / "bin" / "higgsfield").exists())
            self.assertTrue((casa / ".local" / "bin" / "higgsfield-cli").exists())
            self.assertTrue((casa / ".starseed" / "produccion" / "higgsfield" / "proyectos.json").exists())
            self.assertTrue((casa / ".starseed" / "produccion" / "higgsfield" / "cuenta.json").exists())


if __name__ == "__main__":
    unittest.main()