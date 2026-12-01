#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin Blender real de blender_trabajo.py (HGF1129F).

Cubre: selección de nodo por capacidad/carga, render sin pantalla
(blender -b escena.blend -P guion.py) 1920×1080 inicio/fin + animática,
EEVEE/Cycles GPU en Mac, Cycles CPU en Linux, guarda en 03 Bocetos Blender.

REPARACIONES cubiertas:
2. La selección de nodo debe distribuir el trabajo: el render se ejecuta
   EN el nodo seleccionado (vía SSH/comando remoto), no en local.
3. Inyección de código: `salida` y datos del paquete (proyecto, escena_id)
   se interpolan en el script Python → deben sanearse/escaparse.
"""
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from typing import Any, Dict, List, Optional

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

_SPEC = importlib.util.spec_from_file_location(
    "blender_trabajo", os.path.join(AQUI, "blender_trabajo.py"))
assert _SPEC is not None and _SPEC.loader is not None
M = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(M)


class BlenderTrabajo(unittest.TestCase):
    """Pruebas de lógica pura: todo inyectado, sin red ni Blender real."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.paquete_dir = os.path.join(self.tmp.name, "paquete")
        os.makedirs(self.paquete_dir, exist_ok=True)
        self.bocetos_dir = os.path.join(self.paquete_dir, "03 Bocetos Blender")
        os.makedirs(self.bocetos_dir, exist_ok=True)

    def _capacidades_nodos(self) -> Dict[str, Any]:
        return {
            "nodos": [
                {
                    "nodoId": "mac-local",
                    "medio": "mac",
                    "nucleos": 10,
                    "ramLibreMb": 8192,
                    "cpu": 15.0,
                    "discoLibreGb": 50.0,
                    "blender": {"version": "5.2.3", "motores": ["EEVEE", "CYCLES"], "ruta": "/Applications/Blender.app/Contents/MacOS/Blender"},
                    "gpu": "metal"
                },
                {
                    "nodoId": "maggabox",
                    "medio": "linux",
                    "nucleos": 4,
                    "ramLibreMb": 3072,
                    "cpu": 5.0,
                    "discoLibreGb": 100.0,
                    "blender": {"version": "4.3.2", "motores": ["CYCLES"], "ruta": "/usr/bin/blender"},
                    "gpu": "cpu"
                },
                {
                    "nodoId": "a1-oracle",
                    "medio": "nube",
                    "nucleos": 4,
                    "ramLibreMb": 8192,
                    "cpu": 10.0,
                    "discoLibreGb": 20.0,
                    "blender": {"version": "4.3.2", "motores": ["CYCLES"], "ruta": "/usr/bin/blender"},
                    "gpu": "cpu"
                }
            ]
        }

    def _escena(self, escena_id: str = "escena_001", frames: int = 10) -> Dict[str, Any]:
        return {
            "escena_id": escena_id,
            "archivo_blend": os.path.join(self.paquete_dir, f"{escena_id}.blend"),
            "frame_inicio": 1,
            "frame_fin": frames,
            "resolucion": [1920, 1080],
            "motor": "CYCLES",
            "dispositivo": "GPU"
        }

    def _paquete(self, escenas: List[Dict[str, Any]]) -> Dict[str, Any]:
        return {
            "proyecto": "demo_proyecto",
            "version": 1,
            "escenas": escenas,
            "bocetos_dir": self.bocetos_dir
        }

    # ──────────────────────────────────────────────────────────────
    # Selección de nodo por capacidad y carga
    # ──────────────────────────────────────────────────────────────

    def test_selecciona_nodo_con_blender_y_ram_suficiente(self):
        """Elige nodo que tiene blender y RAM >= 3 GB (Maggabox límite)."""
        nodos = self._capacidades_nodos()["nodos"]
        elegido = M.seleccionar_nodo(nodos, ram_minima_gb=3)
        self.assertIn(elegido["nodoId"], ["mac-local", "maggabox", "a1-oracle"])
        self.assertIn("blender", elegido)

    def test_descarta_nodo_sin_blender(self):
        """Nodos sin blender no son elegibles."""
        nodos = self._capacidades_nodos()["nodos"]
        nodos[0].pop("blender")  # mac-local sin blender
        elegido = M.seleccionar_nodo(nodos, ram_minima_gb=3)
        self.assertNotEqual(elegido["nodoId"], "mac-local")

    def test_descarta_nodo_con_ram_insuficiente(self):
        """Nodos con RAM < 3 GB no son elegibles para Maggabox."""
        nodos = self._capacidades_nodos()["nodos"]
        nodos[1]["ramLibreMb"] = 2048  # 2 GB
        elegido = M.seleccionar_nodo(nodos, ram_minima_gb=3)
        self.assertNotEqual(elegido["nodoId"], "maggabox")

    def test_prefiere_gpu_en_mac_cycles_gpu(self):
        """En Mac prefiere Cycles GPU (Metal) si está disponible."""
        nodos = self._capacidades_nodos()["nodos"]
        elegido = M.seleccionar_nodo(nodos, ram_minima_gb=3, prefiere_gpu=True)
        # mac-local tiene GPU Metal
        self.assertEqual(elegido["nodoId"], "mac-local")

    # ──────────────────────────────────────────────────────────────
    # REPARACIÓN 2: El render se ejecuta EN el nodo seleccionado
    # ──────────────────────────────────────────────────────────────

    def test_render_ejecuta_en_nodo_seleccionado_no_en_local(self):
        """El comando de render usa la ruta de blender DEL NODO ELEGIDO,
        y se invoca vía mecanismo remoto (SSH/comando), no en proceso local."""
        nodos = self._capacidades_nodos()["nodos"]
        escena = self._escena()
        paquete = self._paquete([escena])

        comandos_ejecutados = []

        def ssh_fn(nodo_id: str, comando: List[str]) -> Dict[str, Any]:
            comandos_ejecutados.append({"nodo": nodo_id, "comando": comando})
            return {"codigo": 0, "stdout": "", "stderr": ""}

        def blender_fn(argv: List[str]) -> Dict[str, Any]:
            # Este NO debería llamarse si la ejecución es remota
            return {"codigo": 0, "stdout": "", "stderr": ""}

        # Ejecutar render en el nodo maggabox (Linux, Cycles CPU)
        M.renderizar_escena(
            escena=escena,
            nodo=nodos[1],  # maggabox
            paquete=paquete,
            ssh_fn=ssh_fn,
            blender_fn=blender_fn,
            base_blender_local="/fake/local/blender"  # NO debe usarse
        )

        # Verificar que se llamó a ssh_fn con el nodo correcto
        self.assertEqual(len(comandos_ejecutados), 1)
        self.assertEqual(comandos_ejecutados[0]["nodo"], "maggabox")
        # El comando usa la ruta de blender DEL NODO (maggabox)
        cmd = comandos_ejecutados[0]["comando"]
        self.assertIn("/usr/bin/blender", " ".join(cmd))
        self.assertNotIn("/fake/local/blender", " ".join(cmd))

    def test_render_mac_usa_ruta_blender_mac(self):
        """En Mac usa la ruta de blender del nodo Mac (Metal/EEVEE)."""
        nodos = self._capacidades_nodos()["nodos"]
        escena = self._escena()
        paquete = self._paquete([escena])

        comandos_ejecutados = []

        def ssh_fn(nodo_id: str, comando: List[str]) -> Dict[str, Any]:
            comandos_ejecutados.append({"nodo": nodo_id, "comando": comando})
            return {"codigo": 0, "stdout": "", "stderr": ""}

        M.renderizar_escena(
            escena=escena,
            nodo=nodos[0],  # mac-local
            paquete=paquete,
            ssh_fn=ssh_fn,
            blender_fn=lambda v: {"codigo": 0, "stdout": "", "stderr": ""},
            base_blender_local="/fake/local/blender"
        )

        self.assertEqual(comandos_ejecutados[0]["nodo"], "mac-local")
        cmd = " ".join(comandos_ejecutados[0]["comando"])
        self.assertIn("/Applications/Blender.app/Contents/MacOS/Blender", cmd)

    # ──────────────────────────────────────────────────────────────
    # Generación de script de Blender (sin inyección de código)
    # ──────────────────────────────────────────────────────────────

    def test_genera_script_blender_seguro_sin_inyeccion(self):
        """El script Python generado escapa correctamente rutas y datos del paquete."""
        escena = self._escena()
        paquete = self._paquete([escena])
        salida_base = self.bocetos_dir

        script = M.generar_script_render(escena, paquete, salida_base, nodo_id="maggabox")

        # Verificar que NO hay interpolación directa de variables en f-strings
        # que permitan inyección: salida, proyecto, escena_id deben ir como
        # literales de string o json.dumps, no interpolados en código Python
        self.assertNotIn("f\"", script)  # No f-strings con variables
        self.assertNotIn("'{proyecto}'", script)
        self.assertNotIn("'{escena_id}'", script)
        self.assertNotIn("'{salida}'", script)

        # Los valores deben aparecer como literales JSON (comillas dobles, escapados)
        self.assertIn(json.dumps(paquete["proyecto"]), script)
        self.assertIn(json.dumps(escena["escena_id"]), script)
        # La ruta de salida debe estar como literal de string seguro
        self.assertIn(json.dumps(salida_base), script)

    def test_script_usa_json_dumps_para_rutas_y_strings(self):
        """Rutas y strings del paquete se serializan con json.dumps."""
        escena = self._escena(escena_id='escena"con"comillas')
        paquete = self._paquete([escena])
        salida_base = os.path.join(self.bocetos_dir, "carpeta'con'comillas")

        script = M.generar_script_render(escena, paquete, salida_base, nodo_id="maggabox")

        # json.dumps escapa correctamente las comillas
        self.assertIn('"escena\\"con\\"comillas"', script)
        self.assertIn("carpeta'con'comillas", script)  # json.dumps usa comillas dobles

    def test_script_no_eval_ni_exec(self):
        """El script generado no contiene eval, exec, compile, __import__."""
        script = M.generar_script_render(self._escena(), self._paquete([self._escena()]), self.bocetos_dir, "maggabox")
        peligrosas = ["eval(", "exec(", "compile(", "__import__(", "subprocess", "os.system", "open("]
        for p in peligrosas:
            self.assertNotIn(p, script, f"Palabra peligrosa encontrada: {p}")

    # ──────────────────────────────────────────────────────────────
    # Render: frames inicio/fin 1920x1080 + animática
    # ──────────────────────────────────────────────────────────────

    def test_render_produce_frame_inicio_fin_y_animatica(self):
        """Genera comandos para frame 1, frame N, y animática completa."""
        escena = self._escena(frames=20)
        paquete = self._paquete([escena])
        nodo = self._capacidades_nodos()["nodos"][1]  # maggabox

        comandos = []

        def ssh_fn(nodo_id: str, comando: List[str]) -> Dict[str, Any]:
            comandos.append(comando)
            return {"codigo": 0, "stdout": "", "stderr": ""}

        M.renderizar_escena(
            escena=escena,
            nodo=nodo,
            paquete=paquete,
            ssh_fn=ssh_fn,
            blender_fn=lambda v: {"codigo": 0, "stdout": "", "stderr": ""},
            base_blender_local="/fake/blender"
        )

        # Debe haber al menos 3 invocaciones: frame 1, frame N, animática
        self.assertGreaterEqual(len(comandos), 3)
        # Verificar que los frames están en los argumentos
        todos_args = " ".join(" ".join(c) for c in comandos)
        self.assertIn("-f 1", todos_args)
        self.assertIn("-f 20", todos_args)
        # Animática: rango de frames
        self.assertIn("-s 1", todos_args)
        self.assertIn("-e 20", todos_args)
        self.assertIn("-a", todos_args)

    def test_resolucion_1920x1080_en_script(self):
        """El script fija resolución 1920×1080."""
        escena = self._escena()
        paquete = self._paquete([escena])
        script = M.generar_script_render(escena, paquete, self.bocetos_dir, "maggabox")
        self.assertIn("1920", script)
        self.assertIn("1080", script)

    def test_motor_cycles_cpu_en_linux(self):
        """En Linux usa Cycles CPU (sin GPU)."""
        escena = self._escena()
        paquete = self._paquete([escena])
        nodo = self._capacidades_nodos()["nodos"][1]  # maggabox, gpu: cpu
        script = M.generar_script_render(escena, paquete, self.bocetos_dir, nodo["nodoId"])
        self.assertIn("CYCLES", script)
        self.assertIn("CPU", script.upper())

    def test_motor_eevee_o_cycles_gpu_en_mac(self):
        """En Mac usa EEVEE o Cycles GPU (Metal)."""
        escena = self._escena()
        paquete = self._paquete([escena])
        nodo = self._capacidades_nodos()["nodos"][0]  # mac-local, gpu: metal
        script = M.generar_script_render(escena, paquete, self.bocetos_dir, nodo["nodoId"])
        self.assertTrue("EEVEE" in script or ("CYCLES" in script and "GPU" in script.upper()))

    # ──────────────────────────────────────────────────────────────
    # Guarda en 03 Bocetos Blender
    # ──────────────────────────────────────────────────────────────

    def test_resultado_incluye_rutas_bocetos_blender(self):
        """El resultado incluye las rutas de los archivos generados en 03 Bocetos Blender."""
        escena = self._escena()
        paquete = self._paquete([escena])
        nodo = self._capacidades_nodos()["nodos"][1]

        def ssh_fn(nodo_id: str, comando: List[str]) -> Dict[str, Any]:
            return {"codigo": 0, "stdout": "", "stderr": ""}

        res = M.renderizar_escena(
            escena=escena,
            nodo=nodo,
            paquete=paquete,
            ssh_fn=ssh_fn,
            blender_fn=lambda v: {"codigo": 0, "stdout": "", "stderr": ""},
            base_blender_local="/fake/blender"
        )

        self.assertIn("frame_inicio", res)
        self.assertIn("frame_fin", res)
        self.assertIn("animatica", res)
        self.assertTrue(all("03 Bocetos Blender" in r for r in [res["frame_inicio"], res["frame_fin"], res["animatica"]]))


if __name__ == "__main__":
    unittest.main()