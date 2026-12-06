#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Prueba de carga de Ternary Bonsai 2 Q2_0 en neuronas de 4-8 GB (BT1234).

Módulo de prueba PURA: sin red ni credenciales. Decide si el modelo cabe, evalúa
carga, RAM y primer token locales y emite un reporte JSON. La ejecución real la
orquesta scripts/puente/validar-bonsai-q2.sh.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unittest
from typing import Any, Optional

MODELO = "Ternary Bonsai 2 9B"
CUANTIZACION = "Q2_0"
TAMANO_GB = 2.56
RAM_MIN_GB, RAM_MAX_GB = 4.0, 8.0
MARGEN_RUNTIME = 1.25
UMBRAL_CARGA_S, UMBRAL_PRIMER_TOKEN_S = 120.0, 30.0


def memoria_disponible_gb(meminfo: str) -> float:
    m = re.search(r"^MemAvailable:\s+(\d+)\s*kB", str(meminfo or ""), re.M)
    return round(int(m.group(1)) / 1024**2, 2) if m else 0.0


def ram_requerida_gb(tamano_gb: float = TAMANO_GB, margen: float = MARGEN_RUNTIME) -> float:
    return round(tamano_gb * margen, 2)


def compatible(ram_disponible_gb: float, requerida_gb: Optional[float] = None) -> dict[str, Any]:
    req = ram_requerida_gb() if requerida_gb is None else round(requerida_gb, 2)
    cabe = ram_disponible_gb >= req
    en_rango = RAM_MIN_GB <= ram_disponible_gb <= RAM_MAX_GB
    motivo = ("%.2f GB libres ≥ %.2f GB requeridos" % (ram_disponible_gb, req) if cabe
              else "%.2f GB libres < %.2f GB requeridos" % (ram_disponible_gb, req))
    return {"compatible": cabe, "en_rango_neuronas": en_rango,
            "ram_disponible_gb": round(ram_disponible_gb, 2), "ram_requerida_gb": req,
            "motivo": motivo}


def evaluar_rendimiento(carga_s: float, ram_mb: float, primer_token_s: float,
                        ram_disponible_gb: float) -> dict[str, Any]:
    carga_ok, token_ok = carga_s <= UMBRAL_CARGA_S, primer_token_s <= UMBRAL_PRIMER_TOKEN_S
    ram_ok = ram_mb <= ram_disponible_gb * 1024
    return {"carga_s": round(carga_s, 2), "ram_mb": round(ram_mb, 1),
            "primer_token_s": round(primer_token_s, 2),
            "umbral_carga_s": UMBRAL_CARGA_S, "umbral_primer_token_s": UMBRAL_PRIMER_TOKEN_S,
            "carga_ok": carga_ok, "ram_ok": ram_ok, "primer_token_ok": token_ok,
            "aprobado": bool(carga_ok and ram_ok and token_ok)}


def construir_reporte(ram_total_gb: float, ram_disponible_gb: float, carga_s: float,
                      ram_mb: float, primer_token_s: float,
                      sha256: Optional[str] = None) -> dict[str, Any]:
    comp = compatible(ram_disponible_gb)
    rend = evaluar_rendimiento(carga_s, ram_mb, primer_token_s, ram_disponible_gb)
    return {"tarea": "BT1234", "modelo": MODELO, "cuantizacion": CUANTIZACION,
            "formato": "gguf", "runtime": "llama-cpp", "sha256": sha256 or "por-verificar",
            "hardware": {"ram_total_gb": round(ram_total_gb, 2),
                         "ram_disponible_gb": round(ram_disponible_gb, 2),
                         "clase_neurona": "4-8 GB"},
            "compatibilidad": comp, "rendimiento": rend,
            "aprobado": bool(comp["compatible"] and rend["aprobado"])}


def a_json(reporte: dict[str, Any]) -> str:
    return json.dumps(reporte, ensure_ascii=False, indent=2, sort_keys=True)


class TestBonsaiQ2(unittest.TestCase):
    def test_memoria_y_ram(self):
        self.assertEqual(memoria_disponible_gb("MemAvailable: 6291456 kB\n"), 6.0)
        self.assertEqual(memoria_disponible_gb("nada"), 0.0)
        self.assertAlmostEqual(ram_requerida_gb(), 3.2)

    def test_compatible(self):
        self.assertTrue(compatible(4.0)["compatible"])
        self.assertFalse(compatible(3.0)["compatible"])
        self.assertTrue(compatible(8.0)["en_rango_neuronas"])
        self.assertFalse(compatible(16.0)["en_rango_neuronas"])

    def test_rendimiento_y_reporte(self):
        self.assertTrue(evaluar_rendimiento(60, 2800, 8, 6.0)["aprobado"])
        self.assertFalse(evaluar_rendimiento(200, 2800, 8, 6.0)["aprobado"])
        rep = construir_reporte(8, 6, 60, 2800, 8, sha256="abc")
        self.assertTrue(rep["aprobado"])
        self.assertEqual(rep["sha256"], "abc")
        self.assertIn('"aprobado": true', a_json(rep))


def main(argv: Optional[list[str]] = None) -> int:
    p = argparse.ArgumentParser(description="Carga de Ternary Bonsai 2 Q2_0 en 4-8 GB")
    p.add_argument("--autoprueba", action="store_true", help="corre las pruebas puras")
    for n, d in (("--ram-total-gb", 8.0), ("--ram-disponible-gb", 6.0),
                 ("--carga-s", 60.0), ("--ram-mb", 2800.0), ("--primer-token-s", 8.0)):
        p.add_argument(n, type=float, default=d)
    p.add_argument("--sha256", default=None)
    p.add_argument("--salida", default=None, help="escribe el reporte JSON en esta ruta")
    a = p.parse_args(argv)
    if a.autoprueba:
        s = unittest.defaultTestLoader.loadTestsFromTestCase(TestBonsaiQ2)
        return 0 if unittest.TextTestRunner(verbosity=2).run(s).wasSuccessful() else 1
    rep = construir_reporte(a.ram_total_gb, a.ram_disponible_gb, a.carga_s, a.ram_mb,
                            a.primer_token_s, a.sha256)
    texto = a_json(rep) + "\n"
    if a.salida:
        with open(a.salida, "w", encoding="utf-8") as f:
            f.write(texto)
    else:
        sys.stdout.write(texto)
    return 0 if rep["aprobado"] else 1


if __name__ == "__main__":
    sys.exit(main())
