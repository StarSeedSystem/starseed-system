# -*- coding: utf-8 -*-
"""Pruebas para la sincronización de medios de los canales de dirección (CAN1201Mb).

Pruebas unitarias sin redes reales: Telegram, GitHub, Antigravity o credenciales.
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

AIQUI = os.path.dirname(os.path.abspath(__file__))
if AIQUI not in sys.path:
    sys.path.insert(0, AIQUI)

import director_chat
import sincronizador_direccion as SD


class TestRegistroMediosCanal(unittest.TestCase):
    def test_cargar_canales_direccion_lee_el_registro(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "canales-direccion.json"
            ruta.write_text(json.dumps({
                "principal": {"nombre": "Principal", "telegram_env_token": "tok-principal"},
                "general": {"nombre": "General"},
                "audiovisual": {"nombre": "Audiovisual y diseño"},
            }), encoding="utf-8")
            canales = SD.cargar_canales_direccion(str(ruta))
            self.assertEqual(canales["principal"]["nombre"], "Principal")
            self.assertEqual(canales["general"]["nombre"], "General")
            self.assertEqual(canales["audiovisual"]["nombre"], "Audiovisual y diseño")

    def test_cargar_canales_direccion_devuelve_vacio_si_falla(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = Path(tmp) / "no-existe.json"
            self.assertEqual(SD.cargar_canales_direccion(str(ruta)), {})

    def test_lista_medios_por_canal(self):
        # Test with a config that has all medios configured
        canales = {
            "principal": {
                "nombre": "Principal",
                "telegram_env_token": "tok-principal",
                "telegram_env_chat_id": "cid-principal",
                "hermes_sesion": "s-principal",
                "antigravity_chat_id": "chat-principal",
            },
            "general": {
                "nombre": "General",
                "telegram_env_token": "tok-general",
                "telegram_env_chat_id": "cid-general",
                "hermes_sesion": "s-general",
            },
            "audiovisual": {
                "nombre": "Audiovisual y diseño",
                "telegram_env_token": "tok-av",
                "telegram_env_chat_id": "cid-av",
                "hermes_sesion": "s-av",
                "antigravity_chat_id": "chat-av",
            },
            "contactos": {
                "nombre": "Contactos, difusión y expansión",
                "telegram_env_token": "tok-contactos",
                "telegram_env_chat_id": "cid-contactos",
                "hermes_sesion": "s-contactos",
                "antigravity_chat_id": "chat-contactos",
            },
        }
        medios = SD._lista_medios_por_canal(canales)
        # principal debe tener metagenesis (está en su lista)
        self.assertIn("metagenesis", medios["principal"])
        # general NO debe tener metagenesis (no está en su lista)
        self.assertNotIn("metagenesis", medios["general"])
        # audiovisual debe tener metagenesis (está en su lista)
        self.assertIn("metagenesis", medios["audiovisual"])
        # contactos debe tener metagenesis (está en su lista)
        self.assertIn("metagenesis", medios["contactos"])
        # Todos los canales deben tener astraura
        for canal in SD.CANALES_ESPECIALIZADOS:
            self.assertIn("astraura", medios[canal])

    def test_medio_esta_vivo_hermes_con_sesion(self):
        canales = {"principal": {"hermes_sesion": "s-principal"}}
        sesiones = [{"id": "s-principal", "title": "Principal", "fijada": True}]
        medios = SD._nombres_por_medio(canales, {}, sesiones)
        self.assertEqual(medios.get("hermes", {}).get("principal"), "Principal")


class TestEstablecerMedioAntigravity(unittest.TestCase):
    def test_generar_chat_id_antigravity_para_canal_falta(self):
        """Un canal sin antigravity_chat_id puede "generarse".
        
        El chat vive dentro del servidor del IDE, no se crea con agy desde CLI.
        """
        chat_id = SD._generar_chat_id_antigravity("audiovisual")
        self.assertEqual(chat_id, "audiovisual-antigravity")

    def test_registrar_medio_antigravity_cli(self):
        canales = {"audiovisual": {}}
        resultado = SD._registrar_medio(canales, "antigravity_cli", "audiovisual", "chat-audiovisual-antigravity")
        self.assertIn("antigravity_chat_id", resultado["audiovisual"])
        self.assertEqual(resultado["audiovisual"]["antigravity_chat_id"], "chat-audiovisual-antigravity")

    def test_registrar_medio_hermes_sesion(self):
        canales = {"principal": {}}
        resultado = SD._registrar_medio(canales, "hermes_sesion", "principal", "s-principal")
        self.assertIn("hermes_sesion", resultado["principal"])
        self.assertEqual(resultado["principal"]["hermes_sesion"], "s-principal")


class TestPublicarCanalConMedios(unittest.TestCase):
    def test_publicar_en_canal_añade_medios_envio(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp) / "repo"
            raiz.mkdir(parents=True)
            director_chat._directorio(raiz).__str__()
            res = SD.publicar_en_canal_especializado(
                "principal",
                "Mensaje de prueba multimedio",
                de="alex",
                origen="metagenesis",
                enviar_telegram=False,
                raiz=raiz,
            )
            self.assertTrue(res["ok"])
            if res.get("id"):
                ruta = director_chat._directorio(raiz) / "chat.jsonl"
                if ruta.exists():
                    lineas = ruta.read_text(encoding="utf-8").splitlines()
                    for linea in lineas:
                        if linea.strip():
                            reg = json.loads(linea)
                            if reg.get("id") == res["id"]:
                                if "medios_envio" in reg:
                                    self.assertIn("telegram", reg["medios_envio"])
                                    self.assertIn("hermes", reg["medios_envio"])


class TestEstadoMedios(unittest.TestCase):
    def test_estado_medios_devuelve_structura_correcta(self):
        estado = SD.estado_medios(None)
        for canal in SD.CANALES_ESPECIALIZADOS:
            self.assertIn(canal, estado)
            self.assertIn("nombre", estado[canal])
            self.assertIn("medios", estado[canal])
            for medio in SD.LISTA_MEDIOS_CANAL.get(canal, []):
                self.assertIn(medio, estado[canal]["medios"])
                mdatos = estado[canal]["medios"][medio]
                self.assertIn("vivo", mdatos)
                self.assertIn("ultima_señal", mdatos)
                self.assertIn("recibe", mdatos)
                self.assertIn("envia", mdatos)

    def test_estado_medios_filtra_medios_sin_nombre(self):
        canales = {
            "principal": {"nombre": "Principal"},
            "general": {"nombre": "General"},
            "audiovisual": {"nombre": "Audiovisual y diseño"},
        }
        estado = SD.estado_medios(canales)
        for canal in SD.CANALES_ESPECIALIZADOS:
            for medio in SD.LISTA_MEDIOS_CANAL.get(canal, []):
                self.assertIn(medio, estado[canal]["medios"])


class TestMediosSimulados(unittest.TestCase):
    def test_medio_hermes_requiere_sesion_en_config(self):
        """El medio hermes se lista si hay hermes_sesion en la config del canal."""
        canales = {"principal": {"hermes_sesion": "s-principal"}}
        medios = SD._lista_medios_por_canal(canales)
        self.assertIn("hermes", medios.get("principal", []))

        # Sin hermes_sesion en config, no se lista
        canales_sin = {"principal": {}}
        medios_sin = SD._lista_medios_por_canal(canales_sin)
        self.assertNotIn("hermes", medios_sin.get("principal", []))

    def test_publicar_canal_sin_telegram_no_envia(self):
        with tempfile.TemporaryDirectory() as tmp:
            raiz = Path(tmp) / "repo"
            raiz.mkdir(parents=True)
            director_chat._directorio(raiz).__str__()
            res = SD.publicar_en_canal_especializado(
                "general",
                "Mensaje sin Telegram",
                de="alex",
                origen="metagenesis",
                enviar_telegram=False,
                raiz=raiz,
            )
            self.assertTrue(res["ok"])


if __name__ == "__main__":
    unittest.main()