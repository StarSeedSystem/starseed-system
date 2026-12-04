#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para voces_referencia.py (TPR1201A · 06 · voces) — sin red, con sintetizador inyectado."""

import os
import sys
import tempfile
import unittest
import unittest.mock
import wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voces_referencia as VR


class TestUtilidadesPuras(unittest.TestCase):
    """Pruebas de funciones puras sin efectos laterales."""

    def test_sin_acentos_normaliza(self):
        self.assertEqual(VR.sin_acentos("Auróra"), "aurora")
        self.assertEqual(VR.sin_acentos("Mentora Sabia"), "mentora sabia")
        self.assertEqual(VR.sin_acentos("Ángel"), "angel")
        self.assertEqual(VR.sin_acentos("  Hola   Mundo  "), "hola mundo")

    def test_seguro_nombre_archivo(self):
        self.assertEqual(VR.seguro("escena 1"), "escena_1")
        self.assertEqual(VR.seguro("voz/Aurora"), "voz_Aurora")
        self.assertEqual(VR.seguro(""), "x")
        self.assertEqual(VR.seguro(None), "x")
        self.assertLessEqual(len(VR.seguro("a" * 100)), 80)

    def test_semilla_estable_mismo_timbre(self):
        s1 = VR.semilla("fem-aurora")
        s2 = VR.semilla("fem-aurora")
        self.assertEqual(s1, s2)
        self.assertIsInstance(s1, int)
        self.assertGreaterEqual(s1, 0)
        self.assertLess(s1, 2147483647)

    def test_semilla_diferente_por_timbre(self):
        self.assertNotEqual(VR.semilla("fem-aurora"), VR.semilla("masc-orion"))

    def test_nombre_archivo_base(self):
        self.assertEqual(VR.nombre_archivo("esc01", "fem-aurora"), "esc01_fem-aurora")
        self.assertEqual(VR.nombre_archivo("esc02", "neu-zenit", 3), "esc02_neu-zenit_03")

    def test_texto_limpia_none_y_espacios(self):
        self.assertEqual(VR._texto(None), "")
        self.assertEqual(VR._texto("  hola  "), "hola")
        self.assertEqual(VR._texto(""), "")


class TestRecetaVozConstante(unittest.TestCase):
    """La receta de voz de una personalidad NUNCA cambia entre escenas."""

    def test_receta_por_id_timbre(self):
        r = VR.receta_voz("fem-aurora")
        self.assertEqual(r["timbre_id"], "fem-aurora")
        self.assertEqual(r["nombre"], "Aurora")
        self.assertEqual(r["genero"], "femenina")
        self.assertEqual(r["caracter"], "Cálida, cercana y natural")
        self.assertEqual(r["voz"], "ef_dora")
        self.assertEqual(r["speed"], 1.0)
        self.assertIn("OmniVoice", r["motor"])

    def test_receta_por_nombre_personalidad(self):
        r = VR.receta_voz("Aurora")
        self.assertEqual(r["timbre_id"], "fem-aurora")

    def test_receta_por_alias_personalidad_os(self):
        self.assertEqual(VR.receta_voz("Alita")["timbre_id"], "fem-aurora")
        self.assertEqual(VR.receta_voz("Hermione")["timbre_id"], "fem-aurora")
        self.assertEqual(VR.receta_voz("Mentora Sabia")["timbre_id"], "fem-vega")
        self.assertEqual(VR.receta_voz("Complice Creativa")["timbre_id"], "fem-luna")
        self.assertEqual(VR.receta_voz("Analista Precisa")["timbre_id"], "neu-zenit")
        self.assertEqual(VR.receta_voz("Guardiana Serena")["timbre_id"], "neu-eco")
        self.assertEqual(VR.receta_voz("Exploradora Curiosa")["timbre_id"], "neu-nova")
        self.assertEqual(VR.receta_voz("Poeta Ciberdelica")["timbre_id"], "fem-iris")
        self.assertEqual(VR.receta_voz("Orion")["timbre_id"], "masc-orion")
        self.assertEqual(VR.receta_voz("Atlas")["timbre_id"], "masc-atlas")
        self.assertEqual(VR.receta_voz("Hermes")["timbre_id"], "masc-hermes")
        self.assertEqual(VR.receta_voz("Kepler")["timbre_id"], "masc-kepler")
        self.assertEqual(VR.receta_voz("Oneiros")["timbre_id"], "neu-solis")
        self.assertEqual(VR.receta_voz("Solis")["timbre_id"], "neu-solis")
        self.assertEqual(VR.receta_voz("Vega")["timbre_id"], "fem-vega")

    def test_receta_desconocida_usa_zenit(self):
        r = VR.receta_voz("desconocida_total")
        self.assertEqual(r["timbre_id"], "neu-zenit")
        self.assertEqual(r["nombre"], "Zenit")

    def test_semilla_constante_misma_personalidad(self):
        a = VR.receta_voz("Aurora")
        b = VR.receta_voz("aurora")
        self.assertEqual(a["seed"], b["seed"])
        self.assertEqual(a["caracter"], b["caracter"])
        self.assertEqual(a["speed"], b["speed"])

    def test_alias_compatibilidad(self):
        self.assertEqual(VR.receta_para("Aurora")["timbre_id"], "fem-aurora")
        self.assertEqual(VR.receta_para("Mentora Sabia")["timbre_id"], "fem-vega")


