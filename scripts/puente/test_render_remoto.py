"""Pruebas de render remoto (NOD1206 · SOL1206A): 18 pruebas con dobles, sin red ni Blender real."""
import importlib.util
import json
import os
import sys
import tempfile
import time
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
ARSENAL = os.path.join(AQUI, "..", "arsenal")


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


RR = _cargar("render_remoto", os.path.join(ARSENAL, "render_remoto.py"))


class SeleccionarNodo(unittest.TestCase):
    """seleccionar_nodo: elige maggabox → a1 → mac según disponibilidad y RAM."""

    def test_prefiere_maggabox_cuando_cumple(self):
        nodos = {
            "maggabox": {"alcanzable": True, "ram_libre_mb": 3000, "clave": "Blender", "procesos": []},
            "a1": {"alcanzable": True, "ram_libre_mb": 6000, "clave": "Blender", "procesos": []},
            "mac": {"alcanzable": True, "ram_libre_mb": 4000, "clave": "Blender", "procesos": []},
        }
        elegido, _ = RR.seleccionar_nodo(nodos, ram_min_mb=1400)
        self.assertEqual(elegido, "maggabox")

    def test_fallback_a_a1_si_maggabox_no_cumple(self):
        nodos = {
            "maggabox": {"alcanzable": True, "ram_libre_mb": 500, "clave": "Blender", "procesos": []},
            "a1": {"alcanzable": True, "ram_libre_mb": 6000, "clave": "Blender", "procesos": []},
            "mac": {"alcanzable": True, "ram_libre_mb": 4000, "clave": "Blender", "procesos": []},
        }
        elegido, _ = RR.seleccionar_nodo(nodos, ram_min_mb=1400)
        self.assertEqual(elegido, "a1")

    def test_fallback_a_mac_como_ultimo_recurso(self):
        nodos = {
            "maggabox": {"alcanzable": False, "ram_libre_mb": 0},
            "a1": {"alcanzable": False, "ram_libre_mb": 0},
            "mac": {"alcanzable": True, "ram_libre_mb": 4000, "clave": "Blender", "procesos": []},
        }
        elegido, _ = RR.seleccionar_nodo(nodos, ram_min_mb=1400)
        self.assertEqual(elegido, "mac")

    def test_devuelve_none_si_nadie_cumple_ram(self):
        nodos = {
            "maggabox": {"alcanzable": True, "ram_libre_mb": 500, "clave": "Blender", "procesos": []},
            "a1": {"alcanzable": True, "ram_libre_mb": 600, "clave": "Blender", "procesos": []},
            "mac": {"alcanzable": True, "ram_libre_mb": 700, "clave": "Blender", "procesos": []},
        }
        elegido, msg = RR.seleccionar_nodo(nodos, ram_min_mb=1400)
        self.assertIsNone(elegido)
        self.assertIn("no hay nodo libre", msg)

    def test_respeta_ram_min_mb_personalizado(self):
        nodos = {
            "maggabox": {"alcanzable": True, "ram_libre_mb": 2000, "clave": "Blender", "procesos": []},
            "a1": {"alcanzable": True, "ram_libre_mb": 6000, "clave": "Blender", "procesos": []},
        }
        elegido, _ = RR.seleccionar_nodo(nodos, ram_min_mb=2500)
        self.assertEqual(elegido, "a1")


class VerificarBlender(unittest.TestCase):
    """verificar_blender_maggabox: comprueba existencia y ejecutabilidad."""

    def test_existe_y_ejecutable(self):
        with tempfile.TemporaryDirectory() as d:
            blender = os.path.join(d, "blender")
            with open(blender, "w") as f:
                f.write("#!/bin/sh\necho ok")
            os.chmod(blender, 0o755)
            ok, msg = RR.verificar_blender_maggabox(blender)
            self.assertTrue(ok)
            self.assertEqual(msg, "Blender disponible")

    def test_no_existe_falla(self):
        ok, msg = RR.verificar_blender_maggabox("/ruta/inexistente/blender")
        self.assertFalse(ok)
        self.assertIn("no existe", msg)

    def test_no_ejecutable_falla(self):
        with tempfile.TemporaryDirectory() as d:
            blender = os.path.join(d, "blender")
            with open(blender, "w") as f:
                f.write("no executable")
            ok, msg = RR.verificar_blender_maggabox(blender)
            self.assertFalse(ok)
            self.assertIn("no es ejecutable", msg)


