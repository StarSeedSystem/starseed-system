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

    def _get_plano(self, escena: str) -> dict:
        for p in M.PLANOS_V2:
            if p["escena"] == escena:
                return p
        self.fail(f"Plano {escena} no encontrado")

    def test_p02_mapa_tactil_filamentos_y_kelvin_semilla(self):
        p = self._get_plano("P02")
        self.assertEqual(p["fase"], "semilla")
        self.assertTrue(2700 <= p["kelvin"] <= 3000)
        self.assertIn("mapa táctil", p["resumen"].lower())
        self.assertIn("filamentos", p["resumen"].lower())
        self.assertIn("#10b981", p["resumen"].lower()) or self.assertIn("#10B981", p["resumen"])
        self.assertIn("#ffbf00", p["resumen"].lower()) or self.assertIn("#FFBF00", p["resumen"])
        for fmt in ("16x9", "9x16", "4x5"):
            svg = M.construir_svg_panel_storyboard(p, 1920, 1080, None) if fmt == "16x9" else M.construir_svg_panel_storyboard(p, 1080, 1920, None) if fmt == "9x16" else M.construir_svg_panel_storyboard(p, 1080, 1350, None)
            ET.fromstring(svg)
            self.assertTrue(T.sin_nombres_entrega(f"storyboard-paneles/{fmt}/P02_{fmt}.svg", svg))

    def test_p03_nucleo_cristal_real_transmission_causticas_y_cifra_manim(self):
        p = self._get_plano("P03")
        self.assertEqual(p["fase"], "semilla")
        self.assertTrue(2700 <= p["kelvin"] <= 3000)
        self.assertIn("núcleo de cristal real", p["resumen"].lower())
        self.assertIn("transmission", p["resumen"].lower())
        self.assertIn("cáusticas", p["resumen"].lower())
        self.assertIn("1.618", p["resumen"])
        self.assertIn("manim", p["resumen"].lower())
        self.assertIn("núcleo de cristal real", p["criterio"].lower())
        self.assertIn("manim", p["criterio"].lower())
        for fmt in ("16x9", "9x16", "4x5"):
            svg = M.construir_svg_panel_storyboard(p, 1920, 1080, None) if fmt == "16x9" else M.construir_svg_panel_storyboard(p, 1080, 1920, None) if fmt == "9x16" else M.construir_svg_panel_storyboard(p, 1080, 1350, None)
            ET.fromstring(svg)
            self.assertTrue(T.sin_nombres_entrega(f"storyboard-paneles/{fmt}/P03_{fmt}.svg", svg))

    def test_p05_golden_hour_hdri_sol_bajo_sombras_largas_kelvin_fruto(self):
        p = self._get_plano("P05")
        self.assertEqual(p["fase"], "fruto")
        self.assertEqual(p["hdri"], "golden_hour_01")
        self.assertTrue(3600 <= p["kelvin"] <= 4200)
        self.assertIn("sol bajo", p["resumen"].lower())
        self.assertIn("sombras largas", p["resumen"].lower())
        self.assertIn("poly haven", p["resumen"].lower())
        self.assertIn("hora dorada", p["resumen"].lower())
        self.assertIn("golden_hour_01", p["criterio"].lower())
        self.assertIn("sol bajo", p["criterio"].lower())
        self.assertIn("sombras largas", p["criterio"].lower())
        for fmt in ("16x9", "9x16", "4x5"):
            svg = M.construir_svg_panel_storyboard(p, 1920, 1080, None) if fmt == "16x9" else M.construir_svg_panel_storyboard(p, 1080, 1920, None) if fmt == "9x16" else M.construir_svg_panel_storyboard(p, 1080, 1350, None)
            ET.fromstring(svg)
            self.assertTrue(T.sin_nombres_entrega(f"storyboard-paneles/{fmt}/P05_{fmt}.svg", svg))

    def test_p06_biblioteca_interior_portico_nunca_desierto_kelvin_fruto(self):
        p = self._get_plano("P06")
        self.assertEqual(p["fase"], "fruto")
        self.assertTrue(3600 <= p["kelvin"] <= 4200)
        self.assertIn("biblioteca comunitaria en interior", p["resumen"].lower())
        self.assertIn("pórtico", p["resumen"].lower())
        self.assertIn("nunca estanterías sueltas en desierto", p["resumen"].lower())
        self.assertIn("coherencia de lugar", p["criterio"].lower())
        self.assertIn("biblioteca interior", p["criterio"].lower())
        self.assertIn("pórtico", p["criterio"].lower())
        for fmt in ("16x9", "9x16", "4x5"):
            svg = M.construir_svg_panel_storyboard(p, 1920, 1080, None) if fmt == "16x9" else M.construir_svg_panel_storyboard(p, 1080, 1920, None) if fmt == "9x16" else M.construir_svg_panel_storyboard(p, 1080, 1350, None)
            ET.fromstring(svg)
            self.assertTrue(T.sin_nombres_entrega(f"storyboard-paneles/{fmt}/P06_{fmt}.svg", svg))

    def test_p07_tres_portales_interfaz_real_glassmorphism_hyperframes_openscreen(self):
        p = self._get_plano("P07")
        self.assertEqual(p["fase"], "mente")
        self.assertEqual(p["etiqueta_estado"], "En desarrollo")
        self.assertEqual(p["kelvin"], 5600)
        self.assertIn("tres portales", p["resumen"].lower())
        self.assertIn("cristal líquido", p["resumen"].lower())
        self.assertIn("interfaz os real", p["resumen"].lower())
        self.assertIn("glassmorphism", p["resumen"].lower())
        self.assertIn("hyperframes", p["resumen"].lower())
        self.assertIn("openscreen", p["resumen"].lower())
        self.assertIn("centro sagrado despejado", p["resumen"].lower())
        self.assertIn("interfaz real del os", p["criterio"].lower())
        self.assertIn("no marcos vacíos", p["criterio"].lower()) or self.assertIn("marcos vacíos", p["criterio"].lower())
        self.assertIn("wcag", p["criterio"].lower())
        for fmt in ("16x9", "9x16", "4x5"):
            svg = M.construir_svg_panel_storyboard(p, 1920, 1080, None) if fmt == "16x9" else M.construir_svg_panel_storyboard(p, 1080, 1920, None) if fmt == "9x16" else M.construir_svg_panel_storyboard(p, 1080, 1350, None)
            ET.fromstring(svg)
            self.assertTrue(T.sin_nombres_entrega(f"storyboard-paneles/{fmt}/P07_{fmt}.svg", svg))

    def test_p09_nucleo_cristal_liquido_real_siluetas_sin_rostro(self):
        p = self._get_plano("P09")
        self.assertEqual(p["fase"], "mente")
        self.assertIn("núcleo de cristal líquido", p["resumen"].lower())
        self.assertIn("siluetas", p["resumen"].lower())
        self.assertIn("acto v", p["criterio"].lower())
        self.assertIn("cero nombres", p["criterio"].lower())
        self.assertIn("voz hablada", p["criterio"].lower())
        for fmt in ("16x9", "9x16", "4x5"):
            svg = M.construir_svg_panel_storyboard(p, 1920, 1080, None) if fmt == "16x9" else M.construir_svg_panel_storyboard(p, 1080, 1920, None) if fmt == "9x16" else M.construir_svg_panel_storyboard(p, 1080, 1350, None)
            ET.fromstring(svg)
            self.assertTrue(T.sin_nombres_entrega(f"storyboard-paneles/{fmt}/P09_{fmt}.svg", svg))

    def test_p10_dawn_clear_hdri_amanecer_sol_bajo_sombras_largas_kelvin_fruto(self):
        p = self._get_plano("P10")
        self.assertEqual(p["fase"], "fruto")
        self.assertEqual(p["hdri"], "dawn_clear_01")
        self.assertTrue(3600 <= p["kelvin"] <= 4200)
        self.assertIn("amanecer", p["resumen"].lower())
        self.assertIn("sol bajo", p["resumen"].lower())
        self.assertIn("sombras largas", p["resumen"].lower())
        self.assertIn("dawn_clear", p["hdri"].lower())
        self.assertIn("amanecer", p["criterio"].lower())
        self.assertIn("sol bajo", p["criterio"].lower())
        for fmt in ("16x9", "9x16", "4x5"):
            svg = M.construir_svg_panel_storyboard(p, 1920, 1080, None) if fmt == "16x9" else M.construir_svg_panel_storyboard(p, 1080, 1920, None) if fmt == "9x16" else M.construir_svg_panel_storyboard(p, 1080, 1350, None)
            ET.fromstring(svg)
            self.assertTrue(T.sin_nombres_entrega(f"storyboard-paneles/{fmt}/P10_{fmt}.svg", svg))

    def test_siete_paneles_debiles_corregidos_tienen_datos_completos_tres_formatos(self):
        debiles = ["P02", "P03", "P05", "P06", "P07", "P09", "P10"]
        for esc in debiles:
            p = self._get_plano(esc)
            self.assertIn("hdri", p)
            self.assertIn("kelvin", p)
            self.assertIn("camara", p)
            self.assertIn("camara_9x16", p)
            self.assertIn("resumen", p)
            self.assertIn("criterio", p)
            self.assertTrue(len(p["resumen"]) > 20)
            self.assertTrue(len(p["criterio"]) > 20)
            self.assertTrue(T.sin_nombres(p["titulo"]))
            self.assertTrue(T.sin_nombres(p["resumen"]))
            self.assertTrue(T.sin_nombres(p["criterio"]))
            for fmt, (an, al) in (("16x9", (1920, 1080)), ("9x16", (1080, 1920)), ("4x5", (1080, 1350))):
                svg = M.construir_svg_panel_storyboard(p, an, al, None)
                ET.fromstring(svg)
                self.assertTrue(T.sin_nombres_entrega(f"storyboard-paneles/{fmt}/{esc}_{fmt}.svg", svg))


if __name__ == "__main__":
    unittest.main()
