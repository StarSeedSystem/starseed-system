"""TPR1201: taller de producción (sin red, sin Blender, sin Chrome)."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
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


class MontajeReferencia1201C(unittest.TestCase):
    """TPR1201C · montaje por bloques y cápsulas 9:16 con intro canónica en piezas ≥ 60 s."""

    def test_pieza_con_intro_solo_desde_60_s(self):
        self.assertTrue(T.pieza_con_intro(60))
        self.assertTrue(T.pieza_con_intro(60.0))
        self.assertFalse(T.pieza_con_intro(59.9))
        self.assertFalse(T.pieza_con_intro(None))

    def test_validar_montaje_exige_bloques_y_capsulas(self):
        self.assertTrue(T.validar("montaje", {"bloques": [{}], "capsulas": [{}]}))
        self.assertFalse(T.validar("montaje", {"bloques": [{}]}))
        self.assertFalse(T.validar("montaje", {"capsulas": [{}]}))

    def test_plan_de_montaje_marca_formato_e_intro(self):
        plan = T.plan_de_montaje(
            [{"id": "B01", "titulo": "Apertura", "escenas": ["P01"], "duracion_s": 70},
             {"id": "B02", "titulo": "Cierre", "escenas": ["P02"], "duracion_s": 30}],
            [{"id": "C1", "titulo": "Semilla", "escenas": ["P01"], "duracion_s": 30}],
        )
        self.assertEqual([b["id"] for b in plan["bloques"]], ["B01", "B02"])
        self.assertEqual(plan["bloques"][0]["formato"], "16:9")
        self.assertTrue(plan["bloques"][0]["con_intro"])
        self.assertFalse(plan["bloques"][1]["con_intro"])
        self.assertAlmostEqual(plan["bloques"][0]["duracion_total_s"], 99.6)
        self.assertEqual(plan["capsulas"][0]["formato"], "9:16")
        self.assertFalse(plan["capsulas"][0]["con_intro"])

    def test_plan_de_montaje_calcula_total_desde_clips(self):
        plan = T.plan_de_montaje(
            [{"id": "B1", "clips": [{"ruta": "/a.mp4", "duracion_s": 40},
                                    {"ruta": "/b.mp4", "duracion_s": 25}]}],
            [])
        self.assertEqual(plan["bloques"][0]["duracion_s"], 65.0)
        self.assertAlmostEqual(plan["bloques"][0]["duracion_total_s"], 94.6)
        self.assertTrue(plan["bloques"][0]["con_intro"])

    def test_buscar_intro_canonica_usa_la_primera_existente(self):
        with tempfile.TemporaryDirectory() as tmp:
            existe = os.path.join(tmp, "intro.mp4")
            Path(existe).write_bytes(b"x")
            with mock.patch.object(T, "INTRO_CANDIDATAS", (os.path.join(tmp, "no.mp4"), existe)):
                self.assertEqual(T.buscar_intro_canonica(), existe)
        with mock.patch.object(T, "INTRO_CANDIDATAS", ("/no/existe.mp4",)):
            self.assertIsNone(T.buscar_intro_canonica())

    def test_comando_concat_escala_e_intro(self):
        cmd = T.comando_concat(["/a.mp4", "/b.mp4"], "/o.mp4", "16:9", intro="/intro.mp4")
        texto = " ".join(cmd)
        self.assertEqual(cmd[0], "ffmpeg")
        self.assertIn("scale=1920:1080", texto)
        self.assertIn("concat=n=3", texto)
        self.assertIn("libx264", texto)
        cmd_916 = T.comando_concat(["/a.mp4"], "/o.mp4", "9:16")
        texto_916 = " ".join(cmd_916)
        self.assertIn("scale=1080:1920", texto_916)
        self.assertIn("[v0]", texto_916)
        self.assertNotIn("copy", texto_916)
        self.assertNotIn("/intro.mp4", texto_916)

    def test_comando_concat_sin_clips_genera_placeholder(self):
        texto = " ".join(T.comando_concat([], "/o.mp4", "9:16"))
        self.assertIn("lavfi", texto)
        self.assertIn("1080x1920", texto)

    def test_producir_montaje_falla_sin_material_en_04_ni_05(self):
        man = {"bloques": [{"id": "B01", "escenas": ["P99"]}],
               "capsulas": [{"id": "C1", "escenas": ["P98"]}]}
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch("taller_produccion.subprocess.run") as mrun:
                with self.assertRaises(RuntimeError):
                    T.producir_montaje(man, os.path.join(tmp, "out"))
                self.assertFalse(mrun.called)

    def test_producir_montaje_crea_tres_capsulas_si_faltan_en_el_manifiesto(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = os.path.join(tmp, "PAZ1202", "03", "04", "material")
            os.makedirs(os.path.join(base, "animaticas"))
            animaticas = []
            for i in range(3):
                nombre = "P%02d.mp4" % (i + 1)
                Path(os.path.join(base, "animaticas", nombre)).write_bytes(b"x")
                animaticas.append({"escena": "P%02d" % (i + 1), "mp4": nombre, "formato": "9:16",
                                   "duracion_s": 20})
            Path(os.path.join(base, "bocetos.json")).write_text(json.dumps(animaticas), encoding="utf-8")
            man = {"bloques": [{"id": "B01", "titulo": "Apertura", "escenas": ["P01", "P02"]}]}
            with mock.patch.object(T, "TALLER", tmp), mock.patch("taller_produccion.subprocess.run") as mrun:
                mrun.return_value.returncode = 0
                mrun.return_value.stdout = ""
                mrun.return_value.stderr = ""
                T.producir_montaje(man, os.path.join(tmp, "out"), "PAZ1202", 3)
            datos = json.loads(Path(os.path.join(tmp, "out", "montaje.json")).read_text(encoding="utf-8"))
            capsulas = [h for h in datos if h["formato"] == "9:16"]
            self.assertEqual(len(capsulas), 3)

    def test_producir_montaje_completa_hasta_tres_capsulas(self):
        with tempfile.TemporaryDirectory() as tmp:
            a = os.path.join(tmp, "a.mp4")
            Path(a).write_bytes(b"x")
            man = {"bloques": [],
                   "capsulas": [{"id": "C1", "clips": [{"ruta": a, "duracion_s": 20}]},
                                {"id": "C2", "clips": [{"ruta": a, "duracion_s": 20}]}]}
            out = os.path.join(tmp, "out")
            with mock.patch("taller_produccion.subprocess.run") as mrun:
                mrun.return_value.returncode = 0
                mrun.return_value.stdout = ""
                mrun.return_value.stderr = ""
                T.producir_montaje(man, out)
            datos = json.loads(Path(os.path.join(out, "montaje.json")).read_text(encoding="utf-8"))
            self.assertEqual(len([h for h in datos if h["formato"] == "9:16"]), 3)

    def test_producir_montaje_escribe_indice_y_metadata(self):
        with tempfile.TemporaryDirectory() as tmp:
            a = os.path.join(tmp, "a.mp4")
            b = os.path.join(tmp, "b.mp4")
            Path(a).write_bytes(b"x")
            Path(b).write_bytes(b"x")
            man = {
                "bloques": [{"id": "B01", "titulo": "Apertura", "clips": [
                    {"ruta": a, "duracion_s": 40}, {"ruta": b, "duracion_s": 25}]}],
                "capsulas": [{"id": "C1", "titulo": "Semilla", "clips": [
                    {"ruta": a, "duracion_s": 30}]}],
            }
            out = os.path.join(tmp, "out")
            with mock.patch("taller_produccion.subprocess.run") as mrun:
                mrun.return_value.returncode = 0
                mrun.return_value.stdout = ""
                mrun.return_value.stderr = ""
                resumen, indice = T.producir_montaje(man, out)
            self.assertIn("Montaje de referencia", indice)
            self.assertIn("B01", indice)
            self.assertIn("C1", indice)
            self.assertTrue(os.path.exists(os.path.join(out, "montaje.json")))
            self.assertTrue(os.path.exists(os.path.join(out, "LEEME.md")))
            self.assertGreaterEqual(mrun.call_count, 2)


class Higgsfield1201(unittest.TestCase):
    def test_emparejar_modelo_con_el_catalogo(self):
        cat = [{"job_type": "kling_3_0", "display_name": "Kling 3.0"}, {"job_type": "veo_4", "display_name": "Google Veo 4"},
               {"job_type": "seedance_2_0", "display_name": "Seedance 2.0"}]
        self.assertEqual(T.emparejar_modelo("Kling 3.0 (image-to-video)", cat), "kling_3_0")
        self.assertEqual(T.emparejar_modelo("Veo", cat), "veo_4")
        self.assertIsNone(T.emparejar_modelo("MAGI-2", cat))