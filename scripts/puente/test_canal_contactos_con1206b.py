#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CON1206B · Tests del nuevo canal «contactos» en los cuatro pilares.

El canal contactos existe en:
1. chats.json → _ficha.canales y en cada entorno
2. fichas_canales.py → CANALES y _FICHAS con ficha completa por medio
3. verificar_canales.py → CANALES, ARCHIVO_CANAL y leer_telegram informa «pendiente de bot»
4. directores_especialidad.py → AREAS, ARCHIVOS_POR_AREA, CHECKLISTS con especialidad contactos

Reglas: un canal inventado se rechaza; la ficha de cada medio menciona que nada se envía
sin aprobación (huella SHA-256 de alcance_aprobacion).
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

import fichas_canales as F
import verificar_canales as VC
import directores_especialidad as DE
import sincronizador_direccion as SD


def _texto(relativo: str) -> str:
    with open(os.path.join(RAIZ, relativo), encoding="utf-8") as f:
        return f.read()


class TestChatsJson(unittest.TestCase):
    """chats.json declara el canal contactos en _ficha.canales y en cada entorno."""

    def test_ficha_canales_incluye_contactos(self):
        datos = json.loads(_texto("scripts/puente/chats.json"))
        self.assertIn("contactos", datos["fichas"]["canales"])

    def test_cada_entorno_tiene_canal_contactos(self):
        datos = json.loads(_texto("scripts/puente/chats.json"))
        for entorno in ("claude", "codex", "hermes", "antigravity", "telegram"):
            self.assertIn("contactos", datos["entornos"][entorno]["canales"], entorno)

    def test_telegram_contactos_tiene_bot_pendiente(self):
        datos = json.loads(_texto("scripts/puente/chats.json"))
        tg = datos["entornos"]["telegram"]["canales"]["contactos"]
        self.assertEqual(tg["telegram_bot"], "@StarSeed_Contactos_bot")
        self.assertIn("pendiente", tg.get("nota", "").lower())


class TestFichasCanales(unittest.TestCase):
    """fichas_canales.py entrega la misma ficha completa para contactos en todos los medios."""

    def test_contactos_en_canales_y_fichas(self):
        self.assertIn("contactos", F.CANALES)
        self.assertIn("contactos", F._FICHAS)

    def test_todos_los_medios_entregan_misma_ficha_contactos(self):
        textos = {F.entregar(medio, "contactos") for medio in F.MEDIOS}
        self.assertEqual(1, len(textos), "medios con fichas distintas en contactos")
        self.assertIn(F.MARCA, textos.pop())

    def test_ficha_contactos_tiene_todos_los_campos(self):
        ficha = F.ficha_de("contactos")
        for campo in ("proposito", "especialidad", "decide", "no_decide", "herramientas",
                      "motores", "memorias", "sin_alex", "con_alex", "releva"):
            self.assertTrue(ficha.get(campo), f"contactos sin {campo}")
        self.assertEqual("Contactos, difusión y expansión", ficha["nombre"])

    def test_ficha_contactos_menciona_aprobacion_y_huella(self):
        ficha = F.ficha_de("contactos")
        texto = F.texto_ficha("contactos")
        self.assertIn("aprobación", texto.lower())
        self.assertTrue("sha-256" in texto.lower() or "sha256" in texto.lower(),
                        "sha-256 o sha256 debe aparecer en la ficha")
        self.assertIn("alcance_aprobacion", texto)

    def test_ficha_contactos_no_decide_envio_sin_aprobacion(self):
        ficha = F.ficha_de("contactos")
        self.assertTrue(any("aprobación" in d.lower() or "aprobacion" in d.lower()
                            for d in ficha["no_decide"]))

    def test_motores_hermes_primero_en_contactos(self):
        ficha = F.ficha_de("contactos")
        self.assertEqual("hermes", ficha["motores"][0][0])

    def test_chats_json_apunta_a_fuente_y_canales_actualizados(self):
        datos = json.loads(_texto("scripts/puente/chats.json"))
        fichas = datos["fichas"]
        self.assertEqual("scripts/puente/fichas_canales.py", fichas["fuente"])
        self.assertEqual(set(F.CANALES), set(fichas["canales"]))
        self.assertEqual(set(F.MEDIOS), set(fichas["medios"]))

    def test_canal_inventado_se_rechaza(self):
        with self.assertRaises(ValueError):
            F.ficha_de("canal_que_no_existe")
        with self.assertRaises(ValueError):
            F.entregar("hermes", "canal_que_no_existe")


