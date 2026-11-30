"""ALM1118A-d2 · la cola del almacén de neurona viaja en la rama y cumple el contrato.

La tarea se rechazó porque `starseed_memory_root/*` está en .gitignore: la cola se escribía
en disco pero la rama salía vacía. Estas pruebas fijan que el archivo es versionable y que
su contenido coincide con la §7 de docs/contratos/almacen-de-neurona.md.

(2026-11-30, SUP1130C) Con sus 6 tareas ya integradas, `higiene_colas` archivó la cola en
`colas-fuente/` (fuera de git) y el orquestador subió el borrado al arrancar («recojo la
contabilidad», de8429d78c). Desde entonces la cola no viaja en la rama: las reglas se
comprueban sobre el bloque JSON de la §7 del contrato, que sí viaja, y la comparación con la
cola solo se hace si sigue en `olas/` o archivada en `colas-fuente/`. Antes, las dos pruebas
que la leían fallaban con FileNotFoundError y frenaban la autopublicación («pruebas del
puente en rojo»).
"""
import json
import os
import re
import subprocess
import unittest

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
COLA = "starseed_memory_root/olas/cola-almacen-neurona-1118.json"
ARCHIVADA = "starseed_memory_root/colas-fuente/cola-almacen-neurona-1118.json"
CONTRATO = "docs/contratos/almacen-de-neurona.md"


def _leer(ruta):
    with open(os.path.join(RAIZ, ruta), encoding="utf-8") as f:
        return f.read()


def _cola_del_contrato():
    """El bloque JSON de la §7 del contrato (None si no está)."""
    bloque = re.search(r"## 7 · Cola propuesta.*?```json\n(.*?)```", _leer(CONTRATO), re.S)
    return json.loads(bloque.group(1)) if bloque else None


def _cola_en_disco():
    """La cola donde esté: en `olas/` o archivada por la higiene en `colas-fuente/`; None si no está."""
    for ruta in (COLA, ARCHIVADA):
        if os.path.isfile(os.path.join(RAIZ, ruta)):
            return json.loads(_leer(ruta))
    return None


class ColaAlmacenNeurona1118(unittest.TestCase):
    def test_la_cola_no_esta_ignorada_por_git(self):
        r = subprocess.run(["git", "check-ignore", "-q", COLA], cwd=RAIZ, timeout=30)
        self.assertEqual(r.returncode, 1, "la cola está ignorada: la rama saldría vacía")

    def test_las_demas_colas_siguen_ignoradas(self):
        r = subprocess.run(["git", "check-ignore", "-q", "starseed_memory_root/olas/cola-otra.json"],
                           cwd=RAIZ, timeout=30)
        self.assertEqual(r.returncode, 0, "solo se libera esta cola, no la carpeta entera")

    def _reglas(self, cola):
        self.assertEqual(cola["ola"], "almacen-neurona-1118")
        tareas = cola["tareas"]
        self.assertTrue(3 <= len(tareas) <= 6)
        ids = [t["id"] for t in tareas]
        self.assertEqual(len(ids), len(set(ids)))
        for t in tareas:
            for campo in ("id", "ola", "titulo", "archivos", "depende", "prompt"):
                self.assertIn(campo, t)
            self.assertLessEqual(len(t["archivos"]), 3)
            self.assertTrue(any("__tests__" in a and a.endswith(".test.ts") for a in t["archivos"]),
                            f"{t['id']} sin prueba")
            self.assertTrue(set(t["depende"]) <= set(ids), f"{t['id']} depende de algo ajeno")
            self.assertNotIn("route.ts", " ".join(t["archivos"]))
            self.assertIn("Sin any", t["prompt"])

    def test_formato_y_reglas_de_la_cola(self):
        contrato = _cola_del_contrato()
        self.assertIsNotNone(contrato, "falta el bloque JSON de la §7 del contrato")
        self._reglas(contrato)
        cola = _cola_en_disco()
        if cola is not None:
            self._reglas(cola)

    def test_coincide_con_la_seccion_7_del_contrato(self):
        contrato = _cola_del_contrato()
        self.assertIsNotNone(contrato, "falta el bloque JSON de la §7 del contrato")
        cola = _cola_en_disco()
        if cola is None:
            self.skipTest("la cola ya se archivó y no viaja en la rama: sus reglas se comprueban en la §7")
        self.assertEqual(contrato, cola)


if __name__ == "__main__":
    unittest.main()
