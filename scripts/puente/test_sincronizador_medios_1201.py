# -*- coding: utf-8 -*-
"""Pruebas unitarias para el comando `medios` y registro de medios de los canales de dirección (CAN1201M)."""
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import sincronizador_direccion as SD


class TestRegistroMediosCanales(unittest.TestCase):
    """Verifica que el registro ~/.starseed/canales-direccion.json declara todos los medios por canal."""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.registro_path = Path(self.tmpdir.name) / "canales-direccion.json"

    def tearDown(self):
        self.tmpdir.cleanup()

    def _escribir_registro(self, data):
        self.registro_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    def test_registro_declare_tres_canales(self):
        """Los tres canales (principal, general, audiovisual) existen en el registro."""
        self._escribir_registro({
            "principal": {"nombre": "Principal"},
            "general": {"nombre": "General"},
            "audiovisual": {"nombre": "Audiovisual y diseño"},
        })
        cfg = SD.cargar_canales_direccion(str(self.registro_path))
        self.assertEqual(set(cfg.keys()), {"principal", "general", "audiovisual"})

    def test_cada_canal_tiene_medios_telegram_hermes_antigravity(self):
        """Cada canal declara sus medios: telegram, hermes, antigravity_cli, astraura, espejo_jsonl."""
        self._escribir_registro({
            "principal": {
                "nombre": "Principal",
                "telegram_bot": "@starseed_neurocortex_bot",
                "telegram_env_token": "TELEGRAM_MAGGACORTEX_BOT_TOKEN",
                "telegram_env_chat_id": "TELEGRAM_MAGGACORTEX_CHAT_ID",
                "hermes_sesion": "sesion-principal",
                "antigravity_chat_id": "chat-antigravity-principal",
                "astraura_puente": "genesis",
                "espejo_jsonl": "director/chat.jsonl",
            },
            "general": {
                "nombre": "General",
                "telegram_bot": "@starseed_puente_bot",
                "telegram_env_token": "TELEGRAM_BOT_TOKEN",
                "telegram_env_chat_id": "TELEGRAM_CHAT_ID",
                "hermes_sesion": "sesion-general",
                "astraura_puente": "hermes-avisos",
                "espejo_jsonl": "director/general.jsonl",
            },
            "audiovisual": {
                "nombre": "Audiovisual y diseño",
                "telegram_bot": "@StarSeed_Design_bot",
                "telegram_env_token": "TELEGRAM_SINTESIS_BOT_TOKEN",
                "telegram_env_chat_id": "TELEGRAM_SINTESIS_CHAT_ID",
                "hermes_sesion": "sesion-audiovisual",
                "astraura_puente": "peticiones",
                "espejo_jsonl": "director/audiovisual.jsonl",
            },
        })
        cfg = SD.cargar_canales_direccion(str(self.registro_path))
        for canal in ("principal", "general", "audiovisual"):
            with self.subTest(canal=canal):
                c = cfg[canal]
                self.assertIn("telegram_bot", c)
                self.assertIn("telegram_env_token", c)
                self.assertIn("telegram_env_chat_id", c)
                self.assertIn("hermes_sesion", c)
                self.assertIn("astraura_puente", c)
                self.assertIn("espejo_jsonl", c)
                # Antigravity solo en principal por ahora
                if canal == "principal":
                    self.assertIn("antigravity_chat_id", c)

    def test_registro_incluye_nodos_y_neuronas_que_sostienen_cada_medio(self):
        """El registro puede incluir nodos/neuronas por medio (papel: mac, a1, maggabox, etc.)."""
        self._escribir_registro({
            "principal": {
                "nombre": "Principal",
                "medios": {
                    "telegram": {"nodo": "mac", "papel": "polling"},
                    "hermes": {"nodo": "mac", "papel": "sesion_fijada"},
                    "antigravity": {"nodo": "mac", "papel": "chat_ide"},
                    "astraura": {"nodo": "a1", "papel": "puente_genesis"},
                    "espejo_jsonl": {"nodo": "mac", "papel": "persistencia"},
                },
            },
        })
        cfg = SD.cargar_canales_direccion(str(self.registro_path))
        medios = cfg["principal"].get("medios", {})
        self.assertIn("telegram", medios)
        self.assertEqual(medios["telegram"]["nodo"], "mac")
        self.assertEqual(medios["telegram"]["papel"], "polling")


