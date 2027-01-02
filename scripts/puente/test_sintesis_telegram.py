# -*- coding: utf-8 -*-
"""Pruebas puras de sintesis_telegram.py: troceado, sin token, envío simulado (sin red)."""

import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import sintesis_telegram as S

TOKEN, CHAT = "SECRETO123", "8670436815"
CLAVES = ("TELEGRAM_SINTESIS_BOT_TOKEN", "TELEGRAM_SINTESIS_CHAT_ID")


class TestPartir(unittest.TestCase):
    """La función pura partir(texto, tope)."""

    def test_corto_en_un_trozo_y_vacio_da_lista_vacia(self):
        self.assertEqual(S.partir("Hola mundo", 3500), ["Hola mundo"])
        self.assertEqual(S.partir("", 3500), [])

    def test_parrafos_se_agrupan_hasta_el_tope(self):
        trozos = S.partir("a" * 2000 + "\n\n" + "b" * 2000, 3500)
        self.assertEqual(len(trozos), 2)
        self.assertTrue(all(len(t) <= 3500 for t in trozos))

    def test_parrafo_mas_largo_que_el_tope_se_corta(self):
        trozos = S.partir("a" * 4000, 3500)
        self.assertEqual([len(t) for t in trozos], [3500, 500])
        self.assertEqual("".join(trozos), "a" * 4000)


class TestEnviar(unittest.TestCase):
    """enviar() con petición inyectada: sin red y sin token impreso."""

    def setUp(self):
        self._viejos = {k: os.environ.pop(k, None) for k in CLAVES}
        self.peticiones = []

    def tearDown(self):
        for k, v in self._viejos.items():
            os.environ[k] = v if v is not None else ""

    def pedir(self, resultado=(200, {"ok": True})):
        registro = self.peticiones

        def pedir_falsa(url, cuerpo=None):
            registro.append((url, cuerpo))
            return resultado

        return pedir_falsa

    def con_credenciales(self):
        os.environ[CLAVES[0]] = TOKEN
        os.environ[CLAVES[1]] = CHAT

    def test_sin_token_devuelve_motivo_sin_llamar(self):
        self.assertEqual(S.enviar("hola", pedir=self.pedir(), leer_env=lambda: {}), {"ok": False, "motivo": "sin token"})
        self.assertEqual(self.peticiones, [])

    def test_token_sin_chat_tambien_es_sin_token(self):
        os.environ[CLAVES[0]] = TOKEN
        self.assertEqual(S.enviar("hola", pedir=self.pedir(), leer_env=lambda: {CLAVES[0]: TOKEN})["motivo"], "sin token")

    def test_envio_basico_chat_id_y_texto_plano(self):
        self.con_credenciales()
        r = S.enviar("Línea de prueba", pedir=self.pedir())
        self.assertEqual(r, {"ok": True, "trozos": 1, "chat_id": CHAT})
        url, cuerpo = self.peticiones[0]
        self.assertTrue(url.endswith("/bot" + TOKEN + "/sendMessage"))
        datos = json.loads(cuerpo.decode("utf-8"))
        self.assertEqual(
            datos,
            {"chat_id": CHAT, "text": "Línea de prueba", "disable_web_page_preview": True},
        )

    def test_boton_url_lleva_teclado_inline(self):
        self.con_credenciales()
        S.enviar("ver", boton_url="https://starseed-os.vercel.app", pedir=self.pedir())
        datos = json.loads(self.peticiones[0][1].decode("utf-8"))
        self.assertEqual(
            datos["reply_markup"]["inline_keyboard"][0][0]["url"],
            "https://starseed-os.vercel.app",
        )

    def test_texto_largo_envia_varios_mensajes(self):
        self.con_credenciales()
        self.assertEqual(S.enviar("a" * 8000, pedir=self.pedir())["trozos"], 3)
        self.assertEqual(len(self.peticiones), 3)

    def test_error_de_la_api_corta_y_da_motivo(self):
        self.con_credenciales()
        r = S.enviar(
            "a" * 8000, pedir=self.pedir((400, {"ok": False, "description": "chat not found"}))
        )
        self.assertFalse(r["ok"])
        self.assertIn("telegram 400", r["motivo"])
        self.assertEqual(len(self.peticiones), 1)

    def test_excepcion_red_da_motivo_sin_token(self):
        self.con_credenciales()

        def pedir_falsa(url, cuerpo=None):
            raise OSError(
                "urlopen error con https://api.telegram.org/bot" + TOKEN + "/sendMessage"
            )

        r = S.enviar("hola", pedir=pedir_falsa)
        self.assertFalse(r["ok"])
        self.assertNotIn(TOKEN, r["motivo"])

    def test_credenciales_leidas_del_archivo_env(self):
        f = tempfile.NamedTemporaryFile("w", suffix=".env", delete=False, encoding="utf-8")
        f.write("OTRA_CLAVE=no\nexport TELEGRAM_SINTESIS_BOT_TOKEN=" + TOKEN + "\n")
        f.write('TELEGRAM_SINTESIS_CHAT_ID="' + CHAT + '"\n')
        f.close()
        r = S.enviar_desde(f.name, "hola", pedir=self.pedir())
        os.unlink(f.name)
        self.assertTrue(r["ok"])
        self.assertEqual(len(self.peticiones), 1)


