"""Pruebas de quitar_silencios.py (auto-editor simulado; una de verdad si está instalado)."""
import contextlib, io, json, os, subprocess, sys, tempfile, unittest, wave
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import quitar_silencios as qs


class Falso:
    def __init__(self, rc=0, error=""):
        self.rc, self.error, self.llamadas = rc, error, []

    def __call__(self, args):
        self.llamadas.append(args)
        if args[1] == "info":
            d = 10.0 if args[2].endswith("mi video.mp4") else 7.5
            return subprocess.CompletedProcess(args, 0, json.dumps({args[2]: {"container": {"duration": d}}}), "")
        if self.rc == 0:
            with open(args[args.index("-o") + 1], "w") as f:
                f.write("nuevo")
        return subprocess.CompletedProcess(args, self.rc, "", self.error)


class QuitarSilencios(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name
        self.video = self.crear("mi video.mp4", "original")

    def crear(self, nombre, texto):
        ruta = os.path.join(self.dir, nombre)
        with open(ruta, "w") as f:
            f.write(texto)
        return ruta

    def leer(self, ruta):
        with open(ruta) as f:
            return f.read()

    def quitar(self, falso, **kw):
        return qs.quitar_silencios(self.video, programa="ae", ejecutar=falso, **kw)

    def test_archivo_nuevo_con_duraciones_y_opciones(self):
        falso = Falso()
        r = self.quitar(falso, margen=0.5, umbral=0.1)
        self.assertTrue(r["ok"])
        self.assertEqual(os.path.basename(r["salida"]), "mi video-sin-silencios.mp4")
        self.assertEqual((r["antes_s"], r["despues_s"]), (10.0, 7.5))
        self.assertIn("antes 10.0 s · después 7.5 s", r["mensaje"])
        self.assertEqual(falso.llamadas[0][1:6], [self.video, "--margin", "0.5s", "--edit", "audio:threshold=0.1"])
        self.assertEqual(self.leer(self.video), "original")

    def test_no_pisa_lo_que_ya_existe(self):
        previo = self.crear("mi video-sin-silencios.mp4", "previo")
        r = self.quitar(Falso())
        self.assertTrue(r["salida"].endswith("-sin-silencios-2.mp4"))
        self.assertEqual(self.leer(previo), "previo")

    def test_si_falla_no_deja_restos(self):
        r = self.quitar(Falso(rc=1, error="\x1b[31mError! Timeline is empty, nothing to do.\x1b[0m"))
        self.assertFalse(r["ok"])
        self.assertIn("umbral más bajo", r["mensaje"])
        self.assertEqual(os.listdir(self.dir), ["mi video.mp4"])

    def test_sin_programa_lo_explica_y_no_falla(self):
        salida = io.StringIO()
        with mock.patch.object(qs, "buscar_programa", return_value=None), contextlib.redirect_stdout(salida):
            self.assertEqual(qs.main([self.video]), 0)
        self.assertIn("45 MB", salida.getvalue())
        self.assertIn("otro aparato", salida.getvalue())

    def test_entradas_no_validas_no_ejecutan_nada(self):
        falso = Falso()
        self.assertFalse(self.quitar(falso, umbral=2)["ok"])
        self.assertFalse(self.quitar(falso, margen=-1)["ok"])
        self.assertFalse(qs.quitar_silencios(self.video + "x", programa="ae", ejecutar=falso)["ok"])
        self.assertEqual(falso.llamadas, [])

    @unittest.skipUnless(qs.buscar_programa(), "auto-editor no instalado")
    def test_real_recorta_el_silencio(self):
        audio = os.path.join(self.dir, "voz.wav")
        with wave.open(audio, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(8000)
            tono = b"\x00\x40\x00\xc0" * 4000  # 1 s de sonido
            w.writeframes(tono * 2 + b"\x00\x00" * 16000 + tono * 2)
        r = qs.quitar_silencios(audio)
        self.assertTrue(r["ok"], r["mensaje"])
        self.assertAlmostEqual(r["antes_s"], 6.0, delta=0.2)
        self.assertLess(r["despues_s"], 5.0)


if __name__ == "__main__":
    unittest.main()
