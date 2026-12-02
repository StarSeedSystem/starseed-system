"""TPR1201: taller de producción (sin red, sin Blender, sin Chrome)."""
import os
import unittest
from unittest import mock

import taller_produccion as T


class Taller(unittest.TestCase):
    def test_json_de_texto_tolerante(self):
        self.assertEqual(T.json_de_texto('```json\n{"escenas": [{"escena": "esc01", "titulo": "a\nb"}]}\n```')["escenas"][0]["escena"], "esc01")
        self.assertIsNone(T.json_de_texto("nada"))

    def test_validar_por_tipo(self):
        self.assertTrue(T.validar("bocetos", {"escenas": [{"escena": "esc01"}]}))
        self.assertFalse(T.validar("bocetos", {"escenas": []}))
        self.assertTrue(T.validar("referencias", {"referencias": [{"id": "R01"}]}))
        self.assertFalse(T.validar("assets", {"tipografias": [{}]}))
        self.assertTrue(T.validar("higgsfield", {"tomas": [{"toma": "T01"}]}))

    def test_tarjeta_escapa_la_cita_y_lleva_la_fuente(self):
        h = T.html_tarjeta({"cita": "Plan <b>46</b> actuaciones", "autor_medio": "Ajuntament", "fecha": "2026",
                            "url": "https://ajuntament.barcelona.cat/x"}, 1920, 1080)
        self.assertIn("Plan &lt;b&gt;46&lt;/b&gt; actuaciones", h)
        self.assertIn("ajuntament.barcelona.cat", h)
        self.assertIn("starseed-simbolo.png", h)
        rot = T.html_tarjeta({"titulo": "Ostrom"}, 1920, 1080, rotulo=True)
        self.assertIn("background:transparent", rot)

    def test_ruta_de_la_maggabox_con_home_para_el_shell(self):
        exp = {"casos": [{"id": 3, "nombre": "«Una solución para la paz :)»", "categoria": "1 · Películas y ensayos"}]}
        with mock.patch.object(T.D, "leer", return_value=exp):
            r = T.ruta_maggabox(3, "04 Bocetos Blender")
            self.assertTrue(r.startswith("$HOME/StarSeed-almacen/"))
            self.assertTrue(r.endswith("#03 · «Una solución para la paz :)»/04 Bocetos Blender/Material de producción"))
            self.assertTrue(T.ruta_maggabox(3, "x", shell=False).startswith("~/"))

    def test_productores_por_plan(self):
        self.assertEqual(T.PRODUCTORES["PAZ1202"], {"05": "referencias", "06": "assets", "07": "higgsfield", "04": "bocetos"})
        self.assertNotIn("bocetos", T.PRODUCTORES["IDA1201"].values())
        self.assertFalse(T.sin_nombres("Concilio · Maggasukha"))
        self.assertTrue(T.sin_nombres("El Concilio del Exocórtex"))
        self.assertIn("01", T.PRODUCTORES["IDA1201"])

    def test_seguro(self):
        self.assertEqual(T.seguro("esc 01/«a»"), "esc_01_a")

    def test_fuente_contactos_soporta_acentos(self):
        from PIL import Image, ImageDraw
        im = Image.new("RGB", (400, 40), (10, 15, 29))
        dib = ImageDraw.Draw(im)
        fuente = T._fuente_contactos(15)
        dib.text((8, 8), "Cápsula · Educación · Líquido · Exocórtex", fill=(210, 225, 240), font=fuente)
        self.assertNotEqual(im.getextrema(), ((10, 10), (15, 15), (29, 29)))