class TestVerificarCanales(unittest.TestCase):
    """verificar_canales.py incluye contactos y su Telegram informa «pendiente de bot»."""

    def test_contactos_en_canales_y_archivo(self):
        self.assertIn("contactos", VC.CANALES)
        self.assertIn("contactos", VC.ARCHIVO_CANAL)
        self.assertEqual("contactos.jsonl", VC.ARCHIVO_CANAL["contactos"])

    def test_leer_telegram_contactos_informa_pendiente(self):
        resultado = VC.leer_telegram("contactos", "aguja")
        self.assertIsNone(resultado["llega"])
        self.assertIn("pendiente de bot", resultado["motivo"].lower())

    def test_leer_telegram_contactos_no_cuenta_como_fallo(self):
        resultado = VC.leer_telegram("contactos", "aguja")
        self.assertIsNone(resultado["llega"])

    def test_otros_canales_siguen_funcionando(self):
        self.assertIn("principal", VC.CANALES)
        self.assertIn("general", VC.CANALES)
        self.assertIn("audiovisual", VC.CANALES)

    def test_tabla_incluye_contactos_por_cada_medio(self):
        lecturas = {
            "registro": {
                "contactos": {"llega": True, "motivo": "ok"},
                "principal": {"llega": True, "motivo": "ok"},
            },
        }
        tabla = VC.tabla(VC.CANALES, ("registro",), lecturas)
        contactos_rows = [f for f in tabla if f["canal"] == "contactos"]
        self.assertEqual(len(contactos_rows), 1)
        self.assertEqual(contactos_rows[0]["estado"], VC.LLEGA)

    def test_resumen_cuenta_contactos(self):
        tabla = [
            {"estado": VC.LLEGA, "canal": "contactos"},
            {"estado": VC.NO_COMPROBABLE, "canal": "contactos"},
        ]
        res = VC.resumen(tabla)
        self.assertEqual(res["total"], 2)


class TestDirectoresEspecialidad(unittest.TestCase):
    """directores_especialidad.py conoce la especialidad contactos."""

    def test_contactos_en_areas(self):
        self.assertIn("contactos", DE.AREAS)

    def test_contactos_en_archivos_por_area(self):
        self.assertIn("contactos", DE.ARCHIVOS_POR_AREA)
        patrones = DE.ARCHIVOS_POR_AREA["contactos"]
        self.assertTrue(any("contactos" in p for p in patrones))
        self.assertTrue(any("alcance_" in p for p in patrones))

    def test_contactos_en_checklists(self):
        self.assertIn("contactos", DE.CHECKLISTS)
        checks = DE.CHECKLISTS["contactos"]
        self.assertIn("aprobacion_envio", checks)
        self.assertIn("info_publica", checks)
        self.assertIn("almacen_privado", checks)
        self.assertIn("respeto_estados", checks)
        self.assertIn("honestidad", checks)
        self.assertIn("sin_red_en_tests", checks)

    def test_detectar_area_contactos(self):
        directores = DE.DirectoresEspecialidad()
        # Usar archivos específicos del canal contactos (no genéricos de puente)
        area = directores.detectar_area(["scripts/puente/test_canal_contactos_con1206b.py",
                                         "architecture/canal-contactos-difusion-1206.md",
                                         "scripts/puente/fichas_canales.py"])
        self.assertEqual(area, "contactos")

    def test_detectar_area_contactos_con_archivos_varios(self):
        directores = DE.DirectoresEspecialidad()
        area = directores.detectar_area(["src/app/contactos/page.tsx",
                                         "scripts/puente/director_contactos.py"])
        self.assertEqual(area, "contactos")


class TestIntegracionCompleta(unittest.TestCase):
    """Test de integración: el canal contactos existe en las cuatro piezas de forma coherente."""

    def test_cuatro_pilares_declaran_contactos(self):
        self.assertIn("contactos", F.CANALES)
        self.assertIn("contactos", VC.CANALES)
        self.assertIn("contactos", DE.AREAS)
        datos = json.loads(_texto("scripts/puente/chats.json"))
        self.assertIn("contactos", datos["fichas"]["canales"])

    def test_nombre_canonico_coincide_en_fuentes(self):
        nombre_sd = SD.NOMBRES_CANALES_POR_DEFECTO.get("contactos")
        ficha_f = F.ficha_de("contactos")
        # El nombre canónico puede venir del registro; aquí verificamos que no esté vacío
        self.assertTrue(ficha_f["nombre"])
        # Si hay registro por defecto, debe coincidir
        if nombre_sd:
            self.assertEqual(nombre_sd, ficha_f["nombre"])

    def test_no_hay_canales_duplicados(self):
        self.assertEqual(len(F.CANALES), len(set(F.CANALES)))
        self.assertEqual(len(VC.CANALES), len(set(VC.CANALES)))
        self.assertEqual(len(DE.AREAS), len(set(DE.AREAS)))

    def test_sincronizador_también_conoce_contactos(self):
        self.assertIn("contactos", SD.CANALES_ESPECIALIZADOS)
        self.assertIn("contactos", SD.NOMBRES_CANALES_POR_DEFECTO)


if __name__ == "__main__":
    unittest.main()
