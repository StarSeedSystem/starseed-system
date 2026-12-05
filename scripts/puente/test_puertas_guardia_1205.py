# -*- coding: utf-8 -*-
"""Guardia de la copia principal (PUE1205A): repos git temporales y dobles, sin red ni casa real."""
import contextlib
import io
import os
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import guardia_config_raiz as G  # noqa: E402

FUTURO = 3600  # segundos: los archivos recién escritos ya cuentan como asentados


def git(raiz, *args):
    return subprocess.run(["git", "-C", raiz, *args], capture_output=True, text=True, check=True).stdout


def escribir(raiz, ruta, texto):
    destino = os.path.join(raiz, ruta)
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    with open(destino, "w") as f:
        f.write(texto)


def leer(ruta):
    with open(ruta) as f:
        return f.read()


class Planear(unittest.TestCase):
    def test_protegidos(self):
        for ruta in ("vitest.config.ts", "vitest.native.config.ts", "tsconfig.json", "package.json",
                     "next.config.ts", "src/middleware.ts", ".github/workflows/ci.yml"):
            self.assertTrue(G.es_protegido(ruta), ruta)
        for ruta in ("src/lib/a.ts", "sub/package.json", "README.md"):
            self.assertFalse(G.es_protegido(ruta), ruta)

    def test_reparte_cada_cambio(self):
        plan = G.planear([
            (" M", "vitest.config.ts"), (" M", "src/lib/a.ts"), ("??", "tests/x.test.ts"),
            ("??", "starseed_memory_root/olas/cola.json"), ("??", ".github/workflows/nuevo.yml"),
        ])
        self.assertEqual(plan["restaurar"], ["vitest.config.ts"])
        self.assertEqual(plan["apartar"], ["tests/x.test.ts", ".github/workflows/nuevo.yml"])


