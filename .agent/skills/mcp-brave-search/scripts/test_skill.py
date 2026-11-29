#!/usr/bin/env python3
"""Pruebas de la skill mcp-brave-search (CAP1119 · reparación SUP1124).

Punto 1: la carpeta de la skill ya NO está ignorada por git (la nube no vuelve «sin_cambios»).
Punto 2: el resto de `.agent/` sigue ignorado. Además, conexión simulada de extremo a extremo.
"""
import json
import os
import subprocess
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import probar as probe  # noqa: E402

VISTO = {}
CLAVE = "clave-falsa-de-prueba"


class BraveFalso(BaseHTTPRequestHandler):
    """Imita /res/v1/web/search y apunta la cabecera y la ruta recibidas."""

    def do_GET(self):
        VISTO["token"] = self.headers.get("X-Subscription-Token")
        VISTO["ruta"] = self.path.split("?")[0]
        cuerpo = json.dumps({"web": {"results": [{
            "title": "StarSeed OS", "url": "https://starseed-os.vercel.app",
            "description": "<b>OS</b> social"}]}}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def log_message(self, format, *args):
        return


class PruebaReparacionGit(unittest.TestCase):
    """SUP1124: la carpeta debe ser visible para git (no «sin_cambios» en la nube)."""

    def _ignorado(self, ruta):
        return subprocess.run(["git", "-C", str(RAIZ), "check-ignore", "-q", "--", ruta],
                              capture_output=True, timeout=10).returncode == 0

    def test_los_archivos_de_la_skill_no_estan_ignorados(self):
        for rel in ("SKILL.md", "scripts/probar.py", "scripts/test_skill.py"):
            with self.subTest(archivo=rel):
                self.assertFalse(self._ignorado(".agent/skills/mcp-brave-search/" + rel),
                                 "%s sigue ignorado: la nube devolvería «sin_cambios»" % rel)

    def test_git_status_ve_los_archivos_de_la_skill(self):
        r = subprocess.run(["git", "-C", str(RAIZ), "status", "--porcelain",
                            "--untracked-files=all", "--", ".agent/skills/mcp-brave-search"],
                           capture_output=True, text=True, timeout=10)
        lineas = [l for l in r.stdout.splitlines() if l.strip()]
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(lineas, "git status no ve la skill: llegaría «sin_cambios»")
        self.assertFalse(any(l.startswith("!!") for l in lineas), lineas)

    def test_el_resto_de_agent_sigue_ignorado(self):
        for ruta in (".agent/skills/otra-skill-nueva/SKILL.md", ".agent/sesiones/nueva.json"):
            with self.subTest(ruta=ruta):
                self.assertTrue(self._ignorado(ruta), "%s debería seguir ignorado" % ruta)


class PruebaConexionSimulada(unittest.TestCase):
    """La conexión brave-search funciona de punta a punta sin clave real."""

    def test_simulacion_conecta_y_no_filtra_la_clave(self):
        VISTO.clear()
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), BraveFalso)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        host, puerto = httpd.server_address[:2]
        guardado = {n: os.environ.get(n) for n in probe.VARIABLES}
        os.environ["BRAVE_API_KEY"] = CLAVE
        os.environ["STARSEED_BRAVE_URL"] = "http://%s:%d/res/v1/web/search" % (host, puerto)
        try:
            datos = probe.probar(q="StarSeed OS")
        finally:
            httpd.shutdown()
            httpd.server_close()
            for nombre, valor in guardado.items():
                if valor is None:
                    os.environ.pop(nombre, None)
                else:
                    os.environ[nombre] = valor
            os.environ.pop("STARSEED_BRAVE_URL", None)
        self.assertTrue(datos.get("ok"), datos)
        self.assertIn("Conexión OK", datos["pasos"]["brave_probar"])
        self.assertEqual(datos["pasos"]["brave_buscar"]["resultados"], 1)
        self.assertEqual(VISTO.get("token"), CLAVE)
        self.assertNotIn(CLAVE, json.dumps(datos))

    def test_sin_clave_avisa_que_falta(self):
        guardado = {n: os.environ.pop(n, None) for n in probe.VARIABLES}
        try:
            with self.assertRaises(ValueError) as fallo:
                probe.probar()
        finally:
            for nombre, valor in guardado.items():
                if valor is not None:
                    os.environ[nombre] = valor
        self.assertIn("BRAVE_API_KEY", str(fallo.exception))


if __name__ == "__main__":
    unittest.main(verbosity=2)