class Validaciones(unittest.TestCase):
    """validar_ruta_salida, validar_formato, validar_spec."""

    def test_ruta_salida_rechaza_caracteres_peligrosos(self):
        for p in ['"', "'", "`", ";", "\n", "$", "(", ")", "import", "exec", "eval"]:
            with self.assertRaises(ValueError):
                RR.validar_ruta_salida(f"salida{p}.png")

    def test_ruta_salida_acepta_seguras(self):
        self.assertEqual(RR.validar_ruta_salida("salida/frame_001.png"), "salida/frame_001.png")
        self.assertEqual(RR.validar_ruta_salida("out_####.png"), "out_####.png")

    def test_formato_acepta_validos(self):
        for f in RR.FORMATOS_VALIDOS:
            self.assertEqual(RR.validar_formato(f), f)

    def test_formato_rechaza_invalidos(self):
        with self.assertRaises(ValueError):
            RR.validar_formato("21:9")
        with self.assertRaises(ValueError):
            RR.validar_formato("")

    def test_spec_carga_y_valida_campos_requeridos(self):
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump({"escena": "scene.blend", "frame_inicio": 1, "frame_fin": 10, "motor": "CYCLES"}, f)
            spec_path = f.name
        try:
            spec = RR.validar_spec(spec_path)
            self.assertEqual(spec["motor"], "CYCLES")
            self.assertEqual(spec["frame_inicio"], 1)
        finally:
            os.unlink(spec_path)

    def test_spec_rechaza_campos_faltantes(self):
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump({"escena": "scene.blend", "frame_inicio": 1}, f)
            spec_path = f.name
        try:
            with self.assertRaises(ValueError) as ctx:
                RR.validar_spec(spec_path)
            self.assertIn("falta campo", str(ctx.exception))
        finally:
            os.unlink(spec_path)

    def test_spec_rechaza_motor_invalido(self):
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump({"escena": "s.blend", "frame_inicio": 1, "frame_fin": 5, "motor": "INVALID"}, f)
            spec_path = f.name
        try:
            with self.assertRaises(ValueError) as ctx:
                RR.validar_spec(spec_path)
            self.assertIn("Motor inválido", str(ctx.exception))
        finally:
            os.unlink(spec_path)


class PrepararCopia(unittest.TestCase):
    """preparar_copia_necessaria: lista archivos a copiar al nodo."""

    def test_lista_spec_motor_y_cache_si_existe(self):
        with tempfile.TemporaryDirectory() as d:
            spec = os.path.join(d, "spec.json")
            motor = os.path.join(d, "motor.py")
            cache = os.path.join(d, "polyhaven")
            open(spec, "w").close()
            open(motor, "w").close()
            open(cache, "w").close()
            archivos, err = RR.preparar_copia_necessaria(spec, motor, cache, "scene.blend")
            self.assertIsNone(err)
            self.assertEqual(set(archivos), {"spec.json", "motor.py", "polyhaven"})

    def test_falla_si_spec_no_existe(self):
        with tempfile.TemporaryDirectory() as d:
            motor = os.path.join(d, "motor.py")
            open(motor, "w").close()
            archivos, err = RR.preparar_copia_necessaria("/nonexistent/spec.json", motor, "", "s.blend")
            self.assertEqual(archivos, [])
            self.assertIn("no existe", err)


