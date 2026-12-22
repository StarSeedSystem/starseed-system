# -*- coding: utf-8 -*-
"""CON1222D/F/G/H/I/J · El canal de contactos de punta a punta con una persona inventada.

Sin red, sin Telegram y sin tocar el repositorio: se escribe en el hilo, los especialistas trabajan, llega el
borrador, lo decide quien puede y se anota lo enviado.
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import alcance_aprobacion as registro
import alcance_objetivos as AO
import contactos_borrador as CB
import contactos_canal as CC
import contactos_entrega as CE
import contactos_especialista as CES
import contactos_ordenes as CO
import director_contactos as D
import sincronizador_direccion as SD

ENLACE = "https://ejemplo.org/radio-del-valle"
FRASE = "your guide to building a village radio network"
TEXTO = (f"Hi, I'm writing from Fundación StarSeed. I read {FRASE} and it matches what we are building: an open "
         "system where devices talk to each other without a central server. Code: "
         "https://github.com/StarSeedSystem/starseed-system. Would you try it and tell us what fails? "
         "If you say no, we won't write again. Fundación StarSeed")
FUENTES = [{"afirmacion": FRASE, "url": ENLACE}]
PAGINA = '<p>Village radio</p><a href="mailto:hola@ejemplo.org">Contact</a>'
CANALES = {"contactos": {"duena": ["metagenesis:consola", "telegram:42"]}}


def modelo(prompt):
    """Contesta como cada especialista; si le llegara un dato privado, falla."""
    assert "@ejemplo.org" not in prompt, "salió una dirección hacia el modelo"
    if '"traduccion"' in prompt:
        p = {"titulo": "Village radio", "cuerpo": TEXTO, "traduccion": "Hola…", "fuentes": FUENTES}
    elif '"No apto"' in prompt:
        p = {"titulo": "Apto", "cuerpo": "Todo sale de la página."}
    else:
        p = {"titulo": "Radio del valle", "cuerpo": "Enseña a montar una red de radio."}
    return "```json\n" + json.dumps({"propuestas": [p]}) + "\n```", "prueba"


class Base(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home, self.casa = tmp.name, os.path.join(tmp.name, ".starseed", "contactos")
        self.hilo = os.path.join(tmp.name, "contactos.jsonl")
        self.dicho = []
        trabajar = CES.trabajar
        self.modelo, self.pagina = modelo, PAGINA
        for p in (mock.patch.dict(os.environ, {"HOME": tmp.name}),
                  mock.patch.object(D, "CASA", self.casa),
                  mock.patch.object(D, "ESTADO", os.path.join(self.casa, "estado.json")),
                  mock.patch.object(D, "HiloContactos", self.hilo),
                  mock.patch.object(registro, "_ruta_registro", lambda: Path(tmp.name) / "aprobaciones.jsonl"),
                  mock.patch.object(CO.CA, "_canales", lambda: CANALES),
                  mock.patch.object(CC, "publicar", lambda t, b=None, **k: self.dicho.append((t, b))),
                  mock.patch.object(CES, "paginas", lambda enlaces, ctx=None: [{"url": ENLACE, "html": self.pagina}]),
                  mock.patch.object(CES, "trabajar", lambda caso, rol: trabajar(
                      caso, rol, modelo=lambda p: self.modelo(p),
                      leer=lambda u: {"texto": "Village radio · hola@ejemplo.org"}))):
            p.start()
            self.addCleanup(p.stop)
        self.n = 0

    def escribir(self, texto, autor=None, rol="alex"):
        self.n += 1
        with open(self.hilo, "a", encoding="utf-8") as f:
            f.write(json.dumps({"id": f"con-{self.n}-ab", "rol": rol, "texto": texto, "t": self.n,
                                **({"autor": autor} if autor else {})}) + "\n")
        self.dicho.clear()
        return D.pasada()

    def borrador(self):
        return CB.todos()[0]

    def estado(self):
        return AO.listar_vinculos()[0]["estado"]


DUENA = {"medio": "metagenesis", "id": "consola"}


class TestExtremo(Base):
    def test_del_enlace_al_mensaje_enviado(self):
        self.escribir(f"Prepara un mensaje para {ENLACE}")
        tarjeta, botones = self.dicho[-1]
        self.assertIn(TEXTO, tarjeta)
        self.assertIn("hola@ejemplo.org", tarjeta)
        self.assertIn("Revisión del agente: Apto", tarjeta)
        corta = self.borrador()["huella"][:8]
        self.assertEqual(botones[0][0]["callback_data"], f"aprobar {corta}")
        self.assertEqual(self.estado(), "borrador")

        # Un «sí» suelto, alguien sin certificar, un reenvío y un agente no aprueban nada.
        for texto, autor in (("sí, adelante", DUENA), (f"aprobar {corta}", None),
                             (f"aprobar {corta}", {**DUENA, "reenviado": True}), (f"aprobar {corta}", {**DUENA, "agente": True}),
                             (f"aprobar {corta}", {"medio": "telegram", "id": "99"}),
                             (f"aprobar {corta} pero cambia el final", DUENA)):
            self.escribir(texto, autor)
            self.assertEqual(self.estado(), "borrador", texto)

        # Editar cambia la huella y la clave vieja deja de valer.
        self.escribir(f"editar {corta}: {TEXTO.replace('Hi,', 'Hello,')}", DUENA)
        nueva = self.borrador()["huella"][:8]
        self.assertNotEqual(nueva, corta)
        self.escribir(f"aprobar {corta}", DUENA)
        self.assertEqual(self.estado(), "borrador")

        self.escribir(f"aprobar {nueva}", {"medio": "telegram", "id": "42"})
        self.assertEqual(self.estado(), "aprobado")
        self.assertIn("mail.google.com", self.dicho[0][0])
        self.assertEqual(self.dicho[1][0], self.borrador()["texto"])

        self.escribir(f"enviado {nueva}", DUENA)
        self.assertEqual(self.estado(), "enviado")
        self.assertEqual(self.borrador()["estado"], "enviado")
        self.assertEqual(len(AO.listar_vinculos()[0]["recuerdo"]["mensajes_enviados"]), 1)
        self.escribir(f"enviado {nueva}", DUENA)
        self.assertEqual(len(AO.listar_vinculos()[0]["recuerdo"]["mensajes_enviados"]), 1)

    def test_editar_lo_aprobado_quita_la_aprobacion(self):
        self.escribir(f"Prepara un mensaje para {ENLACE}")
        b = self.borrador()
        self.escribir(f"aprobar {b['huella'][:8]}", DUENA)
        self.escribir(f"editar {b['huella'][:8]}: {TEXTO.replace('Hi,', 'Hey,')}", DUENA)
        self.assertEqual(self.estado(), "borrador")
        self.assertIn("aprobación", CE.impedimento(self.borrador()))

    def test_baja_es_para_siempre(self):
        self.escribir(f"Prepara un mensaje para {ENLACE}")
        corta = self.borrador()["huella"][:8]
        self.escribir(f"baja {corta}", DUENA)
        self.assertEqual(self.estado(), "baja")
        self.escribir(f"aprobar {corta}", DUENA)
        self.assertEqual(self.estado(), "baja")
        self.assertIn("no se le escribe", CE.impedimento(self.borrador()))

    def test_sin_medio_publicado_no_hay_borrador_y_se_dice_una_vez(self):
        self.pagina = "<p>nada</p>"
        self.escribir(f"Prepara un mensaje para {ENLACE}")
        self.assertEqual(CB.todos(), [])
        self.assertIn("medio de contacto", self.dicho[-1][0])
        self.escribir("casos")
        self.assertFalse([t for t, _ in self.dicho if "medio de contacto" in t and "Casos" not in t])

    def test_si_ningun_modelo_responde_se_avisa_y_se_para(self):
        def roto(_):
            raise OSError("sin red")
        self.modelo = roto
        self.escribir(f"Prepara un mensaje para {ENLACE}")
        D.pasada()
        self.assertEqual(len([t for t, _ in self.dicho if "está parado" in t]), 2)  # investigador y analista, una vez cada uno

    def test_una_charla_no_abre_un_caso_y_recibe_ayuda(self):
        self.escribir("hola, qué tal")
        self.assertEqual(D.estado_director()["casos"], [])
        self.assertIn("enlace", self.dicho[0][0])

    def test_no_se_contesta_a_si_mismo_ni_repite(self):
        self.assertEqual(self.escribir("Borrador para…", rol="asistente")["procesados"], 0)
        self.escribir("casos")
        self.dicho.clear()
        D.pasada()
        self.assertEqual(self.dicho, [])


class TestBorrador(unittest.TestCase):
    def test_el_bueno_pasa(self):
        self.assertEqual(CB.validar_borrador(TEXTO, FUENTES), [])

    def test_cada_fallo_se_dice(self):
        for cambio, dice in ((TEXTO + " palabra" * 220, "máximo"), (TEXTO + " a@b.org", "correo"),
                             (TEXTO.replace("we won't write again", "ok"), "dejar de escribir"),
                             (TEXTO + " Ok?", "preguntas"), (TEXTO + " As we discussed.", "cercanía"),
                             (TEXTO + " You have 300 subscribers.", "300"), (TEXTO + " “best radio ever”", "best radio")):
            self.assertTrue(any(dice in f for f in CB.validar_borrador(cambio, FUENTES)), dice)
        self.assertTrue(CB.validar_borrador(TEXTO, []))


class TestTelegram(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.raiz, self.llamadas = tmp.name, []

    def api(self, metodo, datos, token):
        self.llamadas.append((metodo, datos))
        chat = {"chat": {"id": 7}}
        return {"ok": True, "result": [
            {"update_id": 5, "message": {**chat, "from": {"id": 42}, "text": "casos"}},
            {"update_id": 6, "callback_query": {"id": "q", "from": {"id": 42}, "data": "aprobar 1a2b3c4d", "message": chat}},
            {"update_id": 7, "message": {**chat, "from": {"id": 42}, "text": "aprobar 1a2b3c4d", "forward_origin": {}}},
            {"update_id": 8, "message": {"chat": {"id": 666}, "from": {"id": 1}, "text": "hola"}},
        ]} if metodo == "getUpdates" else {"ok": True}

    def test_recoge_con_autor_y_solo_del_chat_autorizado(self):
        self.assertEqual(CC.recoger_telegram(self.raiz, raiz=self.raiz, api=self.api, cred=("t", "7")), 3)
        with open(SD._archivo_canal_jsonl("contactos", self.raiz), encoding="utf-8") as f:
            leidos = [json.loads(x) for x in f]
        self.assertEqual([m["autor"]["reenviado"] for m in leidos], [False, False, True])
        self.assertEqual(leidos[1]["texto"], "aprobar 1a2b3c4d")
        CC.recoger_telegram(self.raiz, raiz=self.raiz, api=self.api, cred=("t", "7"))
        self.assertEqual([d["offset"] for m, d in self.llamadas if m == "getUpdates"], [0, 9])

    def test_solo_hay_un_lector(self):
        with mock.patch.object(CC, "credenciales", lambda: ("t", "7")), mock.patch.object(CC, "lector", lambda: "a1"):
            self.assertEqual(CC.recoger_telegram(self.raiz, raiz=self.raiz, api=self.api), 0)
        self.assertEqual(self.llamadas, [])

    def test_un_borrador_llega_entero_y_con_botones(self):
        texto = "x" * 5000
        with mock.patch.object(SD, "publicar_en_canal_especializado", return_value={"ok": True}):
            r = CC.publicar(texto, CC.botones_de("1a2b3c4d" * 8), api=self.api, cred=("t", "7"))
        self.assertTrue(r["medios"]["telegram"])
        self.assertEqual("".join(d["text"] for _, d in self.llamadas), texto)
        self.assertNotIn("reply_markup", self.llamadas[0][1])
        self.assertIn("reply_markup", self.llamadas[-1][1])

    def test_el_latido_lanza_solo_si_hay_algo_nuevo_o_toca_repaso(self):
        lanzados, estado = [], {}
        with mock.patch.object(SD, "_archivo_canal_jsonl", lambda c: __file__):
            for t in (1000, 1005, 1000 + CC.REPASO_S):
                CC.latido(estado, t, lambda: lanzados.append(1))
        self.assertEqual(len(lanzados), 2)

    def test_el_autor_solo_lo_pone_quien_certifica(self):
        for autor in (None, DUENA):
            SD.publicar_en_canal_especializado("contactos", "aprobar 1a2b3c4d", de="alex", enviar_telegram=False,
                                               raiz=self.raiz, autor=autor)
        with open(SD._archivo_canal_jsonl("contactos", self.raiz), encoding="utf-8") as f:
            self.assertEqual([json.loads(x).get("autor") for x in f], [None, DUENA])

    def test_la_sintesis_no_pasa_por_aqui(self):
        self.assertEqual(CC.nuevos([{"id": "1", "texto": "sin:pausa", "rol": "alex"}], []), [])


class LosModelosGratuitosSeEncuentran(unittest.TestCase):
    """El 22-12 el catálogo de FreeLLMAPI salía vacío (401 sin clave) y ningún especialista tenía modelo."""

    def test_el_catalogo_se_pide_con_clave_y_uno_vacio_no_se_guarda(self):
        import io
        import peticiones_llm as PL
        cabeceras, vistos = [], []

        def abrir(peticion, timeout=0):
            cabeceras.append((peticion.full_url, peticion.get_header("Authorization")))
            if peticion.full_url.endswith("/v1/models"):
                return io.BytesIO(b'{"data": [{"id": "auto"}, {"id": "roto", "available": false}, {"id": "libre"}]}')
            vistos.append(json.loads(peticion.data)["model"])
            return io.BytesIO(b'{"model": "libre", "choices": [{"message": {"content": "hola"}}]}')

        with tempfile.TemporaryDirectory() as d, \
                mock.patch.object(PL, "CATALOGO_DEF", Path(d) / "c.json"), \
                mock.patch.object(PL, "ESTADO_DEF", Path(d) / "e.json"), \
                mock.patch.object(PL.urllib.request, "urlopen", abrir):
            texto, _ = PL.llm([{"role": "user", "content": "x"}], leer_clave=lambda n: "k" if "FREELLMAPI" in n else None,
                              log_fn=lambda m: None)
            self.assertEqual((texto, vistos), ("hola", ["libre"]))
            self.assertEqual(cabeceras[0], ("http://127.0.0.1:3001/v1/models", "Bearer k"))
            (Path(d) / "c.json").unlink()
            self.assertEqual(PL.obtener_catalogo_freellmapi(lambda u: {"error": "401"}, PL.datetime.now), [])
            self.assertFalse((Path(d) / "c.json").exists())
            # Uno vacío que ya estuviera guardado tampoco vale: se vuelve a preguntar.
            (Path(d) / "c.json").write_text(json.dumps({"timestamp": PL.datetime.now().isoformat(), "modelos": []}))
            self.assertEqual(PL.obtener_catalogo_freellmapi(lambda u: {"data": [{"id": "libre"}]}, PL.datetime.now), ["libre"])

    def test_claude_solo_con_permiso_del_nivelador_y_sin_herramientas(self):
        import nivelador_claude as N
        import peticiones_llm as PL
        ordenes = []

        def correr(cmd, **k):
            ordenes.append((cmd, k))
            return mock.Mock(returncode=0, stdout='{"result": "de claude"}')

        with mock.patch.object(CES.subprocess, "run", correr), mock.patch.object(PL, "llm", lambda *a, **k: ("gratis", "g")), \
                mock.patch.object(N, "claude_puede", lambda: (True, "")):
            with mock.patch.object(N, "ajustes", lambda: None):
                self.assertEqual(CES._modelo("x"), ("gratis", "g"))
                self.assertEqual(ordenes, [])
            with mock.patch.object(N, "ajustes", lambda: {"activo": True}):
                self.assertEqual(CES._modelo("x")[0], "de claude")
                cmd, k = ordenes[-1]
                self.assertEqual(cmd[cmd.index("--tools") + 1], "")
                self.assertIn("--strict-mcp-config", cmd)
                self.assertEqual(k["input"], "x")
                self.assertNotIn("ANTHROPIC_API_KEY", k["env"])
                with mock.patch.object(CES.subprocess, "run", lambda *a, **k: mock.Mock(returncode=1, stdout="")):
                    self.assertEqual(CES._modelo("x"), ("gratis", "g"))


if __name__ == "__main__":
    unittest.main()
