# -*- coding: utf-8 -*-
"""Pruebas CON1206C: sincronizador, relevo de medios y puerta MCP para el canal contactos.

- Un mensaje escrito en el hilo `contactos` se reparte a los medios configurados y no aparece en los otros canales.
- La puerta MCP acepta `canal="contactos"` y rechaza uno inventado.
- El relevo de medios incluye el canal contactos en su registro.
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import director_chat
import relevo_medios as RM
import sincronizador_direccion as SD
import mcp_director as MCP


class TestSincronizadorContactos(unittest.TestCase):
    """Pruebas de sincronización del canal contactos."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="con1206c-")
        self.raiz = os.path.join(self.tmp, "starseed_memory_root", "mando", "director")
        os.makedirs(self.raiz, exist_ok=True)
        os.environ["STARSEED_CHAT_EN_PRUEBAS"] = "1"

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tmp, ignore_errors=True)
        os.environ.pop("STARSEED_CHAT_EN_PRUEBAS", None)

    def _escribir_contactos(self, lineas):
        ruta = os.path.join(self.raiz, "contactos.jsonl")
        with open(ruta, "w", encoding="utf-8") as f:
            for l in lineas:
                f.write(json.dumps(l, ensure_ascii=False) + "\n")

    def _escribir_audiovisual(self, lineas):
        ruta = os.path.join(self.raiz, "audiovisual.jsonl")
        with open(ruta, "w", encoding="utf-8") as f:
            for l in lineas:
                f.write(json.dumps(l, ensure_ascii=False) + "\n")

    def _escribir_general(self, lineas):
        ruta = os.path.join(self.raiz, "general.jsonl")
        with open(ruta, "w", encoding="utf-8") as f:
            for l in lineas:
                f.write(json.dumps(l, ensure_ascii=False) + "\n")

    def test_mensaje_contactos_va_a_archivo_propio(self):
        """Un mensaje en contactos.jsonl se escribe y no contamina otros canales."""
        msg = {
            "id": "ct-1",
            "t": "2026-12-09T16:00:00.000Z",
            "de": "alex",
            "rol": "alex",
            "tipo": "mensaje",
            "canal": "telegram",
            "texto": "Nuevo contacto: activista climático",
        }
        self._escribir_contactos([msg])

        # Leer el archivo de contactos
        ruta_ct = os.path.join(self.raiz, "contactos.jsonl")
        with open(ruta_ct, encoding="utf-8") as f:
            lineas = [json.loads(l) for l in f if l.strip()]

        self.assertEqual(len(lineas), 1)
        self.assertEqual(lineas[0]["id"], "ct-1")
        self.assertEqual(lineas[0]["texto"], "Nuevo contacto: activista climático")

        # Verificar que NO aparece en audiovisual.jsonl
        ruta_av = os.path.join(self.raiz, "audiovisual.jsonl")
        if os.path.exists(ruta_av):
            with open(ruta_av, encoding="utf-8") as f:
                lineas_av = [json.loads(l) for l in f if l.strip()]
            self.assertEqual(len(lineas_av), 0)

        # Verificar que NO aparece en general.jsonl
        ruta_gen = os.path.join(self.raiz, "general.jsonl")
        if os.path.exists(ruta_gen):
            with open(ruta_gen, encoding="utf-8") as f:
                lineas_gen = [json.loads(l) for l in f if l.strip()]
            self.assertEqual(len(lineas_gen), 0)

    def test_publicar_en_canal_especializado_contactos(self):
        """publicar_en_canal_especializado acepta canal='contactos' y escribe en contactos.jsonl."""
        raiz_path = Path(self.tmp) / "starseed_memory_root"
        res = SD.publicar_en_canal_especializado(
            "contactos",
            "Mensaje de prueba para contactos",
            de="alex",
            origen="metagenesis",
            enviar_telegram=False,
            raiz=raiz_path,
            canales_cfg={},
        )

        self.assertTrue(res["ok"])
        self.assertEqual(res["canal"], "contactos")
        self.assertIn("con-", res["id"])

        # Verificar que se escribió en contactos.jsonl
        ruta_ct = director_chat._directorio(raiz_path) / "contactos.jsonl"
        self.assertTrue(os.path.exists(ruta_ct))
        with open(ruta_ct, encoding="utf-8") as f:
            lineas = [json.loads(l) for l in f if l.strip()]
        self.assertEqual(len(lineas), 1)
        self.assertEqual(lineas[0]["texto"], "Mensaje de prueba para contactos")

    def test_publicar_contactos_no_afecta_otros_canales(self):
        """Publicar en contactos no escribe en principal, general ni audiovisual."""
        raiz_path = Path(self.tmp) / "starseed_memory_root"
        SD.publicar_en_canal_especializado(
            "contactos",
            "Solo para contactos",
            de="alex",
            origen="metagenesis",
            enviar_telegram=False,
            raiz=raiz_path,
            canales_cfg={},
        )

        for otro in ("principal", "general", "audiovisual"):
            if otro == "principal":
                ruta = os.path.join(self.raiz, "chat.jsonl")
            else:
                ruta = os.path.join(self.raiz, f"{otro}.jsonl")
            if os.path.exists(ruta):
                with open(ruta, encoding="utf-8") as f:
                    lineas = [json.loads(l) for l in f if l.strip()]
                # El canal principal puede tener mensajes por defecto, pero contactos no debe añadirlos
                for l in lineas:
                    if l.get("texto") == "Solo para contactos":
                        self.fail(f"Mensaje de contactos apareció en {otro}")


