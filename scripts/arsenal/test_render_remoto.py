"""Tests for render_remoto.py - Blender render without interface to Maggabox (SOL1206A)."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import render_remoto as RR


class SeleccionNodo(unittest.TestCase):
    def test_preferencia_maggabox_para_render(self):
        nodos = {
            "mac": {"ram_libre_mb": 4000, "clave": "Blender", "alcanzable": True, "procesos": []},
            "maggabox": {"ram_libre_mb": 2800, "clave": "Blender", "alcanzable": True, "procesos": []},
            "a1": {"ram_libre_mb": 6000, "clave": "Blender", "alcanzable": True, "procesos": []},
        }
        elegido, motivo = RR.seleccionar_nodo(nodos, ram_min_mb=1500)
        self.assertEqual(elegido, "maggabox")

    def test_falla_si_ram_insuficiente(self):
        nodos = {
            "mac": {"ram_libre_mb": 500, "clave": "Blender", "alcanzable": True},
            "maggabox": {"ram_libre_mb": 300, "clave": "Blender", "alcanzable": True},
        }
        elegido, motivo = RR.seleccionar_nodo(nodos, ram_min_mb=1500)
        self.assertIsNone(elegido)

    def test_falla_si_sin_blender_en_nodo(self):
        nodos = {
            "mac": {"ram_libre_mb": 4000, "clave": "Blender", "alcanzable": True, "procesos": ["Blender"]},
            "maggabox": {"ram_libre_mb": 2800, "clave": "Blender", "alcanzable": True, "procesos": []},
        }
        elegido, motivo = RR.seleccionar_nodo(nodos, ram_min_mb=1500)
        self.assertEqual(elegido, "maggabox")

    def test_prioriza_maggabox_con_preferir_true(self):
        nodos = {
            "mac": {"ram_libre_mb": 4000, "clave": "Blender", "alcanzable": True, "procesos": []},
            "maggabox": {"ram_libre_mb": 2800, "clave": "Blender", "alcanzable": True, "procesos": []},
        }
        elegido, _ = RR.seleccionar_nodo(nodos, ram_min_mb=1500, preferir_maggabox=True)
        self.assertEqual(elegido, "maggabox")


class VerificarBlender(unittest.TestCase):
    def test_verificacion_blender_maggabox_existe(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "blender")
            with open(path, "w") as f:
                f.write("#!/bin/bash\necho 'test'\n")
            os.chmod(path, 0o755)
            ok, msg = RR.verificar_blender_maggabox(path)
            self.assertTrue(ok)

    def test_verificacion_blender_maggabox_falla_si_no_existe(self):
        ok, msg = RR.verificar_blender_maggabox("/ruta/inexistente/blender")
        self.assertFalse(ok)
        self.assertIn("no existe", msg)


class PrepararRender(unittest.TestCase):
    def test_prepara_copia_los_archivos_necesarios(self):
        with tempfile.TemporaryDirectory() as tmp:
            spec = {
                "escena": "test.blend",
                "frame_inicio": 1,
                "frame_fin": 10,
                "motor": "CYCLES",
                "salida": "/tmp/out",
            }
            spec_path = os.path.join(tmp, "spec.json")
            with open(spec_path, "w") as f:
                json.dump(spec, f)

            motor_py = os.path.join(tmp, "motor.py")
            with open(motor_py, "w") as f:
                f.write("#!/usr/bin/env python3\nprint('motor')\n")

            cache_dir = os.path.join(tmp, "cache")
            os.makedirs(cache_dir, exist_ok=True)

            archivos, error = RR.preparar_copia_necessaria(
                spec_path=spec_path,
                motor_py_path=motor_py,
                cache_path=cache_dir,
                escena="test.blend"
            )
            self.assertIsNone(error)
            self.assertIn("spec.json", archivos)
            self.assertIn("motor.py", archivos)
            self.assertIn("cache", archivos)

    def test_falla_si_spec_faltante(self):
        with tempfile.TemporaryDirectory() as tmp:
            motor_py = os.path.join(tmp, "motor.py")
            with open(motor_py, "w") as f:
                f.write("#!/usr/bin/env python3\nprint('motor')\n")

            archivos, error = RR.preparar_copia_necessaria(
                spec_path="/ruta/no/existente/spec.json",
                motor_py_path=motor_py,
                cache_path="/tmp/cache",
                escena="test.blend"
            )
            self.assertIsNotNone(error)
            self.assertIn("spec.json", error)


class EjecutarRender(unittest.TestCase):
    def test_ejecuta_blender_remoto_correctamente(self):
        with tempfile.TemporaryDirectory() as tmp:
            spec = {
                "escena": "test.blend",
                "frame_inicio": 1,
                "frame_fin": 5,
                "motor": "CYCLES",
                "salida": "out_####.png",
                "formato": "16:9"
            }
            spec_path = os.path.join(tmp, "spec.json")
            with open(spec_path, "w") as f:
                json.dump(spec, f)

            motor_py = os.path.join(tmp, "motor.py")
            with open(motor_py, "w") as f:
                f.write("#!/usr/bin/env python3\nimport bpy\nbpy.context.scene.render.engine = 'CYCLES'\n")

            with mock.patch.object(RR, "remoto") as mock_remoto, \
                 mock.patch.object(RR, "copiar_a_nodo") as mock_copiar_a, \
                 mock.patch.object(RR, "copiar_desde_nodo") as mock_copiar_desde:

                mock_copiar_a.return_value = (0, "")
                mock_copiar_desde.return_value = (0, "")

                mock_remoto.side_effect = [
                    (0, "ok"),           # verificar blender existe (test -x)
                    (0, "salida=1234\n"), # orden principal
                    (0, "/home/user/salida/out_0001.png\n"),  # find png
                    (0, "render log content"),  # cat log
                ]

                ok, info = RR.ejecutar_render_remoto(
                    nodo="maggabox",
                    carpeta_taller=tmp,
                    spec_path=spec_path,
                    motor_py_path=motor_py,
                    formato="16:9"
                )

                self.assertTrue(ok)
                self.assertIn("salida", info)
                self.assertIn("registro", info)
                self.assertEqual(info["formato"], "16:9")

    def test_falla_si_remoto_devuelve_error(self):
        with tempfile.TemporaryDirectory() as tmp:
            spec = {
                "escena": "test.blend",
                "frame_inicio": 1,
                "frame_fin": 100,
                "motor": "CYCLES",
                "salida": "out_####.png",
                "formato": "16:9"
            }
            spec_path = os.path.join(tmp, "spec.json")
            with open(spec_path, "w") as f:
                json.dump(spec, f)

            motor_py = os.path.join(tmp, "motor.py")
            with open(motor_py, "w") as f:
                f.write("#!/usr/bin/env python3\nimport time\ntime.sleep(10)\n")

            with mock.patch.object(RR, "copiar_a_nodo") as mock_copiar_a:
                mock_copiar_a.return_value = (1, "scp failed")

                ok, info = RR.ejecutar_render_remoto(
                    nodo="maggabox",
                    carpeta_taller=tmp,
                    spec_path=spec_path,
                    motor_py_path=motor_py,
                    formato="16:9",
                    tope_segundos=1
                )

                self.assertFalse(ok)
                self.assertIn("error", info)
                self.assertIn("tar", info["error"])

    def test_falla_si_blender_no_disponible(self):
        with tempfile.TemporaryDirectory() as tmp:
            spec = {
                "escena": "test.blend",
                "frame_inicio": 1,
                "frame_fin": 5,
                "motor": "CYCLES",
                "salida": "out_####.png",
                "formato": "16:9"
            }
            spec_path = os.path.join(tmp, "spec.json")
            with open(spec_path, "w") as f:
                json.dump(spec, f)

            motor_py = os.path.join(tmp, "motor.py")
            with open(motor_py, "w") as f:
                f.write("#!/usr/bin/env python3\nprint('motor')\n")

            with mock.patch.object(RR, "remoto") as mock_remoto, \
                 mock.patch.object(RR, "copiar_a_nodo") as mock_copiar_a:

                mock_copiar_a.return_value = (0, "")
                mock_remoto.side_effect = [
                    (1, "test -x failed"),  # verificar blender falla
                ]

                ok, info = RR.ejecutar_render_remoto(
                    nodo="maggabox",
                    carpeta_taller=tmp,
                    spec_path=spec_path,
                    motor_py_path=motor_py,
                    formato="16:9"
                )

                self.assertFalse(ok)
                self.assertIn("error", info)
                self.assertIn("Blender no disponible", info["error"])


class TraerResultados(unittest.TestCase):
    def test_trae_fotogramas_y_registro(self):
        with tempfile.TemporaryDirectory() as local_out:
            with tempfile.TemporaryDirectory() as remote_out:
                os.makedirs(os.path.join(remote_out, "frames"))
                frame_path = os.path.join(remote_out, "frames", "out_0001.png")
                with open(frame_path, "wb") as f:
                    f.write(b"fake_png")

                log_path = os.path.join(remote_out, "render.log")
                with open(log_path, "w") as f:
                    f.write("Render finished successfully")

                with mock.patch.object(RR, "traer_archivos_remoto") as mock_traer:
                    def fake_rsync(nodo, origen, destino):
                        # Simular copiar archivos
                        for root, _, files in os.walk(origen):
                            for f in files:
                                src = os.path.join(root, f)
                                dst = os.path.join(destino, os.path.relpath(src, origen))
                                os.makedirs(os.path.dirname(dst), exist_ok=True)
                                import shutil
                                shutil.copy2(src, dst)
                        return (0, "")
                    mock_traer.side_effect = fake_rsync

                    destinos, error = RR.traer_resultados(
                        nodo="maggabox",
                        carpeta_remota=remote_out,
                        carpeta_local=local_out
                    )

                    self.assertIsNone(error)
                    self.assertEqual(len(destinos), 2)


class CLI(unittest.TestCase):
    def test_ayuda_muestra_uso(self):
        # La función main imprime el docstring y devuelve 0, no llama a sys.exit
        result = RR.main(["--help"])
        self.assertEqual(result, 0)

    def test_argumentos_obligatorios(self):
        # Devuelve 1 sin llamar a sys.exit
        result = RR.main(["maggabox"])
        self.assertEqual(result, 1)

    def test_nodo_invalido_devuelve_error(self):
        result = RR.main(["nodo_inexistente", "taller", "spec.json"])
        self.assertEqual(result, 1)


class Integracion(unittest.TestCase):
    def test_ruta_salida_segura(self):
        ruta = RR.validar_ruta_salida("/tmp/out/folder_16x9_0001.png")
        self.assertEqual(ruta, "/tmp/out/folder_16x9_0001.png")

    def test_ruta_salida_rechaza_inyeccion(self):
        with self.assertRaises(ValueError):
            RR.validar_ruta_salida('/tmp/out/test"; import os; #_0001.png')

    def test_formato_valido(self):
        formatos_validos = RR.FORMATOS_VALIDOS
        self.assertIn("16:9", formatos_validos)
        self.assertIn("4:3", formatos_validos)

    def test_formato_invalido_falla(self):
        with self.assertRaises(ValueError):
            RR.validar_formato("mal-formato")


if __name__ == "__main__":
    unittest.main()