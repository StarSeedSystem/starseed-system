#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de voces de referencia (TPR1201A-d3 · parte 3 de 3).

Valida la generación de voces de referencia (temp track) del manifiesto de 06 (voces)
con los motores del OS y personalidades de Astraura: receta constante por personalidad,
WAV y MP3 por escena, licencia registrada, y pruebas sin red (sintetizador inyectado).
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
import unittest.mock
import wave
from pathlib import Path

# Asegurar que el módulo principal es importable
AQUI = Path(__file__).parent
sys.path.insert(0, str(AQUI))

import voces_referencia as VR


class TestRecetaVozConstante(unittest.TestCase):
    """La receta de voz de una personalidad NO cambia entre escenas ni niveles."""

    def test_mismo_timbre_mismo_seed(self):
        a = VR.receta_voz("Aurora")
        b = VR.receta_voz("aurora")
        self.assertEqual(a["timbre_id"], "fem-aurora")
        self.assertEqual(a["seed"], b["seed"])
        self.assertEqual(a["caracter"], b["caracter"])
        self.assertIn("OmniVoice", a["motor"])

    def test_personalidades_conocidas_mappean_a_timbre_correcto(self):
        self.assertEqual(VR.receta_voz("Mentora Sabia")["timbre_id"], "fem-vega")
        self.assertEqual(VR.receta_voz("Cómplice")["timbre_id"], "fem-luna")
        self.assertEqual(VR.receta_voz("Analista Precisa")["timbre_id"], "neu-zenit")
        self.assertEqual(VR.receta_voz("Guardiana Serena")["timbre_id"], "neu-eco")
        self.assertEqual(VR.receta_voz("Poeta")["timbre_id"], "fem-iris")
        self.assertEqual(VR.receta_voz("Orion")["timbre_id"], "masc-orion")
        self.assertEqual(VR.receta_voz("Hermes")["timbre_id"], "masc-hermes")

    def test_desconocida_cae_a_zenit(self):
        self.assertEqual(VR.receta_voz("desconocida")["timbre_id"], "neu-zenit")

    def test_timbre_id_directo_funciona(self):
        r = VR.receta_voz("fem-aurora")
        self.assertEqual(r["timbre_id"], "fem-aurora")
        self.assertEqual(r["nombre"], "Aurora")


class TestManifiestoEjemplo(unittest.TestCase):
    """El manifiesto de ejemplo trae timbre, carácter y licencia correctos."""

    def test_manifiesto_tiene_voces_y_licencia(self):
        man = VR.crear_manifiesto_voces("PAZ1201", 3)
        self.assertIn("voces", man)
        self.assertTrue(man["voces"])
        self.assertIn("OmniVoice", man["licencia"])
        self.assertIn("CC-BY-NC", man["licencia"])

    def test_cada_voz_tiene_campos_requeridos(self):
        man = VR.crear_manifiesto_voces("PAZ1201", 3)
        v = man["voces"][0]
        for campo in ("id", "nombre", "caracter", "texto", "timbre_id"):
            self.assertIn(campo, v)


class TestNormalizacionManifiesto(unittest.TestCase):
    """voz_desde_manifiesto normaliza y descarta entradas vacías."""

    def test_normaliza_y_descarta_vacias(self):
        man = {"voces": [
            {"personalidad": "Aurora", "texto": "Hola.", "escena": "esc02"},
            {"personalidad": "Orión", "texto": ""},
            {"personalidad": "Guardiana Serena", "texto": "Cuido."},
        ]}
        entradas = VR.voz_desde_manifiesto(man)
        self.assertEqual(len(entradas), 2)
        self.assertEqual(entradas[0]["escena"], "esc02")
        self.assertEqual(entradas[0]["timbre_id"], "fem-aurora")
        self.assertEqual(entradas[1]["escena"], "esc01")
        self.assertEqual(VR.voz_desde_manifiesto({}), [])

    def test_acepta_assets_voces_anidado(self):
        man = {"assets": {"voces": [{"personalidad": "Aurora", "texto": "Uno.", "escena": "esc01"}]}}
        entradas = VR.voz_desde_manifiesto(man)
        self.assertEqual(len(entradas), 1)
        self.assertEqual(entradas[0]["timbre_id"], "fem-aurora")