class Revisar(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.raiz = os.path.join(self.tmp.name, "repo")
        self.apartado = os.path.join(self.tmp.name, "apartado")
        os.makedirs(self.raiz)
        git(self.raiz, "init", "-q")
        git(self.raiz, "config", "user.email", "prueba@example.invalid")
        git(self.raiz, "config", "user.name", "prueba")
        escribir(self.raiz, "vitest.config.ts", "bueno\n")
        escribir(self.raiz, "package.json", "{}\n")
        git(self.raiz, "add", "-A")
        git(self.raiz, "commit", "-qm", "base")
        self.avisos = []

    def revisar(self, ahora=None, **extra):
        return G.revisar(self.raiz, destino=self.apartado, avisar_fn=self.avisos.append,
                         ahora=ahora or time.time() + FUTURO, quien_fn=lambda _r: [], **extra)

    def copia(self, informe, ruta):
        return os.path.join(informe["carpeta"], ruta)

    def test_restaura_el_protegido_y_guarda_copia(self):
        escribir(self.raiz, "vitest.config.ts", "recortado\n")
        informe = self.revisar()
        self.assertEqual(informe["restaurados"], ["vitest.config.ts"])
        self.assertEqual(leer(os.path.join(self.raiz, "vitest.config.ts")), "bueno\n")
        self.assertEqual(leer(self.copia(informe, "vitest.config.ts")), "recortado\n")
        self.assertEqual(len(self.avisos), 1)
        self.assertNotIn("\n", self.avisos[0])

    def test_restaura_tambien_lo_preparado_y_lo_borrado(self):
        escribir(self.raiz, "vitest.config.ts", "recortado\n")
        git(self.raiz, "add", "vitest.config.ts")
        os.remove(os.path.join(self.raiz, "package.json"))
        informe = self.revisar()
        self.assertEqual(sorted(informe["restaurados"]), ["package.json", "vitest.config.ts"])
        self.assertEqual(git(self.raiz, "status", "--porcelain"), "")

    def test_aparta_sin_seguimiento_conservando_la_ruta(self):
        escribir(self.raiz, "src/lib/capacidad/a.ts", "a\n")
        escribir(self.raiz, "scripts/validacion/a.ts", "b\n")
        informe = self.revisar()
        self.assertEqual(len(informe["apartados"]), 2)
        self.assertEqual(leer(self.copia(informe, "src/lib/capacidad/a.ts")), "a\n")
        self.assertEqual(leer(self.copia(informe, "scripts/validacion/a.ts")), "b\n")
        self.assertEqual(git(self.raiz, "status", "--porcelain"), "")

    def test_no_toca_codigo_con_seguimiento_ni_lo_reciente(self):
        escribir(self.raiz, "vitest.config.ts", "a medias\n")
        informe = self.revisar(ahora=time.time())
        self.assertEqual((informe["restaurados"], informe["apartados"]), ([], []))
        self.assertEqual(self.avisos, [])

    def test_no_actua_con_una_operacion_de_git_a_medias(self):
        escribir(self.raiz, "vitest.config.ts", "recortado\n")
        escribir(self.raiz, ".git/CHERRY_PICK_HEAD", "x\n")
        informe = self.revisar()
        self.assertIn("a medias", informe["motivo"])
        self.assertEqual(leer(os.path.join(self.raiz, "vitest.config.ts")), "recortado\n")

    def test_no_actua_fuera_de_la_copia_principal(self):
        arbol = os.path.join(self.tmp.name, "wt")
        git(self.raiz, "worktree", "add", "-q", arbol)
        escribir(arbol, "vitest.config.ts", "trabajo del agente\n")
        informe = G.revisar(arbol, destino=self.apartado, avisar_fn=self.avisos.append,
                            ahora=time.time() + FUTURO, quien_fn=lambda _r: [])
        self.assertIn("principal", informe["motivo"])
        self.assertEqual(leer(os.path.join(arbol, "vitest.config.ts")), "trabajo del agente\n")

    def test_el_aviso_nombra_a_quien_tiene_abierta_la_copia(self):
        escribir(self.raiz, "suelto.json", "{}\n")
        G.revisar(self.raiz, destino=self.apartado, avisar_fn=self.avisos.append,
                  ahora=time.time() + FUTURO, quien_fn=lambda _r: ["agy (pid 7)"])
        self.assertIn("agy (pid 7)", self.avisos[0])

    def test_con_la_copia_limpia_no_crea_carpeta_ni_avisa(self):
        informe = self.revisar()
        self.assertIsNone(informe["carpeta"])
        self.assertFalse(os.path.exists(self.apartado))
        self.assertEqual(self.avisos, [])

    def test_no_aparta_lo_que_escribe_el_propio_sistema(self):
        propias = ("starseed_memory_root/olas/cola.json", "PUENTE-DE-MANDO.md")
        for ruta in propias:
            escribir(self.raiz, ruta, "del sistema\n")
        informe = self.revisar()
        self.assertEqual(informe["apartados"], [])
        for ruta in propias:
            self.assertEqual(leer(os.path.join(self.raiz, ruta)), "del sistema\n")

    def test_aparta_el_protegido_nuevo_aunque_este_preparado(self):
        escribir(self.raiz, ".github/workflows/nuevo.yml", "on: push\n")
        escribir(self.raiz, "src/nuevo.ts", "trabajo preparado\n")
        git(self.raiz, "add", "-A")
        informe = self.revisar()
        self.assertEqual(informe["apartados"], [".github/workflows/nuevo.yml"])
        self.assertEqual(leer(self.copia(informe, ".github/workflows/nuevo.yml")), "on: push\n")
        self.assertEqual(git(self.raiz, "status", "--porcelain"), "A  src/nuevo.ts\n")

    def test_aparta_entera_una_carpeta_con_su_propio_git(self):
        # git la lista como «anidado/», con barra final: se mueve la carpeta completa.
        anidado = os.path.join(self.raiz, "anidado")
        escribir(self.raiz, "anidado/a.txt", "a\n")
        git(anidado, "init", "-q")
        git(anidado, "-c", "user.email=prueba@example.invalid", "-c", "user.name=prueba",
            "commit", "-q", "--allow-empty", "-m", "base")
        informe = self.revisar()
        self.assertEqual(informe["apartados"], ["anidado/"])
        self.assertFalse(os.path.exists(anidado))
        self.assertEqual(leer(self.copia(informe, "anidado/a.txt")), "a\n")

    def test_sin_copia_no_restaura(self):
        escribir(self.raiz, "vitest.config.ts", "recortado\n")
        with mock.patch.object(G.shutil, "copy2", side_effect=OSError("disco lleno")):
            informe = self.revisar()
        self.assertEqual((informe["restaurados"], informe["fallos"]), ([], ["vitest.config.ts"]))
        self.assertEqual(leer(os.path.join(self.raiz, "vitest.config.ts")), "recortado\n")
        self.assertIn("sin poder tocar", self.avisos[0])

    def test_un_aviso_que_falla_no_deshace_la_cura(self):
        def sin_canal(_texto):
            raise RuntimeError("canal caído")

        escribir(self.raiz, "vitest.config.ts", "recortado\n")
        informe = G.revisar(self.raiz, destino=self.apartado, avisar_fn=sin_canal,
                            ahora=time.time() + FUTURO, quien_fn=lambda _r: [])
        self.assertEqual(informe["motivo"], "no pude avisar: RuntimeError")
        self.assertEqual(leer(os.path.join(self.raiz, "vitest.config.ts")), "bueno\n")

    def test_dos_pasadas_en_el_mismo_segundo_no_pisan_la_copia(self):
        ahora = time.time() + FUTURO
        copias = []
        for texto in ("primero\n", "segundo\n"):
            escribir(self.raiz, "vitest.config.ts", texto)
            copias.append(self.copia(self.revisar(ahora=ahora), "vitest.config.ts"))
        self.assertEqual([leer(c) for c in copias], ["primero\n", "segundo\n"])


class Orden(unittest.TestCase):
    def test_sin_la_palabra_revisar_no_hace_nada(self):
        with mock.patch.object(G, "revisar") as doble, contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(G.main([]), 2)
        doble.assert_not_called()


if __name__ == "__main__":
    unittest.main()
