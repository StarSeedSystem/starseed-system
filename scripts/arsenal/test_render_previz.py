"""Pruebas del guardián de previz (RRM1206A): paquete para el nodo, CYCLES sin GPU y fotograma clave.

Sin red y sin Blender: el `run` del subprocess y la sonda del nodo van simulados.
"""
import importlib.util
import json
import os
import tempfile
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


RP = _cargar("render_previz", os.path.join(AQUI, "render_previz.py"))


def _idx_render(orden):
    """Posición del binario render_remoto.py dentro de la orden."""
    return next(i for i, arg in enumerate(orden) if "render_remoto.py" in arg)


def _taller(d, spec=None, escena=False):
    """Crea un taller de previz: motor.py, specs/panel.json y, si se pide, la escena."""
    specs = os.path.join(d, "specs")
    os.makedirs(specs, exist_ok=True)
    motor_path = os.path.join(d, "motor.py")
    with open(motor_path, "w") as f:
        f.write("# motor de prueba\nprint('render')\n")
    datos = spec if spec is not None else {
        "escena": "escena.blend", "frame_inicio": 1, "frame_fin": 10,
        "motor": "CYCLES", "salida": "cuadros/c_####.png", "formato": "16:9"}
    spec_path = os.path.join(specs, "panel.json")
    with open(spec_path, "w") as f:
        json.dump(datos, f)
    if escena:
        with open(os.path.join(specs, "escena.blend"), "w") as f:
            f.write("blend")
    return motor_path, spec_path


class ValidarEntrada(unittest.TestCase):
    """validar_entrada: el guardián no gasta un nodo con una entrada rota."""

    def test_motor_que_no_existe_falla(self):
        ok, motivo = RP.validar_entrada("/no/existe/motor.py", "/no/existe/spec.json")
        self.assertFalse(ok)
        self.assertIn("motor", motivo)

    def test_spec_ilegible_falla(self):
        with tempfile.TemporaryDirectory() as d:
            motor, _ = _taller(d)
            ok, motivo = RP.validar_entrada(motor, os.path.join(d, "nada.json"))
            self.assertFalse(ok)
            self.assertIn("spec", motivo)

    def test_entrada_completa_pasa(self):
        with tempfile.TemporaryDirectory() as d:
            motor, spec = _taller(d)
            ok, motivo = RP.validar_entrada(motor, spec)
            self.assertTrue(ok, motivo)


class MotorParaNodo(unittest.TestCase):
    """motor_para_nodo: EEVEE no arranca sin pantalla ni GPU; en la Maggabox va CYCLES."""

    def test_eevee_pasa_a_cycles_en_un_nodo_sin_gpu(self):
        self.assertEqual(RP.motor_para_nodo("maggabox", "EEVEE", lambda n, o, timeout=5: (0, "cpu")), "CYCLES")

    def test_eevee_se_mantiene_si_el_nodo_tiene_gpu(self):
        self.assertEqual(RP.motor_para_nodo("a1", "EEVEE", lambda n, o, timeout=5: (0, "gpu")), "EEVEE")

    def test_cycles_no_se_toca(self):
        self.assertEqual(RP.motor_para_nodo("maggabox", "CYCLES", lambda n, o, timeout=5: (0, "cpu")), "CYCLES")


class PrepararPaquete(unittest.TestCase):
    """preparar_paquete: al nodo solo le llegan archivos y nombres, nunca rutas de la Mac."""

    def test_el_paquete_lleva_motor_spec_y_escena(self):
        with tempfile.TemporaryDirectory() as d:
            motor, spec = _taller(d, escena=True)
            destino = os.path.join(d, "paquete")
            ok, paquete = RP.preparar_paquete(motor, spec, destino, "borrador")
            self.assertTrue(ok, paquete)
            self.assertTrue(os.path.isfile(os.path.join(destino, "motor.py")))
            self.assertTrue(os.path.isfile(os.path.join(destino, "escena.blend")))
            self.assertTrue(os.path.isfile(os.path.join(destino, "spec.json")))

    def test_el_spec_del_paquete_no_tiene_rutas_de_la_mac(self):
        with tempfile.TemporaryDirectory() as d:
            datos = {"escena": "/Users/alex/taller/specs/escena.blend", "motor": "EEVEE",
                     "salida": "/Users/alex/taller/salida/c_####.png", "frame_inicio": 1, "frame_fin": 3}
            motor, spec = _taller(d, spec=datos)
            ok, paquete = RP.preparar_paquete(motor, spec, os.path.join(d, "paquete"), "borrador")
            self.assertTrue(ok, paquete)
            with open(paquete["spec"], encoding="utf-8") as f:
                enviado = json.load(f)
            self.assertEqual(enviado["escena"], "escena.blend")
            self.assertEqual(enviado["salida"], "c_####.png")
            self.assertEqual(enviado["modo"], "borrador")

    def test_el_motor_del_paquete_es_el_que_le_pasaron(self):
        with tempfile.TemporaryDirectory() as d:
            motor, spec = _taller(d)
            destino = os.path.join(d, "paquete")
            ok, _ = RP.preparar_paquete(motor, spec, destino, "borrador")
            self.assertTrue(ok)
            with open(os.path.join(destino, "motor.py"), encoding="utf-8") as f:
                self.assertIn("motor de prueba", f.read())


