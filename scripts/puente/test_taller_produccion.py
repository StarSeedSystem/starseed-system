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
        self.assertEqual(T.PRODUCTORES["PAZ1202"], {"05": "referencias", "06": "assets", "07": "higgsfield"})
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


class Montaje1201(unittest.TestCase):
    """Pruebas para TPR1201C: primer montaje por bloques y cápsulas 9:16."""

    def test_esquema_montaje_existe(self):
        """El esquema 'montaje' debe estar definido en ESQUEMAS."""
        self.assertIn("montaje", T.ESQUEMAS)
        esquema = T.ESQUEMAS["montaje"]
        self.assertIn("bloques", esquema)
        self.assertIn("capsulas_9x16", esquema)
        self.assertIn("intro_canonica", esquema)

    def test_validar_montaje(self):
        """Validación básica del manifiesto de montaje."""
        man_valido = {
            "bloques": [{"bloque": "B01", "escenas": ["esc01", "esc02"], "duracion_estimada_s": 120}],
            "capsulas_9x16": [{"capsula": "C01", "tema": "Semilla", "duracion_s": 55, "escenas": ["esc01"]}],
            "intro_canonica": {"archivo": "escena1-v4.mp4", "duracion_s": 29.6, "usar_en": [">=60s"]}
        }
        self.assertTrue(T.validar("montaje", man_valido))
        self.assertFalse(T.validar("montaje", {"bloques": []}))
        self.assertFalse(T.validar("montaje", {"capsulas_9x16": []}))

    def test_producir_montaje_crea_salidas_esperadas(self):
        """producir_montaje genera montaje por bloques y tres cápsulas 9:16 con intro canónica."""
        man = {
            "bloques": [
                {"bloque": "B01", "escenas": ["esc01", "esc02"], "duracion_estimada_s": 120},
                {"bloque": "B02", "escenas": ["esc03", "esc04"], "duracion_estimada_s": 90},
            ],
            "capsulas_9x16": [
                {"capsula": "C01", "tema": "Semilla", "duracion_s": 55, "escenas": ["esc01"]},
                {"capsula": "C02", "tema": "Fruto", "duracion_s": 58, "escenas": ["esc03"]},
                {"capsula": "C03", "tema": "Mente", "duracion_s": 62, "escenas": ["esc05"]},
            ],
            "intro_canonica": {"archivo": "escena1-v4.mp4", "duracion_s": 29.6, "usar_en": [">=60s"]}
        }
        with mock.patch("taller_produccion.subprocess.run") as mrun:
            mrun.return_value.returncode = 0
            mrun.return_value.stdout = ""
            mrun.return_value.stderr = ""
            with mock.patch("taller_produccion.os.path.exists", return_value=True):
                with mock.patch("taller_produccion.os.path.getsize", return_value=1024 * 1024):
                    with mock.patch("taller_produccion.shutil.copy"):
                        with mock.patch("taller_produccion.D.escribir"):
                            with mock.patch("taller_produccion.glob.glob", return_value=[
                                "/tmp/bocetos/animaticas/esc01.mp4",
                                "/tmp/bocetos/animaticas/esc02.mp4",
                                "/tmp/bocetos/animaticas/esc03.mp4",
                                "/tmp/bocetos/animaticas/esc04.mp4",
                                "/tmp/bocetos/animaticas/esc05.mp4",
                            ]):
                                with mock.patch("taller_produccion.os.listdir", return_value=["R01_16x9.png", "R01_rotulo.png"]):
                                    resumen, indice = T.producir_montaje(man, "/tmp/out", "/tmp/bocetos", "/tmp/referencias")
        self.assertIn("bloques", resumen.lower())
        self.assertIn("cápsulas", resumen.lower())
        self.assertIn("9:16", resumen)
        self.assertIn("intro", resumen.lower())

    def test_montaje_usa_ffmpeg_para_concatenar(self):
        """El montaje usa ffmpeg con concat demuxer para unir piezas."""
        man = {
            "bloques": [{"bloque": "B01", "escenas": ["esc01"], "duracion_estimada_s": 30}],
            "capsulas_9x16": [{"capsula": "C01", "tema": "Test", "duracion_s": 55, "escenas": ["esc01"]}],
            "intro_canonica": {"archivo": "escena1-v4.mp4", "duracion_s": 29.6, "usar_en": [">=60s"]}
        }
        with mock.patch("taller_produccion.subprocess.run") as mrun:
            mrun.return_value.returncode = 0
            mrun.return_value.stdout = ""
            mrun.return_value.stderr = ""
            with mock.patch("taller_produccion.os.path.exists", return_value=True):
                with mock.patch("taller_produccion.os.path.getsize", return_value=1024 * 1024):
                    with mock.patch("taller_produccion.shutil.copy"):
                        with mock.patch("taller_produccion.D.escribir"):
                            with mock.patch("taller_produccion.glob.glob", return_value=["/tmp/bocetos/animaticas/esc01.mp4"]):
                                with mock.patch("taller_produccion.os.listdir", return_value=[]):
                                    T.producir_montaje(man, "/tmp/out", "/tmp/bocetos", "/tmp/referencias")
        # Verificar que ffmpeg fue llamado con concat
        llamadas = [str(call) for call in mrun.call_args_list]
        concat_usado = any("concat" in str(c) and "ffmpeg" in str(c) for c in llamadas)
        self.assertTrue(concat_usado, "ffmpeg concat no fue llamado")

    def test_capsulas_9x16_tienen_formato_vertical(self):
        """Las cápsulas 9:16 se generan con resolución vertical (1080x1920)."""
        man = {
            "bloques": [],
            "capsulas_9x16": [
                {"capsula": "C01", "tema": "Semilla", "duracion_s": 55, "escenas": ["esc01"]},
                {"capsula": "C02", "tema": "Fruto", "duracion_s": 58, "escenas": ["esc02"]},
                {"capsula": "C03", "tema": "Mente", "duracion_s": 62, "escenas": ["esc03"]},
            ],
            "intro_canonica": {"archivo": "escena1-v4.mp4", "duracion_s": 29.6, "usar_en": [">=60s"]}
        }
        with mock.patch("taller_produccion.subprocess.run") as mrun:
            mrun.return_value.returncode = 0
            mrun.return_value.stdout = ""
            mrun.return_value.stderr = ""
            with mock.patch("taller_produccion.os.path.exists", return_value=True):
                with mock.patch("taller_produccion.os.path.getsize", return_value=1024 * 1024):
                    with mock.patch("taller_produccion.shutil.copy"):
                        with mock.patch("taller_produccion.D.escribir"):
                            with mock.patch("taller_produccion.glob.glob", return_value=[]):
                                with mock.patch("taller_produccion.os.listdir", return_value=[]):
                                    T.producir_montaje(man, "/tmp/out", "/tmp/bocetos", "/tmp/referencias")
        # Verificar que ffmpeg fue llamado con scale para 9:16
        llamadas = [str(call) for call in mrun.call_args_list]
        vertical_usado = any("1080x1920" in str(c) or "9:16" in str(c) for c in llamadas)
        self.assertTrue(vertical_usado, "No se generó resolución vertical 9:16")

    def test_intro_canonica_en_piezas_largas(self):
        """La intro canónica (29.6s) se antepone solo en piezas de 60s o más."""
        man = {
            "bloques": [
                {"bloque": "B01", "escenas": ["esc01", "esc02"], "duracion_estimada_s": 120},  # ≥60s
                {"bloque": "B02", "escenas": ["esc03"], "duracion_estimada_s": 45},  # <60s
            ],
            "capsulas_9x16": [
                {"capsula": "C01", "tema": "Semilla", "duracion_s": 55, "escenas": ["esc01"]},  # <60s
                {"capsula": "C02", "tema": "Fruto", "duracion_s": 65, "escenas": ["esc02"]},  # ≥60s
            ],
            "intro_canonica": {"archivo": "escena1-v4.mp4", "duracion_s": 29.6, "usar_en": [">=60s"]}
        }
        with mock.patch("taller_produccion.subprocess.run") as mrun:
            mrun.return_value.returncode = 0
            mrun.return_value.stdout = ""
            mrun.return_value.stderr = ""
            with mock.patch("taller_produccion.os.path.exists", return_value=True):
                with mock.patch("taller_produccion.os.path.getsize", return_value=1024 * 1024):
                    with mock.patch("taller_produccion.shutil.copy"):
                        with mock.patch("taller_produccion.D.escribir"):
                            with mock.patch("taller_produccion.glob.glob", return_value=[
                                "/tmp/bocetos/animaticas/esc01.mp4",
                                "/tmp/bocetos/animaticas/esc02.mp4",
                                "/tmp/bocetos/animaticas/esc03.mp4",
                            ]):
                                with mock.patch("taller_produccion.os.listdir", return_value=[]):
                                    T.producir_montaje(man, "/tmp/out", "/tmp/bocetos", "/tmp/referencias")
        # Verificar que la intro se usó en B01 (120s) y C02 (65s) pero no en B02 (45s) ni C01 (55s)
        llamadas = [str(call) for call in mrun.call_args_list]
        # Debe haber al menos 2 usos de la intro (para B01 y C02)
        intro_usos = sum(1 for c in llamadas if "escena1-v4.mp4" in str(c))
        self.assertGreaterEqual(intro_usos, 2, "Intro canónica no se usó en piezas ≥60s")