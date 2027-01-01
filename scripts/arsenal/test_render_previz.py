"""Transporte y elección de nodo de render_previz/render_remoto · sin red: mb.sh es un guion que imita a ssh."""
import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import render_previz as RP

RR = RP.RR
# ssh une los argumentos con espacios y los pasa al shell remoto: por eso la orden debe ir en UNO solo.
MB_FALSO = '#!/bin/sh\necho "$#" >> "$HOME/argc.txt"\nexec sh -c "$*"\n'


class TransporteMaggabox(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.casa = tmp.name
        self.mb = os.path.join(self.casa, ".starseed", "herramientas", "mb.sh")
        os.makedirs(os.path.dirname(self.mb))
        with open(self.mb, "w") as f:
            f.write(MB_FALSO)
        os.chmod(self.mb, 0o755)
        p = mock.patch.dict(os.environ, {"HOME": self.casa})
        p.start()
        self.addCleanup(p.stop)
        self.taller = os.path.join(self.casa, "StarSeed-almacen", "taller", "esc")

    def test_envia_el_tar_entero(self):
        tar = os.path.join(self.casa, "a.tgz")
        with open(tar, "wb") as f:
            f.write(b"\x00tar\xff")
        self.assertEqual(RP._enviar_tar("maggabox", "esc", tar), (True, ""))
        with open(os.path.join(self.taller, "assets.tgz"), "rb") as f:
            self.assertEqual(f.read(), b"\x00tar\xff")

    def test_trae_png_y_estado(self):
        os.makedirs(self.taller)
        for n in ("f_16x9.png", "estado.json", "render.log"):
            with open(os.path.join(self.taller, n), "w") as f:
                f.write("x")
        salida = os.path.join(self.casa, "salida")
        pngs, error = RP._traer_resultados("maggabox", "esc", salida)
        self.assertIsNone(error)
        self.assertEqual([os.path.basename(p) for p in pngs], ["f_16x9.png"])
        self.assertTrue(os.path.exists(os.path.join(salida, "estado.json")))

    def test_argv_exacto_de_las_ordenes(self):
        llamadas = []

        def run(cmd, **k):
            llamadas.append(cmd)
            return subprocess.CompletedProcess(cmd, 0, b"datos", b"")

        tar = os.path.join(self.casa, "a.tgz")
        open(tar, "w").close()
        RP._enviar_tar("maggabox", "esc", tar, run)
        RP._traer_resultados("maggabox", "esc", os.path.join(self.casa, "s"), run)
        with mock.patch.object(RR.subprocess, "run", side_effect=run):
            RR.traer_archivos_remoto("maggabox", "~/o", "/d")
        base = "~/StarSeed-almacen/taller/esc"
        self.assertEqual(llamadas[0], [self.mb, "mkdir -p %s && cat > %s/assets.tgz" % (base, base)])
        self.assertEqual(llamadas[1], [self.mb, "cd %s && tar -cf - $(find . -name '*.png' 2>/dev/null) "
                                                "estado.json render.log 2>/dev/null" % base])
        self.assertEqual(llamadas[3], [self.mb, "rsync -avz ~/o/ /d/"])


class ImportDelA1(unittest.TestCase):
    def test_oracle_nodo_se_importa_de_verdad_desde_un_proceso_limpio(self):
        codigo = ("import sys; sys.path.insert(0, %r); import render_remoto as R; O = R.oracle(); "
                  "print(O.__file__, callable(O.ssh), callable(O._ssh_bytes))" % AQUI)
        r = subprocess.run([sys.executable, "-c", codigo], capture_output=True, text=True, cwd=tempfile.gettempdir())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn(os.path.join("scripts", "puente", "oracle_nodo.py") + " True True", r.stdout)

    def test_todas_las_vias_del_a1_llegan_a_oracle_nodo(self):
        O = RR.oracle()
        with tempfile.NamedTemporaryFile() as f, \
                mock.patch.object(O, "ssh", return_value=(0, "bien")) as ssh, \
                mock.patch.object(O, "_ssh_bytes", return_value=(0, "")) as ssh_bytes:
            self.assertEqual(RR.remoto("a1", "true"), (0, "bien"))
            self.assertEqual(RR.copiar_a_nodo("a1", "x", "y")[0], 0)
            self.assertEqual(RR.copiar_desde_nodo("a1", "x", "y")[0], 0)
            self.assertEqual(RR.traer_archivos_remoto("a1", "x", "y")[0], 0)
            self.assertEqual(RP._enviar_tar("a1", "esc", f.name), (True, ""))
        self.assertEqual(ssh.call_count, 4)
        self.assertEqual(ssh_bytes.call_count, 1)


class NodoAuto(unittest.TestCase):
    def _auto(self, respuestas):
        with mock.patch.object(RR, "remoto", side_effect=lambda nodo, orden, timeout=0: respuestas.get(nodo, (1, ""))):
            return RP.candidatos_auto()[0]

    def test_usa_la_ram_medida(self):
        self.assertEqual(self._auto({"maggabox": (0, "ram=900\nblender=si\n"), "mac": (0, "ram=2000\nblender=si\n")}), ["mac"])

    def test_sin_medida_no_se_elige(self):
        self.assertEqual(self._auto({"maggabox": (0, "blender=si\n"), "a1": (1, ""), "mac": (0, "")}), [])

    def test_a1_sin_blender_no_se_elige_aunque_le_sobre_ram(self):
        self.assertEqual(self._auto({"a1": (0, "ram=9000\n")}), [])
        self.assertIn("command -v blender ", RR.orden_medir("a1"))

    def test_ocupado_con_otro_blender_no_se_elige(self):
        self.assertEqual(self._auto({"maggabox": (0, "ram=3000\nblender=si\nocupado=si\n")}), [])

    @unittest.skipUnless(os.path.exists("/proc/meminfo"), "solo Linux")
    def test_la_orden_de_linux_mide_de_verdad(self):
        with tempfile.TemporaryDirectory() as casa, mock.patch.dict(os.environ, {"HOME": casa}):
            with mock.patch.object(RR, "remoto", side_effect=lambda n, o, timeout: RR._sale_local(o, timeout)):
                sin = RR.medir_nodo("maggabox")
                ruta = os.path.join(casa, "StarSeed-almacen", "arsenal", "blender", "blender")
                os.makedirs(os.path.dirname(ruta))
                with open(ruta, "w") as f:
                    f.write("#!/bin/sh\n")
                os.chmod(ruta, 0o755)
                con = RR.medir_nodo("maggabox")
        self.assertGreater(sin["ram_libre_mb"], 0)
        self.assertEqual((sin["blender"], con["blender"]), (False, True))

    def test_main_auto_no_prueba_nodos_no_aptos(self):
        probados = []

        def render(nodo, *a, **k):
            probados.append(nodo)
            return False, {"ok": False, "error": "falla"}

        with mock.patch.object(RR, "medir_nodo", side_effect=lambda n: {
                "alcanzable": n != "mac", "ram_libre_mb": 6000, "blender": n == "maggabox", "procesos": []}), \
                mock.patch.object(RP, "render_en_nodo", side_effect=render), \
                mock.patch.object(RP, "delegar_a_remoto", side_effect=render), \
                contextlib.redirect_stdout(io.StringIO()) as out:
            rc = RP.main(["motor.py", "spec.json", "salida", "--nodo", "auto"])
        self.assertEqual((rc, probados), (1, ["maggabox"]))
        self.assertFalse(json.loads(out.getvalue())["ok"])

    def test_hilos_del_a1_caben_en_sus_dos_nucleos(self):
        self.assertLessEqual(RR.LIMITES_NODO["a1"]["hilos"], 2)


if __name__ == "__main__":
    unittest.main()
