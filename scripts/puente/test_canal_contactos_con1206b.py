# -*- coding: utf-8 -*-
"""CON1206B · El canal `contactos` está en las cuatro piezas de Python.

1) `chats.json`: `_ficha.canales` incluye `contactos`; otras listas de canales también.
2) `fichas_canales.py`: `CANALES` incluye `contactos` y su ficha completa por medio.
3) `verificar_canales.py`: comprueba también el canal nuevo; si su bot de Telegram
   aún no tiene clave, informa «pendiente de bot (lo crea Maggasukha)» y NO lo
   cuenta como fallo de los otros medios.
4) `directores_especialidad.py`: especialidad `contactos` para reparto de tareas.

La ficha de cada medio menciona que nada se envía sin aprobación.
Un canal inventado se rechaza.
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
import sincronizador_direccion as SD  # noqa: E402


def _texto(relativo: str) -> str:
    with open(os.path.join(RAIZ, relativo), encoding="utf-8") as archivo:
        return archivo.read()

# Config mock para que nombre_de_canal devuelva el nombre canónico en tests
MOCK_CANALES_CFG = {
    "contactos": {"nombre": "Contactos y difusión"}
}


class TestContactosEnChatsJson(unittest.TestCase):
    def test_chats_json_incluye_contactos_en_fichas_canales(self):
        datos = json.loads(_texto("scripts/puente/chats.json"))
        self.assertIn("contactos", datos["fichas"]["canales"])

    def test_chats_json_cada_entorno_tiene_canal_contactos(self):
        datos = json.loads(_texto("scripts/puente/chats.json"))
        for entorno in datos["entornos"].values():
            canales = entorno.get("canales", {})
            self.assertIn("contactos", canales, "falta contactos en %s" % entorno.get("producto", "?"))


class TestContactosEnFichasCanales(unittest.TestCase):
    def test_canales_incluye_contactos(self):
        self.assertIn("contactos", F.CANALES)

    def test_ficha_contactos_tiene_todos_los_campos(self):
        ficha = F.ficha_de("contactos", MOCK_CANALES_CFG)
        for campo in ("proposito", "especialidad", "decide", "no_decide", "herramientas",
                      "motores", "memorias", "sin_alex", "con_alex", "releva"):
            self.assertTrue(ficha.get(campo), "contactos sin %s" % campo)

    def test_ficha_contactos_nombre_canonico(self):
        ficha = F.ficha_de("contactos", MOCK_CANALES_CFG)
        self.assertEqual("Contactos y difusión", ficha["nombre"])

    def test_ficha_contactos_menciona_aprobacion_en_con_alex(self):
        ficha = F.ficha_de("contactos", MOCK_CANALES_CFG)
        con_alex = " ".join(ficha["con_alex"])
        # El texto dice "aprobar y enviar" (verbo), no "aprobación" (sustantivo)
        self.assertIn("aprobar", con_alex.lower())

    def test_ficha_contactos_motores_ordenados_gratis_primero(self):
        ficha = F.ficha_de("contactos", MOCK_CANALES_CFG)
        motores = [m[0] for m in ficha["motores"]]
        # Hermes (gratuito) debe ir antes que Claude (pago)
        self.assertLess(motores.index("hermes"), motores.index("claude"))

    def test_entregar_devuelve_ficha_para_todos_los_medios(self):
        for medio in F.MEDIOS:
            texto = F.entregar(medio, "contactos", MOCK_CANALES_CFG)
            self.assertIn(F.MARCA, texto)
            self.assertIn("Contactos y difusión", texto)

    def test_canal_inventado_lanza_valueerror(self):
        with self.assertRaises(ValueError):
            F.ficha_de("canal_que_no_existe")


class TestContactosEnVerificarCanales(unittest.TestCase):
    def test_verificar_canales_incluye_contactos(self):
        self.assertIn("contactos", VC.CANALES)

    def test_archivo_canal_contactos_definido(self):
        self.assertIn("contactos", VC.ARCHIVO_CANAL)

    def test_telegram_sin_bot_es_pendiente_no_fallo(self):
        # Simular que no hay bot de Telegram para contactos
        # leer_telegram debe devolver "no comprobable" con motivo "pendiente de bot"
        resultado = VC.leer_telegram("contactos", "test-id")
        self.assertIsNone(resultado["llega"])
        self.assertIn("pendiente de bot", resultado["motivo"].lower())

    def test_tabla_incluye_contactos_por_todos_los_medios(self):
        canales = ("principal", "general", "audiovisual", "contactos")
        medios = ("registro", "hermes", "telegram")
        lecturas = {
            m: {c: {"llega": True, "motivo": "ok"} for c in canales}
            for m in medios
        }
        tabla = VC.tabla(canales, medios, lecturas)
        self.assertEqual(len(tabla), len(canales) * len(medios))
        contactos_filas = [f for f in tabla if f["canal"] == "contactos"]
        self.assertEqual(len(contactos_filas), len(medios))


class TestContactosEnDirectoresEspecialidad(unittest.TestCase):
    def test_area_contactos_en_areas(self):
        import directores_especialidad as DE  # noqa: E402
        self.assertIn("contactos", DE.AREAS)

    def test_area_contactos_tiene_patrones_en_archivos_por_area(self):
        import directores_especialidad as DE  # noqa: E402
        self.assertIn("contactos", DE.ARCHIVOS_POR_AREA)
        patrones = DE.ARCHIVOS_POR_AREA["contactos"]
        # Debe tener patrones relacionados con alcance, contactos, difusión, etc.
        self.assertTrue(any("alcance" in p for p in patrones))
        self.assertTrue(any("contactos" in p or "difusion" in p for p in patrones))

    def test_area_contactos_tiene_checklist(self):
        import directores_especialidad as DE  # noqa: E402
        self.assertIn("contactos", DE.CHECKLISTS)
        checklist = DE.CHECKLISTS["contactos"]
        # Verificar checks clave del contrato
        self.assertIn("aprobacion", checklist)
        self.assertIn("fuentes_publicas", checklist)
        self.assertIn("almacen_privado", checklist)
        self.assertIn("respeto_baja", checklist)
        self.assertIn("honestidad", checklist)


if __name__ == "__main__":
    unittest.main()
