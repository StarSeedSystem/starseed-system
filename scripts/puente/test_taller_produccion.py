"""TPR1201: taller de producción (sin red, sin Blender, sin Chrome)."""
import os
import sys
import unittest
from unittest import mock

mock_pil = mock.MagicMock()
mock_image = mock.MagicMock()
mock_image.convert.return_value = mock_image
mock_image.thumbnail.return_value = None
mock_image.__enter__ = mock.Mock(return_value=mock_image)
mock_image.__exit__ = mock.Mock(return_value=False)
mock_draw = mock.MagicMock()
mock_pil.Image.open = mock.Mock(return_value=mock_image)
mock_pil.Image.new = mock.Mock(return_value=mock_image)
mock_pil.ImageDraw.Draw = mock.Mock(return_value=mock_draw)
sys.modules['PIL'] = mock_pil
sys.modules['PIL.Image'] = mock_pil.Image
sys.modules['PIL.ImageDraw'] = mock_pil.ImageDraw
sys.modules['PIL.ImageFont'] = mock.MagicMock()

import taller_produccion as T


def _pil_disponible() -> bool:
    try:
        from PIL import Image, ImageDraw  # noqa: F401
        return True
    except ImportError:
        return False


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
        self.assertTrue(T.validar("montaje", {"bloques": [{"id": "bloque_01"}]}))
        self.assertFalse(T.validar("montaje", {"bloques": []}))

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
        self.assertEqual(T.PRODUCTORES["PAZ1202"],
                         {"05": "referencias", "06": "assets", "07": "higgsfield", "08": "montaje"})
        self.assertNotIn("bocetos", T.PRODUCTORES["IDA1201"].values())
        self.assertFalse(T.sin_nombres("Concilio · Maggasukha"))
        self.assertTrue(T.sin_nombres("El Concilio del Exocórtex"))
        self.assertIn("01", T.PRODUCTORES["IDA1201"])

    def test_sin_nombres_entrega_regla_pantalla_vs_manifiesto(self):
        self.assertFalse(T.sin_nombres_entrega("tarjetas/R01_16x9.html", "<p>Maggasukha</p>"))
        self.assertFalse(T.sin_nombres_entrega("subtitulos-seguros/sub.ass", "Dialogue: ... Maggasukha"))
        self.assertFalse(T.sin_nombres_entrega("svg-editables/R01.svg", "<text>Maggasukha</text>"))
        self.assertTrue(T.sin_nombres_entrega(
            "LEEME.md",
            "En la Maggabox: `~/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/`",
        ))
        self.assertTrue(T.sin_nombres_entrega(
            "pendientes.md",
            "- aurora · parche vox_acto5_aurora_parche_maggasukha_v1.wav · pronuncia Maggasukha en Acto V",
        ))
        self.assertFalse(T.sin_nombres_entrega("pendientes.md", "- Aurora · Maggasukha como productor visual"))
        self.assertFalse(T.sin_nombres_entrega("LEEME.md", "capas_privadas/maggasukha · Alex"))

    def test_seguro(self):
        self.assertEqual(T.seguro("esc 01/«a»"), "esc_01_a")

    @unittest.skipUnless(_pil_disponible(), "PIL no instalado")
    def test_fuente_contactos_soporta_acentos(self):
        from PIL import Image, ImageDraw
        im = Image.new("RGB", (400, 40), (10, 15, 29))
        dib = ImageDraw.Draw(im)
        fuente = T._fuente_contactos(15)
        dib.text((8, 8), "Cápsula · Educación · Líquido · Exocórtex", fill=(210, 225, 240), font=fuente)
        self.assertNotEqual(im.getextrema(), ((10, 10), (15, 15), (29, 29)))

    def test_seleccionar_medio_para_bocetos_prefiere_mac_si_disponible(self):
        """Elige la Mac cuando está lista y tiene Blender."""
        medios = {
            "mac": {"id": "mac", "estado": "listo", "capacidad": "2 agentes", "detalle": "Blender 5.2.3"},
            "oracle": {"id": "oracle", "estado": "listo", "capacidad": "A1 2 OCPU", "detalle": "A1 RUNNING"},
            "maggabox": {"id": "maggabox", "estado": "listo", "capacidad": "300 GB libres", "detalle": "CPU 8"},
        }
        medio = T.seleccionar_medio_bocetos(medios)
        self.assertEqual(medio, "mac")

    def test_seleccionar_medio_para_bocetos_usa_a1_si_mac_ocupada(self):
        """Elige el A1 cuando la Mac está ocupada pero el A1 está listo."""
        medios = {
            "mac": {"id": "mac", "estado": "usable", "capacidad": "0 agentes", "detalle": "RAM libre 200 MB"},
            "oracle": {"id": "oracle", "estado": "listo", "capacidad": "A1 2 OCPU", "detalle": "A1 RUNNING · nodo vivo"},
            "maggabox": {"id": "maggabox", "estado": "listo", "capacidad": "300 GB libres", "detalle": "CPU 8"},
        }
        medio = T.seleccionar_medio_bocetos(medios)
        self.assertEqual(medio, "oracle")

    def test_seleccionar_medio_para_bocetos_usa_maggabox_si_a1_tambien_ocupado(self):
        """Elige la Maggabox cuando Mac y A1 no están listos."""
        medios = {
            "mac": {"id": "mac", "estado": "usable", "capacidad": "0 agentes", "detalle": "RAM libre 200 MB"},
            "oracle": {"id": "oracle", "estado": "usable", "capacidad": "A1 2 OCPU", "detalle": "A1 RUNNING pero sin orquestador"},
            "maggabox": {"id": "maggabox", "estado": "listo", "capacidad": "300 GB libres", "detalle": "CPU 8 · 364 GB libres"},
        }
        medio = T.seleccionar_medio_bocetos(medios)
        self.assertEqual(medio, "maggabox")

    def test_seleccionar_medio_para_bocetos_none_si_nadie_disponible(self):
        """Devuelve None si ningún medio tiene Blender y capacidad."""
        medios = {
            "mac": {"id": "mac", "estado": "usable", "capacidad": "0 agentes", "detalle": "sin Blender"},
            "oracle": {"id": "oracle", "estado": "no_disponible", "capacidad": "", "detalle": "A1 apagado"},
            "maggabox": {"id": "maggabox", "estado": "no_disponible", "capacidad": "", "detalle": "SSH falla"},
        }
        medio = T.seleccionar_medio_bocetos(medios)
        self.assertIsNone(medio)

    def test_ejecutar_bocetos_en_medio_mac_local(self):
        """En la Mac, ejecuta bocetos_motor.py localmente."""
        man = {"escenas": [{"escena": "esc01", "titulo": "Test", "formato": "16:9", "duracion_s": 4,
                           "fondo": "#0A0F1D", "camara": {"lente_mm": 35, "pos": [0, -6, 1.6], "mira": [0, 0, 0.8],
                                                          "movimiento": "static", "f": 2.8},
                           "luz": {"kelvin": 5600, "intensidad": 1.0}, "elementos": []}]}
        with mock.patch("taller_produccion.subprocess.run") as mrun:
            mrun.return_value.returncode = 0
            mrun.return_value.stdout = ""
            mrun.return_value.stderr = ""
            with mock.patch("taller_produccion.os.path.isdir", return_value=True):
                with mock.patch("taller_produccion.os.listdir", return_value=["c_0001.png", "c_0024.png"]):
                    with mock.patch("taller_produccion.shutil.copy"):
                        with mock.patch("taller_produccion.D.escribir"):
                            with mock.patch("taller_produccion.tempfile.mkdtemp", return_value="/tmp/boceto-test"):
                                with mock.patch("taller_produccion.shutil.rmtree"):
                                    with mock.patch("taller_produccion.D.leer", return_value={"motor": "EEVEE", "fotogramas": 96, "segundos": 10.0}):
                                        resumen, _ = T.producir_bocetos(man, "/tmp/out", medio="mac")
        self.assertIn("escenas", resumen)

    def test_ejecutar_bocetos_en_medio_a1_via_ssh(self):
        """En el A1, ejecuta bocetos_motor.py vía SSH."""
        man = {"escenas": [{"escena": "esc01", "titulo": "Test", "formato": "16:9", "duracion_s": 4,
                           "fondo": "#0A0F1D", "camara": {"lente_mm": 35, "pos": [0, -6, 1.6], "mira": [0, 0, 0.8],
                                                          "movimiento": "static", "f": 2.8},
                           "luz": {"kelvin": 5600, "intensidad": 1.0}, "elementos": []}]}
        with mock.patch.object(T, "mb") as mmb:
            mmb.return_value = (0, '{"escena": "esc01", "mp4": "esc01.mp4", "formato": "16:9", "fotogramas": 96, "motor": "CYCLES", "segundos": 10.5}')
            with mock.patch("taller_produccion.D.escribir"):
                with mock.patch("taller_produccion.shutil.copy"):
                    with mock.patch("taller_produccion.os.path.exists", return_value=True):
                        with mock.patch("taller_produccion.subprocess.run") as mrun:
                            mrun.return_value.returncode = 0
                            with mock.patch("taller_produccion.os.remove"):
                                resumen, _ = T.producir_bocetos(man, "/tmp/out", medio="oracle")
        self.assertIn("escenas", resumen)

    def test_ejecutar_bocetos_en_medio_maggabox_via_ssh(self):
        """En la Maggabox, ejecuta bocetos_motor.py vía SSH."""
        man = {"escenas": [{"escena": "esc01", "titulo": "Test", "formato": "16:9", "duracion_s": 4,
                           "fondo": "#0A0F1D", "camara": {"lente_mm": 35, "pos": [0, -6, 1.6], "mira": [0, 0, 0.8],
                                                          "movimiento": "static", "f": 2.8},
                           "luz": {"kelvin": 5600, "intensidad": 1.0}, "elementos": []}]}
        with mock.patch.object(T, "mb") as mmb:
            mmb.return_value = (0, '{"escena": "esc01", "mp4": "esc01.mp4", "formato": "16:9", "fotogramas": 96, "motor": "CYCLES", "segundos": 12.0}')
            with mock.patch("taller_produccion.D.escribir"):
                with mock.patch("taller_produccion.shutil.copy"):
                    with mock.patch("taller_produccion.os.path.exists", return_value=True):
                        with mock.patch("taller_produccion.subprocess.run") as mrun:
                            mrun.return_value.returncode = 0
                            with mock.patch("taller_produccion.os.remove"):
                                resumen, _ = T.producir_bocetos(man, "/tmp/out", medio="maggabox")
        self.assertIn("escenas", resumen)