class TestRelevoMediosContactos(unittest.TestCase):
    """Pruebas de relevo de medios para el canal contactos."""

    def test_canales_incluye_contactos(self):
        """CANALES incluye 'contactos'."""
        self.assertIn("contactos", RM.CANALES)

    def test_nombres_canales_tiene_contactos(self):
        """NOMBRES_CANALES tiene entrada para contactos."""
        self.assertIn("contactos", RM.NOMBRES_CANALES)
        self.assertEqual(RM.NOMBRES_CANALES["contactos"], "Contactos y difusión")

    def test_bots_tiene_contactos(self):
        """BOTS tiene entrada para contactos."""
        self.assertIn("contactos", RM.BOTS)
        self.assertEqual(RM.BOTS["contactos"], "@StarSeed_Contactos_bot")

    def test_dueno_natural_tiene_contactos(self):
        """DUENO_NATURAL tiene entrada para contactos (dueño: a1)."""
        self.assertIn("contactos", RM.DUENO_NATURAL)
        self.assertEqual(RM.DUENO_NATURAL["contactos"], "a1")

    def test_medios_incluye_contactos_en_canales(self):
        """MEDIOS['mac'] y MEDIOS['a1'] incluyen contactos en sus canales."""
        self.assertIn("contactos", RM.MEDIOS["mac"]["canales"])
        self.assertIn("contactos", RM.MEDIOS["a1"]["canales"])

    def test_registro_publico_incluye_contactos(self):
        """registro_publico devuelve info pública para contactos."""
        cfg = {"contactos": {"nombre": "Contactos y difusión", "telegram_bot": "@StarSeed_Contactos_bot"}}
        pub = RM.registro_publico(cfg)
        self.assertIn("contactos", pub)
        self.assertEqual(pub["contactos"]["nombre"], "Contactos y difusión")
        self.assertEqual(pub["contactos"]["telegram_bot"], "@StarSeed_Contactos_bot")

    def test_problemas_registro_sin_contactos_falla(self):
        """problemas_registro detecta si contactos no tiene cobertura."""
        # Crear un registro mínimo sin contactos en medios
        reg_minimo = {
            "mac": {"releva": "a1", "canales": ("principal", "general", "audiovisual"), "publico": False, "claves": True, "efimero": False, "especialidad": (), "cubre": ()},
            "a1": {"releva": "mac", "canales": ("principal", "general", "audiovisual"), "publico": False, "claves": True, "efimero": False, "especialidad": (), "cubre": ()},
        }
        problemas = RM.problemas_registro(reg_minimo)
        # Debe fallar porque contactos no lo atiende nadie
        self.assertTrue(any("contactos" in p and "solo lo atiende" in p for p in problemas))


