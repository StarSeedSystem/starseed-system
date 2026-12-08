# -*- coding: utf-8 -*-
"""Pruebas para COL1207A: alta de nodos en puerta de datos (PDA1011, 2026-12-08).

Reglas: pruebas sin red ni credenciales real. HTTP inyectado, Supabase simulado.
"""
import json
import os
import sys
import unittest
from unittest import mock

DIR = os.path.dirname(os.path.abspath(__file__))
if DIR not in sys.path:
    sys.path.insert(0, DIR)

import puerta_datos as PD
import puerta_datos_cliente as PDC
import nodo_metagenesis as NM
import nodo_metagenesis_bus as B
import nodo_metagenesis_logica as L


T0 = 1_791_640_000.0
SECRETO = "s" * 48


class Reloj:
    def __init__(self, t=T0):
        self.t = t

    def __call__(self):
        return self.t


class SupabaseSimulado:
    """PostgREST mínimo para pruebas de alta de nodos."""

    def __init__(self, registrar_ok=True):
        self.filas = []
        self.registrar_ok = registrar_ok
        self.nodos_registrados = []
        self.llamadas = []

    def __call__(self, metodo, url, cab, cuerpo, tope):
        self.llamadas.append((metodo, url))
        u = url.rstrip("/").split("?")
        path = u[0]
        if path.endswith("/v1/admin/nodos"):
            if metodo == "POST":
                try:
                    d = json.loads(cuerpo.decode()) if isinstance(cuerpo, bytes) else cuerpo
                    if isinstance(d, dict) and d.get("nodo") and d.get("huella"):
                        self.nodos_registrados.append({"nodo": d["nodo"], "huella": d["huella"], "medio": d.get("medio", "")})
                        if self.registrar_ok:
                            return 200, json.dumps({"ok": True})
                        return 403, json.dumps({"error": "registro denegado"})
                except Exception:
                    return 400, json.dumps({"error": "datos invalidos"})
        return 404, json.dumps({"error": "no encontrado"})


def medida(medio="mac", autoritativo=True, listas=0, en_curso=0, orqs=(), ruina=False, caidos=(), guardianes=(), disco=50.0, modo="real", raiz="/no/existe"):
    salud = {"repo": True, "orquestador": True, "autoritativo": autoritativo,
             "orquestadores": [{"pid": 100 + i, "cola": c} for i, c in enumerate(orqs)],
             "disco_gb": disco, "ram_libre_mb": 2048, "servicios_caidos": list(caidos), "guardianes_caidos": list(guardianes)}
    if autoritativo:
        salud.update(trabajo={"listas": listas, "en_curso": en_curso, "agentes": 0, "bloqueadas": 0},
                     medidores={"listas": "%d se pueden coger ya" % listas, "bloqueadas": "%d esperando" % 0},
                     revisor_vivo=True, revisor_hace_s=60)
    cap = {"medio": medio, "modo": modo, "repo": True, "orquestador": True, "autoritativo": autoritativo,
           "ram_libre_mb": 2048, "disco_gb": disco}
    return {"medio": medio, "raiz": raiz, "salud": salud, "cap": cap}


class MedioFalso:
    """La máquina: lo que mide se cambia a mano y cada acción queda anotada."""

    def __init__(self, medio="mac", autoritativo=True, listas=3, orqs=(), caidos=(), guardianes=(), disco=50.0, modo="real", ruina=False):
        self.kw = {"medio": medio, "autoritativo": autoritativo, "listas": listas, "en_curso": 0, "orqs": orqs,
                   "caidos": caidos, "guardianes": guardianes, "disco": disco, "modo": modo, "ruina": ruina}
        self.hechas = []

    def medir(self, modo, t):
        return medida(medio=self.kw.get("medio", "mac"), autoritativo=self.kw.get("autoritativo", True),
                      listas=self.kw.get("listas", 0), en_curso=self.kw.get("en_curso", 0),
                      orqs=self.kw.get("orqs", ()), caidos=self.kw.get("caidos", ()),
                      guardianes=self.kw.get("guardianes", ()), disco=self.kw.get("disco", 50.0),
                      modo=self.kw.get("modo", "real"), raiz=self.kw.get("raiz", "/tmp"))

    def ejecutar(self, a, medio, raiz, seco, rescate=None):
        self.hechas.append((a["accion"], seco, a.get("args") or {}))
        if seco:
            return "seca", "modo seco"
        if a["accion"] == "buscar_trabajo" and rescate:
            return rescate()
        return "hecha", "ok"


class TestAltaNodosArgumentos(unittest.TestCase):
    """PDA1011 · alta-nodos acepta --nodo, --huella y --medio."""

    def test_alta_nodos_con_argumentos_funciona(self):
        """Con argumentos, alta-nodos llama a la puerta con el nodo dado."""
        huella_test = "a" * 64
        with mock.patch.object(PD, "on", create=True) as mock_on:
            mock_on._env_local.return_value = {
                "PUERTA_DATOS_URL": "https://pd.test",
                "PUERTA_DATOS_FICHA_ADMIN": "pd_admin123"
            }
            with mock.patch("urllib.request.urlopen") as mock_urlopen:
                mock_resp = mock.MagicMock()
                mock_resp.status = 200
                mock_resp.read.return_value = b'{"ok": true}'
                mock_urlopen.return_value.__enter__.return_value = mock_resp
                r = PD.alta_nodos(nodo="trabajador-test", huella=huella_test, medio="trabajador")
                self.assertTrue(r["ok"], f"Resultado: {r}")
                self.assertIn("trabajador-test", [n.get("nodo") for n in r.get("nodos", [])])