class DelegarARemoto(unittest.TestCase):
    """delegar_a_remoto: el nodo recibe el paquete y el guardián se queda con el fotograma."""

    def _delegar(self, d, motor, spec, salida, stdout, remoto=(0, "cpu")):
        llamadas, vistos, enviados = [], [], []

        def run_falso(orden, **kw):
            llamadas.append(orden)
            carpeta = orden[_idx_render(orden) + 2]
            vistos.append(sorted(os.listdir(carpeta)))
            with open(os.path.join(carpeta, "spec.json"), encoding="utf-8") as f:
                enviados.append(json.load(f))

            class R:
                returncode = 0
                stdout = texto

            return R()

        texto = stdout
        original_run, original_remoto = RP.subprocess.run, RP.RR.remoto
        RP.subprocess.run = run_falso
        RP.RR.remoto = lambda nodo, orden, timeout=5: remoto
        try:
            return RP.delegar_a_remoto("maggabox", motor, spec, salida, "borrador"), llamadas, vistos, enviados
        finally:
            RP.subprocess.run = original_run
            RP.RR.remoto = original_remoto

    def test_delega_el_paquete_y_trae_el_fotograma(self):
        with tempfile.TemporaryDirectory() as d:
            motor, spec = _taller(d, escena=True)
            salida = os.path.join(d, "salida")
            png = os.path.join(d, "render", "panel_16x9_medio_0001.png")
            os.makedirs(os.path.dirname(png))
            with open(png, "wb") as f:
                f.write(b"png")
            (ok, info), llamadas, vistos, enviados = self._delegar(
                d, motor, spec, salida, json.dumps({"ok": True, "salida": [png], "segundos": 12}))
            self.assertTrue(ok, info)
            orden = llamadas[0]
            self.assertIn("maggabox", orden)
            carpeta = orden[_idx_render(orden) + 2]
            self.assertEqual(os.path.dirname(orden[_idx_render(orden) + 3]), carpeta)
            self.assertIn("motor.py", vistos[0])
            self.assertIn("spec.json", vistos[0])
            self.assertTrue(os.path.isfile(os.path.join(salida, "panel_16x9_medio_0001.png")))
            self.assertEqual(info["png"], os.path.join(salida, "panel_16x9_medio_0001.png"))

    def test_el_nodo_sin_gpu_recibe_cycles(self):
        with tempfile.TemporaryDirectory() as d:
            motor, spec = _taller(d, spec={"escena": "escena.blend", "motor": "EEVEE",
                                            "frame_inicio": 1, "frame_fin": 2})
            (ok, info), llamadas, vistos, enviados = self._delegar(
                d, motor, spec, os.path.join(d, "salida"), json.dumps({"ok": True, "salida": []}))
            self.assertTrue(ok, info)
            self.assertEqual(enviados[0]["motor"], "CYCLES")

    def test_el_error_del_nodo_se_propaga(self):
        with tempfile.TemporaryDirectory() as d:
            motor, spec = _taller(d)
            (ok, info), _, _, _ = self._delegar(
                d, motor, spec, os.path.join(d, "salida"), json.dumps({"ok": False, "error": "Blender falló con código 1"}))
            self.assertFalse(ok)
            self.assertIn("Blender falló", info["error"])


class FotogramaClave(unittest.TestCase):
    """elegir_png_clave: el fotograma clave es el 16:9 del medio."""

    def test_prefiere_el_16x9_del_medio(self):
        with tempfile.TemporaryDirectory() as d:
            otro = os.path.join(d, "p_0001.png")
            clave = os.path.join(d, "p_16x9_medio.png")
            for f in (otro, clave):
                with open(f, "w") as h:
                    h.write("x")
            self.assertEqual(RP.elegir_png_clave([otro, clave]), clave)

    def test_sin_fotogramas_devuelve_none(self):
        self.assertIsNone(RP.elegir_png_clave([]))


if __name__ == "__main__":
    unittest.main()