class Higgsfield1201(unittest.TestCase):
    def test_emparejar_modelo_con_el_catalogo(self):
        cat = [{"job_type": "kling_3_0", "display_name": "Kling 3.0"}, {"job_type": "veo_4", "display_name": "Google Veo 4"},
               {"job_type": "seedance_2_0", "display_name": "Seedance 2.0"}]
        self.assertEqual(T.emparejar_modelo("Kling 3.0 (image-to-video)", cat), "kling_3_0")
        self.assertEqual(T.emparejar_modelo("Veo", cat), "veo_4")
        self.assertIsNone(T.emparejar_modelo("MAGI-2", cat))

    def test_emparejar_modelo_con_catalogo_vacio(self):
        self.assertIsNone(T.emparejar_modelo("Kling 3.0", []))
        self.assertIsNone(T.emparejar_modelo(None, []))

    def test_emparejar_modelo_con_nombre_nulo(self):
        cat = [{"job_type": "kling_3_0", "display_name": "Kling 3.0"}]
        self.assertIsNone(T.emparejar_modelo(None, cat))
        self.assertIsNone(T.emparejar_modelo("", cat))

    def test_cotizar_sin_higgsfield_cli(self):
        self.assertEqual(T.cotizar([]), {})
        self.assertEqual(T.cotizar(None), {})

    def test_cotizar_tomas_sin_modelo(self):
        tomas = [{"toma": "T01", "modelo": "MAGI-2", "prompt_en": "test"}]
        with mock.patch.object(T, "HIGGSFIELD", "/no/existe"):
            self.assertEqual(T.cotizar(tomas), {})

    def test_producir_higgsfield_crea_paquetes(self):
        man = {"tomas": [{"toma": "T01", "escena": "esc01", "por_que_ia": "test", "modelo": "Kling 3.0", "modo": "text-to-video",
                          "prompt_en": "a" * 100, "negativo_en": "", "entradas": [], "aspecto": "16:9", "duracion_s": 5,
                          "creditos_estimados": 10, "ruta": "minima"}]}
        with mock.patch.object(T, "cotizar", return_value={}):
            resumen, indice = T.producir_higgsfield(man, "/tmp/test_hf", "PAZ1202", 3)
            self.assertIn("tomas preparadas", resumen)
            self.assertIn("T01", indice)

    def test_producir_bocetos_con_escena_vacia(self):
        man = {"escenas": []}
        resumen, indice = T.producir_bocetos(man, "/tmp/test_bocetos_vacio")
        self.assertIn("0 de 0 escenas", resumen)

    def test_validar_rechaza_formatos_incorrectos(self):
        self.assertFalse(T.validar("bocetos", None))
        self.assertFalse(T.validar("referencias", None))
        self.assertFalse(T.validar("assets", None))
        self.assertFalse(T.validar("higgsfield", None))

    def test_validar_referencias_requiere_cita(self):
        self.assertTrue(T.validar("referencias", {"referencias": [{"id": "R01", "cita": "texto"}]}))
        self.assertTrue(T.validar("referencias", {"referencias": [{"id": "R01"}]}))
        self.assertFalse(T.validar("referencias", {}))

    def test_json_de_texto_tolerante_con_espaciado(self):
        texto = "Algun texto antes ```  {\"referencias\": [{\"id\": \"R01\"}]}  ``` algun texto después"
        self.assertEqual(T.json_de_texto(texto)["referencias"][0]["id"], "R01")

    def test_higgsfield_sin_entrada(self):
        man = {"tomas": [{"toma": "T01", "escena": "esc01", "por_que_ia": "test", "modelo": "Kling 3.0", "modo": "text-to-video",
                          "prompt_en": "test", "negativo_en": "", "entradas": None, "aspecto": "16:9", "duracion_s": 5,
                          "creditos_estimados": 10, "ruta": "minima"}]}
        with mock.patch.object(T, "cotizar", return_value={}):
            resumen, indice = T.producir_higgsfield(man, "/tmp/test_hf2", "PAZ1202", 3)
            self.assertIn("tomas preparadas", resumen)

    def test_producir_bocetos_filtra_elementos_con_nombres_prohibidos(self):
        self.assertTrue(T.sin_nombres("Cápsula · Educación · Líquido · Exocórtex"))
        self.assertFalse(T.sin_nombres("Concilio · Maggasukha"))
        self.assertFalse(T.sin_nombres("Alex · diseñador"))


class TPR1201DRdistribuido(unittest.TestCase):
    def test_elegir_medio_retorna_mac_cuando_disponible(self):
        with mock.patch.object(T, "mac_ocupada", return_value=False):
            with mock.patch("os.path.exists", return_value=True):
                medio, ruta, detalle = T.elegir_medio_render()
                self.assertEqual(medio, "mac")
                self.assertEqual(ruta, T.BLENDER)
                self.assertEqual(detalle, "Mac disponible")

    def test_elegir_medio_retorna_a1_cuando_mac_ocupada(self):
        with mock.patch.object(T, "mac_ocupada", return_value=True):
            with mock.patch.object(T, "sondear_a1", return_value={"disco_gb": 10, "ram_mb": 4000, "cpu": 4, "blender": True}):
                with mock.patch.object(T, "sondear_maggabox", return_value={"disco_gb": 50, "ram_mb": 2000, "cpu": 2, "blender": True}):
                    with mock.patch("os.path.exists", return_value=False):
                        medio, ruta, detalle = T.elegir_medio_render()
                        self.assertEqual(medio, "a1")
                        self.assertIn("A1 disponible", detalle)

    def test_elegir_medio_retorna_maggabox_cuando_a1_no_disponible(self):
        with mock.patch.object(T, "mac_ocupada", return_value=True):
            with mock.patch.object(T, "sondear_a1", return_value={"disco_gb": 3, "ram_mb": 1000, "cpu": 2, "blender": True}):
                with mock.patch.object(T, "sondear_maggabox", return_value={"disco_gb": 50, "ram_mb": 2000, "cpu": 2, "blender": True}):
                    with mock.patch("os.path.exists", return_value=False):
                        medio, ruta, detalle = T.elegir_medio_render()
                        self.assertEqual(medio, "maggabox")
                        self.assertIn("Maggabox disponible", detalle)

    def test_elegir_medio_retorna_none_cuando_nadie_disponible(self):
        with mock.patch.object(T, "mac_ocupada", return_value=True):
            with mock.patch.object(T, "sondear_a1", return_value={"disco_gb": 3, "ram_mb": 1000, "cpu": 2, "blender": False}):
                with mock.patch.object(T, "sondear_maggabox", return_value={"disco_gb": 5, "ram_mb": 1000, "cpu": 1, "blender": False}):
                    with mock.patch("os.path.exists", return_value=False):
                        medio, ruta, detalle = T.elegir_medio_render()
                        self.assertIsNone(medio)
                        self.assertIsNone(ruta)
                        self.assertIn("ningún medio disponible", detalle)

    def test_sondear_maggabox_devuelve_estado_actualizado(self):
        with mock.patch("subprocess.run") as mock_run:
            mock_run.return_value = mock.Mock(returncode=0, stdout="Filesystem     1G   300M   700M  30%\n")
            resultado = T.sondear_maggabox()
            self.assertIn("disco_gb", resultado)
            self.assertIn("ram_mb", resultado)
            self.assertIn("cpu", resultado)
            self.assertIn("blender", resultado)

    def test_producir_bocetos_redistribuido_con_escena_vacia(self):
        man = {"escenas": []}
        resumen, indice = T.producir_bocetos_redistribuido(man, "/tmp/test_bocetos_redistribuido")
        self.assertIn("0 de 0 escenas", resumen)