class TestAgruparPorEscena(unittest.TestCase):
    """Agrupa entradas por escena conservando el orden."""

    def test_agrupa_correctamente(self):
        grupos = VR.agrupar_por_escena([
            {"escena": "a", "id": "1"},
            {"escena": "a", "id": "2"},
            {"escena": "b", "id": "3"},
        ])
        self.assertEqual(len(grupos["a"]), 2)
        self.assertEqual(len(grupos["b"]), 1)
        self.assertEqual(grupos["a"][0]["id"], "1")
        self.assertEqual(grupos["a"][1]["id"], "2")


class TestLicenciaSegunMonetizacion(unittest.TestCase):
    """Licencia CC-BY-NC para sin monetizar; comercial para monetizado."""

    def test_sin_monetizar_cc_by_nc(self):
        lic = VR.licencia_para(False)
        self.assertIn("CC-BY-NC", lic["licencia"])
        self.assertEqual(lic["uso"], "canal sin monetizar")

    def test_monetizado_comercial(self):
        lic = VR.licencia_para(True)
        self.assertIn("comercial", lic["licencia"])
        self.assertNotIn("CC-BY-NC", lic["licencia"])
        self.assertEqual(lic["uso"], "canal monetizado")


class TestWAVValido(unittest.TestCase):
    """Validación y creación de WAV PCM."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_es_wav_detecta_wav_valido(self):
        wav = os.path.join(self.tmp.name, "x.wav")
        VR.crear_wav_falso({}, wav)
        with open(wav, "rb") as f:
            self.assertTrue(VR.es_wav(f.read()))

    def test_es_wav_rechaza_basura(self):
        self.assertFalse(VR.es_wav(b"no soy audio"))
        self.assertFalse(VR.es_wav(b"RIFF....WAVE"))  # sin chunk data

    def test_crear_wav_falso_escribe_archivo_valido(self):
        wav = os.path.join(self.tmp.name, "silencio.wav")
        VR.crear_wav_falso({}, wav, segundos=0.1)
        self.assertTrue(os.path.exists(wav))
        with open(wav, "rb") as f:
            datos = f.read()
        self.assertTrue(VR.es_wav(datos))
        # Verificar cabecera básica
        with wave.open(wav, "rb") as w:
            self.assertEqual(w.getnchannels(), 1)
            self.assertEqual(w.getsampwidth(), 2)
            self.assertEqual(w.getframerate(), 24000)


class TestSintetizadorInyectado(unittest.TestCase):
    """Pruebas con sintetizador inyectado (sin red, sin daemon)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_generar_audio_con_motor_inyectado_escribe_wav(self):
        def falso(entrada, salida):
            VR.crear_wav_falso(entrada, salida)

        wav = os.path.join(self.tmp.name, "v.wav")
        self.assertEqual(VR.generar_audio({"texto": "Hola"}, wav, sintetizador=falso), "ok")
        self.assertTrue(os.path.exists(wav))
        with open(wav, "rb") as f:
            self.assertTrue(VR.es_wav(f.read()))

    def test_sintetizar_con_motor_inyectado_devuelve_ok_y_bytes(self):
        def falso(entrada, salida):
            VR.crear_wav_falso(entrada, salida)

        wav = os.path.join(self.tmp.name, "test.wav")
        r = VR.sintetizar({"texto": "Hola", "timbre_id": "neu-zenit"}, salida=wav, sintetizador=falso)
        self.assertEqual(r["estado"], "ok")
        self.assertEqual(r["motor"], "inyectado")
        self.assertTrue(VR.es_wav(r["datos"]))
        self.assertTrue(os.path.exists(wav))

    def test_sintetizar_con_motor_inyectado_fallo_devuelve_error(self):
        def malo(entrada, salida):
            raise RuntimeError("falla controlada")

        r = VR.sintetizar({"texto": "Hola"}, sintetizador=malo)
        self.assertEqual(r["estado"], "error")
        self.assertEqual(r["motor"], "inyectado")
        self.assertIn("falla controlada", r["error"])