class Remoto(unittest.TestCase):
    """remoto(): ejecuta órdenes en nodo remoto (dobles para mac/maggabox/a1)."""

    def test_mac_ejecuta_local(self):
        rc, out = RR._sale_local("echo hola", timeout=5)
        self.assertEqual(rc, 0)
        self.assertIn("hola", out)

    def test_mac_falla_con_timeout(self):
        rc, out = RR._sale_local("sleep 10", timeout=1)
        self.assertNotEqual(rc, 0)


class EjecutarRenderRemoto(unittest.TestCase):
    """ejecutar_render_remoto: flujo completo con dobles en remoto()."""

    def setUp(self):
        self.spec_data = {
            "escena": "scene.blend",
            "frame_inicio": 1,
            "frame_fin": 3,
            "motor": "CYCLES",
            "salida": "out_####.png",
        }
        self.motor_py = "#!/usr/bin/env python3\nprint('render ok')\n"

    def test_exito_con_doble_remoto_mac(self):
        with tempfile.TemporaryDirectory() as d:
            spec_path = os.path.join(d, "spec.json")
            motor_path = os.path.join(d, "motor.py")
            with open(spec_path, "w") as f:
                json.dump(self.spec_data, f)
            with open(motor_path, "w") as f:
                f.write(self.motor_py)

            # Parchear remoto para simular éxito
            original_remoto = RR.remoto
            original_copiar_desde = RR.copiar_desde_nodo
            llamadas = []

            def remoto_mock(nodo, orden, timeout=40):
                llamadas.append((nodo, orden))
                if "mkdir" in orden or "blender" in orden:
                    return 0, "Render finished\nSaved: out_0001.png"
                if "find" in orden:
                    return 0, "/home/user/salida/out_0001.png\n/home/user/salida/out_0002.png\n/home/user/salida/out_0003.png"
                if "cat" in orden:
                    return 0, "Blender log content"
                return 0, ""

            def copiar_desde_mock(nodo, ruta_remota, ruta_local, timeout=120):
                return 0, ""

            RR.remoto = remoto_mock
            RR.copiar_desde_nodo = copiar_desde_mock
            try:
                ok, info = RR.ejecutar_render_remoto(
                    nodo="mac",
                    carpeta_taller=d,
                    spec_path=spec_path,
                    motor_py_path=motor_path,
                    formato="16:9",
                )
                self.assertTrue(ok)
                self.assertEqual(info["motor"], "CYCLES")
                self.assertEqual(len(info["salida"]), 3)
                self.assertEqual(info["fotogramas"], [1, 2, 3])
            finally:
                RR.remoto = original_remoto
                RR.copiar_desde_nodo = original_copiar_desde

    def test_fallo_blender_devuelve_error(self):
        with tempfile.TemporaryDirectory() as d:
            spec_path = os.path.join(d, "spec.json")
            motor_path = os.path.join(d, "motor.py")
            with open(spec_path, "w") as f:
                json.dump(self.spec_data, f)
            with open(motor_path, "w") as f:
                f.write(self.motor_py)

            original_remoto = RR.remoto

            def remoto_falla(nodo, orden, timeout=40):
                if "blender" in orden:
                    return 1, "Error: CUDA out of memory"
                return 0, ""

            RR.remoto = remoto_falla
            try:
                ok, info = RR.ejecutar_render_remoto(
                    nodo="mac", carpeta_taller=d, spec_path=spec_path, motor_py_path=motor_path
                )
                self.assertFalse(ok)
                self.assertIn("Blender falló", info["error"])
                self.assertEqual(info["error"], "Blender falló con código 1")
            finally:
                RR.remoto = original_remoto

    def test_traer_resultados_busca_png_y_log(self):
        with tempfile.TemporaryDirectory() as d:
            # Simular estructura remota traída localmente
            salida_local = os.path.join(d, "salida")
            os.makedirs(salida_local)
            open(os.path.join(salida_local, "frame_001.png"), "w").close()
            open(os.path.join(salida_local, "frame_002.png"), "w").close()
            with open(os.path.join(salida_local, "render.log"), "w") as f:
                f.log = "Render log"

            original_traer = RR.traer_archivos_remoto

            def traer_mock(nodo, origen, destino):
                import shutil
                shutil.copytree(salida_local, destino, dirs_exist_ok=True)
                return 0, ""

            RR.traer_archivos_remoto = traer_mock
            try:
                archivos, err = RR.traer_resultados("mac", "~/salida", os.path.join(d, "local_salida"))
                self.assertIsNone(err)
                self.assertEqual(len(archivos), 3)  # 2 png + 1 log
                self.assertTrue(any(f.endswith(".log") for f in archivos))
            finally:
                RR.traer_archivos_remoto = original_traer

    def test_no_crea_tar_en_directorio_actual(self):
        raiz_repo = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        antes = [f for f in os.listdir(raiz_repo) if f.startswith("render_assets_") and f.endswith(".tar.gz")]
        with tempfile.TemporaryDirectory() as d:
            spec_path = os.path.join(d, "spec.json")
            motor_path = os.path.join(d, "motor.py")
            with open(spec_path, "w") as f:
                json.dump(self.spec_data, f)
            with open(motor_path, "w") as f:
                f.write(self.motor_py)

            original_remoto = RR.remoto
            original_copiar_desde = RR.copiar_desde_nodo
            original_copiar_a = RR.copiar_a_nodo
            original_copiar_a_nodo = RR.copiar_a_nodo

            def remoto_mock(nodo, orden, timeout=40):
                if "mkdir" in orden or "blender" in orden:
                    return 0, "Render finished\nSaved: out_0001.png"
                if "find" in orden:
                    return 0, "/home/user/salida/out_0001.png"
                if "cat" in orden:
                    return 0, "Blender log"
                return 0, ""

            def copiar_desde_mock(nodo, ruta_remota, ruta_local, timeout=120):
                return 0, ""

            def copiar_a_mock(nodo, ruta_local, ruta_remota, timeout=60):
                return 0, ""

            RR.remoto = remoto_mock
            RR.copiar_desde_nodo = copiar_desde_mock
            RR.copiar_a_nodo = copiar_a_mock
            try:
                ok, info = RR.ejecutar_render_remoto(
                    nodo="mac",
                    carpeta_taller=d,
                    spec_path=spec_path,
                    motor_py_path=motor_path,
                    formato="16:9",
                )
                self.assertTrue(ok)
                despues = [f for f in os.listdir(raiz_repo) if f.startswith("render_assets_") and f.endswith(".tar.gz")]
                nuevos = set(despues) - set(antes)
                self.assertEqual(nuevos, set(), f"No debe crear render_assets_*.tar.gz en el directorio raíz del repo: {nuevos}")
            finally:
                RR.remoto = original_remoto
                RR.copiar_desde_nodo = original_copiar_desde
                RR.copiar_a_nodo = original_copiar_a