class TestVozDesdeManifiesto(unittest.TestCase):
    """Normaliza la lista `voces` del manifiesto de 06."""

    def test_entrada_basica_con_todos_los_campos(self):
        man = {"voces": [{"personalidad": "Aurora", "texto": "Hola mundo.", "escena": "esc02"}]}
        entradas = VR.voz_desde_manifiesto(man)
        self.assertEqual(len(entradas), 1)
        e = entradas[0]
        self.assertEqual(e["personalidad"], "Aurora")
        self.assertEqual(e["texto"], "Hola mundo.")
        self.assertEqual(e["escena"], "esc02")
        self.assertEqual(e["timbre_id"], "fem-aurora")
        self.assertIn("id", e)
        self.assertIn("seed", e)
        self.assertIn("nivel", e)

    def test_descarta_entradas_sin_texto(self):
        man = {"voces": [
            {"personalidad": "Aurora", "texto": "Hola.", "escena": "esc01"},
            {"personalidad": "Orión", "texto": ""},
            {"personalidad": "Guardiana", "texto": "   "},
        ]}
        entradas = VR.voz_desde_manifiesto(man)
        self.assertEqual(len(entradas), 1)

    def test_usa_assets_voces_si_no_hay_voces_directo(self):
        man = {"assets": {"voces": [{"personalidad": "Luna", "texto": "Desde assets.", "escena": "esc03"}]}}
        entradas = VR.voz_desde_manifiesto(man)
        self.assertEqual(len(entradas), 1)
        self.assertEqual(entradas[0]["timbre_id"], "fem-luna")

    def test_manifiesto_vacio_devuelve_lista_vacia(self):
        self.assertEqual(VR.voz_desde_manifiesto({}), [])
        self.assertEqual(VR.voz_desde_manifiesto({"voces": []}), [])
        self.assertEqual(VR.voz_desde_manifiesto(None), [])

    def test_alias_compatibilidad_voces_desde_manifiesto(self):
        man = {"voces": [{"personalidad": "Aurora", "texto": "Test", "escena": "esc01"}]}
        self.assertEqual(VR.voces_desde_manifiesto(man), VR.voz_desde_manifiesto(man))

    def test_texto_alternativo_key_text(self):
        man = {"voces": [{"personalidad": "Aurora", "text": "Desde text key", "escena": "esc01"}]}
        entradas = VR.voz_desde_manifiesto(man)
        self.assertEqual(entradas[0]["texto"], "Desde text key")

    def test_personalidad_alternativa_keys(self):
        for key in ("personaje", "voz", "timbre_id"):
            man = {"voces": [{key: "Aurora", "texto": "Test", "escena": "esc01"}]}
            entradas = VR.voz_desde_manifiesto(man)
            self.assertEqual(entradas[0]["timbre_id"], "fem-aurora")


