# -*- coding: utf-8 -*-
"""(SUP1218A) Prueba de que el montón de la nube no es menor que el de CI ni comprobar-nube.

Lee los tres workflows COMO TEXTO con `re` (no importar yaml), desde la raíz del repo
(dos carpetas por encima de la prueba), y exige que el menor `--max-old-space-size=N`
de enjambre-nube.yml no sea más pequeño que el mayor de comprobar-nube.yml ni que el
mayor de ci.yml: así no vuelven a separarse. Quita antes los comentarios (lo que va
detrás de `#`) para no leer números de un comentario. Si no existe `.github/workflows`
(carpeta de trabajo parcial), `skipTest`.
"""
import os
import re
import unittest


def _extraer_montones(texto: str) -> list[int]:
    """Extrae todos los valores de --max-old-space-size=N del texto, ignorando comentarios."""
    lineas = texto.splitlines()
    sin_comentarios = []
    for linea in lineas:
        idx = linea.find("#")
        if idx >= 0:
            linea = linea[:idx]
        sin_comentarios.append(linea)
    limpio = "\n".join(sin_comentarios)
    return [int(m) for m in re.findall(r"--max-old-space-size=(\d+)", limpio)]


class MontonNubeTest(unittest.TestCase):
    def setUp(self):
        self.repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        self.workflows_dir = os.path.join(self.repo_root, ".github", "workflows")

    def test_workflows_existen(self):
        if not os.path.isdir(self.workflows_dir):
            self.skipTest(".github/workflows no existe (carpeta de trabajo parcial)")
        for nombre in ("enjambre-nube.yml", "ci.yml", "comprobar-nube.yml"):
            ruta = os.path.join(self.workflows_dir, nombre)
            self.assertTrue(os.path.isfile(ruta), f"falta {nombre}")

    def test_monton_nube_no_menor_que_otros(self):
        if not os.path.isdir(self.workflows_dir):
            self.skipTest(".github/workflows no existe (carpeta de trabajo parcial)")

        # Leer los tres archivos
        with open(os.path.join(self.workflows_dir, "enjambre-nube.yml"), encoding="utf-8") as f:
            enjambre_texto = f.read()
        with open(os.path.join(self.workflows_dir, "ci.yml"), encoding="utf-8") as f:
            ci_texto = f.read()
        with open(os.path.join(self.workflows_dir, "comprobar-nube.yml"), encoding="utf-8") as f:
            comprobar_texto = f.read()

        # Extraer montones
        enjambre_montones = _extraer_montones(enjambre_texto)
        ci_montones = _extraer_montones(ci_texto)
        comprobar_montones = _extraer_montones(comprobar_texto)

        self.assertTrue(enjambre_montones, "enjambre-nube.yml sin --max-old-space-size")
        self.assertTrue(ci_montones, "ci.yml sin --max-old-space-size")
        self.assertTrue(comprobar_montones, "comprobar-nube.yml sin --max-old-space-size")

        min_enjambre = min(enjambre_montones)
        max_ci = max(ci_montones)
        max_comprobar = max(comprobar_montones)

        # El menor de enjambre-nube no puede ser menor que el mayor de los otros dos
        self.assertGreaterEqual(
            min_enjambre,
            max_ci,
            f"enjambre-nube.yml mínimo ({min_enjambre}) < ci.yml máximo ({max_ci})"
        )
        self.assertGreaterEqual(
            min_enjambre,
            max_comprobar,
            f"enjambre-nube.yml mínimo ({min_enjambre}) < comprobar-nube.yml máximo ({max_comprobar})"
        )


if __name__ == "__main__":
    unittest.main()
