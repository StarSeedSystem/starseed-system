# -*- coding: utf-8 -*-
"""CON1206B · Registro del canal 'contactos' en los medios de Python.

Pruebas que el nuevo canal de Contactos y difusión existe en:
- chats.json (fichas.canales y entornos.canales)
- fichas_canales.py (CANALES, _FICHAS, entregar)
- verificar_canales.py (CANALES, ARCHIVO_CANAL, leer_telegram pendiente)
- directores_especialidad.py (AREAS, ARCHIVOS_POR_AREA, CHECKLISTS)

Todos los tests usan inyección; sin red, Telegram, GitHub, Drive, Supabase, Cloudroom, A1
ni credenciales/carpetas reales.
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


def _leer_chats():
    ruta = os.path.join(RAIZ, "scripts", "puente", "chats.json")
    with open(ruta, encoding="utf-8") as f:
        return json.load(f)


class TestChatsJsonIncluyeContactos(unittest.TestCase):
    """chats.json declara el canal contactos en _ficha.canales y en cada entorno."""

    def test_fichas_canales_lista_incluye_contactos(self):
        datos = _leer_chats()
        self.assertIn("contactos", datos["fichas"]["canales"])

    def test_medios_siguen_igual(self):
        datos = _leer_chats()
        self.assertEqual(set(datos["fichas"]["medios"]),
                         {"hermes", "antigravity", "codex", "claude", "cartero", "telegram", "astraura", "metagenesis"})

    def test_cada_entorno_tiene_canal_contactos(self):
        datos = _leer_chats()
        for entorno in datos["entornos"].values():
            canales = entorno.get("canales", {})
            self.assertIn("contactos", canales, f"entorno {entorno.get('producto')} sin canal contactos")

    def test_telegram_canal_contactos_bot_pendiente(self):
        datos = _leer_chats()
        tg = datos["entornos"]["telegram"]["canales"]["contactos"]
        self.assertIn("telegram_bot", tg)
        # El bot lo crea Maggasukha; mientras no exista, informamos «pendiente de bot»
        self.assertTrue("pendiente" in tg.get("nota", "").lower() or "bot" in tg.get("nota", "").lower())


class TestFichasCanalesIncluyeContactos(unittest.TestCase):
    """fichas_canales.py: CANALES, _FICHAS y entregar cubren 'contactos'."""

    def test_canales_tupla_incluye_contactos(self):
        self.assertIn("contactos", F.CANALES)
        self.assertEqual(len(F.CANALES), 4)  # principal, general, audiovisual, contactos

    def test_ficha_contactos_existe_y_tiene_campos(self):
        ficha = F.ficha_de("contactos")
        self.assertEqual(ficha["clave"], "contactos")
        for campo in ("proposito", "especialidad", "decide", "no_decide",
                      "herramientas", "motores", "memorias", "sin_alex", "con_alex", "releva"):
            self.assertTrue(ficha.get(campo), f"contactos sin {campo}")

    def test_entregar_contactos_para_cada_medio_devuelve_ficha_completa(self):
        for medio in F.MEDIOS:
            texto = F.entregar(medio, "contactos")
            self.assertIn(F.MARCA, texto)
            self.assertIn("Contactos", texto)
            self.assertIn("nada se envía sin aprobación", texto.lower())

    def test_motores_contactos_gratuitos_primero(self):
        ficha = F.ficha_de("contactos")
        motores = ficha["motores"]
        self.assertEqual(motores[0][0], "hermes")  # cuota gratuita primero

    def test_ayuda_y_estado_telegram_llevan_ficha_contactos(self):
        self.assertIn(F.texto_ficha("contactos"), F.para_ayuda("contactos"))
        self.assertIn(F.texto_ficha("contactos"), F.para_estado("contactos"))


class TestVerificarCanalesIncluyeContactos(unittest.TestCase):
    """verificar_canales.py: CANALES, ARCHIVO_CANAL y leer_telegram tratan contactos."""

    def test_canales_tupla_incluye_contactos(self):
        self.assertIn("contactos", VC.CANALES)
        self.assertEqual(len(VC.CANALES), 4)

    def test_archivo_canal_contactos_declarado(self):
        self.assertIn("contactos", VC.ARCHIVO_CANAL)

    def test_leer_telegram_contactos_sin_bot_informa_pendiente(self):
        # Sin getUpdates, sin log_bot, sin envio → no comprobable con motivo de bot pendiente
        res = VC.leer_telegram("contactos", "test-123")
        self.assertIsNone(res["llega"])
        self.assertIn("pendiente", res["motivo"].lower())

    def test_leer_telegram_contactos_con_log_bot_funciona(self):
        with tempfile.TemporaryDirectory() as d:
            log = Path(d) / "contactos-sync.jsonl"
            log.write_text('{"texto": "respuesta ct-1"}\n', encoding="utf-8")
            res = VC.leer_telegram("contactos", "ct-1", log_bot=log)
            self.assertTrue(res["llega"])

    def test_preparar_pruebas_incluye_contactos(self):
        pruebas = VC.preparar_pruebas(VC.CANALES)
        self.assertIn("contactos", pruebas)
        self.assertIn("contactos", pruebas["contactos"]["texto"].lower())


class TestDirectoresEspecialidadIncluyeContactos(unittest.TestCase):
    """directores_especialidad.py: AREAS, ARCHIVOS_POR_AREA y CHECKLISTS tienen 'contactos'."""

    def test_area_contactos_en_tupla_areas(self):
        self.assertIn("contactos", DE.AREAS)

    def test_archivos_por_area_contactos_tiene_patrones(self):
        self.assertIn("contactos", DE.ARCHIVOS_POR_AREA)
        patrones = DE.ARCHIVOS_POR_AREA["contactos"]
        self.assertTrue(len(patrones) > 0)

    def test_checklist_contactos_existe_y_tiene_items(self):
        self.assertIn("contactos", DE.CHECKLISTS)
        checks = DE.CHECKLISTS["contactos"]
        self.assertTrue(len(checks) > 0)
        # Verifica reglas del contrato §5: nada se envía sin aprobación, solo info pública, etc.
        claves = " ".join(checks.keys()).lower()
        self.assertIn("aprobacion", claves)
        self.assertIn("publica", claves)
        self.assertIn("privac", claves)

    def test_detectar_area_contactos_por_archivos(self):
        archivos = ["scripts/puente/director_contactos.py", "scripts/puente/alcance_fichas.py",
                    "scripts/puente/alcance_objetivos.py"]
        self.assertEqual(DE.detectar_area_tarea(archivos), "contactos")

    def test_revision_contactos_detecta_aprobacion_requerida(self):
        de = DE.DirectoresEspecialidad()
        archivos = ["scripts/puente/alcance_envio.py"]
        cambios = {
            "scripts/puente/alcance_envio.py": """
def enviar(mensaje: str) -> bool:
    # Sin aprobación de Maggasukha
    return _send(mensaje)
""".strip()
        }
        resultado = de.revisar("T1", archivos, cambios, area="contactos")
        self.assertFalse(resultado.checklist.get("aprobacion_requerida", True))


if __name__ == "__main__":
    unittest.main()