class IntegracionRenderPreviz(unittest.TestCase):
    """Integración con render_previz.py: --nodo auto y delegación."""

    def test_seleccionar_nodo_auto_usa_render_remoto(self):
        RP = _cargar("render_previz", os.path.join(ARSENAL, "render_previz.py"))

        with tempfile.TemporaryDirectory() as d:
            spec_path = os.path.join(d, "spec.json")
            motor_path = os.path.join(d, "motor.py")
            with open(spec_path, "w") as f:
                json.dump({"escena": "s.blend", "frame_inicio": 1, "frame_fin": 1, "motor": "CYCLES"}, f)
            with open(motor_path, "w") as f:
                f.write("print('ok')")

            # Parchear RP.RR.remoto (el módulo que usa render_previz internamente)
            original_remoto = RP.RR.remoto

            def remoto_mock(nodo, orden, timeout=5):
                if orden == "echo test":
                    if nodo == "maggabox":
                        return 0, "ok"
                    return 1, "unreachable"
                return 0, ""

            RP.RR.remoto = remoto_mock
            try:
                nodo, msg = RP.seleccionar_nodo_auto(motor_path, spec_path)
                self.assertEqual(nodo, "maggabox")
                self.assertEqual(msg, "cumple requisitos")
            finally:
                RP.RR.remoto = original_remoto

    def test_delegar_a_remoto_llama_render_remoto_py(self):
        RP = _cargar("render_previz", os.path.join(ARSENAL, "render_previz.py"))

        with tempfile.TemporaryDirectory() as d:
            spec_path = os.path.join(d, "spec.json")
            motor_path = os.path.join(d, "motor.py")
            salida = os.path.join(d, "salida")
            with open(spec_path, "w") as f:
                json.dump({"escena": "s.blend", "frame_inicio": 1, "frame_fin": 1, "motor": "CYCLES"}, f)
            with open(motor_path, "w") as f:
                f.write("print('ok')")

            original_run = RP.subprocess.run
            llamadas = []

            def run_mock(cmd, **kwargs):
                llamadas.append(cmd)
                class R:
                    returncode = 0
                    stdout = json.dumps({"ok": True, "salida": ["/tmp/out.png"], "segundos": 5})
                return R()

            RP.subprocess.run = run_mock
            try:
                ok, info = RP.delegar_a_remoto("maggabox", motor_path, spec_path, salida, "borrador")
                self.assertTrue(ok)
                self.assertEqual(info["nodo_delega"], "maggabox")
                self.assertTrue(any("render_remoto.py" in " ".join(c) for c in llamadas))
            finally:
                RP.subprocess.run = original_run


