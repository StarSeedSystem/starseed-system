"""Pruebas unitarias de `taller_multiformato_paz.py` (sin red, sin Blender y sin Chrome)."""
import json
import os
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

import taller_multiformato_paz as M
import taller_produccion as T


class TallerMultiformatoPaz(unittest.TestCase):
    def test_planos_v2_cubren_las_tres_fases_y_sin_nombres(self):
        self.assertEqual(len(M.PLANOS_V2), 10)
        fases = {p["fase"] for p in M.PLANOS_V2}
        self.assertEqual(fases, {"semilla", "fruto", "mente"})
        pilotos = [p for p in M.PLANOS_V2 if p.get("piloto")]
        self.assertEqual(len(pilotos), 10)
        for p in M.PLANOS_V2:
            self.assertTrue(T.sin_nombres(p["titulo"]))
            self.assertTrue(T.sin_nombres(p["resumen"]))

    def test_construir_svg_panel_storyboard_es_xml_valido_y_sin_nombres(self):
        plano_actov = dict(M.PLANOS_V2[8])
        svg = M.construir_svg_panel_storyboard(plano_actov, 1080, 1920, None)
        root = ET.fromstring(svg)
        self.assertTrue(root.tag.endswith("svg"))
        self.assertTrue(T.sin_nombres_entrega("storyboard-paneles/9x16/P09_9x16.svg", svg))
        self.assertIn("Visualización", svg)

    def test_generar_luts_trinity_cube_y_cama_mi_lidio(self):
        with tempfile.TemporaryDirectory() as tmp:
            luts = M.generar_luts_trinity_cube(tmp)
            self.assertEqual(len(luts), 3)
            c0 = Path(luts[0]).read_text(encoding="utf-8")
            self.assertIn("LUT_3D_SIZE 17", c0)
            wav_p = os.path.join(tmp, "cama.wav")
            M.generar_cama_mi_lidio(wav_p, "semilla", dur_s=0.5)
            self.assertTrue(os.path.exists(wav_p))
            self.assertGreater(os.path.getsize(wav_p), 10000)

    def test_construir_otio_edl_kdenlive_y_subtitulos_sin_nombres(self):
        with tempfile.TemporaryDirectory() as tmp:
            tl = M.construir_otio_y_edl(tmp)
            sb = M.construir_subtitulos_y_script_ffmpeg(tmp)
            otio = json.loads(Path(tl["otio"]).read_text(encoding="utf-8"))
            self.assertEqual(otio["OTIO_SCHEMA"], "Timeline.1")
            ET.parse(tl["kdenlive"])
            ass = Path(sb["ass"]).read_text(encoding="utf-8")
            srt = Path(sb["srt"]).read_text(encoding="utf-8")
            self.assertTrue(T.sin_nombres_entrega("subtitulos-seguros/sub.ass", ass))
            self.assertTrue(T.sin_nombres_entrega("subtitulos-seguros/sub.srt", srt))

    def test_generar_carrusel_09_laminas_svg(self):
        with tempfile.TemporaryDirectory() as tmp:
            entregas = M.generar_carrusel_09_laminas(tmp, solo_svg=True)
            self.assertEqual(len(entregas), 9)
            for e in entregas:
                svg = Path(e["svg"]).read_text(encoding="utf-8")
                ET.fromstring(svg)
                self.assertTrue(T.sin_nombres_entrega("carrusel-4x5/lamina.svg", svg))

    def test_cotizacion_higgsfield_sin_correo_civil(self):
        with tempfile.TemporaryDirectory() as tmp:
            csv_p = Path(tmp) / "tomas.csv"
            csv_p.write_text(
                "toma,escena,modelo,job_type_higgsfield,aspecto,duracion_s,creditos_estimados,creditos_cotizados\n"
                "T01,esc01,Kling 2.1 Pro,kling2_6,16:9,5,125,10\n",
                encoding="utf-8",
            )
            cot_p = M.escribir_cotizacion_higgsfield(tmp, {"cuenta": "@maggasukha", "plan": "plus", "creditos": 1000.4})
            txt = Path(cot_p).read_text(encoding="utf-8")
            self.assertTrue(T.sin_nombres_entrega("cotizacion_rutas_aprobacion.md", txt))
            self.assertIn("1000.4", txt)

    def test_registrar_propuestas_higgsfield_sin_gasto(self):
        with tempfile.TemporaryDirectory() as tmp:
            p_json = os.path.join(tmp, "propuestas.json")
            c_csv = os.path.join(tmp, "tomas.csv")
            Path(c_csv).write_text(
                "toma,escena,modelo,job_type_higgsfield,aspecto,duracion_s,creditos_cotizados,por_que_ia\n"
                "T01,esc01,Kling 2.1 Pro,kling2_6,16:9,5,10,Motivo 1\n",
                encoding="utf-8",
            )
            props = M.registrar_propuestas_higgsfield_paz(propuestas_path=p_json, tomas_csv_path=c_csv)
            self.assertEqual(len(props), 1)
            self.assertEqual(props[0]["id"], "HGF-PAZ-T01")
            self.assertEqual(props[0]["estado"], "pendiente")
            self.assertEqual(props[0]["creditos_estimados"], 10.0)

    def test_p02_mapa_tactil_y_filamentos_visibles(self):
        p02 = next(p for p in M.PLANOS_V2 if p["escena"] == "P02")
        self.assertIn("mapa táctil", p02["resumen"].lower())
        self.assertIn("filamentos", p02["resumen"].lower())
        self.assertEqual(p02["fase"], "semilla")
        self.assertGreaterEqual(p02["kelvin"], 2700)
        self.assertLessEqual(p02["kelvin"], 3000)

    def test_p03_nucleo_cristal_real_y_cifra_manim(self):
        p03 = next(p for p in M.PLANOS_V2 if p["escena"] == "P03")
        resumen = p03["resumen"].lower()
        criterio = p03["criterio"].lower()
        self.assertIn("núcleo de cristal real", resumen)
        self.assertIn("transmission", criterio)
        self.assertIn("cáusticas", criterio)
        self.assertIn("manim", criterio)
        self.assertNotIn("icosfera", criterio)
        self.assertEqual(p03["fase"], "semilla")
        self.assertGreaterEqual(p03["kelvin"], 2700)
        self.assertLessEqual(p03["kelvin"], 3000)

    def test_p05_fruto_hora_dorada_hdri_sol_bajo(self):
        p05 = next(p for p in M.PLANOS_V2 if p["escena"] == "P05")
        self.assertEqual(p05["hdri"], "golden_hour_01")
        self.assertEqual(p05["fase"], "fruto")
        resumen = p05["resumen"].lower()
        criterio = p05["criterio"].lower()
        self.assertIn("sol bajo", criterio)
        self.assertIn("sombras largas", criterio)
        self.assertIn("poly haven", criterio)
        self.assertGreaterEqual(p05["kelvin"], 3600)

    def test_p06_biblioteca_interior_o_portico_sin_desierto(self):
        p06 = next(p for p in M.PLANOS_V2 if p["escena"] == "P06")
        self.assertEqual(p06["fase"], "fruto")
        resumen = p06["resumen"].lower()
        criterio = p06["criterio"].lower()
        self.assertTrue("biblioteca" in resumen or "biblioteca" in criterio)
        self.assertTrue("interior" in resumen or "pórtico" in resumen or "interior" in criterio or "pórtico" in criterio)
        self.assertNotIn("desierto", resumen)
        self.assertNotIn("desierto", criterio)

    def test_p07_tres_portales_interfaz_real(self):
        p07 = next(p for p in M.PLANOS_V2 if p["escena"] == "P07")
        self.assertEqual(p07["fase"], "mente")
        resumen = p07["resumen"].lower()
        criterio = p07["criterio"].lower()
        self.assertIn("interfaz real", criterio)
        self.assertTrue("glassmorphism" in resumen or "hyperframes" in resumen or "openscreen" in resumen or "glassmorphism" in criterio or "hyperframes" in criterio or "openscreen" in criterio)
        self.assertNotIn("marcos vacíos", criterio)
        self.assertNotIn("marcos vacios", criterio)

    def test_p09_nucleo_cristal_real_transmission_causticas(self):
        p09 = next(p for p in M.PLANOS_V2 if p["escena"] == "P09")
        self.assertEqual(p09["fase"], "mente")
        resumen = p09["resumen"].lower()
        criterio = p09["criterio"].lower()
        self.assertIn("núcleo de cristal", resumen)
        self.assertIn("transmission", criterio)
        self.assertIn("cáusticas", criterio)
        self.assertNotIn("icosfera", criterio)

    def test_p10_fruto_amanecer_hdri_sol_bajo(self):
        p10 = next(p for p in M.PLANOS_V2 if p["escena"] == "P10")
        self.assertEqual(p10["hdri"], "dawn_clear_01")
        self.assertEqual(p10["fase"], "fruto")
        resumen = p10["resumen"].lower()
        criterio = p10["criterio"].lower()
        self.assertIn("amanecer", resumen)
        self.assertIn("sol bajo", criterio)
        self.assertIn("poly haven", criterio)
        self.assertGreaterEqual(p10["kelvin"], 3600)

    def test_paneles_corregidos_generan_svg_valido_tres_formatos(self):
        for esc in ("P02", "P03", "P05", "P06", "P07", "P09", "P10"):
            plano = next(p for p in M.PLANOS_V2 if p["escena"] == esc)
            for fmt, (an, al) in (("16x9", (1920, 1080)), ("9x16", (1080, 1920)), ("4x5", (1080, 1350))):
                svg = M.construir_svg_panel_storyboard(plano, an, al, None)
                root = ET.fromstring(svg)
                self.assertTrue(root.tag.endswith("svg"))
                self.assertTrue(T.sin_nombres_entrega(f"storyboard-paneles/{fmt}/{esc}_{fmt}.svg", svg))
                self.assertIn(plano["etiqueta_estado"], svg)


if __name__ == "__main__":
    unittest.main()
