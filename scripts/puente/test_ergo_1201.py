#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests de ERG1201A: Amazon Ergo como escritor de frontera (solo rutas gratuitas).

Pruebas puras: sin red, sin claves reales, sin carpetas de la casa (tempfile).
"""
import importlib.util
import json
import os
import sys
import tempfile
import unittest

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
RAIZ = os.path.dirname(os.path.dirname(AQUI))


def _cargar(nombre, archivo):
    spec = importlib.util.spec_from_file_location(nombre, os.path.join(AQUI, archivo))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


R = _cargar("renovador_ergo_1201", "renovador-pasarelas.py")
B = _cargar("buscar_capacidad_ergo_1201", "buscar_capacidad.py")
EM = _cargar("escalada_motores_ergo_1201", "escalada_motores.py")

RUTA_CONFIG = os.path.join(RAIZ, "config", "modelos-frontera.json")

DATOS_CATALOGO = {
    "data": [
        {"id": "amazon/ergo-1.0", "pricing": {"prompt": 0, "completion": 0}, "context_length": 1000000},
        {"id": "openrouter/amazon/ergo-1.0:free", "pricing": {"prompt": 0, "completion": 0}, "context_length": 1000000},
        {"id": "openrouter/amazon/ergo-1.0", "pricing": {"prompt": 1, "completion": 2}, "context_length": 1000000},
        {"id": "google/gemini-flash", "pricing": {"prompt": 0, "completion": 0}, "context_length": 1000000},
    ]
}


class TestConfigFrontera(unittest.TestCase):
    def test_config_tiene_ergo_con_datos(self):
        with open(RUTA_CONFIG, encoding="utf-8") as f:
            config = json.load(f)
        ergo = config["frontera"]["ergo"]
        self.assertEqual(ergo["ids_buscar"], "/ergo/i")
        self.assertEqual(
            ergo["rutas_candidatas"],
            ["nvidia", "xkiro", "tokenrouter", "aihubmix", "groq", "openrouter:free", "huggingface"],
        )
        self.assertTrue(ergo["rutas_de_pago_desactivadas"])
        datos = ergo["datos"]
        self.assertEqual(datos["contexto_max_tokens"], 1000000)
        self.assertEqual(datos["salida_max_tokens"], 128000)
        self.assertEqual(datos["modalidad"], "solo_texto")
        self.assertTrue(datos["razona_siempre"])
        self.assertEqual(datos["capacidad"], "alta")
        self.assertEqual(datos["para_tareas"], ["varios archivos", "horizonte largo", "mucho contexto"])

    def test_cargar_frontera_sin_archivo_devuelve_vacio(self):
        self.assertEqual(R.cargar_frontera("/no/existe.json"), {})

    def test_rutas_y_entrada(self):
        config = R.cargar_frontera(RUTA_CONFIG)
        entrada = R.entrada_frontera(config, "ergo")
        self.assertEqual(R.rutas_candidatas(entrada)[0], "nvidia")


class TestPatronYGratis(unittest.TestCase):
    def test_patron_ergo_coincide(self):
        rx = R._compilar_patron("/ergo/i")
        self.assertTrue(rx.search("amazon/ergo-1.0"))
        self.assertTrue(rx.search("ERGO-2"))
        self.assertFalse(rx.search("google/gemini-flash"))

    def test_fila_gratis(self):
        self.assertTrue(R.fila_gratis({"id": "x:free", "pricing": {"prompt": 0, "completion": 0}}))
        self.assertTrue(R.fila_gratis({"id": "google/ergo:free", "pricing": {"prompt": 0, "completion": 0}}))
        self.assertFalse(R.fila_gratis({"id": "x/pago", "pricing": {"prompt": 1, "completion": 2}}))
        self.assertFalse(R.fila_gratis({"id": "x", "pricing": {"prompt": 0.5, "completion": 0}}))


class TestCatalogo(unittest.TestCase):
    def _entrada(self):
        return R.entrada_frontera(R.cargar_frontera(RUTA_CONFIG))

    def test_ergo_en_catalogo_nvidia(self):
        encontrados = R.ergo_en_catalogo(DATOS_CATALOGO, self._entrada(), ruta="nvidia")
        ids = [e["id"] for e in encontrados]
        self.assertIn("amazon/ergo-1.0", ids)
        gratis_ids = [e["id"] for e in encontrados if e["gratis"]]
        self.assertIn("amazon/ergo-1.0", gratis_ids)

    def test_openrouter_solo_free(self):
        encontrados = R.ergo_en_catalogo(DATOS_CATALOGO, self._entrada(), ruta="openrouter")
        ids = [e["id"] for e in encontrados]
        self.assertEqual(ids, ["openrouter/amazon/ergo-1.0:free"])

    def test_orden_gratis_primero_y_contexto(self):
        encontrados = R.ergo_en_catalogo(DATOS_CATALOGO, self._entrada(), ruta="nvidia")
        self.assertTrue(encontrados[0]["gratis"])
        self.assertGreaterEqual(encontrados[0]["contexto"], 1000000)


class TestEstadoFrontera(unittest.TestCase):
    def _estado_path(self, tmp):
        return os.path.join(tmp, "frontera-activos.json")

    def test_registrar_ergo_primera_vez_y_despues_no(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = self._estado_path(tmp)
            entrada = R.entrada_frontera(R.cargar_frontera(RUTA_CONFIG))
            self.assertTrue(R.registrar_ergo_activo("nvidia", "amazon/ergo-1.0", entrada, estado_path=ruta))
            self.assertFalse(R.registrar_ergo_activo("nvidia", "amazon/ergo-1.0", entrada, estado_path=ruta))
            estado = R.leer_estado_frontera(ruta)
            ergo = estado["ergo"]
            self.assertTrue(ergo["activo"])
            self.assertEqual(ergo["ruta"], "nvidia")
            self.assertEqual(ergo["modelo"], "amazon/ergo-1.0")
            self.assertTrue(ergo["gratis"])
            self.assertEqual(ergo["capacidad"], "alta")
            self.assertEqual(ergo["simultaneos"], 2)
            self.assertIn("detectado_en", ergo)

    def test_cambiar_ruta_cuenta_como_primera_vez(self):
        with tempfile.TemporaryDirectory() as tmp:
            ruta = self._estado_path(tmp)
            entrada = R.entrada_frontera(R.cargar_frontera(RUTA_CONFIG))
            R.registrar_ergo_activo("nvidia", "amazon/ergo-1.0", entrada, estado_path=ruta)
            self.assertTrue(R.registrar_ergo_activo("xkiro", "xkiro/ergo:free", entrada, estado_path=ruta))


class TestAvisar(unittest.TestCase):
    def test_no_avisa_si_no_es_primera(self):
        avisos = []
        R.avisar_ergo_activo("nvidia", "amazon/ergo-1.0", primera_vez=False, director_chat=lambda **k: avisos.append(k))
        self.assertEqual(avisos, [])

    def test_avisa_en_canal_principal_la_primera_vez(self):
        avisos = []

        class CanalFalso:
            def publicar(self, texto=None, **kw):
                avisos.append({"texto": texto, **kw})

        R.avisar_ergo_activo("nvidia", "amazon/ergo-1.0", primera_vez=True, director_chat=CanalFalso())
        self.assertEqual(len(avisos), 1)
        self.assertIn("mando", avisos[0]["canal"])
        self.assertIn("Ergo", avisos[0]["texto"])
        self.assertIn("gratis", avisos[0]["texto"])


class TestBuscarCapacidad(unittest.TestCase):
    def test_ergo_activa_para(self):
        self.assertFalse(B.ergo_activa_para({}))
        self.assertFalse(B.ergo_activa_para({"ergo": {"activo": True, "gratis": False}}))
        self.assertTrue(B.ergo_activa_para({"ergo": {"activo": True, "gratis": True}}))
        self.assertIsNone(B.ergo_modelo({})[0])
        self.assertEqual(B.ergo_modelo({"ergo": {"activo": True, "gratis": True, "ruta": "nvidia", "modelo": "amazon/ergo-1.0"}}), ("nvidia", "amazon/ergo-1.0"))

    def test_escritores_con_ergo_solo_si_ruta_gratis(self):
        base = ["nvidia", "xkiro"]
        self.assertEqual(B.escritores_con_ergo(base, {}), base)
        self.assertEqual(B.escritores_con_ergo(base, {"ergo": {"activo": True, "gratis": True, "ruta": "nvidia"}}), ["nvidia", "xkiro"])
        self.assertEqual(B.escritores_con_ergo(["xkiro"], {"ergo": {"activo": True, "gratis": True, "ruta": "nvidia"}}), ["xkiro", "nvidia"])


class TestEscaladaMotores(unittest.TestCase):
    def setUp(self):
        self.tarea = {"id": "T1", "titulo": "Tarea de frontera", "archivos": ["a.ts"], "modelo": None}
        self.hoy = "2026-12-01"

    def test_escalera_pone_ergo_primero(self):
        escalera = EM.escalera_motores(
            self.tarea, False, False, ergo_activo=True, ergo_modelo="amazon/ergo-1.0")
        self.assertEqual(escalera[0]["tipo"], "ergo")
        self.assertEqual(escalera[0]["modelo"], "amazon/ergo-1.0")
        self.assertEqual(escalera[0]["cuenta"], "ergo")
        self.assertEqual(escalera[0]["capacidad"], "alta")
        # Sin activación, no aparece.
        escalera2 = EM.escalera_motores(self.tarea, False, False)
        self.assertFalse(any(p["tipo"] == "ergo" for p in escalera2))

    def test_siguiente_motor_escoge_ergo(self):
        dec = EM.siguiente_motor(
            self.tarea, 0,
            {"ergo_activo": True, "modelos_libres": []},
            {"fecha": self.hoy, "ergo": 0},
            ergo_activo=True, ergo_modelo="amazon/ergo-1.0",
        )
        self.assertIsNotNone(dec)
        self.assertEqual(dec["tipo"], "ergo")
        self.assertEqual(dec["modelo"], "amazon/ergo-1.0")
        self.assertIn("gratuita", dec["motivo"])

    def test_ergo_agotada_pasa_a_gratuito(self):
        dec = EM.siguiente_motor(
            self.tarea, 0,
            {"ergo_activo": True, "modelos_libres": ["openrouter/free/gemma"]},
            {"fecha": self.hoy, "ergo": 85},
            ergo_activo=True, ergo_modelo="amazon/ergo-1.0",
        )
        self.assertEqual(dec["tipo"], "gratuito")
        self.assertEqual(dec["modelo"], "openrouter/free/gemma")

    def test_ergo_sin_disponibilidad_se_salta(self):
        dec = EM.siguiente_motor(
            self.tarea, 0,
            {"modelos_libres": ["openrouter/free/gemma"]},
            {"fecha": self.hoy, "libre": 0},
            ergo_activo=False, ergo_modelo=None,
        )
        self.assertEqual(dec["tipo"], "gratuito")


if __name__ == "__main__":
    unittest.main()