class TestTachar(unittest.TestCase):
    def test_url_con_token_tachada(self):
        tachada = S.tachar("https://api.telegram.org/bot" + TOKEN + "/sendMessage")
        self.assertNotIn(TOKEN, tachada)
        self.assertIn("/bot", tachada)

    def test_url_sin_bot_queda_igual(self):
        self.assertEqual(
            S.tachar("https://api.telegram.org/file?path=x"),
            "https://api.telegram.org/file?path=x",
        )


class TestPieResumenDia(unittest.TestCase):
    """_pie_resumen_dia genera el pie según plantilla CAN1130 §4 (☀️)."""

    def test_formato_basico_con_todo(self):
        pie = S._pie_resumen_dia("9 dic", "#4 guion listo", "#4, #5", ["Idea A", "Idea B"])
        self.assertIn("☀️ <b>Resumen del día · 9 dic</b>", pie)
        self.assertIn("<b>Avanzó:</b> #4 guion listo", pie)
        self.assertIn("<b>Te toca decidir:</b> #4, #5", pie)
        self.assertIn("<b>Ideas nuevas:</b> Idea A | Idea B", pie)

    def test_sin_ideas_nuevas_dice_ninguna(self):
        pie = S._pie_resumen_dia("9 dic", "nada", "nada", [])
        self.assertIn("<b>Ideas nuevas:</b> ninguna", pie)

    def test_mas_de_tres_ideas_solo_tres(self):
        pie = S._pie_resumen_dia("9 dic", "x", "y", ["1", "2", "3", "4", "5"])
        self.assertIn("1 | 2 | 3", pie)
        self.assertNotIn("4", pie)
        self.assertNotIn("5", pie)

    def test_escapa_html(self):
        pie = S._pie_resumen_dia("9 dic", "<script>", "\"comillas\"", ["<b>negrita</b>"])
        self.assertNotIn("<script>", pie)
        self.assertIn("&lt;script&gt;", pie)
        self.assertIn("&quot;comillas&quot;", pie)
        # La negrita es formato permitido (canal_estilo.a_html); lo demás sale escapado y nada queda abierto.
        self.assertIn("<b>Ideas nuevas:</b> <b>negrita</b>", pie)
        roto = S._pie_resumen_dia("9 dic", "x", "y", ["<b>sin cerrar", "<a href=\"javascript:alert(1)\">z</a>"])
        self.assertEqual(roto.count("<b>"), roto.count("</b>"))
        self.assertNotIn("<a ", roto)


