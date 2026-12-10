#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para enrutador_directores.py (ENR1209A)."""
from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import enrutador_directores as ENR  # noqa: E402


class EvaluacionYAutoenrutamiento(unittest.TestCase):
    AHORA = 1_796_860_800.0  # 2026-12-09 aprox en UTC

    def test_claude_agotado_y_preventivo_y_codex_agotado(self):
        fuentes = {
            "medidores": {
                "medidores": {
                    "claude": {
                        "ok": False, "obsoleto": True, "error": "intervalo mínimo",
                        "ventanas": [{"id": "semana-fable", "usado_pct": 100, "reinicia": "2026-11-28T09:59:00Z"}],
                    },
                    "codex": {
                        "ok": True, "obsoleto": False,
                        "extras": {"bloqueado": "rate_limit_reached"},
                        "ventanas": [{"id": "43200min", "usado_pct": 100, "reinicia": "2026-12-22T20:12:30-06:00"}],
                    },
                }
            },
            "limites_claude": {
                "lecturas": [{"t": "2026-12-08T11:36:27-06:00", "sesion_pct": 3,
                              "sesion_reinicio": "2026-12-08T22:30:00Z", "semana_pct": 99,
                              "semana_reinicio": "2026-12-12T10:00:00Z"}]
            },
            "credito_claude_nube": {"restante_usd": 0.0, "semanal": {"todos": 8.0, "fable": 9.0, "reinicio": "2026-12-12T10:00:00Z"}},
            "salud": {"codex": {"sin_cupo_hasta": "2026-12-22 20:12:30"}},
            "pasarelas": {"pasarelas": [{"clave": "google", "modelo": "gemini-3.5-flash-lite", "estado": "escribe"}]},
        }
        ev = ENR.evaluar_proveedores(fuentes, ahora=self.AHORA)
        self.assertFalse(ev["proveedores"]["claude"]["disponible"])
        self.assertEqual(ev["proveedores"]["claude"]["estado"], "agotado")
        self.assertFalse(ev["proveedores"]["chatgpt"]["disponible"])
        self.assertEqual(ev["proveedores"]["chatgpt"]["estado"], "agotado")
        self.assertTrue(ev["proveedores"]["agy"]["disponible"])

        cands, desc = ENR.elegir_candidatos_presidente(ev)
        self.assertEqual(cands[0], "agy")
        self.assertNotIn("claude", cands)
        self.assertNotIn("chatgpt", cands)
        self.assertGreaterEqual(len(desc), 2)

        rest = ENR.proximas_restauraciones(ev)
        self.assertEqual([r["proveedor"] for r in rest], ["claude", "chatgpt"])

    def test_enrutamiento_preventivo_antes_de_agotar_al_90_por_ciento(self):
        fuentes = {
            "medidores": {
                "medidores": {
                    "claude": {
                        "ok": True, "obsoleto": False,
                        "ventanas": [{"id": "semana", "usado_pct": 93, "reinicia": "2026-12-12T10:00:00Z"}],
                    },
                    "codex": {
                        "ok": True, "obsoleto": False,
                        "ventanas": [{"id": "43200min", "usado_pct": 40, "reinicia": "2026-12-22T20:12:30-06:00"}],
                    },
                }
            },
            "limites_claude": {
                "lecturas": [{"t": "2026-12-09T23:55:00Z", "sesion_pct": 10,
                              "sesion_reinicio": "2026-12-10T04:00:00Z", "semana_pct": 93,
                              "semana_reinicio": "2026-12-12T10:00:00Z"}]
            },
            "credito_claude_nube": {},
            "salud": {},
            "pasarelas": {"pasarelas": []},
        }
        ev = ENR.evaluar_proveedores(fuentes, ahora=self.AHORA)
        self.assertEqual(ev["proveedores"]["claude"]["estado"], "preventivo")
        self.assertFalse(ev["proveedores"]["claude"]["disponible"])
        self.assertTrue(ev["proveedores"]["chatgpt"]["disponible"])
        cands, _ = ENR.elegir_candidatos_presidente(ev)
        self.assertEqual(cands, ["agy", "chatgpt", "hermes"])

    def test_restauraciones_vencidas_y_anuncio_sin_duplicar(self):
        fuentes = {
            "medidores": {
                "medidores": {
                    "claude": {
                        "ventanas": [{"id": "semana", "usado_pct": 99, "reinicia": "2026-12-09T00:00:00Z"}],
                    }
                }
            },
            "credito_claude_nube": {"semanal": {"reinicio": "2026-12-08T00:00:00Z"}},
        }
        vencidas = ENR.restauraciones_vencidas_sin_revisar(fuentes, revisadas={}, ahora=self.AHORA)
        self.assertEqual(len(vencidas), 2)
        rev = {v["clave"]: True for v in vencidas}
        self.assertEqual(ENR.restauraciones_vencidas_sin_revisar(fuentes, revisadas=rev, ahora=self.AHORA), [])

        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "estado.json"
            mensajes = []
            self.assertTrue(ENR.anunciar_cambio_ruta("presidente", "agy", "agy/gemini-4", 1_000_000,
                                                     "Claude agotado", ruta_estado=ruta, publicar=mensajes.append))
            self.assertFalse(ENR.anunciar_cambio_ruta("presidente", "agy", "agy/gemini-4", 1_000_000,
                                                      "Sin cambio", ruta_estado=ruta, publicar=mensajes.append))
            self.assertEqual(len(mensajes), 1)
            self.assertIn("1M ctx", mensajes[0])

    def test_cloudroom_director_evita_claude_y_codex_si_agotados(self):
        ev = {
            "proveedores": {
                "claude": {"disponible": False},
                "chatgpt": {"disponible": False},
                "hermes": {"disponible": True},
            }
        }
        prov, mod, fb = ENR.elegir_modelo_cloudroom_director(ev)
        self.assertEqual(prov, "opencode")
        self.assertEqual(mod, "opencode/big-pickle")
        self.assertEqual(fb, "")



if __name__ == "__main__":
    unittest.main()