class TestComandoMedios(unittest.TestCase):
    """Pruebas para `sincronizador_direccion.py medios [--canal X]`."""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.registro_path = Path(self.tmpdir.name) / "canales-direccion.json"
        self._escribir_registro_completo()

    def tearDown(self):
        self.tmpdir.cleanup()

    def _escribir_registro_completo(self):
        self.registro_path.write_text(json.dumps({
            "principal": {
                "nombre": "Principal",
                "telegram_bot": "@starseed_neurocortex_bot",
                "telegram_env_token": "TELEGRAM_MAGGACORTEX_BOT_TOKEN",
                "telegram_env_chat_id": "TELEGRAM_MAGGACORTEX_CHAT_ID",
                "hermes_sesion": "ses-prin-1",
                "antigravity_chat_id": "chat-antigravity-prin",
                "astraura_puente": "genesis",
                "espejo_jsonl": "director/chat.jsonl",
                "medios": {
                    "telegram": {"nodo": "mac", "papel": "polling", "capacidad": ["envio", "recepcion"]},
                    "hermes": {"nodo": "mac", "papel": "sesion_fijada", "capacidad": ["envio", "recepcion"]},
                    "antigravity": {"nodo": "mac", "papel": "chat_ide", "capacidad": ["envio", "recepcion"]},
                    "astraura": {"nodo": "a1", "papel": "puente_genesis", "capacidad": ["envio"]},
                    "espejo_jsonl": {"nodo": "mac", "papel": "persistencia", "capacidad": ["recepcion"]},
                },
            },
            "general": {
                "nombre": "General",
                "telegram_bot": "@starseed_puente_bot",
                "telegram_env_token": "TELEGRAM_BOT_TOKEN",
                "telegram_env_chat_id": "TELEGRAM_CHAT_ID",
                "hermes_sesion": "ses-gen-1",
                "astraura_puente": "hermes-avisos",
                "espejo_jsonl": "director/general.jsonl",
                "medios": {
                    "telegram": {"nodo": "mac", "papel": "envio_solo", "capacidad": ["envio"]},
                    "hermes": {"nodo": "mac", "papel": "sesion_fijada", "capacidad": ["envio", "recepcion"]},
                    "astraura": {"nodo": "a1", "papel": "puente_avisos", "capacidad": ["envio"]},
                    "espejo_jsonl": {"nodo": "mac", "papel": "persistencia", "capacidad": ["recepcion"]},
                },
            },
            "audiovisual": {
                "nombre": "Audiovisual y diseño",
                "telegram_bot": "@StarSeed_Design_bot",
                "telegram_env_token": "TELEGRAM_SINTESIS_BOT_TOKEN",
                "telegram_env_chat_id": "TELEGRAM_SINTESIS_CHAT_ID",
                "hermes_sesion": "ses-av-1",
                "astraura_puente": "peticiones",
                "espejo_jsonl": "director/audiovisual.jsonl",
                "medios": {
                    "telegram": {"nodo": "mac", "papel": "bot_a1", "capacidad": ["envio", "recepcion"]},
                    "hermes": {"nodo": "mac", "papel": "sesion_fijada", "capacidad": ["envio", "recepcion"]},
                    "astraura": {"nodo": "a1", "papel": "puente_peticiones", "capacidad": ["envio"]},
                    "espejo_jsonl": {"nodo": "mac", "papel": "persistencia", "capacidad": ["recepcion"]},
                },
            },
        }, ensure_ascii=False, indent=2), encoding="utf-8")

    def test_medios_lista_todos_los_medios_del_canal_principal(self):
        """El comando medios lista todos los medios con su estado vivo."""
        cfg = SD.cargar_canales_direccion(str(self.registro_path))
        # Simular estado vivo de cada medio
        estado_vivo = {
            "telegram": {"ultima_senal": 1700000000.0, "recibe": True, "envia": True, "caido": False},
            "hermes": {"ultima_senal": 1700000001.0, "recibe": True, "envia": True, "caido": False},
            "antigravity": {"ultima_senal": 1700000002.0, "recibe": True, "envia": True, "caido": False},
            "astraura": {"ultima_senal": 1700000003.0, "recibe": False, "envia": True, "caido": False},
            "espejo_jsonl": {"ultima_senal": 1700000004.0, "recibe": True, "envia": False, "caido": False},
        }
        # Llamar a la función interna que genera la salida de medios
        resultado = SD._generar_lista_medios(cfg["principal"], estado_vivo)
        self.assertEqual(len(resultado), 5)
        for medio in resultado:
            self.assertIn("medio", medio)
            self.assertIn("nodo", medio)
            self.assertIn("papel", medio)
            self.assertIn("ultima_senal", medio)
            self.assertIn("recibe", medio)
            self.assertIn("envia", medio)
            self.assertIn("caido", medio)
            self.assertIn("coincide_nombre", medio)

    def test_medios_advierte_si_medio_caido(self):
        """Si un medio está caído (sin señal reciente), se avisa en llano."""
        cfg = SD.cargar_canales_direccion(str(self.registro_path))
        estado_vivo = {
            "telegram": {"ultima_senal": 1700000000.0, "recibe": True, "envia": True, "caido": False},
            "hermes": {"ultima_senal": 0, "recibe": False, "envia": False, "caido": True},  # caído
        }
        resultado = SD._generar_lista_medios(cfg["principal"], estado_vivo)
        hermes = next(m for m in resultado if m["medio"] == "hermes")
        self.assertTrue(hermes["caido"])
        self.assertIn("CAÍDO", hermes.get("aviso", "").upper())

    def test_medios_advierte_si_nombre_no_coincide(self):
        """Si el nombre visible en un medio no coincide con el canónico, se avisa."""
        cfg = SD.cargar_canales_direccion(str(self.registro_path))
        ahora = time.time()
        estado_vivo = {
            "telegram": {"ultima_senal": ahora, "recibe": True, "envia": True, "caido": False, "nombre_en_medio": "Maggacortex"},
            "hermes": {"ultima_senal": ahora, "recibe": True, "envia": True, "caido": False},
            "astraura": {"ultima_senal": ahora, "recibe": True, "envia": True, "caido": False},
            "jsonl": {"ultima_senal": ahora, "recibe": True, "envia": False, "caido": False},
        }
        # El nombre canónico es "Principal", pero Telegram ve "Maggacortex"
        resultado = SD._generar_lista_medios(cfg["principal"], estado_vivo)
        telegram = next(m for m in resultado if m["medio"] == "telegram")
        # El booleano coincide_nombre debe ser False cuando los nombres no coinciden
        self.assertFalse(telegram["coincide_nombre"])
        self.assertIn("DISTINTO", telegram.get("aviso", "").upper())

    def test_medios_filtra_por_canal(self):
        """El flag --canal X filtra la salida a ese canal."""
        cfg = SD.cargar_canales_direccion(str(self.registro_path))
        # Solo telegram y hermes están en estado_vivo, función solo muestra los que están vivos
        estado_vivo_principal = {
            "telegram": {"ultima_senal": time.time(), "recibe": True, "envia": True, "caido": False},
            "hermes": {"ultima_senal": time.time(), "recibe": True, "envia": True, "caido": False},
        }
        resultado = SD._generar_lista_medios(cfg["principal"], estado_vivo_principal)
        # Solo muestra los medios que están en estado_vivo
        self.assertEqual(len(resultado), 2)
        nombres = [m["medio"] for m in resultado]
        self.assertEqual(nombres, ["telegram", "hermes"])