class TestProduccionCompletaSinRed(unittest.TestCase):
    """Flujo completo de producción de voces sin tocar la red."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def _falso_wav(self, entrada, salida):
        VR.crear_wav_falso(entrada, salida)

    def _falso_mp3(self, wav, mp3):
        with open(mp3, "wb") as f:
            f.write(b"ID3\x04\x00\x00marcador-de-prueba")
        return True

    def test_producir_voces_crea_wav_mp3_biblia_licencias_guion(self):
        man = {"voces": [
            {"personalidad": "Aurora", "texto": "Uno.", "escena": "esc01"},
            {"personalidad": "Aurora", "texto": "Dos.", "escena": "esc01"},
            {"personalidad": "Analista Precisa", "texto": "Tres.", "escena": "esc02"},
        ], "plan": "prueba"}

        resumen, indice = VR.producir_voces(
            man, self.tmp.name, sintetizador=self._falso_wav, convertir=self._falso_mp3
        )

        base = os.path.join(self.tmp.name, VR.SUBCARPETA)
        wavs = [n for n in os.listdir(os.path.join(base, "wav")) if n.endswith(".wav")]
        mp3s = [n for n in os.listdir(os.path.join(base, "mp3")) if n.endswith(".mp3")]

        self.assertEqual(len(wavs), 3)
        self.assertEqual(len(mp3s), 3)
        self.assertTrue(os.path.exists(os.path.join(base, "biblia_voces_astraura.json")))
        self.assertTrue(os.path.exists(os.path.join(base, "licencias.json")))
        self.assertTrue(os.path.exists(os.path.join(base, "guion_locucion.md")))
        self.assertTrue(os.path.exists(os.path.join(base, "indice.json")))
        self.assertTrue(os.path.exists(os.path.join(base, "pendientes.md")))

        self.assertIn("3 voces", resumen)
        self.assertIn("Licencia", indice)

        biblia = VR._leer(os.path.join(base, "biblia_voces_astraura.json"))
        self.assertIsNotNone(biblia)
        if biblia:
            self.assertEqual({v["timbre_id"] for v in biblia["voces"]}, {"fem-aurora", "neu-zenit"})

        licencias = VR._leer(os.path.join(base, "licencias.json"))
        self.assertIsNotNone(licencias)
        if licencias:
            self.assertIn("global", licencias)
            self.assertIn("por_voz", licencias)
            self.assertFalse(licencias["monetizado"])

    def test_producir_voces_con_monetizado_true_usa_licencia_comercial(self):
        man = {"voces": [{"personalidad": "Aurora", "texto": "Uno.", "escena": "esc01"}]}
        VR.producir_voces(man, self.tmp.name, sintetizador=self._falso_wav, monetizado=True)
        base = os.path.join(self.tmp.name, VR.SUBCARPETA)
        licencias = VR._leer(os.path.join(base, "licencias.json"))
        self.assertIsNotNone(licencias)
        if licencias:
            self.assertTrue(licencias["monetizado"])
            self.assertIn("comercial", licencias["global"]["licencia"])

    def test_nombre_archivo_estable_con_indice_si_se_repite(self):
        self.assertEqual(VR.nombre_archivo("esc01", "fem-aurora"), "esc01_fem-aurora")
        self.assertEqual(VR.nombre_archivo("esc01", "fem-aurora", 2), "esc01_fem-aurora_02")

    def test_biblia_de_voces_agrupa_por_timbre_con_personalidades(self):
        entradas = [
            {"timbre_id": "fem-aurora", "nombre": "Aurora", "genero": "femenina",
             "caracter": "Cálida", "voz": "ef_dora", "speed": 1.0,
             "instruct": "female", "seed": 123, "nivel": "alta",
             "personalidad": "Aurora"},
            {"timbre_id": "fem-aurora", "nombre": "Aurora", "genero": "femenina",
             "caracter": "Cálida", "voz": "ef_dora", "speed": 1.0,
             "instruct": "female", "seed": 123, "nivel": "alta",
             "personalidad": "Alita"},
        ]
        biblia = VR.biblia_de_voces(entradas)
        self.assertEqual(len(biblia), 1)
        self.assertEqual(biblia[0]["timbre_id"], "fem-aurora")
        self.assertEqual(set(biblia[0]["personalidades"]), {"Aurora", "Alita"})


class TestDaemonVivoNoLanza(unittest.TestCase):
    """daemon_vivo nunca lanza; apagado = False."""

    def test_daemon_vivo_apagado_false(self):
        # Puerto 9 no debería tener nada escuchando
        self.assertFalse(VR._daemon_vivo("http://127.0.0.1:9", timeout=1))


class TestMotoresDeVozOrden(unittest.TestCase):
    """Cadena ordenada: local gratis primero, nube solo si declarada y no en pruebas."""

    def test_orden_local_primero(self):
        motores = VR.motores_de_voz()
        self.assertEqual(len(motores), 2)
        self.assertEqual(motores[0][1], "omnivoice-4500")
        self.assertEqual(motores[1][1], "astraura-4444")

    def test_nube_solo_si_declarada_y_no_pruebas(self):
        with unittest.mock.patch.dict(os.environ, {"ASTRAURA_CLOUD_URL": "https://nube.ejemplo", "STARSEED_PRUEBAS": "0"}):
            motores = VR.motores_de_voz()
            self.assertEqual(len(motores), 3)
            self.assertEqual(motores[2][1], "astraura-nube")

    def test_nube_no_en_pruebas(self):
        with unittest.mock.patch.dict(os.environ, {"ASTRAURA_CLOUD_URL": "https://nube.ejemplo", "STARSEED_PRUEBAS": "1"}):
            motores = VR.motores_de_voz()
            self.assertEqual(len(motores), 2)


class TestCuerpoTTS(unittest.TestCase):
    """Cuerpo TTS incluye todos los parámetros de la receta."""

    def test_cuerpo_tts_tiene_campos_esperados(self):
        entrada = {"texto": "Hola", "timbre_id": "fem-aurora", "instruct": "female", "speed": 1.1, "pitch": 1.0, "seed": 42}
        cuerpo = VR.cuerpo_tts(entrada)
        self.assertEqual(cuerpo["text"], "Hola")
        self.assertEqual(cuerpo["lang"], "Spanish")
        self.assertEqual(cuerpo["personality"], "fem-aurora")
        self.assertEqual(cuerpo["instruct"], "female")
        self.assertEqual(cuerpo["speed"], 1.1)
        self.assertEqual(cuerpo["pitch"], 1.0)
        self.assertEqual(cuerpo["seed"], 42)
        self.assertEqual(cuerpo["response_format"], "wav")


class TestSinAcentosYSeguro(unittest.TestCase):
    """Utilidades de normalización de nombres."""

    def test_sin_acentos_minusculas_sin_signos(self):
        self.assertEqual(VR.sin_acentos("Aurora"), "aurora")
        self.assertEqual(VR.sin_acentos("Mentora Sabia"), "mentora sabia")
        self.assertEqual(VR.sin_acentos("Análisis Préciso"), "analisis preciso")

    def test_seguro_nombre_archivo(self):
        self.assertEqual(VR.seguro("esc 01"), "esc_01")
        self.assertEqual(VR.seguro("voz/audio"), "voz_audio")
        self.assertEqual(VR.seguro(""), "x")


class TestSemillaEstable(unittest.TestCase):
    """Semilla determinista por timbre_id."""

    def test_mismo_timbre_mismo_seed(self):
        self.assertEqual(VR.semilla("fem-aurora"), VR.semilla("fem-aurora"))
        self.assertNotEqual(VR.semilla("fem-aurora"), VR.semilla("masc-orion"))


if __name__ == "__main__":
    # Forzar modo pruebas para que los logs no escriban y la nube no entre
    os.environ["STARSEED_PRUEBAS"] = "1"
    unittest.main(verbosity=2)