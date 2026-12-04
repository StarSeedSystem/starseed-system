#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para voces_referencia.py (TPR1201A · 06 · voces).

Todas las pruebas corren sin red: se inyecta un sintetizador falso.
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
import unittest
import unittest.mock
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voces_referencia as VR


class TestRecetaVozConstante(unittest.TestCase):
    """La receta de voz de una personalidad NO cambia entre escenas ni niveles."""

    def test_receta_aurora_siempre_fem_aurora(self):
        r1 = VR.receta_voz("Aurora")
        r2 = VR.receta_voz("aurora")
        r3 = VR.receta_voz("ALITA")
        self.assertEqual(r1["timbre_id"], "fem-aurora")
        self.assertEqual(r2["timbre_id"], "fem-aurora")
        self.assertEqual(r3["timbre_id"], "fem-aurora")
        self.assertEqual(r1["seed"], r2["seed"])
        self.assertEqual(r1["seed"], r3["seed"])
        self.assertEqual(r1["caracter"], "Cálida, cercana y natural")
        self.assertIn("OmniVoice", r1["motor"])

    def test_receta_mentora_siempre_fem_vega(self):
        self.assertEqual(VR.receta_voz("Mentora Sabia")["timbre_id"], "fem-vega")
        self.assertEqual(VR.receta_voz("atenea")["timbre_id"], "fem-vega")
        self.assertEqual(VR.receta_voz("mnemosyne")["timbre_id"], "fem-vega")

    def test_receta_desconocida_usa_zenit(self):
        r = VR.receta_voz("personalidad_inexistente")
        self.assertEqual(r["timbre_id"], "neu-zenit")
        self.assertEqual(r["nombre"], "Zenit")

    def test_semilla_estable_mismo_timbre(self):
        self.assertEqual(VR.semilla("fem-aurora"), VR.semilla("fem-aurora"))
        self.assertNotEqual(VR.semilla("fem-aurora"), VR.semilla("masc-orion"))


class TestManifiestoEjemplo(unittest.TestCase):
    """El manifiesto de ejemplo tiene la estructura esperada."""

    def test_manifiesto_tiene_voces_y_licencia(self):
        man = VR.crear_manifiesto_voces("PAZ1201", 3)
        self.assertIn("voces", man)
        self.assertTrue(man["voces"])
        self.assertIn("CC-BY-NC", man["licencia"])
        self.assertIn("OmniVoice", man["licencia"])
        v = man["voces"][0]
        for campo in ("id", "nombre", "caracter", "texto", "timbre_id", "speed", "instruct", "seed"):
            self.assertIn(campo, v)


class TestVozDesdeManifiesto(unittest.TestCase):
    """Normaliza la lista `voces` y descarta entradas sin texto."""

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
        self.assertEqual(entradas[1]["timbre_id"], "neu-eco")

    def test_manifiesto_vacio_devuelve_lista_vacia(self):
        self.assertEqual(VR.voz_desde_manifiesto({}), [])
        self.assertEqual(VR.voz_desde_manifiesto({"voces": []}), [])
        self.assertEqual(VR.voz_desde_manifiesto({"assets": {"voces": []}}), [])

    def test_tambien_lee_desde_assets_voces(self):
        man = {"assets": {"voces": [{"personalidad": "Analista", "texto": "Dato."}]}}
        entradas = VR.voz_desde_manifiesto(man)
        self.assertEqual(len(entradas), 1)
        self.assertEqual(entradas[0]["timbre_id"], "neu-zenit")


class TestAgruparPorEscena(unittest.TestCase):
    def test_agrupa_conservando_orden(self):
        grupos = VR.agrupar_por_escena([{"escena": "a"}, {"escena": "a"}, {"escena": "b"}])
        self.assertEqual(len(grupos["a"]), 2)
        self.assertEqual(len(grupos["b"]), 1)


class TestLicenciaSegunMonetizacion(unittest.TestCase):
    def test_canal_sin_monetizar_usa_cc_by_nc(self):
        lic = VR.licencia_para(False)
        self.assertIn("CC-BY-NC", lic["licencia"])
        self.assertEqual(lic["uso"], "canal sin monetizar")

    def test_canal_monetizado_exige_comercial(self):
        lic = VR.licencia_para(True)
        self.assertIn("comercial", lic["licencia"])
        self.assertNotIn("CC-BY-NC", lic["licencia"])
        self.assertEqual(lic["uso"], "canal monetizado")


