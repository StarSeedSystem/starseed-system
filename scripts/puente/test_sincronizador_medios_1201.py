#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de CAN1201M: registro de canales-direccion.json y comando `medios` con medios simulados.

PROHIBIDO en pruebas: Telegram, GitHub, Antigravity o cualquier red real y credenciales;
nunca imprimir tokens ni ids de chat de Telegram.
"""

import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from typing import Any, Dict, List, Optional
from unittest.mock import MagicMock, patch

AQUI = os.path.dirname(os.path.abspath(__file__))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import sincronizador_direccion as SD


CANALES_ESPERADOS = ("principal", "general", "audiovisual")

MEDIOS_CANALES_ESPERADOS = {
    "principal": (
        "telegram",
        "hermes",
        "antigravity_cli",
        "claude_cowork",
        "claude_cli",
        "codex",
        "astraura",
        "metagenesis",
        "jsonl",
    ),
    "general": (
        "telegram",
        "hermes",
        "antigravity_cli",
        "astraura",
        "metagenesis",
        "jsonl",
    ),
    "audiovisual": (
        "telegram",
        "hermes",
        "antigravity_cli",
        "astraura",
        "metagenesis",
        "jsonl",
    ),
}

NODOS_ESPERADOS = ("mac", "a1_oracle", "maggabox", "maggabook", "maggaboard", "maggaphone")


class TestRegistroCanalesDireccion(unittest.TestCase):
    """Pruebas del registro completo en canales-direccion.json."""

    def setUp(self) -> None:
        self.tmpdir = tempfile.mkdtemp()
        self.ruta_registro = Path(self.tmpdir) / "canales-direccion.json"

    def tearDown(self) -> None:
        import shutil
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _escribir_registro(self, datos: Dict[str, Any]) -> None:
        self.ruta_registro.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")

    def _leer_registro(self) -> Dict[str, Any]:
        return json.loads(self.ruta_registro.read_text(encoding="utf-8"))

    def test_registro_tiene_tres_canales(self) -> None:
        """El registro debe tener exactamente los tres canales canónicos."""
        registro = SD.cargar_canales_direccion(str(self.ruta_registro))
        self.assertEqual(set(registro.keys()), set(CANALES_ESPERADOS))

    def test_cada_canal_tiene_nombre(self) -> None:
        """Cada canal debe tener un campo `nombre` no vacío."""
        datos = {
            "principal": {"nombre": "Principal"},
            "general": {"nombre": "General"},
            "audiovisual": {"nombre": "Audiovisual y diseño"},
        }
        self._escribir_registro(datos)
        registro = SD.cargar_canales_direccion(str(self.ruta_registro))
        for canal in CANALES_ESPERADOS:
            self.assertIn("nombre", registro[canal])
            self.assertTrue(registro[canal]["nombre"].strip())

    def test_cada_canal_tiene_medios_completos(self) -> None:
        """Cada canal debe listar todos sus medios esperados con estado y nodos."""
        datos = {}
        for canal in CANALES_ESPERADOS:
            medios = {}
            for medio in MEDIOS_CANALES_ESPERADOS[canal]:
                medios[medio] = {
                    "activo": True,
                    "recibe": True,
                    "envia": True,
                    "ultima_senal": "2026-12-01T12:00:00Z",
                    "nodos": ["mac"],
                    "capacidades": ["texto", "archivos"],
                    "antena": "wifi" if medio != "jsonl" else "archivo",
                }
            datos[canal] = {"nombre": canal.capitalize(), "medios": medios}
        self._escribir_registro(datos)
        registro = SD.cargar_canales_direccion(str(self.ruta_registro))
        for canal in CANALES_ESPERADOS:
            self.assertIn("medios", registro[canal])
            medios = registro[canal]["medios"]
            esperados = set(MEDIOS_CANALES_ESPERADOS[canal])
            self.assertEqual(set(medios.keys()), esperados)
            for medio, info in medios.items():
                self.assertIn("activo", info)
                self.assertIn("recibe", info)
                self.assertIn("envia", info)
                self.assertIn("ultima_senal", info)
                self.assertIn("nodos", info)
                self.assertIsInstance(info["nodos"], list)
                self.assertTrue(all(n in NODOS_ESPERADOS for n in info["nodos"]))

    def test_canal_principal_tiene_antigravity_cli(self) -> None:
        """El canal principal debe tener antigravity_cli con chat_id."""
        datos = {
            "principal": {
                "nombre": "Principal",
                "medios": {
                    "antigravity_cli": {
                        "activo": True,
                        "chat_id": "antigravity_chat_id_principal",
                        "nodos": ["mac"],
                    }
                },
            },
            "general": {"nombre": "General", "medios": {}},
            "audiovisual": {"nombre": "Audiovisual y diseño", "medios": {}},
        }
        self._escribir_registro(datos)
        registro = SD.cargar_canales_direccion(str(self.ruta_registro))
        self.assertIn("antigravity_cli", registro["principal"]["medios"])
        self.assertIn("chat_id", registro["principal"]["medios"]["antigravity_cli"])

    def test_canales_secundarios_faltan_antigravity_cli_inicialmente(self) -> None:
        """General y Audiovisual no tienen antigravity_cli en el registro real (CAN1201M)."""
        datos = {
            "principal": {"nombre": "Principal", "medios": {"antigravity_cli": {"activo": True}}},
            "general": {"nombre": "General", "medios": {}},
            "audiovisual": {"nombre": "Audiovisual y diseño", "medios": {}},
        }
        self._escribir_registro(datos)
        registro = SD.cargar_canales_direccion(str(self.ruta_registro))
        self.assertNotIn("antigravity_cli", registro["general"]["medios"])
        self.assertNotIn("antigravity_cli", registro["audiovisual"]["medios"])

    def test_nodos_registrados_por_canal(self) -> None:
        """Cada canal debe registrar qué nodos lo sostienen."""
        datos = {
            "principal": {
                "nombre": "Principal",
                "medios": {},
                "nodos": [
                    {"id": "mac", "papel": "cartero, sincronizador, espejo"},
                    {"id": "a1_oracle", "papel": "nube; escritura de peticiones"},
                    {"id": "maggabox", "papel": "nodo Linux, respaldo P2P"},
                    {"id": "maggabook", "papel": "neurona portátil"},
                    {"id": "maggaboard", "papel": "neurona de escritorio"},
                    {"id": "maggaphone", "papel": "neurona móvil"},
                ],
            },
            "general": {"nombre": "General", "medios": {}, "nodos": []},
            "audiovisual": {"nombre": "Audiovisual y diseño", "medios": {}, "nodos": []},
        }
        self._escribir_registro(datos)
        registro = SD.cargar_canales_direccion(str(self.ruta_registro))
        self.assertIn("nodos", registro["principal"])
        nodos = registro["principal"]["nodos"]
        self.assertEqual(len(nodos), 6)
        ids = {n["id"] for n in nodos}
        self.assertEqual(ids, set(NODOS_ESPERADOS))

    def test_no_valores_secretos_en_registro(self) -> None:
        """El registro nunca debe contener valores secretos (tokens, claves, chat_ids reales de Telegram)."""
        datos = {
            "principal": {
                "nombre": "Principal",
                "medios": {
                    "telegram": {"token_env": "TELEGRAM_MAGGACORTEX_BOT_TOKEN", "chat_id_env": "TELEGRAM_MAGGACORTEX_CHAT_ID"},
                    "hermes": {"sesion": "Dirección MetaGenesis"},
                },
            },
            "general": {"nombre": "General", "medios": {}},
            "audiovisual": {"nombre": "Audiovisual y diseño", "medios": {}},
        }
        self._escribir_registro(datos)
        registro = SD.cargar_canales_direccion(str(self.ruta_registro))
        # Verificar que solo hay nombres de variables de entorno, no valores
        telegram = registro["principal"]["medios"]["telegram"]
        self.assertTrue(telegram["token_env"].startswith("TELEGRAM_"))
        self.assertTrue(telegram["chat_id_env"].startswith("TELEGRAM_"))
        # No debe haber valores que parezcan tokens reales
        for canal in registro.values():
            for medio in canal.get("medios", {}).values():
                for v in medio.values():
                    if isinstance(v, str):
                        self.assertFalse(v.startswith("bot") or ":" in v, f"Posible token real en registro: {v[:20]}...")


class TestComandoMedios(unittest.TestCase):
    """Pruebas del comando `sincronizador_direccion.py medios [--canal X]`."""

    def setUp(self) -> None:
        self.tmpdir = tempfile.mkdtemp()
        self.ruta_registro = Path(self.tmpdir) / "canales-direccion.json"
        self._crear_registro_completo()

    def tearDown(self) -> None:
        import shutil
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _crear_registro_completo(self) -> None:
        datos = {}
        for canal in CANALES_ESPERADOS:
            medios = {}
            for medio in MEDIOS_CANALES_ESPERADOS[canal]:
                medios[medio] = {
                    "activo": True,
                    "recibe": True,
                    "envia": True,
                    "ultima_senal": "2026-12-01T12:00:00Z",
                    "nodos": ["mac"],
                    "capacidades": ["texto"],
                    "antena": "wifi" if medio != "jsonl" else "archivo",
                }
            datos[canal] = {"nombre": canal.capitalize(), "medios": medios, "nodos": []}
        self.ruta_registro.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")

    def test_medios_lista_todos_canales_por_defecto(self) -> None:
        """Sin --canal, lista los medios de los tres canales."""
        import io
        from contextlib import redirect_stdout

        f = io.StringIO()
        with redirect_stdout(f):
            # Simular argv
            with patch.object(sys, "argv", ["sincronizador_direccion.py", "medios"]):
                # Necesitamos que cargar_canales_direccion lea nuestro archivo temporal
                with patch.object(SD, "RUTA_CANALES_DEFECTO", str(self.ruta_registro)):
                    SD.main()
        salida = f.getvalue()
        for canal in CANALES_ESPERADOS:
            self.assertIn(canal, salida)
            for medio in MEDIOS_CANALES_ESPERADOS[canal]:
                self.assertIn(medio, salida)

    def test_medios_filtra_por_canal(self) -> None:
        """Con --canal, solo muestra ese canal."""
        import io
        from contextlib import redirect_stdout

        f = io.StringIO()
        with redirect_stdout(f):
            with patch.object(sys, "argv", ["sincronizador_direccion.py", "medios", "--canal", "principal"]):
                with patch.object(SD, "RUTA_CANALES_DEFECTO", str(self.ruta_registro)):
                    SD.main()
        salida = f.getvalue()
        self.assertIn("principal", salida)
        self.assertNotIn("general", salida)
        self.assertNotIn("audiovisual", salida)

    def test_medios_muestra_estado_vivo(self) -> None:
        """Cada medio muestra su estado vivo: última señal, recibe, envía."""
        import io
        from contextlib import redirect_stdout

        # Modificar un medio para que esté caído
        datos = json.loads(self.ruta_registro.read_text(encoding="utf-8"))
        datos["principal"]["medios"]["telegram"]["activo"] = False
        datos["principal"]["medios"]["telegram"]["recibe"] = False
        datos["principal"]["medios"]["telegram"]["ultima_senal"] = "2026-11-20T10:00:00Z"
        self.ruta_registro.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")

        f = io.StringIO()
        with redirect_stdout(f):
            with patch.object(sys, "argv", ["sincronizador_direccion.py", "medios", "--canal", "principal"]):
                with patch.object(SD, "RUTA_CANALES_DEFECTO", str(self.ruta_registro)):
                    SD.main()
        salida = f.getvalue()
        self.assertIn("CAÍDO", salida.upper())  # Debe avisar en llano del caído
        self.assertIn("telegram", salida)

    def test_medios_avisa_nombre_distinto(self) -> None:
        """Avisa si el nombre en un medio no coincide con el canónico."""
        datos = json.loads(self.ruta_registro.read_text(encoding="utf-8"))
        datos["principal"]["medios"]["telegram"]["nombre_en_medio"] = "Nombre Incorrecto"
        self.ruta_registro.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")

        import io
        from contextlib import redirect_stdout

        f = io.StringIO()
        with redirect_stdout(f):
            with patch.object(sys, "argv", ["sincronizador_direccion.py", "medios", "--canal", "principal"]):
                with patch.object(SD, "RUTA_CANALES_DEFECTO", str(self.ruta_registro)):
                    SD.main()
        salida = f.getvalue()
        self.assertIn("DISTINTO", salida.upper())  # Debe avisar del nombre distinto


class TestComandoPublicarCanal(unittest.TestCase):
    """Pruebas del comando `publicar-canal` que entrega a TODOS los medios."""

    def setUp(self) -> None:
        self.tmpdir = tempfile.mkdtemp()
        self.ruta_registro = Path(self.tmpdir) / "canales-direccion.json"
        self._crear_registro_completo()

    def tearDown(self) -> None:
        import shutil
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _crear_registro_completo(self) -> None:
        datos = {}
        for canal in CANALES_ESPERADOS:
            medios = {}
            for medio in MEDIOS_CANALES_ESPERADOS[canal]:
                medios[medio] = {
                    "activo": True,
                    "recibe": True,
                    "envia": True,
                    "nodos": ["mac"],
                }
            datos[canal] = {"nombre": canal.capitalize(), "medios": medios, "nodos": []}
        self.ruta_registro.write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")

    def test_publicar_canal_entrega_a_todos_los_medios(self) -> None:
        """publicar-canal debe intentar entregar a cada medio del canal."""
        # Mock de las funciones de envío
        with patch.object(SD, "enviar_telegram_canal") as mock_tg, \
             patch.object(SD, "espejar_hacia_hermes") as mock_hermes, \
             patch.object(SD, "publicar_en_canal_especializado") as mock_pub:

            mock_tg.return_value = (True, "ok")
            mock_hermes.return_value = 1
            mock_pub.return_value = {"ok": True, "id": "test-123"}

            import io
            from contextlib import redirect_stdout

            f = io.StringIO()
            with redirect_stdout(f):
                with patch.object(sys, "argv", ["sincronizador_direccion.py", "publicar-canal", "--canal", "principal", "--texto", "Mensaje de prueba"]):
                    with patch.object(SD, "RUTA_CANALES_DEFECTO", str(self.ruta_registro)):
                        SD.main()
            salida = f.getvalue()
            resultado = json.loads(salida.strip())
            self.assertTrue(resultado.get("ok"))
            # Verificar que se intentó enviar a Telegram
            mock_tg.assert_called()
            # Verificar que se intentó espejar a Hermes
            mock_hermes.assert_called()

    def test_publicar_canal_anota_por_que_medio_llego(self) -> None:
        """El resultado debe indicar por qué medio llegó a cada uno."""
        with patch.object(SD, "enviar_telegram_canal") as mock_tg, \
             patch.object(SD, "espejar_hacia_hermes") as mock_hermes, \
             patch.object(SD, "publicar_en_canal_especializado") as mock_pub:

            mock_tg.return_value = (True, "ok")
            mock_hermes.return_value = 1
            mock_pub.return_value = {"ok": True, "id": "test-123", "telegram_ok": True, "hermes_ok": True}

            import io
            from contextlib import redirect_stdout

            f = io.StringIO()
            with redirect_stdout(f):
                with patch.object(sys, "argv", ["sincronizador_direccion.py", "publicar-canal", "--canal", "principal", "--texto", "Mensaje de prueba"]):
                    with patch.object(SD, "RUTA_CANALES_DEFECTO", str(self.ruta_registro)):
                        SD.main()
            salida = f.getvalue()
            resultado = json.loads(salida.strip())
            # El resultado debe tener detalle de cada medio
            self.assertIn("detalle", resultado)
            self.assertIn("telegram", resultado["detalle"].lower())


if __name__ == "__main__":
    unittest.main()
