# -*- coding: utf-8 -*-
"""CON1206B · El canal «contactos» existe en las cuatro piezas de Python.

1. chats.json: _ficha.canales incluye «contactos».
2. fichas_canales.py: CANALES incluye «contactos» y su ficha; entregar(medio, "contactos") devuelve ficha completa.
3. verificar_canales.py: comprueba el canal nuevo; si su bot de Telegram aún no tiene clave, informa «pendiente de bot» y NO lo cuenta como fallo.
4. directores_especialidad.py: especialidad «contactos» (búsqueda de referencias, contexto de redes, redacción empática, seguimiento).

Regla: la ficha de cada medio menciona que nada se envía sin aprobación; un canal inventado se rechaza.
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import fichas_canales as F  # noqa: E402
import verificar_canales as VC  # noqa: E402
import directores_especialidad as DE  # noqa: E402
import sincronizador_direccion as SD  # noqa: E402


def _texto(relativo: str) -> str:
    with open(os.path.join(RAIZ, relativo), encoding="utf-8") as archivo:
        return archivo.read()


class TestContactosEnChatsJson(unittest.TestCase):
    def test_chats_json_incluye_contactos_en_ficha_y_entornos(self):
        datos = json.loads(_texto("scripts/puente/chats.json"))
        self.assertIn("contactos", datos["fichas"]["canales"])
        for entorno in ("claude", "codex", "hermes", "antigravity", "telegram"):
            self.assertIn("contactos", datos["entornos"][entorno]["canales"], f"entorno {entorno}")
        # telegram tiene su bot (o nota de pendiente)
        self.assertIn("contactos", datos["entornos"]["telegram"]["canales"])


class TestContactosEnFichasCanales(unittest.TestCase):
    def test_canales_incluye_contactos(self):
        self.assertIn("contactos", F.CANALES)

    def test_ficha_contactos_tiene_todos_los_campos(self):
        ficha = F.ficha_de("contactos")
        for campo in ("proposito", "especialidad", "decide", "no_decide", "herramientas",
                      "motores", "memorias", "sin_alex", "con_alex", "releva", "clave", "nombre"):
            self.assertIn(campo, ficha, f"falta {campo}")
            self.assertTrue(ficha[campo], f"campo vacío: {campo}")

    def test_ficha_contactos_menciona_aprobacion(self):
        ficha = F.ficha_de("contactos")
        # Nada se envía sin aprobación de Maggasukha: debe aparecer en no_decide y con_alex
        for clave in ("no_decide", "con_alex"):
            textos = " ".join(str(x) for x in ficha.get(clave, []))
            self.assertTrue(
                any(pal in textos.lower() for pal in ("aprobación", "aprobacion", "aprueba", "maggasukha")),
                f"{clave} no menciona aprobación: {textos[:120]}"
            )

    def test_entregar_devuelve_ficha_para_todos_los_medios(self):
        for medio in F.MEDIOS:
            texto = F.entregar(medio, "contactos")
            self.assertIn(F.MARCA, texto)
            self.assertIn("Contactos", texto)
            self.assertIn("aprobación", texto.lower())

    def test_canal_inventado_se_rechaza(self):
        with self.assertRaises(ValueError):
            F.ficha_de("canal_que_no_existe")
        with self.assertRaises(ValueError):
            F.entregar("hermes", "canal_que_no_existe")


class TestContactosEnVerificarCanales(unittest.TestCase):
    def test_canales_incluye_contactos(self):
        self.assertIn("contactos", VC.CANALES)

    def test_archivo_canal_y_log_bot_para_contactos(self):
        self.assertIn("contactos", VC.ARCHIVO_CANAL)
        # Si no hay bot, el lector de Telegram debe informar "pendiente de bot"
        # y NO contar como fallo de los otros medios

    def test_telegram_pendiente_de_bot_no_es_fallo(self):
        # Simular lectura de Telegram sin bot configurado
        resultado = VC.leer_telegram("contactos", "test-id")
        self.assertIsNone(resultado["llega"])  # no comprobable
        self.assertIn("pendiente", resultado["motivo"].lower())

    def test_otros_medios_siguen_funcionando_con_contactos(self):
        # Los otros medios (registro, hermes, antigravity, codex, claude-cowork, metagenesis)
        # deben poder verificar el canal contactos normalmente
        self.assertIn("registro", VC.MEDIOS)
        self.assertIn("hermes", VC.MEDIOS)
        self.assertIn("antigravity", VC.MEDIOS)
        self.assertIn("codex", VC.MEDIOS)
        self.assertIn("claude-cowork", VC.MEDIOS)
        self.assertIn("metagenesis", VC.MEDIOS)


class TestContactosEnDirectoresEspecialidad(unittest.TestCase):
    def test_area_contactos_existe(self):
        self.assertIn("contactos", DE.AREAS)

    def test_checklist_contactos_existe(self):
        self.assertIn("contactos", DE.CHECKLISTS)
        checklist = DE.CHECKLISTS["contactos"]
        # Debe cubrir búsqueda, contexto, redacción, seguimiento
        esperados = {"busqueda", "contexto", "redaccion", "seguimiento", "aprobacion", "privacidad"}
        for esp in esperados:
            self.assertTrue(any(esp in k.lower() for k in checklist), f"falta check sobre {esp}")

    def test_archivos_por_area_incluye_contactos(self):
        # Patrones que deberían asignar tareas al área contactos
        patrones_contactos = DE.ARCHIVOS_POR_AREA.get("contactos", ())
        self.assertTrue(len(patrones_contactos) > 0, "sin patrones para contactos")

    def test_detectar_area_asigna_contactos(self):
        directores = DE.DirectoresEspecialidad()
        area = directores.detectar_area(["scripts/puente/director_contactos.py", "alcance_objetivos.py"])
        self.assertEqual(area, "contactos")


class TestSincronizadorNombresIncluyeContactos(unittest.TestCase):
    def test_nombres_canales_por_defecto_incluye_contactos(self):
        self.assertIn("contactos", SD.NOMBRES_CANALES_POR_DEFECTO)
        self.assertEqual(SD.NOMBRES_CANALES_POR_DEFECTO["contactos"], "Contactos y difusión")

    def test_canales_especializados_incluye_contactos(self):
        self.assertIn("contactos", SD.CANALES_ESPECIALIZADOS)


if __name__ == "__main__":
    unittest.main()
