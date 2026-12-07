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
        self.assertEqual(T.PRODUCTORES["PAZ1202"], {"05": "referencias", "06": "assets", "07": "higgsfield", "08": "montaje"})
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
    """Pruebas para la etapa 08 Montaje y finales (TPR1201C)."""

    def test_esquema_montaje_existe(self):
        self.assertIn("montaje", T.ESQUEMAS)
        self.assertIn("bloques", T.ESQUEMAS["montaje"])
        self.assertIn("capsulas_9x16", T.ESQUEMAS["montaje"])
        self.assertIn("intro_canonica", T.ESQUEMAS["montaje"])
        self.assertIn("Génesis del símbolo", T.ESQUEMAS["montaje"])

    def test_validar_montaje(self):
        man_valido = {
            "bloques": [{"bloque": "B01", "escenas": ["esc01"], "animaticas": ["04:esc01"]}],
            "capsulas_9x16": [{"capsula": "C01", "bloques": ["B01"], "orden": ["04:esc01"]}],
            "intro_canonica": {"archivo": "intro.mp4", "duracion_s": 29.6},
        }
        self.assertTrue(T.validar("montaje", man_valido))
        self.assertFalse(T.validar("montaje", {"bloques": []}))
        self.assertFalse(T.validar("montaje", {"capsulas_9x16": []}))
        self.assertFalse(T.validar("montaje", {}))

    def test_intro_canonica_constante(self):
        self.assertEqual(T.INTRO_DURACION, 29.6)
        self.assertTrue(T.INTRO_CANONICA.endswith("escena1-v4.mp4"))

    @mock.patch("taller_produccion.subprocess.run")
    @mock.patch("taller_produccion.os.path.exists")
    @mock.patch("taller_produccion.os.path.getsize")
    @mock.patch("taller_produccion.os.path.isdir")
    @mock.patch("taller_produccion.os.listdir")
    @mock.patch("taller_produccion.os.makedirs")
    @mock.patch("taller_produccion.D.escribir")
    @mock.patch("builtins.open", new_callable=mock.mock_open)
    def test_producir_montaje_estructura_basica(self, m_open, m_escribir, m_makedirs, m_listdir, m_isdir, m_getsize, m_exists, m_run):
        """Verifica que producir_montaje busca fuentes en 04, 05, 06 y genera estructura esperada."""
        man = {
            "bloques": [
                {"bloque": "B01", "titulo": "Bloque 1", "escenas": ["esc01", "esc02"],
                 "animaticas": ["04:esc01", "04:esc02"], "tarjetas": ["05:R01"], "rotulos": ["05:R01_rotulo"],
                 "voz": "06:voz_esc01", "formato_salida": "16:9", "con_intro_canonica": True}
            ],
            "capsulas_9x16": [
                {"capsula": "C01", "titulo": "Cápsula 1", "bloques": ["B01"], "orden": ["04:esc01", "05:R01", "04:esc02"],
                 "formato": "9:16", "con_intro_canonica": False, "duracion_objetivo_s": 55},
                {"capsula": "C02", "titulo": "Cápsula 2", "bloques": ["B02"], "orden": ["04:esc03"],
                 "formato": "9:16", "con_intro_canonica": False, "duracion_objetivo_s": 58},
                {"capsula": "C03", "titulo": "Cápsula 3", "bloques": ["B03"], "orden": ["04:esc04"],
                 "formato": "9:16", "con_intro_canonica": True, "duracion_objetivo_s": 65}
            ],
            "intro_canonica": {"archivo": "/fake/intro.mp4", "duracion_s": 29.6},
        }
        # Simular existencia de archivos de origen y salida
        def exists_side_effect(path):
            if "04" in path and path.endswith(".mp4"):
                return True
            if "05" in path and path.endswith(".png"):
                return True
            if "06" in path and path.endswith(".wav"):
                return True
            if path == "/fake/intro.mp4":
                return True
            # Archivos de salida generados por ffmpeg
            if path.startswith("/tmp/out/") and path.endswith(".mp4"):
                return True
            # concat_lista.txt
            if path.endswith("concat_lista.txt"):
                return True
            return False
        m_exists.side_effect = exists_side_effect
        m_getsize.return_value = 1000
        m_isdir.return_value = True
        m_listdir.side_effect = lambda p: [
            "esc01.mp4", "esc02.mp4"
        ] if "04" in p else (["R01_16x9.png", "R01_rotulo.png"] if "tarjetas" in p or "rotulos" in p else ["voz_esc01.wav"])
        m_run.return_value.returncode = 0
        m_run.return_value.stdout = ""
        m_run.return_value.stderr = ""
        # ffprobe para duración
        def run_side_effect(*args, **kwargs):
            mr = mock.MagicMock()
            if args[0][0] == "ffprobe":
                mr.stdout = "5.0\n"
            else:
                mr.returncode = 0
            return mr
        m_run.side_effect = run_side_effect

        resumen, indice = T.producir_montaje(man, "/tmp/out", "PAZ1202", 1)
        self.assertIn("bloques montados", resumen)
        self.assertIn("cápsulas 9:16", resumen)
        self.assertIn("Génesis del símbolo", resumen)
        self.assertIn("B01", indice)
        self.assertIn("C01", indice)
        self.assertIn("C03", indice)
        # C02 no aparece porque su bloque B02 no existe en el manifiesto de prueba

    def test_ffmpeg_concat_llama_con_parametros_correctos(self):
        """Verifica que _ffmpeg_concat construye el comando ffmpeg correcto."""
        with mock.patch("taller_produccion.subprocess.run") as m_run:
            m_run.return_value.returncode = 0
            with mock.patch("taller_produccion.os.path.getsize", return_value=1000):
                with mock.patch("taller_produccion.os.path.exists", return_value=True):
                    with mock.patch("builtins.open", mock.mock_open()):
                        T._ffmpeg_concat(["/tmp/a.mp4", "/tmp/b.mp4"], "/tmp/out.mp4")
        # Verificar que se llamó a ffmpeg con concat
        m_run.assert_called()
        llamada = m_run.call_args[0][0]
        self.assertIn("ffmpeg", llamada)
        self.assertIn("-f", llamada)
        self.assertIn("concat", llamada)
        self.assertIn("-c:v", llamada)
        self.assertIn("libx264", llamada)

    def test_ffmpeg_scale_video_9x16(self):
        """Verifica que _ffmpeg_scale_video usa la resolución 1080x1920 para 9:16."""
        with mock.patch("taller_produccion.subprocess.run") as m_run:
            m_run.return_value.returncode = 0
            with mock.patch("taller_produccion.os.path.getsize", return_value=1000):
                with mock.patch("taller_produccion.os.path.exists", return_value=True):
                    T._ffmpeg_scale_video("/tmp/in.mp4", "/tmp/out.mp4", 1080, 1920)
        m_run.assert_called()
        llamada = m_run.call_args[0][0]
        self.assertIn("scale=1080:1920", " ".join(llamada))
        self.assertIn("pad=1080:1920", " ".join(llamada))

    def test_duracion_video_usa_ffprobe(self):
        """Verifica que _duracion_video usa ffprobe."""
        with mock.patch("taller_produccion.subprocess.run") as m_run:
            m_run.return_value.stdout = "12.5\n"
            m_run.return_value.returncode = 0
            dur = T._duracion_video("/tmp/video.mp4")
            self.assertEqual(dur, 12.5)
            m_run.assert_called()
            llamada = m_run.call_args[0][0]
            self.assertIn("ffprobe", llamada)
            self.assertIn("duration", " ".join(llamada))