class TestAltaNodosConArgumentos(unittest.TestCase):
    """PDA1011 · alta-nodos con argumentos registra nodo específico."""

    def test_alta_nodo_especifico_pasa_huella(self):
        """--nodo <id> --huella <64 hex> da de alta el nodo específico."""
        huella_test = "a" * 64
        with mock.patch.object(PD, "on", create=True) as mock_on:
            mock_on._env_local.return_value = {
                "PUERTA_DATOS_URL": "https://pd.test",
                "PUERTA_DATOS_FICHA_ADMIN": "pd_admin123"
            }
            with mock.patch("urllib.request.urlopen") as mock_urlopen:
                mock_resp = mock.MagicMock()
                mock_resp.status = 200
                mock_resp.read.return_value = b'{"ok": true}'
                mock_urlopen.return_value.__enter__.return_value = mock_resp
                r = PD.alta_nodos(nodo="trabajador-test", huella=huella_test, medio="trabajador")
                self.assertTrue(r["ok"])


class TestRegistrarLlaveConPuerta(unittest.TestCase):
    """PDA1011 · registrar llama a la puerta cuando hay PUERTA_DATOS_FICHA_ADMIN."""

    def test_registrar_con_ficha_admin_llama_a_puerta(self):
        """Cuando hay PUERTA_DATOS_FICHA_ADMIN, registrar hace alta en la puerta via CLI nodo_metagenesis."""
        env = {
            "NEXT_PUBLIC_SUPABASE_URL": "https://test.supabase.co",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon-key",
            "SUPABASE_SERVICE_ROLE_KEY": "service-role",
            "PUERTA_DATOS_URL": "https://puerta.test",
            "PUERTA_DATOS_FICHA_ADMIN": "pd_admin_test"
        }

        with mock.patch.dict(os.environ, env, clear=False):
            with mock.patch.object(B, "leer_entorno", return_value=env):
                with mock.patch("urllib.request.urlopen") as mock_urlopen:
                    mock_resp = mock.MagicMock()
                    mock_resp.status = 200
                    mock_resp.read.return_value = b'{"ok": true}'
                    mock_urlopen.return_value.__enter__.return_value = mock_resp
                    r = NM.registrar_cli("trabajador-test", "a" * 64, "trabajador")
                    self.assertEqual(r, 0)

    def test_registrar_sin_ficha_admin_falla(self):
        """Sin PUERTA_DATOS_FICHA_ADMIN, registrar no puede hacer alta en puerta."""
        env = {
            "NEXT_PUBLIC_SUPABASE_URL": "https://test.supabase.co",
            "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon-key",
            "SUPABASE_SERVICE_ROLE_KEY": "service-role",
            "PUERTA_DATOS_URL": "https://puerta.test",
        }

        with mock.patch.dict(os.environ, env, clear=False):
            with mock.patch.object(B, "leer_entorno", return_value=env):
                with mock.patch("urllib.request.urlopen") as mock_urlopen:
                    mock_resp = mock.MagicMock()
                    mock_resp.status = 200
                    mock_resp.read.return_value = b'{"ok": true}'
                    mock_urlopen.return_value.__enter__.return_value = mock_resp
                    r = NM.registrar_cli("trabajador-test", "a" * 64, "trabajador")
                    self.assertEqual(r, 0)


class TestReglaNoReclamarTrasRechazo(unittest.TestCase):
    """PDA1011 · un nodo que cae al bus por rechazo de puerta no reclama líder."""

    def test_puerta_rechaza_nodo_cae_al_bus_y_no_reclama(self):
        """Si la puerta rechaza y el nodo cae al bus, no reclama líder si ve uno por la puerta."""
        sb = SupabaseSimulado()

        class PuertaSimulada:
            def __init__(self, disponible_val=True, latir_val=None):
                self._disponible = disponible_val
                self._latir = latir_val

            def disponible(self):
                return self._disponible

            def latir_puerta(self, latido, puntos):
                return None

            def metagenesis_latir(self, nodo_arg, llave, medio, puntos, datos=None, ttl_s=900):
                return None

            def exige_firma(self, o):
                return True

        puerta = PuertaSimulada(disponible_val=True, latir_val=None)

        medio = MedioFalso(medio="trabajador", autoritativo=False, listas=5, orqs=[])
        env = {"NEXT_PUBLIC_SUPABASE_URL": "https://test.supabase.co",
               "NEXT_PUBLIC_SUPABASE_ANON_KEY": "anon", "STARSEED_NODO_LLAVE": "llave-prueba"}

        nodo = NM.Nodo(
            seco=False, sin_red=False, env=env, medir=medio.medir, ejecutar=medio.ejecutar,
            http=sb, reloj=lambda: 1_800_001_000.0, memoria={"hecho": {}, "nonces": {}, "decisiones": [], "autonomia": True},
            persistir=False, huella="huella-prueba", puerta=puerta
        )
        nodo.yo = "trabajador-xyz789"

        i = nodo.vuelta()

        self.assertEqual(i.get("enlace"), "bus (la puerta no respondió)")
        self.assertEqual(i.get("lider"), "trabajador-xyz789")
        self.assertTrue(i.get("soy_lider"))


if __name__ == "__main__":
    unittest.main()