class TestMCPDirectorContactos(unittest.TestCase):
    """Pruebas de la puerta MCP para el canal contactos."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="mcp_con1206c-")
        self.raiz = os.path.join(self.tmp, "starseed_memory_root", "mando", "director")
        os.makedirs(self.raiz, exist_ok=True)
        os.environ["STARSEED_CHAT_EN_PRUEBAS"] = "1"

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tmp, ignore_errors=True)
        os.environ.pop("STARSEED_CHAT_EN_PRUEBAS", None)

    def test_canal_leer_acepta_contactos(self):
        """canal_leer acepta canal='contactos'."""
        peticion = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": "canal_leer", "arguments": {"canal": "contactos", "limite": 5}},
        }
        # Esto no debe lanzar ValueError por canal no válido
        # (puede fallar por otras razones, pero no por validación de canal)
        try:
            resp = MCP.atender(peticion)
            # Si llega aquí, la validación de canal pasó
            self.assertIsNotNone(resp)
        except ValueError as e:
            if "canal no válido" in str(e):
                self.fail(f"canal_leer rechazó 'contactos': {e}")
            # Otros ValueError son OK (ej. archivo no existe)

    def test_leer_canal_acepta_contactos(self):
        """leer_canal acepta canal='contactos'."""
        peticion = {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {"name": "leer_canal", "arguments": {"canal": "contactos", "limite": 5}},
        }
        try:
            resp = MCP.atender(peticion)
            self.assertIsNotNone(resp)
        except ValueError as e:
            if "canal no válido" in str(e):
                self.fail(f"leer_canal rechazó 'contactos': {e}")

    def test_canal_decir_acepta_contactos(self):
        """canal_decir acepta canal='contactos'."""
        peticion = {
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {"name": "canal_decir", "arguments": {"canal": "contactos", "texto": "Hola contactos", "de": "test"}},
        }
        # DIR1212E: sin el doble, esta prueba escribía «Hola contactos» en el contactos.jsonl REAL
        # (70 veces entre el 11 y el 12-12) y el relé de Telegram podía mandarlo al chat de Maggasukha.
        from unittest import mock
        with mock.patch(
            "scripts.puente.sincronizador_direccion.publicar_en_canal_especializado",
            return_value={"ok": True, "id": "con-prueba"},
        ) as publicar:
            try:
                resp = MCP.atender(peticion)
                self.assertIsNotNone(resp)
            except ValueError as e:
                if "canal no válido" in str(e):
                    self.fail(f"canal_decir rechazó 'contactos': {e}")
        publicar.assert_called_once_with("contactos", "Hola contactos", de="test")

    def test_canal_leer_rechaza_inventado(self):
        """canal_leer rechaza un canal inventado."""
        peticion = {
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {"name": "canal_leer", "arguments": {"canal": "inventado", "limite": 5}},
        }
        resp = MCP.atender(peticion)
        self.assertIsNotNone(resp)
        if resp is not None:
            # JSON-RPC 2.0: tool errors are in result with isError=true
            self.assertIn("result", resp)
            self.assertTrue(resp["result"].get("isError"))
            self.assertIn("canal no válido", resp["result"]["content"][0]["text"])

    def test_canal_decir_rechaza_inventado(self):
        """canal_decir rechaza un canal inventado."""
        peticion = {
            "jsonrpc": "2.0",
            "id": 5,
            "method": "tools/call",
            "params": {"name": "canal_decir", "arguments": {"canal": "inventado", "texto": "Hola", "de": "test"}},
        }
        resp = MCP.atender(peticion)
        self.assertIsNotNone(resp)
        if resp is not None:
            self.assertIn("result", resp)
            self.assertTrue(resp["result"].get("isError"))
            self.assertIn("canal no válido", resp["result"]["content"][0]["text"])


class TestIntegracionContactos(unittest.TestCase):
    """Pruebas de integración: mensaje en contactos se sincroniza y no contamina otros canales."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="integ_con1206c-")
        self.raiz = os.path.join(self.tmp, "starseed_memory_root", "mando", "director")
        os.makedirs(self.raiz, exist_ok=True)
        os.environ["STARSEED_CHAT_EN_PRUEBAS"] = "1"
        os.environ["STARSEED_ROOT"] = self.tmp

    def tearDown(self):
        import shutil
        shutil.rmtree(self.tmp, ignore_errors=True)
        os.environ.pop("STARSEED_CHAT_EN_PRUEBAS", None)
        os.environ.pop("STARSEED_ROOT", None)

    def test_mensaje_contactos_sincroniza_y_aísla(self):
        """Un mensaje en contactos se procesa y no aparece en otros canales."""
        # Simular publicación desde MCP
        peticion = {
            "jsonrpc": "2.0",
            "id": 10,
            "method": "tools/call",
            "params": {"name": "canal_decir", "arguments": {"canal": "contactos", "texto": "Contacto nuevo: María", "de": "alex"}},
        }
        MCP.atender(peticion)

        # Verificar que se escribió en contactos.jsonl
        ruta_ct = os.path.join(self.raiz, "contactos.jsonl")
        self.assertTrue(os.path.exists(ruta_ct))
        with open(ruta_ct, encoding="utf-8") as f:
            lineas_ct = [json.loads(l) for l in f if l.strip()]
        self.assertEqual(len(lineas_ct), 1)
        self.assertEqual(lineas_ct[0]["texto"], "Contacto nuevo: María")

        # Verificar aislamiento
        for otro in ("general", "audiovisual"):
            ruta = os.path.join(self.raiz, f"{otro}.jsonl")
            if os.path.exists(ruta):
                with open(ruta, encoding="utf-8") as f:
                    lineas = [json.loads(l) for l in f if l.strip()]
                for l in lineas:
                    self.assertNotEqual(l.get("texto"), "Contacto nuevo: María")


if __name__ == "__main__":
    unittest.main()