class Higgsfield1201(unittest.TestCase):
    def test_emparejar_modelo_con_el_catalogo(self):
        cat = [{"job_type": "kling_3_0", "display_name": "Kling 3.0"}, {"job_type": "veo_4", "display_name": "Google Veo 4"},
               {"job_type": "seedance_2_0", "display_name": "Seedance 2.0"}]
        self.assertEqual(T.emparejar_modelo("Kling 3.0 (image-to-video)", cat), "kling_3_0")
        self.assertEqual(T.emparejar_modelo("Veo", cat), "veo_4")
        self.assertIsNone(T.emparejar_modelo("MAGI-2", cat))


class Montaje1201C(unittest.TestCase):
    """TPR1201C: montaje de referencia por bloques y cápsulas 9:16 (sin ffmpeg real)."""

    def test_necesita_intro_solo_desde_sesenta_segundos(self):
        self.assertFalse(T.necesita_intro(59.9))
        self.assertTrue(T.necesita_intro(60))
        self.assertTrue(T.necesita_intro(90.0))

    def test_bloques_de_montaje_arma_clips_y_pone_intro(self):
        linea = [{"id": "bloque1", "titulo": "Inicio", "escenas": ["esc01", "esc02"], "duracion_s": 70},
                 {"id": "bloque2", "titulo": "Cierre", "escenas": ["esc03"], "duracion_s": 20}]
        anim = [{"escena": "esc01", "ruta": "/a/e1.mp4", "duracion_s": 30, "formato": "16:9"},
                {"escena": "esc02", "ruta": "/a/e2.mp4", "duracion_s": 35, "formato": "16:9"},
                {"escena": "esc03", "ruta": "/a/e3.mp4", "duracion_s": 20, "formato": "16:9"}]
        tarjetas = [{"escena": "bloque1", "ruta": "/t/R01.png", "tipo": "tarjeta"},
                    {"escena": "bloque1_cierre", "ruta": "/t/R02.png", "tipo": "rotulo"}]
        bloques = T.bloques_de_montaje(linea, anim, tarjetas, intro_disponible=True)
        self.assertEqual(len(bloques), 2)
        self.assertTrue(bloques[0]["con_intro"])
        self.assertEqual(bloques[0]["formato"], "16:9")
        self.assertEqual([c["tipo"] for c in bloques[0]["clips"]], ["tarjeta", "animatica", "animatica", "rotulo"])
        self.assertGreaterEqual(bloques[0]["duracion_s"], 60)
        self.assertFalse(bloques[1]["con_intro"])

    def test_bloques_de_montaje_sin_material_no_revienta(self):
        bloques = T.bloques_de_montaje([{"id": "b1", "escenas": ["x"]}], [], [], intro_disponible=True)
        self.assertEqual(bloques[0]["clips"], [])
        self.assertFalse(bloques[0]["con_intro"])

    def test_capsulas_9x16_maximo_tres_y_prefiere_vertical(self):
        anim = [{"escena": "e1", "ruta": "/a/e1.mp4", "duracion_s": 20, "formato": "16:9"},
                {"escena": "e2", "ruta": "/a/e2.mp4", "duracion_s": 65, "formato": "9:16"},
                {"escena": "e3", "ruta": "/a/e3.mp4", "duracion_s": 15, "formato": "9:16"},
                {"escena": "e4", "ruta": "/a/e4.mp4", "duracion_s": 30, "formato": "9:16"}]
        caps = T.capsulas_9x16(anim, intro_disponible=True)
        self.assertEqual(len(caps), 3)
        self.assertEqual(caps[0]["clips"][0]["escena"], "e2")
        self.assertTrue(caps[0]["con_intro"])
        self.assertEqual(caps[0]["formato"], "9:16")
        self.assertFalse(caps[1]["con_intro"])
        self.assertGreater(caps[0]["gancho_s"], 0)

    def test_comando_ffmpeg_escala_y_concatena(self):
        clips = [{"ruta": "/a/e1.mp4", "tipo": "animatica"}]
        texto = " ".join(T.comando_ffmpeg(clips, "/out/m.mp4", "16:9", intro="/intro.mp4") or [])
        self.assertIn("scale=1920:1080", texto)
        self.assertIn("concat=n=2", texto)
        self.assertIn("/intro.mp4", texto)
        texto9 = " ".join(T.comando_ffmpeg(clips, "/out/c.mp4", "9:16") or [])
        self.assertIn("scale=1080:1920", texto9)
        self.assertIn("concat=n=1", texto9)

    def test_comando_ffmpeg_extiende_las_imagenes_de_05(self):
        clips = [{"ruta": "/t/R01.png", "tipo": "tarjeta", "duracion_s": 3}]
        texto = " ".join(T.comando_ffmpeg(clips, "/out/m.mp4") or [])
        self.assertIn("-loop 1", texto)
        self.assertIn("-t 3.000", texto)

    def test_producir_montaje_escribe_bloques_y_capsulas(self):
        man = {"bloques": [{"id": "b1", "titulo": "Uno", "escenas": ["e1"], "duracion_s": 10}]}
        anim = [{"escena": "e1", "ruta": "/a/e1.mp4", "duracion_s": 10, "formato": "16:9"}]
        with mock.patch.object(T, "_animaticas_de", return_value=anim):
            with mock.patch.object(T, "_tarjetas_de", return_value=[]):
                with mock.patch.object(T, "_intro_canonica", return_value=None):
                    with mock.patch("taller_produccion.subprocess.run") as mrun:
                        mrun.return_value.returncode = 0
                        with mock.patch("taller_produccion.os.makedirs"):
                            with mock.patch.object(T.D, "escribir"):
                                resumen, indice = T.producir_montaje(man, "/t/PAZ1202/03/08/material")
        self.assertIn("bloques", resumen)
        self.assertIn("cápsulas", resumen)
        self.assertIn("Cápsulas 9:16", indice)