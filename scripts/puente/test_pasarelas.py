"""Pruebas de pasarelas.py: los casos REALES medidos el 16/09, uno por uno."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import pasarelas as P
from pasarelas import (CAIDA, CATALOGO, ESCRIBE, LENTA, MODELO_FUERA, SATURADA,
                       SIN_CANAL, SIN_CLAVE, SIN_CUPO, accion_de, clasificar,
                       hay_que_renovar, informe, para_abrir)


class TestClasificar(unittest.TestCase):
    def test_si_escribio_esta_viva_digan_lo_que_digan(self):
        self.assertEqual(clasificar(200, "cualquier cosa", hubo_tokens=True), ESCRIBE)
        self.assertEqual(clasificar(429, "quota", hubo_tokens=True), ESCRIBE)

    def test_el_silencio_que_nos_costo_el_dia(self):
        # NIM: conexión aceptada, 20 s, cero bytes. http=0.
        self.assertEqual(clasificar(0, ""), LENTA)

    def test_xkiro_sin_cupo(self):
        self.assertEqual(
            clasificar(429, "You've reached today's free-model token quota."), SIN_CUPO)

    def test_tokenrouter_sin_canal(self):
        self.assertEqual(
            clasificar(503, "No available channel for model z-ai/glm-5.3-free"), SIN_CANAL)

    def test_deepseek_clave_caducada(self):
        self.assertEqual(
            clasificar(401, "Authentication Fails, Your api key is invalid"), SIN_CLAVE)

    def test_nim_sin_clave_da_un_500_enganoso(self):
        # El 500 diría «caída», pero el cuerpo dice la verdad: falta la autorización.
        self.assertEqual(
            clasificar(500, "Missing request extension: ... Authorization<Bearer>"), SIN_CLAVE)

    def test_openrouter_modelo_ya_no_gratis(self):
        self.assertEqual(
            clasificar(404, "This model is unavailable for free."), MODELO_FUERA)

    def test_groq_modelo_retirado(self):
        self.assertEqual(
            clasificar(404, "The model `llama-3.3-70b-versatile` does not exist"), MODELO_FUERA)

    def test_codigos_sin_cuerpo(self):
        self.assertEqual(clasificar(403, ""), SIN_CLAVE)
        self.assertEqual(clasificar(429, ""), SIN_CUPO)
        self.assertEqual(clasificar(502, ""), P.SATURADA)

    def test_entradas_raras(self):
        self.assertEqual(clasificar(None, None), LENTA)
        self.assertEqual(clasificar("no es un número", ""), LENTA)


class TestQueHacer(unittest.TestCase):
    def test_solo_la_clave_pide_una_persona(self):
        self.assertTrue(hay_que_renovar(SIN_CLAVE))
        for e in (ESCRIBE, SIN_CUPO, SIN_CANAL, MODELO_FUERA, LENTA, CAIDA):
            self.assertFalse(hay_que_renovar(e), e)

    def test_sin_cupo_no_manda_a_nadie_a_la_web(self):
        a = accion_de("xkiro", SIN_CUPO)
        self.assertFalse(a["humano"])
        self.assertIn("se repone sola", a["texto"])

    def test_sin_clave_trae_el_enlace(self):
        a = accion_de("deepseek", SIN_CLAVE)
        self.assertTrue(a["humano"])
        self.assertIn("platform.deepseek.com", a["enlace"])

    def test_la_lenta_no_es_culpa_de_la_clave(self):
        a = accion_de("nvidia", LENTA)
        self.assertFalse(a["humano"])
        self.assertIn("cola", a["texto"])


class TestInforme(unittest.TestCase):
    def test_cuenta_las_que_escriben(self):
        t = informe([{"clave": "openrouter", "modelo": "m", "estado": ESCRIBE},
                     {"clave": "xkiro", "modelo": "n", "estado": SIN_CUPO}])
        self.assertIn("1 de 2 escriben", t)

    def test_avisa_cuando_no_escribe_ninguna(self):
        t = informe([{"clave": "xkiro", "modelo": "n", "estado": SIN_CUPO}])
        self.assertIn("NO debe arrancar", t)

    def test_las_vivas_van_primero(self):
        t = informe([{"clave": "xkiro", "modelo": "n", "estado": CAIDA},
                     {"clave": "groq", "modelo": "m", "estado": ESCRIBE}])
        self.assertLess(t.index("Groq"), t.index("xkiro"))


class TestParaAbrir(unittest.TestCase):
    def test_solo_las_que_piden_clave_nueva(self):
        r = [{"clave": "deepseek", "estado": SIN_CLAVE},
             {"clave": "xkiro", "estado": SIN_CUPO},
             {"clave": "nvidia", "estado": LENTA}]
        self.assertEqual(para_abrir(r), [CATALOGO["deepseek"]["enlace"]])

    def test_sin_repetidos(self):
        r = [{"clave": "deepseek", "estado": SIN_CLAVE}] * 3
        self.assertEqual(len(para_abrir(r)), 1)

    def test_nada_que_abrir(self):
        self.assertEqual(para_abrir([{"clave": "groq", "estado": ESCRIBE}]), [])


class TestCatalogo(unittest.TestCase):
    def test_grok_esta_listado_aunque_no_haya_clave(self):
        self.assertIn("xai", CATALOGO)
        self.assertIn("console.x.ai", CATALOGO["xai"]["enlace"])

    def test_toda_ficha_tiene_nombre_y_enlace(self):
        for clave, f in CATALOGO.items():
            self.assertTrue(f.get("nombre"), clave)
            self.assertTrue(f.get("enlace", "").startswith("https://"), clave)


if __name__ == "__main__":
    unittest.main()


class TestFichajeDiario(unittest.TestCase):
    """apinex regala ocho modelos a cambio de UN botón al día.

    Hoy (2026-09-16) esos ocho estuvieron en la rotación todo el día sin escribir
    una línea: se sondeaban con `gpt-4o-mini`, que apinex no sirve, así que
    respondía 404 y quedaba archivado como «ese modelo ya no existe» en vez de
    «esta pasarela entera espera tu fichaje». DR1 y DR3 quemaron su turno entero
    contra ella y volvieron sin cambios.
    """

    CUERPO = ("Daily check-in required to use free models. "
              "Please visit https://apinex.bond/airdrop?tab=quests to check in.")

    def test_se_reconoce_el_fichaje(self):
        self.assertEqual(P.clasificar(403, self.CUERPO), P.FICHAJE)

    def test_gana_al_cupo_aunque_el_cuerpo_diga_free(self):
        # El orden de _PISTAS importa: «free»/«quota» aparecen en el mismo texto.
        cuerpo = self.CUERPO + " Your free-model token quota resets daily."
        self.assertEqual(P.clasificar(429, cuerpo), P.FICHAJE)

    def test_escribir_manda_sobre_el_aviso(self):
        # Si devolvió tokens, está viva, diga lo que diga el cuerpo.
        self.assertEqual(P.clasificar(200, self.CUERPO, hubo_tokens=True), P.ESCRIBE)

    def test_pide_persona(self):
        self.assertTrue(P.hay_que_renovar(P.FICHAJE))

    def test_la_accion_lleva_el_enlace_del_fichaje(self):
        a = P.accion_de("apinex", P.FICHAJE)
        self.assertTrue(a["humano"])
        self.assertIn("airdrop", a["enlace"])
        self.assertIn("fichaje", a["texto"])

    def test_para_abrir_incluye_apinex(self):
        enlaces = P.para_abrir([{"clave": "apinex", "modelo": "free/glm-5.3-flash",
                                 "estado": P.FICHAJE}])
        self.assertEqual(len(enlaces), 1)
        self.assertIn("airdrop", enlaces[0])

    def test_sale_arriba_en_el_informe(self):
        texto = P.informe([
            {"clave": "apinex", "modelo": "free/glm-5.3-flash", "estado": P.FICHAJE},
            {"clave": "groq", "modelo": "openai/gpt-oss-20b", "estado": P.ESCRIBE},
            {"clave": "deepseek", "modelo": "deepseek-v4-pro", "estado": P.CAIDA},
        ])
        lineas = [l for l in texto.splitlines() if "*" in l]
        self.assertIn("Groq", lineas[1])      # la viva, primero
        self.assertIn("apinex", lineas[2])    # el fichaje, justo detrás

    def test_sus_modelos_salen_de_la_rotacion(self):
        modelos = ["apinex/free/glm-5.3-flash", "groq/openai/gpt-oss-20b"]
        inf = {"pasarelas": [{"clave": "apinex", "estado": P.FICHAJE},
                             {"clave": "groq", "estado": P.ESCRIBE}]}
        utiles, apartados = P.modelos_utiles(modelos, inf)
        self.assertEqual(utiles, ["groq/openai/gpt-oss-20b"])
        self.assertEqual(apartados, [("apinex/free/glm-5.3-flash", P.FICHAJE)])


class TestModeloFueraEsDelModelo(unittest.TestCase):
    """(2026-10-04) Una sonda con un modelo retirado no aparta al resto de la pasarela."""

    def test_solo_sale_el_modelo_sondeado(self):
        modelos = ["openrouter/nex-agi/nex-n2.5-pro:free", "openrouter/cohere/north-mini-code:free",
                   "groq/openai/gpt-oss-20b"]
        inf = {"pasarelas": [
            {"clave": "openrouter", "modelo": "nex-agi/nex-n2.5-pro:free", "estado": P.MODELO_FUERA,
             "modelos_extra": ["qwen/qwen3.8-27b:free", "nex-agi/nex-n2.5-pro:free"]},
            {"clave": "groq", "modelo": "openai/gpt-oss-20b", "estado": P.ESCRIBE},
        ]}
        utiles, apartados = P.modelos_utiles(modelos, inf)
        self.assertEqual(apartados, [("openrouter/nex-agi/nex-n2.5-pro:free", P.MODELO_FUERA)])
        self.assertIn("openrouter/cohere/north-mini-code:free", utiles)
        self.assertIn("openrouter/qwen/qwen3.8-27b:free", utiles)
        self.assertNotIn("openrouter/nex-agi/nex-n2.5-pro:free", utiles)

    def test_sin_modelo_sondeado_sigue_saliendo_entera(self):
        inf = {"pasarelas": [{"clave": "openrouter", "estado": P.MODELO_FUERA},
                             {"clave": "groq", "estado": P.ESCRIBE}]}
        utiles, apartados = P.modelos_utiles(["openrouter/x:free", "groq/y"], inf)
        self.assertEqual(utiles, ["groq/y"])


class TestSaldoNoEsClave(unittest.TestCase):
    """Un 403 por créditos gastados NO es una clave inválida.

    (2026-09-16, 22:10) xAI devolvió esto con una clave perfectamente válida,
    recién puesta esa misma tarde. El informe dijo «la clave no vale:
    renuévala» y el enlace llevaba a crear claves. Mandar a Alex a fabricar una
    clave nueva que iba a fallar igual es peor que callarse: pierde el tiempo y
    sale creyendo que el sistema miente. El saldo se recarga, no se renueva.
    """

    CUERPO = ('{"code":"permission-denied","error":"Your team 57448b5a has either '
              'used all available credits or reached its monthly spending limit. '
              'To continue making API requests, please purchase more credits."}')

    def test_creditos_gastados_es_sin_cupo_no_sin_clave(self):
        self.assertEqual(P.clasificar(403, self.CUERPO), P.SIN_CUPO)
        self.assertNotEqual(P.clasificar(403, self.CUERPO), P.SIN_CLAVE)

    def test_un_403_sin_pistas_sigue_siendo_clave_mala(self):
        # La regla general no se toca: sin texto que lo explique, un 403 es clave.
        self.assertEqual(P.clasificar(403, "Forbidden"), P.SIN_CLAVE)

    def test_tope_de_gasto_mensual(self):
        self.assertEqual(P.clasificar(429, "monthly spending limit reached"), P.SIN_CUPO)

    def test_saldo_agotado_en_otras_palabras(self):
        for cuerpo in ("You are out of credits.", "Your credit balance is too low."):
            self.assertEqual(P.clasificar(402, cuerpo), P.SIN_CUPO)

    def test_no_manda_a_una_persona_a_arreglar_lo_que_no_se_arregla_asi(self):
        a = P.accion_de("xai", P.SIN_CUPO)
        self.assertFalse(a["humano"])          # no hay que renovar nada
        self.assertNotIn("clave", a["texto"])

    def test_el_enlace_de_xai_lleva_al_saldo(self):
        self.assertIn("billing", P.CATALOGO["xai"]["enlace"])


class TestLentaNoExpulsa(unittest.TestCase):
    """Una sonda de 16 tokens y 20 s no decide si un gratuito escribe.

    apinex dio «escribe» y, cinco minutos después, «acepta y no emite», con el
    mismo modelo. Expulsarlo por esa segunda muestra sería repetir el error que
    hoy nos costó ocho modelos: una sonda que mide poco y decide mucho.
    """

    MODELOS = ["apinex/free/glm-5.3-flash", "groq/openai/gpt-oss-20b",
               "xai/grok-4.6", "openrouter/x:free"]

    def _informe(self, apinex):
        return {"pasarelas": [
            {"clave": "apinex", "estado": apinex},
            {"clave": "groq", "estado": P.ESCRIBE},
            {"clave": "xai", "estado": P.SIN_CUPO},
            {"clave": "openrouter", "estado": P.CAIDA},
        ]}

    def test_lenta_se_queda(self):
        utiles, apartados = P.modelos_utiles(self.MODELOS, self._informe(P.LENTA))
        self.assertIn("apinex/free/glm-5.3-flash", utiles)
        self.assertEqual([m for m, _ in apartados],
                         ["xai/grok-4.6", "openrouter/x:free"])

    def test_sin_cupo_sigue_fuera(self):
        utiles, _ = P.modelos_utiles(self.MODELOS, self._informe(P.SIN_CUPO))
        self.assertNotIn("apinex/free/glm-5.3-flash", utiles)

    def test_fichaje_sigue_fuera(self):
        # Un fichaje pendiente no se arregla esperando: ahí sí hay que apartarlo.
        utiles, _ = P.modelos_utiles(self.MODELOS, self._informe(P.FICHAJE))
        self.assertNotIn("apinex/free/glm-5.3-flash", utiles)


class TestRotacionQueSeRecalcula(unittest.TestCase):
    """Entrar a la rotación debe ser tan barato como salir.

    El filtro era destructivo y solo corría al arrancar: cuando apinex revivió
    tras el fichaje, sus ocho modelos no podían volver sin reiniciar el
    orquestador — y reiniciarlo tira el trabajo en curso. Mientras tanto se
    gastaba la suscripción de ChatGPT con ocho modelos gratis esperando.
    """

    def test_sello_distingue_informes(self):
        self.assertEqual(P.sello({"t": "2026-09-16 21:24:00"}), "2026-09-16 21:24:00")
        self.assertEqual(P.sello({}), "")
        self.assertEqual(P.sello(None), "")

    def test_lo_que_entra_y_lo_que_sale(self):
        entran, salen = P.cambio_de_rotacion(
            ["groq/a", "xai/b"],
            ["groq/a", "apinex/c", "apinex/d"],
        )
        self.assertEqual(entran, ["apinex/c", "apinex/d"])
        self.assertEqual(salen, ["xai/b"])

    def test_sin_cambios_no_hay_nada_que_anunciar(self):
        self.assertEqual(P.cambio_de_rotacion(["a", "b"], ["a", "b"]), ([], []))

    def test_desde_vacio_entra_todo(self):
        entran, salen = P.cambio_de_rotacion([], ["a"])
        self.assertEqual((entran, salen), (["a"], []))


class TardarNoEsMorir(unittest.TestCase):
    """(2026-09-22) FreeLLMAPI: el informe decia «caida · renovar la clave» mientras la
    pasarela contestaba HTTP 200 en dos segundos con 234 modelos. Lo que tardaba era su
    ruta `auto`, porque las gratuitas de debajo estaban sin cupo. El cuerpo que llegaba a
    `clasificar` era el texto de la excepcion de Python, ninguna pista lo reconocia, y
    caia en el CAIDA por defecto."""

    def test_un_tiempo_de_espera_es_lenta_no_caida(self):
        self.assertEqual(P.clasificar(0, "TimeoutError: timed out", False, None), P.LENTA)
        self.assertEqual(P.clasificar(0, "socket.timeout: The read operation timed out", False, None), P.LENTA)

    def test_lenta_no_molesta_a_nadie(self):
        # Lo importante: una pasarela lenta NO manda a Alex a renovar nada.
        self.assertFalse(P.hay_que_renovar(P.LENTA))

    def test_una_pista_especifica_gana_al_tiempo(self):
        # Un cuerpo que dice las dos cosas es un fichaje, no una lentitud.
        self.assertEqual(P.clasificar(0, "daily check-in required (timeout)", False, None), P.FICHAJE)

    def test_el_silencio_de_verdad_sigue_siendo_lenta(self):
        self.assertEqual(P.clasificar(0, "", False, None), P.LENTA)

    def test_una_clave_mala_sigue_siendo_clave_mala(self):
        self.assertEqual(P.clasificar(401, "invalid api key", False, None), P.SIN_CLAVE)


class TestSaturadaNoEsCaida(unittest.TestCase):
    """(2026-10-28) Google devolvió 503 «overloaded, try again later» con una clave
    que funcionaba: listar modelos y generateContent daban 200 minutos después.
    Un 5xx de saturación NO pide renovar la clave ni saca la pasarela de la cadena."""

    CUERPO_GOOGLE = ('{"error":{"code":503,"message":"The model is overloaded. '
                     'Please try again later.","status":"UNAVAILABLE"}}')

    def test_503_con_cuerpo_de_google(self):
        self.assertEqual(P.clasificar(503, self.CUERPO_GOOGLE), P.SATURADA)

    def test_503_sin_cuerpo(self):
        self.assertEqual(P.clasificar(503, ""), P.SATURADA)

    def test_500_tambien_es_saturacion(self):
        self.assertEqual(P.clasificar(500, ""), P.SATURADA)

    def test_501_sigue_siendo_caida(self):
        self.assertEqual(P.clasificar(501, ""), P.CAIDA)

    def test_el_fichaje_gana_a_la_saturacion(self):
        cuerpo = "daily check-in required (503 Service Unavailable)"
        self.assertEqual(P.clasificar(503, cuerpo), P.FICHAJE)

    def test_404_modelo_retirado(self):
        self.assertEqual(
            P.clasificar(404, "The model is no longer available to new users"),
            P.MODELO_FUERA)

    def test_no_pide_renovar_la_clave(self):
        self.assertFalse(P.hay_que_renovar(P.SATURADA))
        a = P.accion_de("google", P.SATURADA)
        self.assertFalse(a["humano"])
        self.assertEqual(a["enlace"], "")
        self.assertIn("se repone sola", a["texto"])

    def test_va_justo_detras_de_la_lenta_en_el_informe(self):
        texto = P.informe([
            {"clave": "google", "modelo": "gemini-3.5-flash-lite", "estado": P.SATURADA},
            {"clave": "nvidia", "modelo": "kimi-k3", "estado": P.LENTA},
            {"clave": "xkiro", "modelo": "qwen", "estado": P.SIN_CUPO},
        ])
        lineas = [l for l in texto.splitlines() if "*" in l]
        self.assertIn("NVIDIA", lineas[1])
        self.assertIn("Google", lineas[2])
        self.assertIn("xkiro", lineas[3])


class TestBillingYMensajeApinex(unittest.TestCase):
    """(CAP1119B) Apinex pasó a exigir recarga única de $5 (HTTP 402 billing_error)."""

    CUERPO_TOPUP = ('{"error":{"message":"Make a single top-up of $5 or more to unlock '
                    '25M free tokens daily for life. Top up at https://apinex.bond/billing",'
                    '"type":"billing_error","param":null,"code":null}}')
    CUERPO_SUBS = ('{"error":{"message":"This model is currently available only with a '
                   'subscription. Buy a subscription at https://apinex.bond/subscriptions to use it.",'
                   '"type":"billing_error"}}')

    def test_402_billing_error_es_sin_cupo_y_no_fichaje(self):
        self.assertEqual(P.clasificar(402, self.CUERPO_TOPUP), P.SIN_CUPO)
        self.assertEqual(P.clasificar(402, self.CUERPO_SUBS), P.SIN_CUPO)

    def test_daily_checkin_sigue_siendo_fichaje(self):
        self.assertEqual(P.clasificar(402, "Daily check-in required to continue"), P.FICHAJE)
        self.assertEqual(P.clasificar(402, ""), P.FICHAJE)

    def test_extraer_mensaje_error_parsea_y_redacta_claves(self):
        self.assertIn("Make a single top-up of $5", P.extraer_mensaje_error(self.CUERPO_TOPUP))
        limpio = P.extraer_mensaje_error("Bearer sk-secreto1234567890 invalido y nvapi-abcdef123456")
        self.assertNotIn("sk-secreto1234567890", limpio)
        self.assertNotIn("nvapi-abcdef123456", limpio)
        self.assertIn("[oculto]", limpio)


class TestNombreMaggasukhaEnTextos(unittest.TestCase):
    """Los textos que lee una persona usan 'Maggasukha', nunca 'Alex'."""

    def test_catalogo_apinex_nota_usa_maggasukha(self):
        nota = P.CATALOGO["apinex"]["nota"]
        self.assertIn("Maggasukha", nota)
        self.assertNotIn("Alex", nota)

    def test_catalogo_huggingface_nota_usa_maggasukha(self):
        nota = P.CATALOGO["huggingface"]["nota"]
        self.assertIn("Maggasukha", nota)
        self.assertNotIn("Alex", nota)

    def test_catalogo_antigravity_nota_usa_maggasukha(self):
        nota = P.CATALOGO["antigravity"]["nota"]
        self.assertIn("Maggasukha", nota)
        self.assertNotIn("Alex", nota)

    def test_accion_de_sin_cupo_recarga_usa_maggasukha(self):
        a = P.accion_de("xai", P.SIN_CUPO, "top-up required")
        self.assertIn("Maggasukha", a["texto"])
        self.assertNotIn("Alex", a["texto"])


class TestModelosExtraGemini(unittest.TestCase):
    """(AGY1201C-d2) Los mejores modelos gratuitos de Gemini entran en modelos_extra."""

    CATALOGO_GEMINI = {
        "models": [
            {"name": "models/gemini-1.5-flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-1.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-1.5-pro", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-2.0-flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-2.0-flash-lite", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-2.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-2.5-pro", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-3.0-flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-3.5-flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-3.5-flash-lite", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-3.5-pro", "supportedGenerationMethods": ["generateContent"]},
        ]
    }

    def test_gemini_gratuitos_selecciona_flash_primero(self):
        """Los modelos flash (sin lite) van antes que flash-lite."""
        ids = P.gemini_gratuitos(self.CATALOGO_GEMINI)
        flash_indices = [i for i, m in enumerate(ids) if "flash" in m and "flash-lite" not in m]
        flash_lite_indices = [i for i, m in enumerate(ids) if "flash-lite" in m]
        if flash_indices and flash_lite_indices:
            self.assertLess(min(flash_indices), min(flash_lite_indices))

    def test_gemini_gratuitos_orden_por_version(self):
        """Dentro de cada categoría, versión más nueva primero."""
        ids = P.gemini_gratuitos(self.CATALOGO_GEMINI)
        flash_35 = next((i for i, m in enumerate(ids) if "3.5-flash" in m and "lite" not in m), None)
        flash_25 = next((i for i, m in enumerate(ids) if "2.5-flash" in m and "lite" not in m), None)
        flash_15 = next((i for i, m in enumerate(ids) if "1.5-flash" in m and "lite" not in m), None)
        if flash_35 is not None and flash_25 is not None:
            self.assertLess(flash_35, flash_25)
        if flash_25 is not None and flash_15 is not None:
            self.assertLess(flash_25, flash_15)

    def test_gemini_gratuitos_no_incluye_pro_de_pago(self):
        """Los modelos 'pro' no aparecen porque son de pago."""
        ids = P.gemini_gratuitos(self.CATALOGO_GEMINI)
        for m in ids:
            self.assertNotIn("-pro", m)

    def test_modelos_extra_gemini_entran_en_rotacion(self):
        """Los modelos en modelos_extra de Google entran en la rotación cuando escribe."""
        informe = {
            "pasarelas": [
                {"clave": "google", "estado": ESCRIBE,
                 "modelos_extra": ["gemini-3.5-flash", "gemini-3.0-flash", "gemini-2.5-flash"]},
                {"clave": "groq", "estado": ESCRIBE}
            ]
        }
        utiles, _ = P.modelos_utiles(
            ["groq/openai/gpt-oss-20b", "google/gemini-3.5-flash-lite"], informe)
        self.assertIn("google/gemini-3.5-flash", utiles)
        self.assertIn("google/gemini-3.0-flash", utiles)
        self.assertIn("google/gemini-2.5-flash", utiles)

    def test_modelos_extra_gemini_no_entran_si_google_no_escribe(self):
        """Los modelos_extra no entran si Google está sin cupo o caída."""
        informe = {
            "pasarelas": [
                {"clave": "google", "estado": SIN_CUPO,
                 "modelos_extra": ["gemini-3.5-flash", "gemini-3.0-flash"]},
                {"clave": "groq", "estado": ESCRIBE}
            ]
        }
        utiles, apartados = P.modelos_utiles(
            ["groq/openai/gpt-oss-20b", "google/gemini-3.5-flash-lite"], informe)
        self.assertEqual(utiles, ["groq/openai/gpt-oss-20b"])
        self.assertEqual(apartados, [("google/gemini-3.5-flash-lite", SIN_CUPO)])