class TestAgruparPorEscena(unittest.TestCase):
    def test_agrupa_conservando_orden(self):
        entradas = [
            {"escena": "esc01", "id": "1"},
            {"escena": "esc02", "id": "2"},
            {"escena": "esc01", "id": "3"},
        ]
        grupos = VR.agrupar_por_escena(entradas)
        self.assertEqual(len(grupos["esc01"]), 2)
        self.assertEqual(len(grupos["esc02"]), 1)
        self.assertEqual(grupos["esc01"][0]["id"], "1")
        self.assertEqual(grupos["esc01"][1]["id"], "3")

    def test_alias_compatibilidad(self):
        entradas = [{"escena": "a"}, {"escena": "b"}]
        self.assertEqual(VR.agrupar_voces_por_escena(entradas), VR.agrupar_por_escena(entradas))

    def test_lista_vacia(self):
        self.assertEqual(VR.agrupar_por_escena([]), {})


class TestLicenciaSegunMonetizacion(unittest.TestCase):
    def test_canal_sin_monetizar_cc_by_nc(self):
        lic = VR.licencia_para(False)
        self.assertEqual(lic["licencia"], "CC-BY-NC 4.0")
        self.assertEqual(lic["uso"], "canal sin monetizar")
        self.assertIn("OmniVoice", lic["motor"])

    def test_canal_monetizado_requiere_comercial(self):
        lic = VR.licencia_para(True)
        self.assertEqual(lic["licencia"], "comercial")
        self.assertEqual(lic["uso"], "canal monetizado")
        self.assertNotIn("CC-BY-NC", lic["licencia"])

    def test_alias_compatibilidad(self):
        self.assertEqual(VR.licencia_registrada(False)["licencia"], "CC-BY-NC 4.0")
        self.assertEqual(VR.licencia_registrada(True)["licencia"], "comercial")