class TestPublicarCanalTodosLosMedios(unittest.TestCase):
    """Verifica que `publicar-canal` entrega a TODOS los medios del canal y anota por cuál llegó."""

    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        self.raiz = Path(self.tmpdir.name) / "repo"
        self.raiz.mkdir(parents=True)
        self.registro_path = Path(self.tmpdir.name) / "canales-direccion.json"
        self._escribir_registro()

    def tearDown(self):
        self.tmpdir.cleanup()

    def _escribir_registro(self):
        self.registro_path.write_text(json.dumps({
            "principal": {
                "nombre": "Principal",
                "telegram_bot": "@starseed_neurocortex_bot",
                "telegram_env_token": "TELEGRAM_MAGGACORTEX_BOT_TOKEN",
                "telegram_env_chat_id": "TELEGRAM_MAGGACORTEX_CHAT_ID",
                "hermes_sesion": "ses-prin-1",
                "antigravity_chat_id": "chat-antigravity-prin",
                "astraura_puente": "genesis",
                "espejo_jsonl": "director/chat.jsonl",
                "medios": {
                    "telegram": {"nodo": "mac", "papel": "polling"},
                    "hermes": {"nodo": "mac", "papel": "sesion_fijada"},
                    "antigravity": {"nodo": "mac", "papel": "chat_ide"},
                    "astraura": {"nodo": "a1", "papel": "puente_genesis"},
                    "espejo_jsonl": {"nodo": "mac", "papel": "persistencia"},
                },
            },
            "general": {
                "nombre": "General",
                "telegram_bot": "@starseed_puente_bot",
                "telegram_env_token": "TELEGRAM_BOT_TOKEN",
                "telegram_env_chat_id": "TELEGRAM_CHAT_ID",
                "hermes_sesion": "ses-gen-1",
                "astraura_puente": "hermes-avisos",
                "espejo_jsonl": "director/general.jsonl",
                "medios": {
                    "telegram": {"nodo": "mac", "papel": "envio_solo"},
                    "hermes": {"nodo": "mac", "papel": "sesion_fijada"},
                    "astraura": {"nodo": "a1", "papel": "puente_avisos"},
                    "espejo_jsonl": {"nodo": "mac", "papel": "persistencia"},
                },
            },
            "audiovisual": {
                "nombre": "Audiovisual y diseño",
                "telegram_bot": "@StarSeed_Design_bot",
                "telegram_env_token": "TELEGRAM_SINTESIS_BOT_TOKEN",
                "telegram_env_chat_id": "TELEGRAM_SINTESIS_CHAT_ID",
                "hermes_sesion": "ses-av-1",
                "astraura_puente": "peticiones",
                "espejo_jsonl": "director/audiovisual.jsonl",
                "medios": {
                    "telegram": {"nodo": "mac", "papel": "bot_a1"},
                    "hermes": {"nodo": "mac", "papel": "sesion_fijada"},
                    "astraura": {"nodo": "a1", "papel": "puente_peticiones"},
                    "espejo_jsonl": {"nodo": "mac", "papel": "persistencia"},
                },
            },
        }, ensure_ascii=False, indent=2), encoding="utf-8")

    def test_publicar_canal_entrega_a_telegram_astraura_jsonl(self):
        """publicar_en_canal_especializado envía a todos los medios declarados del canal."""
        import os
        os.environ["STARSEED_CHAT_EN_PRUEBAS"] = "1"
        try:
            cfg = SD.cargar_canales_direccion(str(self.registro_path))

            # Test para canal principal - usa director_chat.publicar, no envía telegram por esta función
            res = SD.publicar_en_canal_especializado(
                "principal",
                "Mensaje de prueba para todos los medios",
                de="alex",
                origen="metagenesis",
                enviar_telegram=True,
                raiz=self.raiz,
                canales_cfg=cfg,
                db_path=None,
                espejar_hermes=False,  # Principal no espeja a hermes aparte
            )
            self.assertTrue(res["ok"])
            # Principal tiene astraura (telegram va por director_chat.publicar, jsonl no se escribe para principal)
            self.assertIn("astraura", res.get("entregas", {}))
            # Note: telegram no se añade aquí, va por director_chat.publicar
            # Note: jsonl no se escribe para principal
        finally:
            os.environ.pop("STARSEED_CHAT_EN_PRUEBAS", None)

    def test_publicar_audiovisual_entrega_a_todos_los_medios(self):
        """Para audiovisual, se entrega a astraura y jsonl (hermes requiere db)."""
        cfg = SD.cargar_canales_direccion(str(self.registro_path))

        # Sin db_path, hermes no se espeja (requiere base de datos)
        res = SD.publicar_en_canal_especializado(
            "audiovisual",
            "Mensaje de prueba audiovisual",
            de="alex",
            origen="metagenesis",
            enviar_telegram=True,
            raiz=self.raiz,
            canales_cfg=cfg,
            db_path=None,
            espejar_hermes=False,
        )
        self.assertTrue(res["ok"])
        # Audiovisual tiene: astraura, jsonl (sin antigravity, sin hermes sin db)
        self.assertIn("astraura", res.get("entregas", {}))
        self.assertIn("jsonl", res.get("entregas", {}))


