"""ALM1118A-d2 · la cola del almacén de neurona viaja en la rama y cumple el contrato.

La tarea se rechazó porque `starseed_memory_root/*` está en .gitignore: la cola se escribía
en disco pero la rama salía vacía. Estas pruebas fijan que el archivo es versionable y que
su contenido coincide con la §7 de docs/contratos/almacen-de-neurona.md.

Al cerrarse la ola, `higiene_colas` mueve la cola a `colas-fuente/` (que no se versiona) y en
`main` queda el borrado. Las pruebas de contenido se saltan entonces: la guardia que importa
—que la cola no esté ignorada mientras exista— sigue viva.
"""
import json
import os
import re
import subprocess
import unittest

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
COLA = "starseed_memory_root/olas/cola-almacen-neurona-1118.json"
CONTRATO = "docs/contratos/almacen-de-neurona.md"


def _leer(ruta):
    with open(os.path.join(RAIZ, ruta), encoding="utf-8") as f:
        return f.read()


def _existe(ruta):
    return os.path.isfile(os.path.join(RAIZ, ruta))


CERRADA = "la ola ya se cerró: la cola está en colas-fuente/"


class ColaAlmacenNeurona1118(unittest.TestCase):
    def test_la_cola_no_esta_ignorada_por_git(self):
        r = subprocess.run(["git", "check-ignore", "-q", COLA], cwd=RAIZ, timeout=30)
        self.assertEqual(r.returncode, 1, "la cola está ignorada: la rama saldría vacía")

    def test_las_demas_colas_siguen_ignoradas(self):
        r = subprocess.run(["git", "check-ignore", "-q", "starseed_memory_root/olas/cola-otra.json"],
                           cwd=RAIZ, timeout=30)
        self.assertEqual(r.returncode, 0, "solo se libera esta cola, no la carpeta entera")

    @unittest.skipUnless(_existe(COLA), CERRADA)
    def test_formato_y_reglas_de_la_cola(self):
        cola = json.loads(_leer(COLA))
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

    @unittest.skipUnless(_existe(COLA), CERRADA)
    def test_coincide_con_la_seccion_7_del_contrato(self):
        bloque = re.search(r"## 7 · Cola propuesta.*?```json\n(.*?)```", _leer(CONTRATO), re.S)
        if bloque is None:
            self.fail("falta el bloque de la §7 en el contrato")
        self.assertEqual(json.loads(bloque.group(1)), json.loads(_leer(COLA)))


if __name__ == "__main__":
    unittest.main()
