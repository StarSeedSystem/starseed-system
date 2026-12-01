#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de instalar_blender_nodo.py (HGF1129F).

Cubre: detección por SO, comprobación de librerías X/GL, orden exacta si falta sudo,
registro de versión y motores en capacidades-nodos.json, y que NO se borran
capacidades existentes del nodo al añadir blender.
"""
import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any, Dict, List, Optional

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

_SPEC = importlib.util.spec_from_file_location(
    "instalar_blender_nodo", os.path.join(AQUI, "instalar_blender_nodo.py"))
assert _SPEC is not None and _SPEC.loader is not None
M = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(M)


class InstalarBlenderNodo(unittest.TestCase):
    """Pruebas de la lógica pura: todo se inyecta, sin red ni disco real."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.cap_path = os.path.join(self.tmp.name, "capacidades-nodos.json")
        self.blender_sonda = os.path.join(self.tmp.name, "blender-3d", "sonda.json")
        os.makedirs(os.path.dirname(self.blender_sonda), exist_ok=True)

    def _cap_inicial(self, nodo_id: str = "mac-local") -> Dict[str, Any]:
        return {
            "nodos": [{
                "nodoId": nodo_id,
                "medio": "mac" if nodo_id == "mac-local" else "linux",
                "nucleos": 8,
                "ramLibreMb": 16384,
                "cpu": 10.0,
                "discoLibreGb": 100.0,
                "movidoGb": 0.0,
                "indiceEnlace": "",
                "almacen": [],
                "capas": ["needle@1.0"],
                "ram_libre_gb": 16,
                "otra_capacidad": "valor"
            }]
        }

    def _escribir_cap(self, datos: Dict[str, Any]):
        with open(self.cap_path, "w", encoding="utf-8") as f:
            json.dump(datos, f)

    def _leer_cap(self) -> Dict[str, Any]:
        with open(self.cap_path, encoding="utf-8") as f:
            return json.load(f)

    # ──────────────────────────────────────────────────────────────
    # Detección de Blender por sistema operativo
    # ──────────────────────────────────────────────────────────────

    def test_detecta_blender_mac_app(self):
        """En Mac busca /Applications/Blender.app y brew."""
        rutas = M.detectar_rutas_blender("darwin")
        self.assertIn("/Applications/Blender.app/Contents/MacOS/Blender", rutas)
        self.assertIn("/opt/homebrew/bin/blender", rutas)
        self.assertIn("/usr/local/bin/blender", rutas)

    def test_detecta_blender_linux_x86_64(self):
        """En Linux x86_64 busca paquete distro y tarball oficial."""
        rutas = M.detectar_rutas_blender("linux", "x86_64")
        self.assertIn("/usr/bin/blender", rutas)
        self.assertTrue(any("blender-" in r and r.endswith("/blender") for r in rutas))

    def test_detecta_blender_linux_arm64_solo_distro(self):
        """En Linux arm64 (A1) solo paquete de la distro, sin tarball oficial."""
        rutas = M.detectar_rutas_blender("linux", "aarch64")
        self.assertIn("/usr/bin/blender", rutas)
        self.assertFalse(any("blender-" in r and "linux-x64" in r for r in rutas))

    # ──────────────────────────────────────────────────────────────
    # Comprobación de librerías X/GL con ldd
    # ──────────────────────────────────────────────────────────────

    def test_comprueba_librerias_xgl_ok(self):
        """ldd muestra libGL y libX11 → OK."""
        def ldd_ok(ruta: str) -> str:
            return "libGL.so.1 => /usr/lib/libGL.so.1\nlibX11.so.6 => /usr/lib/libX11.so.6"
        ok, faltan = M.comprobar_librerias_xgl("/usr/bin/blender", ldd_fn=ldd_ok)
        self.assertTrue(ok)
        self.assertEqual(faltan, [])

    def test_comprueba_librerias_xgl_faltan(self):
        """ldd muestra 'not found' → lista las que faltan."""
        def ldd_fail(ruta: str) -> str:
            return "libGL.so.1 => not found\nlibX11.so.6 => /usr/lib/libX11.so.6"
        ok, faltan = M.comprobar_librerias_xgl("/usr/bin/blender", ldd_fn=ldd_fail)
        self.assertFalse(ok)
        self.assertIn("libGL.so.1", faltan)

    # ──────────────────────────────────────────────────────────────
    # Orden exacta si falta sudo (no la intenta)
    # ──────────────────────────────────────────────────────────────

    def test_sin_sudo_deja_orden_exacta_maggabox(self):
        """Si no hay sudo, devuelve la orden exacta de una línea para Maggabox Debian 13."""
        res = M.intentar_instalar_distro(
            "linux", "x86_64", hay_sudo=False, gestor="apt")
        self.assertFalse(res["instalado"])
        self.assertEqual(res["te_toca"], "sudo apt install -y blender")

    def test_con_sudo_intenta_instalar(self):
        """Si hay sudo, intenta instalar (simulado)."""
        def apt_install(pkgs: List[str]) -> Dict[str, Any]:
            return {"codigo": 0, "stdout": "", "stderr": ""}
        res = M.intentar_instalar_distro(
            "linux", "x86_64", hay_sudo=True, gestor="apt", apt_fn=apt_install)
        self.assertTrue(res["instalado"])

    # ──────────────────────────────────────────────────────────────
    # Registro de versión y motores (como ~/.starseed/blender-3d/sonda.json)
    # ──────────────────────────────────────────────────────────────

    def test_registra_version_y_motores_en_sonda(self):
        """Ejecuta `blender --version` y `blender -b -P list_motors.py` y guarda en sonda.json."""
        def blender_version(argv: List[str]) -> Dict[str, Any]:
            if "--version" in argv:
                return {"codigo": 0, "stdout": "Blender 5.2.3", "stderr": ""}
            if "-P" in argv and "list_motors" in " ".join(argv):
                return {"codigo": 0, "stdout": '{"motores": ["EEVEE", "CYCLES", "WORKBENCH"]}', "stderr": ""}
            return {"codigo": 1, "stdout": "", "stderr": "desconocido"}

        M.registrar_version_y_motores(
            "/fake/blender", self.blender_sonda, blender_fn=blender_version)

        with open(self.blender_sonda, encoding="utf-8") as f:
            sonda = json.load(f)
        self.assertEqual(sonda["version"], "5.2.3")
        self.assertEqual(sonda["motores"], ["EEVEE", "CYCLES", "WORKBENCH"])
        self.assertIn("ruta", sonda)

    # ──────────────────────────────────────────────────────────────
    # REPARACIÓN 1: NO borrar capacidades existentes al registrar blender
    # ──────────────────────────────────────────────────────────────

    def test_registrar_capacidades_nodo_no_borra_existentes(self):
        """Al añadir blender, se preservan ram_libre_gb, capas, almacen, etc."""
        self._escribir_cap(self._cap_inicial())

        # Simula que ya hay blender instalado y registra sus capacidades
        M.registrar_capacidades_nodo(
            self.cap_path,
            "mac-local",
            {"version": "5.2.3", "motores": ["EEVEE", "CYCLES"], "ruta": "/Applications/Blender.app"},
            read_fn=lambda p: self._leer_cap(),
            write_fn=lambda p, t: open(p, "w", encoding="utf-8").write(t)
        )

        cap = self._leer_cap()
        nodo = next(n for n in cap["nodos"] if n["nodoId"] == "mac-local")

        # Capacidades originales preservadas
        self.assertEqual(nodo["ram_libre_gb"], 16)
        self.assertEqual(nodo["otra_capacidad"], "valor")
        self.assertEqual(nodo["capas"], ["needle@1.0"])
        self.assertEqual(nodo["nucleos"], 8)
        self.assertEqual(nodo["ramLibreMb"], 16384)

        # Nueva capacidad blender añadida
        self.assertIn("blender", nodo)
        self.assertEqual(nodo["blender"]["version"], "5.2.3")
        self.assertEqual(nodo["blender"]["motores"], ["EEVEE", "CYCLES"])

    def test_registrar_capacidades_nodo_actualiza_si_ya_existe(self):
        """Si ya había blender, actualiza la entrada sin duplicar."""
        cap = self._cap_inicial()
        cap["nodos"][0]["blender"] = {"version": "4.3.2", "motores": ["CYCLES"], "ruta": "/usr/bin/blender"}
        self._escribir_cap(cap)

        M.registrar_capacidades_nodo(
            self.cap_path,
            "mac-local",
            {"version": "5.2.3", "motores": ["EEVEE", "CYCLES"], "ruta": "/Applications/Blender.app"},
            read_fn=lambda p: self._leer_cap(),
            write_fn=lambda p, t: open(p, "w", encoding="utf-8").write(t)
        )

        nodo = next(n for n in self._leer_cap()["nodos"] if n["nodoId"] == "mac-local")
        self.assertEqual(nodo["blender"]["version"], "5.2.3")
        self.assertEqual(nodo["blender"]["motores"], ["EEVEE", "CYCLES"])

    # ──────────────────────────────────────────────────────────────
    # Flujo principal (inyectado, sin red)
    # ──────────────────────────────────────────────────────────────

    def test_flujo_completo_mac_sin_sudo_te_toca(self):
        """En Mac sin sudo deja la orden exacta y registra capacidades."""
        def which_blender() -> Optional[str]:
            return None  # no hay blender

        def brew_install(pkgs: List[str]) -> Dict[str, Any]:
            return {"codigo": 0, "stdout": "", "stderr": ""}

        def blender_version(argv: List[str]) -> Dict[str, Any]:
            if "--version" in argv:
                return {"codigo": 0, "stdout": "Blender 5.2.3", "stderr": ""}
            if "-P" in argv:
                return {"codigo": 0, "stdout": '{"motores": ["EEVEE", "CYCLES"]}', "stderr": ""}
            return {"codigo": 1, "stdout": "", "stderr": ""}

        self._escribir_cap(self._cap_inicial())

        res = M.instalar_blender_nodo(
            nodo_id="mac-local",
            so="darwin",
            arch="arm64",
            cap_path=self.cap_path,
            blender_sonda_path=self.blender_sonda,
            which_fn=which_blender,
            brew_fn=brew_install,
            hay_sudo=False,
            blender_fn=blender_version,
            read_fn=lambda p: self._leer_cap(),
            write_fn=lambda p, t: open(p, "w", encoding="utf-8").write(t)
        )

        self.assertFalse(res["instalado"])
        self.assertIn("te_toca", res)
        # Capacidades preservadas
        nodo = next(n for n in self._leer_cap()["nodos"] if n["nodoId"] == "mac-local")
        self.assertEqual(nodo["ram_libre_gb"], 16)
        self.assertEqual(nodo["otra_capacidad"], "valor")


if __name__ == "__main__":
    unittest.main()