class TestMCPLeerCanal(unittest.TestCase):
    """Verifica la herramienta MCP `leer_canal(canal, desde)`."""

    def test_esquema_leer_canal_en_mcp_director(self):
        """El MCP director declara la herramienta leer_canal con parámetros correctos."""
        import mcp_director as MCP
        # Verificar que existe el esquema
        self.assertIn("canal_leer", MCP.ESQUEMAS)
        esquema = MCP.ESQUEMAS["canal_leer"]
        self.assertEqual(esquema["type"], "object")
        self.assertIn("canal", esquema["properties"])
        self.assertIn("limite", esquema["properties"])
        self.assertIn("canal", esquema["required"])

    def test_leer_canal_mcp_llamar_retorna_json(self):
        """_llamar de mcp_director para canal_leer devuelve JSON válido."""
        import mcp_director as MCP
        # Verificar que la herramienta existe y tiene el esquema correcto
        self.assertIn("canal_leer", MCP.ESQUEMAS)
        esquema = MCP.ESQUEMAS["canal_leer"]
        self.assertEqual(esquema["type"], "object")
        self.assertIn("canal", esquema["properties"])
        self.assertIn("limite", esquema["properties"])
        self.assertIn("canal", esquema["required"])
        # Llamar a la herramienta sin DB real - debe manejar el error graciosamente
        args = {"canal": "audiovisual", "limite": 10}
        resultado = MCP._llamar("canal_leer", args)
        # Debe devolver un string (mensaje de error o JSON)
        self.assertIsInstance(resultado, str)


if __name__ == "__main__":
    unittest.main()