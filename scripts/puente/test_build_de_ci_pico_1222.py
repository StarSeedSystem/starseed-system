# -*- coding: utf-8 -*-
"""(A1C1222D, 2026-12-22) El pico de memoria de `next build` en la CI viaja con el build y queda en el estado.

Sin red, sin gh y sin `next build`: el paso de `ci.yml` se ejecuta con dobles de npm, npx y `time`."""
import json
import os
import shutil
import subprocess
import tempfile
import types
import unittest

import build_de_ci as B

SHA = "d" * 40
CI = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", ".github", "workflows", "ci.yml")


class Carpeta(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.dir, True)

    def escribir(self, texto, carpeta=None):
        with open(os.path.join(carpeta or self.dir, "pico-memoria.json"), "w", encoding="utf-8") as f:
            f.write(texto)


class Leer(Carpeta):
    def test_con_el_json(self):
        self.escribir('{"pico_mb": 5321, "heap_mb": 8192}')
        self.assertEqual(5321, B.pico_del_build(self.dir))

    def test_sin_el_json(self):
        self.assertIsNone(B.pico_del_build(self.dir))

    def test_json_roto_o_sin_un_numero_que_valga(self):
        for texto in ("", "{", "[]", "null", "7", "{}", '{"pico_mb": "5321"}', '{"pico_mb": null}', '{"pico_mb": 0}',
                      '{"pico_mb": -4}', '{"pico_mb": true}'):
            with self.subTest(texto=texto):
                self.escribir(texto)
                self.assertIsNone(B.pico_del_build(self.dir))


class Anotar(Carpeta):
    def poner(self, texto, estado):
        """Trae un build de mentira con ese JSON (None = no viene) y devuelve el estado que queda guardado."""
        guardado = []
        rm = types.SimpleNamespace(
            RAIZ=self.dir, DIST_BUILD=".next-build", devolver_cache=lambda: None, marcar_listo=lambda dist, inicio: None,
            id_del_build=lambda dist: "BUILD", _leer_estado=lambda: dict(estado), _guardar=guardado.append,
            reiniciar_mando=lambda: None)

        def bajar(run, nombre, destino):
            for p in B.PIEZAS:
                os.makedirs(os.path.join(destino, p))
            if texto is not None:
                self.escribir(texto, destino)
        antes = B.CARPETA
        self.addCleanup(setattr, B, "CARPETA", antes)
        B.CARPETA = os.path.join(self.dir, "baja")
        self.assertEqual("puesto", B._poner(rm, types.SimpleNamespace(bajar=bajar), 1000, {"id": 1}, SHA)[0])
        return guardado[0]

    def test_anota_el_pico(self):
        estado = self.poner('{"pico_mb": 5321, "heap_mb": 8192}', {"pico_build_mb": 1})
        self.assertEqual((5321, SHA), (estado["pico_build_mb"], estado["de_la_ci"]))

    def test_sin_json_o_roto_nada_cambia(self):
        for texto in (None, "{"):
            with self.subTest(texto=texto):
                self.assertNotIn("pico_build_mb", self.poner(texto, {}))
                self.assertEqual(4000, self.poner(texto, {"pico_build_mb": 4000})["pico_build_mb"])


@unittest.skipUnless(shutil.which("bash"), "sin bash")
class PasoDeLaCI(Carpeta):
    def correr(self, con_time=True, rc_build=0, rc_pre=0):
        with open(CI, encoding="utf-8") as f:
            paso = f.read().split("- name: Build de producción (next build)")[1].split("        env:")[0]
        guion = "\n".join(l[10:] for l in paso.split("        run: |\n")[1].splitlines())
        dobles = os.path.join(self.dir, "bin")
        os.makedirs(os.path.join(self.dir, ".next"), exist_ok=True)
        os.makedirs(dobles, exist_ok=True)
        # `time -v -o <informe> <orden…>`: corre la orden, deja el informe y conserva su código de salida.
        for nombre, cuerpo in (("npm", "exit %d" % rc_pre), ("npx", "exit %d" % rc_build), (
                "time", 'I="$3"; shift 3; "$@"; R=$?\n'
                        'printf "\\tMaximum resident set size (kbytes): 5448704\\n" > "$I"; exit $R')):
            ruta = os.path.join(dobles, nombre)
            with open(ruta, "w", encoding="utf-8") as f:
                f.write("#!/bin/sh\n%s\n" % cuerpo)
            os.chmod(ruta, 0o755)
        self.assertIn("/usr/bin/time", guion)
        guion = guion.replace("/usr/bin/time", os.path.join(dobles, "time" if con_time else "no-existe"))
        r = subprocess.run(["bash", "-e", "-c", guion], cwd=self.dir, capture_output=True, text=True, timeout=30, env={
            "PATH": dobles + os.pathsep + os.environ.get("PATH", ""), "RUNNER_TEMP": self.dir,
            "NODE_OPTIONS": "--max-old-space-size=8192"})
        return r.returncode

    def test_deja_el_json_que_lee_la_mac(self):
        self.assertEqual(0, self.correr())
        with open(os.path.join(self.dir, ".next", B.PICO), encoding="utf-8") as f:
            self.assertEqual({"pico_mb": 5321, "heap_mb": 8192}, json.load(f))
        self.assertEqual(5321, B.pico_del_build(os.path.join(self.dir, ".next")))

    def test_sin_time_el_build_sigue_en_verde(self):
        self.assertEqual(0, self.correr(con_time=False))
        self.assertIsNone(B.pico_del_build(os.path.join(self.dir, ".next")))

    def test_un_build_roto_sigue_en_rojo(self):
        self.assertEqual(3, self.correr(rc_build=3))
        self.assertEqual(3, self.correr(con_time=False, rc_build=3))
        self.assertEqual(4, self.correr(rc_pre=4))


if __name__ == "__main__":
    unittest.main()