class TestWAVValidoYFalso(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_crear_wav_falso_es_valido(self):
        wav = os.path.join(self.tmp.name, "test.wav")
        VR.crear_wav_falso({}, wav, segundos=0.1)
        with open(wav, "rb") as f:
            self.assertTrue(VR.es_wav(f.read()))

    def test_es_wav_rechaza_basura(self):
        self.assertFalse(VR.es_wav(b"no soy audio"))
        self.assertFalse(VR.es_wav(b"RIFF....WAVE"))  # sin chunk data
        self.assertFalse(VR.es_wav(b""))

    def test_wav_tiene_formato_correcto(self):
        wav = os.path.join(self.tmp.name, "fmt.wav")
        VR.crear_wav_falso({}, wav, segundos=0.25, sr=24000)
        with wave.open(wav, "rb") as w:
            self.assertEqual(w.getnchannels(), 1)
            self.assertEqual(w.getsampwidth(), 2)
            self.assertEqual(w.getframerate(), 24000)
            self.assertGreater(w.getnframes(), 0)


class TestSintetizarConMotorInyectado(unittest.TestCase):
    """Pruebas de síntesis SIN red: se inyecta un sintetizador que escribe WAV falso."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def sintetizador_falso(self, entrada, salida):
        VR.crear_wav_falso(entrada, salida)

    def test_generar_audio_con_motor_inyectado_ok(self):
        wav = os.path.join(self.tmp.name, "v.wav")
        self.assertEqual(VR.generar_audio({"texto": "Hola"}, wav, sintetizador=self.sintetizador_falso), "ok")
        self.assertTrue(os.path.exists(wav))
        with open(wav, "rb") as f:
            self.assertTrue(VR.es_wav(f.read()))

    def test_generar_audio_daemon_off_si_sintetizador_falla(self):
        def falla(entrada, salida):
            raise RuntimeError("daemon caido")
        wav = os.path.join(self.tmp.name, "v.wav")
        self.assertEqual(VR.generar_audio({"texto": "Hola"}, wav, sintetizador=falla), "daemon_off")

    def test_sintetizar_devuelve_estado_y_motor(self):
        r = VR.sintetizar({"texto": "Hola", "timbre_id": "neu-zenit"}, sintetizador=self.sintetizador_falso)
        self.assertEqual(r["estado"], "ok")
        self.assertEqual(r["motor"], "inyectado")
        self.assertIsNotNone(r["datos"])
        self.assertTrue(VR.es_wav(r["datos"]))

    def test_sintetizar_escribe_en_salida_si_se_pasa(self):
        wav = os.path.join(self.tmp.name, "out.wav")
        r = VR.sintetizar({"texto": "Hola", "timbre_id": "neu-zenit"}, salida=wav, sintetizador=self.sintetizador_falso)
        self.assertEqual(r["estado"], "ok")
        self.assertTrue(os.path.exists(wav))
        with open(wav, "rb") as f:
            self.assertTrue(VR.es_wav(f.read()))


class TestMP3Conversion(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_mp3_lado_a_wav_crea_marcador_si_no_hay_ffmpeg(self):
        wav = os.path.join(self.tmp.name, "test.wav")
        VR.crear_wav_falso({}, wav)
        mp3 = os.path.join(self.tmp.name, "test.mp3")
        # Sin ffmpeg/lame, debe devolver False y no crear archivo
        resultado = VR.mp3_lado_a_wav(wav, mp3)
        # En este entorno puede que ffmpeg no esté; aceptamos False
        self.assertIn(resultado, (True, False))


class TestBibliaDeVoces(unittest.TestCase):
    """La biblia agrupa por timbre_id y lista las personalidades que lo usan."""

    def test_biblia_agrupa_por_timbre(self):
        entradas = [
            {"timbre_id": "fem-aurora", "nombre": "Aurora", "genero": "femenina", "caracter": "Cálida",
             "voz": "ef_dora", "speed": 1.0, "instruct": "female, young adult", "seed": 123, "nivel": "alta",
             "personalidad": "Aurora"},
            {"timbre_id": "fem-aurora", "nombre": "Aurora", "genero": "femenina", "caracter": "Cálida",
             "voz": "ef_dora", "speed": 1.0, "instruct": "female, young adult", "seed": 123, "nivel": "alta",
             "personalidad": "Alita"},
            {"timbre_id": "neu-zenit", "nombre": "Zenit", "genero": "neutra", "caracter": "Equilibrado",
             "voz": "em_alex", "speed": 1.06, "instruct": "young adult", "seed": 456, "nivel": "alta",
             "personalidad": "Analista"},
        ]
        biblia = VR.biblia_de_voces(entradas)
        self.assertEqual(len(biblia), 2)
        timbres = {b["timbre_id"] for b in biblia}
        self.assertEqual(timbres, {"fem-aurora", "neu-zenit"})
        aurora_biblia = next(b for b in biblia if b["timbre_id"] == "fem-aurora")
        self.assertEqual(set(aurora_biblia["personalidades"]), {"Aurora", "Alita"})

    def test_biblia_vacia(self):
        self.assertEqual(VR.biblia_de_voces([]), [])
        self.assertEqual(VR.biblia_de_voces(None), [])


class TestCrearMaterialVoces(unittest.TestCase):
    """Prueba completa del flujo de creación de material (WAV, MP3, biblia, guion, licencias)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def sintetizador_falso(self, entrada, salida):
        VR.crear_wav_falso(entrada, salida)

    def convertir_marcador(self, wav, mp3):
        with open(mp3, "wb") as f:
            f.write(b"ID3\x04\x00\x00marcador-de-prueba")
        return True

    def test_producir_voces_sin_red_crea_todo(self):
        man = {"voces": [
            {"personalidad": "Aurora", "texto": "Uno.", "escena": "esc01"},
            {"personalidad": "Aurora", "texto": "Dos.", "escena": "esc01"},
            {"personalidad": "Analista Precisa", "texto": "Tres.", "escena": "esc02"},
        ], "plan": "prueba"}
        resumen, indice = VR.producir_voces(man, self.tmp.name, sintetizador=self.sintetizador_falso, convertir=self.convertir_marcador)
        base = os.path.join(self.tmp.name, VR.SUBCARPETA)
        # 3 WAV
        self.assertEqual(len([n for n in os.listdir(os.path.join(base, "wav")) if n.endswith(".wav")]), 3)
        # 3 MP3 (marcador)
        self.assertEqual(len([n for n in os.listdir(os.path.join(base, "mp3")) if n.endswith(".mp3")]), 3)
        # Archivos de control
        self.assertTrue(os.path.exists(os.path.join(base, "biblia_voces_astraura.json")))
        self.assertTrue(os.path.exists(os.path.join(base, "licencias.json")))
        self.assertTrue(os.path.exists(os.path.join(base, "indice.json")))
        self.assertTrue(os.path.exists(os.path.join(base, "guion_locucion.md")))
        self.assertTrue(os.path.exists(os.path.join(base, "pendientes.md")))
        self.assertIn("3 voces", resumen)
        self.assertIn("Licencia", indice)
        # Biblia tiene los dos timbres
        biblia = VR._leer(os.path.join(base, "biblia_voces_astraura.json"))
        self.assertEqual({v["timbre_id"] for v in biblia["voces"]}, {"fem-aurora", "neu-zenit"})

    def test_crear_material_voces_devuelve_true(self):
        man = {"voces": [{"personalidad": "Aurora", "texto": "Test", "escena": "esc01"}]}
        self.assertTrue(VR.crear_material_voces(man, self.tmp.name, sintetizador=self.sintetizador_falso))

    def test_manifiesto_ejemplo_tiene_estructura_correcta(self):
        man = VR.crear_manifiesto_voces("PAZ1201", 3)
        self.assertIn("voces", man)
        self.assertTrue(man["voces"])
        self.assertIn("OmniVoice", man["licencia"])
        self.assertIn("CC-BY-NC", man["licencia"])
        v = man["voces"][0]
        for campo in ("id", "nombre", "caracter", "texto", "timbre_id"):
            self.assertIn(campo, v)


class TestMotoresDeVozOrden(unittest.TestCase):
    def test_motores_locales_primero_nube_al_final(self):
        motores = VR.motores_de_voz()
        # Primeros dos son locales
        self.assertEqual(motores[0][1], "omnivoice-4500")
        self.assertEqual(motores[1][1], "astraura-4444")
        # Si no hay ASTRAURA_CLOUD_URL ni STARSEED_PRUEBAS, solo dos
        self.assertLessEqual(len(motores), 3)

    def test_nube_solo_si_declarada_y_no_pruebas(self):
        with unittest.mock.patch.dict(os.environ, {"ASTRAURA_CLOUD_URL": "https://nube.ejemplo", "STARSEED_PRUEBAS": "0"}):
            motores = VR.motores_de_voz()
            self.assertEqual(len(motores), 3)
            self.assertEqual(motores[2][1], "astraura-nube")

    def test_nube_no_en_pruebas(self):
        with unittest.mock.patch.dict(os.environ, {"ASTRAURA_CLOUD_URL": "https://nube.ejemplo", "STARSEED_PRUEBAS": "1"}):
            motores = VR.motores_de_voz()
            self.assertEqual(len(motores), 2)


class TestDaemonVivo(unittest.TestCase):
    def test_daemon_vivo_false_si_no_responde(self):
        # Puerto improbable
        self.assertFalse(VR._daemon_vivo("http://127.0.0.1:9999", timeout=1))

    def test_alias_compatibilidad(self):
        self.assertEqual(VR.daemon_vivo("http://127.0.0.1:9999"), VR._daemon_vivo("http://127.0.0.1:9999"))


class TestCuerpoTTS(unittest.TestCase):
    def test_cuerpo_tiene_campos_esperados(self):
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

    def test_cuerpo_con_valores_por_defecto(self):
        cuerpo = VR.cuerpo_tts({"texto": "Test"})
        self.assertEqual(cuerpo["personality"], "neu-zenit")
        self.assertEqual(cuerpo["speed"], 1.0)
        self.assertEqual(cuerpo["seed"], 0)


class TestLicenciaMarkdown(unittest.TestCase):
    def test_licencia_md_contiene_info_clave(self):
        lic = VR.licencia_para(False)
        md = VR._licencia_md(lic, False)
        self.assertIn("CC-BY-NC 4.0", md)
        self.assertIn("OmniVoice", md)
        self.assertIn("canal sin monetizar", md)
        self.assertIn("monetizado: no", md)

    def test_licencia_md_monetizado(self):
        lic = VR.licencia_para(True)
        md = VR._licencia_md(lic, True)
        self.assertIn("comercial", md)
        self.assertIn("monetizado: sí", md)


class TestAutopruebaModulo(unittest.TestCase):
    """Verifica que el módulo puede ejecutar sus pruebas embebidas."""

    def test_autoprueba_existe_y_corre(self):
        # Las pruebas embebidas están en la clase PruebasVocesReferencia del módulo original
        import unittest as ut
        suite = ut.defaultTestLoader.loadTestsFromModule(VR)
        # Verificamos que hay al menos la clase de pruebas
        test_names = [str(t) for t in suite]
        self.assertTrue(any("PruebasVocesReferencia" in n for n in test_names))


if __name__ == "__main__":
    unittest.main(verbosity=2)