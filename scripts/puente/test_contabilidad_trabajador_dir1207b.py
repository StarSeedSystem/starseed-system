"""DIR1207B (07-12) · un medio trabajador aparta su propia contabilidad antes de aceptar una cola prestada.

La Maggabox recibió tres préstamos y los tres fallaron con «árbol con cambios sin commit: no arranco»: su
orquestador había regenerado PUENTE-DE-MANDO.md, las reglas de los IDE y memory/aprendizaje-olas.md.
Repositorio git temporal; sin red, sin la carpeta real del usuario.
"""
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import nodo_metagenesis_medio as M  # noqa: E402


def _git(raiz, *args):
    return subprocess.run(["git", *args], cwd=raiz, capture_output=True, text=True, check=True).stdout


class Contabilidad(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.raiz = os.path.join(self.tmp.name, "repo")
        self.respaldo = os.path.join(self.tmp.name, "respaldo")
        os.makedirs(os.path.join(self.raiz, "memory"))
        os.makedirs(os.path.join(self.raiz, "src"))
        _git(self.raiz, "init", "-q")
        _git(self.raiz, "config", "user.email", "prueba@example.invalid")
        _git(self.raiz, "config", "user.name", "prueba")
        for ruta, texto in (("PUENTE-DE-MANDO.md", "v1\n"), ("memory/aprendizaje-olas.md", "v1\n"), ("src/a.ts", "v1\n")):
            with open(os.path.join(self.raiz, ruta), "w", encoding="utf-8") as f:
                f.write(texto)
        _git(self.raiz, "add", "-A")
        _git(self.raiz, "commit", "-q", "-m", "base")

    def tearDown(self):
        self.tmp.cleanup()

    def _escribir(self, ruta, texto):
        with open(os.path.join(self.raiz, ruta), "w", encoding="utf-8") as f:
            f.write(texto)

    def _sucio(self):
        return _git(self.raiz, "status", "--porcelain")

    def test_solo_contabilidad_se_copia_y_el_arbol_queda_limpio(self):
        self._escribir("PUENTE-DE-MANDO.md", "regenerado\n")
        self._escribir("memory/aprendizaje-olas.md", "lo aprendido aquí\n")
        _git(self.raiz, "add", "memory/aprendizaje-olas.md")  # también si está en el índice
        self.assertTrue(M.apartar_contabilidad_propia(self.raiz, self._sucio(), respaldo=self.respaldo, ahora=0))
        self.assertEqual(self._sucio(), "")
        copias = []
        for base, _dirs, archivos in os.walk(self.respaldo):
            copias += [os.path.relpath(os.path.join(base, a), self.respaldo) for a in archivos]
        self.assertEqual(len(copias), 2)
        guardado = [c for c in copias if c.endswith("aprendizaje-olas.md")][0]
        with open(os.path.join(self.respaldo, guardado), encoding="utf-8") as f:
            self.assertEqual(f.read(), "lo aprendido aquí\n")

    def test_con_codigo_sucio_no_toca_nada(self):
        self._escribir("PUENTE-DE-MANDO.md", "regenerado\n")
        self._escribir("src/a.ts", "trabajo de alguien\n")
        antes = self._sucio()
        self.assertFalse(M.apartar_contabilidad_propia(self.raiz, antes, respaldo=self.respaldo, ahora=0))
        self.assertEqual(self._sucio(), antes)
        self.assertFalse(os.path.exists(self.respaldo))

    def test_arbol_limpio_no_hace_nada(self):
        self.assertFalse(M.apartar_contabilidad_propia(self.raiz, "", respaldo=self.respaldo, ahora=0))


if __name__ == "__main__":
    unittest.main()
