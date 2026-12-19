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
        self.assertEqual(T.PRODUCTORES["PAZ1202"]["05"], "referencias")
        self.assertEqual(T.PRODUCTORES["PAZ1202"]["06"], "assets")
        self.assertEqual(T.PRODUCTORES["PAZ1202"]["07"], "higgsfield")
        self.assertEqual(T.PRODUCTORES["PAZ1202"]["08"], "montaje")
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

    def test_validar_montaje(self):
        man = {
            "bloques": [{"id": "B01", "titulo": "Apertura", "escenas": ["esc01"]}],
            "capsulas": [{"id": "C01", "titulo": "Capsula 1", "escenas": ["esc01"], "formato": "9:16"}],
        }
        self.assertTrue(T.validar("montaje", man))
        self.assertFalse(T.validar("montaje", {"bloques": []}))
        self.assertFalse(T.validar("montaje", {"capsulas": [{"id": "C01"}]}))

    def test_plan_montaje_bloques_y_capsulas(self):
        man = {
            "bloques": [
                {"id": "B01", "titulo": "Origen", "escenas": ["esc01", "esc02"]},
                {"id": "B02", "titulo": "Cierre", "escenas": ["esc03"]},
            ],
            "capsulas": [
                {"id": "C01", "titulo": "Vertical 1", "escenas": ["esc01"], "formato": "9:16", "duracion_objetivo_s": 30},
                {"id": "C02", "titulo": "Vertical 2", "escenas": ["esc02"], "formato": "9:16", "duracion_objetivo_s": 20},
                {"id": "C03", "titulo": "Vertical 3", "escenas": ["esc03"], "formato": "9:16", "duracion_objetivo_s": 15},
            ],
        }
        mats = {
            "esc01": {"mp4": "/m/04/animaticas/esc01.mp4", "duracion_s": 8},
            "esc02": {"mp4": "/m/04/animaticas/esc02.mp4", "duracion_s": 6},
            "esc03": {"mp4": "/m/04/animaticas/esc03.mp4", "duracion_s": 10},
        }
        plan = T.plan_montaje(man, mats, intro="/m/intro.mp4", intro_duracion_s=29.6)
        self.assertEqual([b["id"] for b in plan["bloques"]], ["B01", "B02"])
        self.assertEqual([c["id"] for c in plan["capsulas"]], ["C01", "C02", "C03"])
        # B01 dura 14s (<60) sin intro; B01+B02? cada bloque se evalúa solo
        self.assertFalse(plan["bloques"][0]["con_intro"])
        # cápsulas cortas sin intro
        self.assertFalse(plan["capsulas"][0]["con_intro"])
        # formato cápsula vertical
        self.assertEqual(plan["capsulas"][0]["formato"], "9:16")

    def test_plan_montaje_intro_solo_si_larga(self):
        man = {"bloques": [{"id": "B01", "titulo": "Largo", "escenas": ["a", "b"]}], "capsulas": []}
        mats = {"a": {"mp4": "/a.mp4", "duracion_s": 40}, "b": {"mp4": "/b.mp4", "duracion_s": 30}}
        plan = T.plan_montaje(man, mats, intro="/intro.mp4", intro_duracion_s=29.6)
        self.assertTrue(plan["bloques"][0]["con_intro"])
        self.assertEqual(plan["bloques"][0]["duracion_total_s"], 99.6)

    def test_producir_montaje_genera_archivos(self):
        man = {
            "bloques": [{"id": "B01", "titulo": "Origen", "escenas": ["esc01"]}],
            "capsulas": [
                {"id": "C01", "titulo": "V1", "escenas": ["esc01"], "formato": "9:16"},
                {"id": "C02", "titulo": "V2", "escenas": ["esc01"], "formato": "9:16"},
                {"id": "C03", "titulo": "V3", "escenas": ["esc01"], "formato": "9:16"},
            ],
        }
        import tempfile, os
        with tempfile.TemporaryDirectory() as td:
            out = os.path.join(td, "out")
            os.makedirs(out)
            base4 = os.path.join(td, "PAZ1202", "03", "04", "material", "animaticas")
            os.makedirs(base4)
            base5 = os.path.join(td, "PAZ1202", "03", "05", "material", "tarjetas")
            os.makedirs(base5)
            intro = os.path.join(td, "intro.mp4")
            for ruta, datos in ((os.path.join(base4, "esc01.mp4"), b"x"),
                                (os.path.join(base5, "R01_9x16.png"), b"p"),
                                (intro, b"i")):
                with open(ruta, "wb") as f:
                    f.write(datos)
            calls = []

            def fake_run(cmd, **kw):
                calls.append(cmd)
                if cmd and cmd[0] == "ffmpeg":
                    salida = cmd[-1]
                    if isinstance(salida, str) and salida.endswith(".mp4"):
                        os.makedirs(os.path.dirname(salida), exist_ok=True)
                        with open(salida, "wb") as f:
                            f.write(b"v")
                class R:
                    returncode = 0
                    stdout = ""
                    stderr = ""
                return R()

            with mock.patch("taller_produccion.subprocess.run", side_effect=fake_run), \
                 mock.patch("taller_produccion._duracion_video", return_value=5.0), \
                 mock.patch("taller_produccion.buscar_intro_canonica", return_value=intro):
                resumen, indice = T.producir_montaje(man, out, "PAZ1202", 3, taller_base=td)
            self.assertIn("B01", indice)
            self.assertIn("C01", indice)
            self.assertTrue(any(isinstance(c, list) and c and c[0] == "ffmpeg" for c in calls))
            self.assertTrue(os.path.exists(os.path.join(out, "montaje.json")))
            # El ffmpeg simulado escribe b"v": todo .mp4 generado debe existir y no estar vacío.
            generados = [os.path.join(r, n) for r, _, ns in os.walk(out) for n in ns if n.endswith(".mp4")]
            self.assertTrue(generados)
            for g in generados:
                self.assertGreater(os.path.getsize(g), 0, g)

    def test_entregar_construye_enlaces_y_llama_a1_sin_kwargs_invalidos(self):
        import tempfile, os
        llamadas = []

        def fake_a1(orden, entrada=None, timeout=300):
            llamadas.append((orden, entrada, timeout))
            if "subir_archivos" in orden:
                return {"ok": True, "carpeta": "https://drive.google.com/drive/folders/test"}
            if "publicar" in orden:
                return {"ok": True, "enlace": "https://docs.google.com/document/d/test/edit"}
            return {"ok": False}

        class FakeSubprocess:
            returncode = 0
            stdout = ""
            stderr = ""

        with tempfile.TemporaryDirectory() as td:
            with open(os.path.join(td, "LEEME.md"), "w", encoding="utf-8") as fh:
                fh.write("# Material\n")
            with mock.patch("taller_produccion.subprocess.run", return_value=FakeSubprocess()), \
                 mock.patch("taller_produccion.ruta_maggabox", return_value="/maggabox/etapa"), \
                 mock.patch("taller_produccion._rel_capa_etapa", return_value="Categoria/#14/Etapa/Material de producción"), \
                 mock.patch("taller_produccion.D.enlace_biblioteca_capa", return_value="/library?ruta=test"), \
                 mock.patch("taller_produccion.D.a1", side_effect=fake_a1):
                res = T.entregar(td, 14, "02 Paleta y tipografía", "IDA1201", "Resumen prueba", "# Indice")

        self.assertTrue(res["maggabox"])
        self.assertEqual(res["biblioteca"], "/library?ruta=test")
        self.assertEqual(res["drive"], "https://drive.google.com/drive/folders/test")
        self.assertEqual(res["doc"], "https://docs.google.com/document/d/test/edit")
        self.assertEqual(len(llamadas), 2)
        self.assertIn("subir_archivos", llamadas[0][0])
        self.assertIn("publicar", llamadas[1][0])
        self.assertIn("/library?ruta=test", llamadas[1][1])
        self.assertIn("https://drive.google.com/drive/folders/test", llamadas[1][1])