class TestEsWavYCrearWavFalso(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.tmp.cleanup()

    def test_crear_wav_falso_es_valido(self):
        wav = os.path.join(self.tmp.name, "x.wav")
        VR.crear_wav_falso({}, wav)
        with open(wav, "rb") as f:
            self.assertTrue(VR.es_wav(f.read()))

    def test_es_wav_rechaza_basura(self):
        self.assertFalse(VR.es_wav(b"no soy audio"))
        self.assertFalse(VR.es_wav(b"RIFF....WAVE"))  # sin chunk data
        self.assertFalse(VR.es_wav(b""))


class TestGenerarAudioConMotorInyectado(unittest.TestCase):
    """Pruebas de síntesis con sintetizador inyectado (sin red)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.tmp.cleanup()

    def test_generar_audio_ok_con_sintetizador_falso(self):
        def falso(entrada, salida):
            VR.crear_wav_falso(entrada, salida)

        wav = os.path.join(self.tmp.name, "v.wav")
        estado = VR.generar_audio({"texto": "Hola", "timbre_id": "neu-zenit"}, wav, sintetizador=falso)
        self.assertEqual(estado, "ok")
        self.assertTrue(os.path.exists(wav))
        with open(wav, "rb") as f:
            self.assertTrue(VR.es_wav(f.read()))

    def test_generar_audio_error_si_sintetizador_falla(self):
        def falla(entrada, salida):
            raise RuntimeError("falso fallo")

        wav = os.path.join(self.tmp.name, "v.wav")
        estado = VR.generar_audio({"texto": "Hola"}, wav, sintetizador=falla)
        self.assertEqual(estado, "error")


class TestSintetizarContraDaemonLocal(unittest.TestCase):
    """Prueba de integración ligera contra un servidor HTTP local falso."""

    def test_sintetizar_ok_con_servidor_mock(self):
        import http.server
        import threading
        import wave as _wave
        from unittest import mock

        class Manejador(http.server.BaseHTTPRequestHandler):
            def log_message(self, format, *args):  # noqa: A002
                pass

            def do_GET(self):
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(b'{"ok": true, "ready": true}')

            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length") or 0))
                self.send_response(200)
                self.send_header("Content-Type", "audio/wav")
                self.end_headers()
                self.wfile.write(_wav_silencio())

        def _wav_silencio():
            import io as _io
            bruto = _io.BytesIO()
            with _wave.open(bruto, "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(24000)
                w.writeframes(b"\x00\x00" * 2400)
            return bruto.getvalue()

        servidor = http.server.HTTPServer(("127.0.0.1", 0), Manejador)
        hilo = threading.Thread(target=servidor.serve_forever, daemon=True)
        hilo.start()
        try:
            url = "http://127.0.0.1:%d" % servidor.server_address[1]
            with mock.patch.object(VR, "DAEMON_VOZ", url), \
                 mock.patch.object(VR, "DAEMON_ASTRAURA", "http://127.0.0.1:9"), \
                 mock.patch.dict(os.environ, {"STARSEED_PRUEBAS": "1"}):
                r = VR.sintetizar({"texto": "Hola", "timbre_id": "neu-zenit"})
            self.assertEqual(r["estado"], "ok")
            self.assertEqual(r["motor"], "omnivoice-4500")
            self.assertTrue(VR.es_wav(r["datos"]))
        finally:
            servidor.shutdown()
            servidor.server_close()


class TestProducirVocesSinRed(unittest.TestCase):
    """Prueba completa del productor con sintetizador y conversor inyectados."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()

    def tearDown(self):
        self.tmp.cleanup()

    def test_producir_voces_crea_wav_mp3_biblia_licencias(self):
        def falso(entrada, salida):
            VR.crear_wav_falso(entrada, salida)

        def convertir(wav, mp3):
            with open(mp3, "wb") as f:
                f.write(b"ID3\x04\x00\x00marcador-de-prueba")
            return True

        man = {"voces": [
            {"personalidad": "Aurora", "texto": "Uno.", "escena": "esc01"},
            {"personalidad": "Aurora", "texto": "Dos.", "escena": "esc01"},
            {"personalidad": "Analista Precisa", "texto": "Tres.", "escena": "esc02"},
        ], "plan": "prueba"}

        resumen, indice = VR.producir_voces(man, self.tmp.name, sintetizador=falso, convertir=convertir)

        base = os.path.join(self.tmp.name, VR.SUBCARPETA)
        self.assertEqual(len([n for n in os.listdir(os.path.join(base, "wav")) if n.endswith(".wav")]), 3)
        self.assertEqual(len([n for n in os.listdir(os.path.join(base, "mp3")) if n.endswith(".mp3")]), 3)
        self.assertTrue(os.path.exists(os.path.join(base, "biblia_voces_astraura.json")))
        self.assertTrue(os.path.exists(os.path.join(base, "licencias.json")))
        self.assertTrue(os.path.exists(os.path.join(base, "guion_locucion.md")))
        self.assertTrue(os.path.exists(os.path.join(base, "pendientes.md")))
        self.assertIn("3 voces", resumen)
        self.assertIn("Licencia", indice)

        ruta_biblia = os.path.join(base, "biblia_voces_astraura.json")
        biblia = VR._leer(ruta_biblia)
        assert biblia is not None, f"No se pudo leer {ruta_biblia}"
        self.assertEqual({v["timbre_id"] for v in biblia["voces"]}, {"fem-aurora", "neu-zenit"})

    def test_producir_voces_repite_timbre_misma_escena_indice(self):
        """Dos voces con mismo timbre en misma escena → índice 01, 02 en nombre."""
        def falso(entrada, salida):
            VR.crear_wav_falso(entrada, salida)

        man = {"voces": [
            {"personalidad": "Aurora", "texto": "Uno.", "escena": "esc01"},
            {"personalidad": "Aurora", "texto": "Dos.", "escena": "esc01"},
        ]}
        VR.producir_voces(man, self.tmp.name, sintetizador=falso)
        base = os.path.join(self.tmp.name, VR.SUBCARPETA)
        wavs = sorted(os.listdir(os.path.join(base, "wav")))
        self.assertIn("esc01_fem-aurora_01.wav", wavs)
        self.assertIn("esc01_fem-aurora_02.wav", wavs)


class TestNombreArchivo(unittest.TestCase):
    def test_nombre_estable_y_seguro(self):
        self.assertEqual(VR.nombre_archivo("esc01", "fem-aurora"), "esc01_fem-aurora")
        self.assertEqual(VR.nombre_archivo("esc01", "fem-aurora", 1), "esc01_fem-aurora_01")
        self.assertEqual(VR.nombre_archivo("esc 01", "fem@aurora"), "esc_01_fem_aurora")


class TestCuerpoTTS(unittest.TestCase):
    def test_cuerpo_incluye_campos_esperados(self):
        entrada = {"texto": "Hola", "timbre_id": "neu-zenit", "instruct": "neutral", "speed": 1.1, "pitch": 0.9, "seed": 42}
        cuerpo = VR.cuerpo_tts(entrada)
        self.assertEqual(cuerpo["text"], "Hola")
        self.assertEqual(cuerpo["lang"], "Spanish")
        self.assertEqual(cuerpo["personality"], "neu-zenit")
        self.assertEqual(cuerpo["instruct"], "neutral")
        self.assertEqual(cuerpo["speed"], 1.1)
        self.assertEqual(cuerpo["pitch"], 0.9)
        self.assertEqual(cuerpo["seed"], 42)
        self.assertEqual(cuerpo["response_format"], "wav")


class TestBibliaDeVoces(unittest.TestCase):
    def test_biblia_agrupa_por_timbre_con_personalidades(self):
        entradas = [
            {"timbre_id": "fem-aurora", "nombre": "Aurora", "genero": "femenina", "caracter": "Cálida",
             "voz": "ef_dora", "speed": 1.0, "instruct": "female", "seed": 1, "nivel": "alta",
             "personalidad": "Aurora"},
            {"timbre_id": "fem-aurora", "nombre": "Aurora", "genero": "femenina", "caracter": "Cálida",
             "voz": "ef_dora", "speed": 1.0, "instruct": "female", "seed": 1, "nivel": "alta",
             "personalidad": "Alita"},
            {"timbre_id": "neu-zenit", "nombre": "Zenit", "genero": "neutra", "caracter": "Equilibrado",
             "voz": "em_alex", "speed": 1.06, "instruct": "young adult", "seed": 2, "nivel": "alta",
             "personalidad": "Analista"},
        ]
        biblia = VR.biblia_de_voces(entradas)
        self.assertEqual(len(biblia), 2)
        aurora = next(b for b in biblia if b["timbre_id"] == "fem-aurora")
        self.assertEqual(set(aurora["personalidades"]), {"Aurora", "Alita"})
        zenit = next(b for b in biblia if b["timbre_id"] == "neu-zenit")
        self.assertEqual(zenit["personalidades"], ["Analista"])


class TestMotoresDeVoz(unittest.TestCase):
    def test_orden_local_primero_nube_al_final(self):
        with unittest.mock.patch.dict(os.environ, {"STARSEED_PRUEBAS": "1"}, clear=False):
            motores = VR.motores_de_voz()
        self.assertEqual(len(motores), 2)
        self.assertEqual(motores[0][1], "omnivoice-4500")
        self.assertEqual(motores[1][1], "astraura-4444")

    def test_nube_solo_si_url_declarada_y_no_pruebas(self):
        with unittest.mock.patch.dict(os.environ, {"ASTRAURA_CLOUD_URL": "https://nube.ejemplo", "STARSEED_PRUEBAS": "0"}, clear=False):
            motores = VR.motores_de_voz()
        self.assertEqual(len(motores), 3)
        self.assertEqual(motores[2][1], "astraura-nube")

    def test_nube_no_en_pruebas_aunque_haya_url(self):
        with unittest.mock.patch.dict(os.environ, {"ASTRAURA_CLOUD_URL": "https://nube.ejemplo", "STARSEED_PRUEBAS": "1"}, clear=False):
            motores = VR.motores_de_voz()
        self.assertEqual(len(motores), 2)


class TestDaemonVivo(unittest.TestCase):
    def test_daemon_vivo_falso_si_no_responde(self):
        with unittest.mock.patch.object(VR, "_http", side_effect=ConnectionRefusedError()):
            self.assertFalse(VR._daemon_vivo("http://127.0.0.1:9999"))

    def test_daemon_vivo_verdadero_si_status_ok(self):
        def mock_http(url, *a, **kw):
            if url.endswith("/status"):
                return b'{"ok": true}', "application/json"
            return b'{"ok": true}', "application/json"
        with unittest.mock.patch.object(VR, "_http", side_effect=mock_http):
            self.assertTrue(VR._daemon_vivo("http://127.0.0.1:4444"))

    def test_daemon_vivo_falso_si_ok_false(self):
        def mock_http(url, *a, **kw):
            return b'{"ok": false}', "application/json"
        with unittest.mock.patch.object(VR, "_http", side_effect=mock_http):
            self.assertFalse(VR._daemon_vivo("http://127.0.0.1:4444"))


class TestMp3LadoAWav(unittest.TestCase):
    def test_mp3_lado_a_wav_falso_si_no_existe_wav(self):
        self.assertFalse(VR.mp3_lado_a_wav("/no/existe.wav", "/tmp/out.mp3"))

    def test_mp3_lado_a_wav_falso_si_sin_ffmpeg_ni_lame(self):
        self.tmp = tempfile.TemporaryDirectory()
        wav = os.path.join(self.tmp.name, "silencio.wav")
        VR.crear_wav_falso({}, wav)
        mp3 = os.path.join(self.tmp.name, "out.mp3")
        with unittest.mock.patch("shutil.which", return_value=None):
            self.assertFalse(VR.mp3_lado_a_wav(wav, mp3))
        self.tmp.cleanup()


class TestCrearMaterialVoces(unittest.TestCase):
    def test_crear_material_voces_devuelve_true(self):
        self.tmp = tempfile.TemporaryDirectory()
        def falso(entrada, salida):
            VR.crear_wav_falso(entrada, salida)
        man = {"voces": [{"personalidad": "Aurora", "texto": "Hola.", "escena": "esc01"}]}
        ok = VR.crear_material_voces(man, os.path.join(self.tmp.name, "salida"), sintetizador=falso)
        self.assertTrue(ok)
        self.tmp.cleanup()


if __name__ == "__main__":
    unittest.main(verbosity=2)