class EspaciosDedicadosRender(unittest.TestCase):
    """Espacios de tipo render usan REQUISITOS_RENDER y nodos ordenados."""

    def test_espacio_render_usa_requisitos_mas_estrictos(self):
        ED = _cargar("espacios_dedicados", os.path.join(AQUI, "espacios_dedicados.py"))
        s = ED.nueva("Render prueba", "render_remoto.py ...", tipo="render", t=0)
        self.assertEqual(s["requisitos"]["carga_max"], 6.0)
        self.assertEqual(s["requisitos"]["ram_libre_min_mb"], 2000)
        self.assertEqual(s["requisitos"]["swap_max_pct"], 80)
        self.assertEqual(s["nodos"], ["maggabox", "a1", "mac"])

    def test_espacio_render_tiene_ordenes_por_nodo(self):
        ED = _cargar("espacios_dedicados", os.path.join(AQUI, "espacios_dedicados.py"))
        ordenes = {"maggabox": "cmd1", "a1": "cmd2", "mac": "cmd3"}
        s = ED.nueva("Render prueba", "default", tipo="render", t=0, ordenes=ordenes)
        self.assertEqual(s["ordenes"], ordenes)

    def test_decidir_bloquea_dos_blender_en_mismo_nodo(self):
        ED = _cargar("espacios_dedicados", os.path.join(AQUI, "espacios_dedicados.py"))
        BIEN = {"alcanzable": True, "carga": 1.0, "nucleos": 4, "presion": 0, "swap_pct": 10.0,
                "ram_libre_mb": 3000, "procesos": [], "conversando": False}
        t = 1000.0
        # Solo maggabox disponible: el segundo render debe esperar (cediendo o pendiente)
        s1 = ED.nueva("Render A", "cmd", tipo="render", t=t, id="R1", nodos=["maggabox"])
        s2 = ED.nueva("Render B", "cmd", tipo="render", t=t + 10, id="R2", nodos=["maggabox"])
        sol, acc, ret = ED.decidir(t + 60, [s1, s2], {"maggabox": BIEN})
        estados = {x["id"]: x["estado"] for x in sol}
        # Solo uno en_curso en maggabox; el otro espera
        self.assertEqual(sum(1 for e in estados.values() if e == "en_curso"), 1)
        self.assertIn(estados["R2"], ("cediendo", "pendiente"))


if __name__ == "__main__":
    unittest.main()