class TestBotonFicha(unittest.TestCase):
    """_boton_ficha crea el botón «📄 Ficha de #n» con callback_data correcto."""

    def test_boton_tiene_texto_y_callback(self):
        botones = S._boton_ficha(4)
        self.assertEqual(len(botones), 1)
        self.assertEqual(len(botones[0]), 1)
        btn = botones[0][0]
        self.assertEqual(btn["text"], "📄 Ficha de #4")
        self.assertEqual(btn["callback_data"], "caso:4:ver")


class TestEnviarResumenDiaConTablero(unittest.TestCase):
    """enviar_resumen_dia_con_tablero: sin red, usa abrir inyectable y valida pie + botón."""

    def setUp(self):
        self._viejos = {k: os.environ.pop(k, None) for k in CLAVES}
        self.peticiones = []
        self._tmpdir = tempfile.mkdtemp()
        self.ruta_img = os.path.join(self._tmpdir, "tablero.png")
        with open(self.ruta_img, "wb") as f:
            f.write(b"PNGFAKE")

    def tearDown(self):
        for k, v in self._viejos.items():
            os.environ[k] = v if v is not None else ""
        import shutil
        shutil.rmtree(self._tmpdir, ignore_errors=True)

    def abrir_ok(self):
        class RespuestaFalsa:
            def __enter__(self):
                return self
            def __exit__(self, *args):
                pass
            def read(self):
                return json.dumps({"ok": True, "result": {"message_id": 1}}).encode()
        def abrir_falsa(req, timeout=900):
            self.peticiones.append((req.get_full_url(), req.data))
            return RespuestaFalsa()
        return abrir_falsa

    def test_sin_token_devuelve_error(self):
        r = S.enviar_resumen_dia_con_tablero(
            self.ruta_img, "9 dic", "avanzó", "decide", [], 4,
            leer_env=lambda: {}, abrir=self.abrir_ok()
        )
        self.assertEqual(r["motivo"], "sin token")
        self.assertEqual(self.peticiones, [])

    def test_envia_foto_con_pie_y_boton_ficha(self):
        os.environ[CLAVES[0]] = TOKEN
        os.environ[CLAVES[1]] = CHAT
        r = S.enviar_resumen_dia_con_tablero(
            self.ruta_img, "9 dic", "#4 guion listo", "#4, #5", ["Idea A"], 4,
            abrir=self.abrir_ok()
        )
        self.assertTrue(r["ok"])
        self.assertEqual(len(self.peticiones), 1)
        url, data = self.peticiones[0]
        self.assertTrue(url.endswith(f"/bot{TOKEN}/sendPhoto"))
        self.assertIn(b"chat_id", data)
        self.assertIn(b"caption", data)
        self.assertIn(b"Ficha de #4", data)
        self.assertIn(b"callback_data", data)
        self.assertIn(b"caso:4:ver", data)
        self.assertIn(b"parse_mode", data)
        self.assertIn(b"HTML", data)

    def test_pie_maximo_1024_chars(self):
        os.environ[CLAVES[0]] = TOKEN
        os.environ[CLAVES[1]] = CHAT
        largo = "x" * 2000
        r = S.enviar_resumen_dia_con_tablero(
            self.ruta_img, "9 dic", largo, largo, [], 4,
            abrir=self.abrir_ok()
        )
        self.assertTrue(r["ok"])
        _, data = self.peticiones[0]
        # caption no debe superar LIMITE_PIE (1024)
        idx = data.find(b'name="caption"')
        self.assertNotEqual(idx, -1)
        trozo = data[idx:idx+2000]
        self.assertLess(len(trozo), 1500)  # margen amplio

    def test_ruta_imagen_inexistente_devuelve_error(self):
        os.environ[CLAVES[0]] = TOKEN
        os.environ[CLAVES[1]] = CHAT
        r = S.enviar_resumen_dia_con_tablero(
            "/no/existe.png", "9 dic", "x", "y", [], 4,
            abrir=self.abrir_ok()
        )
        self.assertEqual(r["motivo"], "sin imagen")


if __name__ == "__main__":
    unittest.main()