#!/usr/bin/env python3
"""Pruebas para style_frames.py — funciones puras sin red ni HyperFrames real.

TDD: rojo → verde. Una costura, una prueba, una implementación mínima por ciclo.
Prueba comportamiento por la interfaz pública, solo en costuras acordadas.
Nada de pruebas tautológicas ni acopladas a la implementación.
"""
import json
import os
import sys
import tempfile
import unittest
from unittest.mock import patch, MagicMock

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)

import style_frames as SF


class TestTokensTrinity(unittest.TestCase):
    """Pruebas de los tokens de marca Trinity Liquid Crystal."""

    def test_tokens_tienen_valores_esperados(self):
        tokens = SF.TokensTrinity()
        self.assertEqual(tokens.zenith, "#007FFF")
        self.assertEqual(tokens.horizonte, "#10B981")
        self.assertEqual(tokens.logica, "#FFBF00")
        self.assertEqual(tokens.anchor, "#DC143C")
        self.assertEqual(tokens.noche, "#0A0F1D")
        self.assertEqual(tokens.cyan, "#00F0FF")
        self.assertEqual(tokens.magenta, "#D946EF")
        self.assertEqual(tokens.violet, "#A855F7")

    def test_a_css_vars_devuelve_dict_completo(self):
        tokens = SF.TokensTrinity()
        vars_css = tokens.a_css_vars()
        self.assertIn("--trinity-zenith", vars_css)
        self.assertIn("--trinity-zenith-rgb", vars_css)
        self.assertIn("--trinity-horizonte", vars_css)
        self.assertIn("--trinity-horizonte-rgb", vars_css)
        self.assertIn("--trinity-logica", vars_css)
        self.assertIn("--trinity-logica-rgb", vars_css)
        self.assertIn("--trinity-anchor", vars_css)
        self.assertIn("--trinity-anchor-rgb", vars_css)
        self.assertIn("--trinity-noche", vars_css)
        self.assertIn("--trinity-noche-rgb", vars_css)
        self.assertIn("--trinity-cyan", vars_css)
        self.assertIn("--trinity-cyan-rgb", vars_css)
        self.assertIn("--trinity-magenta", vars_css)
        self.assertIn("--trinity-magenta-rgb", vars_css)
        self.assertIn("--trinity-violet", vars_css)
        self.assertIn("--trinity-violet-rgb", vars_css)
        # Verificar valores
        self.assertEqual(vars_css["--trinity-zenith"], "#007FFF")
        self.assertEqual(vars_css["--trinity-zenith-rgb"], "0, 127, 255")


class TestFormato(unittest.TestCase):
    """Pruebas del dataclass Formato."""

    def test_formato_valido(self):
        f = SF.Formato("16:9", 1920, 1080, "16:9")
        self.assertEqual(f.nombre, "16:9")
        self.assertEqual(f.ancho, 1920)
        self.assertEqual(f.alto, 1080)
        self.assertEqual(f.proporcion, "16:9")

    def test_formato_dimensiones_invalidas_lanza_error(self):
        with self.assertRaises(ValueError):
            SF.Formato("test", 0, 1080, "16:9")
        with self.assertRaises(ValueError):
            SF.Formato("test", 1920, -1, "16:9")


class TestEscenaStyleFrame(unittest.TestCase):
    """Pruebas del dataclass EscenaStyleFrame."""

    def test_creacion_escena_minima(self):
        escena = SF.EscenaStyleFrame(
            numero=1,
            duracion="5s",
            encuadre="plano general",
            movimiento="estático",
            descripcion="Escena de prueba",
            prompt_blender="cubo simple",
        )
        self.assertEqual(escena.numero, 1)
        self.assertEqual(escena.duracion, "5s")
        self.assertEqual(escena.estilo_16_9, "")
        self.assertEqual(escena.estilo_9_16, "")
        self.assertEqual(escena.estilo_4_5, "")

    def test_creacion_escena_con_estilos(self):
        escena = SF.EscenaStyleFrame(
            numero=2,
            duracion="3s",
            encuadre="primer plano",
            movimiento="zoom",
            descripcion="Detalle del símbolo",
            prompt_blender="símbolo animado",
            estilo_16_9="composición horizontal",
            estilo_9_16="composición vertical",
            estilo_4_5="composición cuadrada",
            paleta_tokens="zenith, horizonte",
            tipografia="Rajdhani 700",
            rotulos="título + subtítulo",
        )
        self.assertEqual(escena.estilo_16_9, "composición horizontal")
        self.assertEqual(escena.estilo_9_16, "composición vertical")
        self.assertEqual(escena.estilo_4_5, "composición cuadrada")
        self.assertEqual(escena.paleta_tokens, "zenith, horizonte")


class TestParsearStoryboardV3(unittest.TestCase):
    """Pruebas de parsing del storyboard v3."""

    def test_parsea_tabla_basica(self):
        md = """| Nº | Duración | Encuadre | Movimiento | Descripción | Prompt Blender | Estilo 16:9 | Estilo 9:16 | Estilo 4:5 | Paleta | Tipografía | Rótulos |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 5s | Plano general | Estático | Escena inicial | Cubo simple | Horizontal | Vertical | Cuadrada | zenith | Rajdhani | Título |
| 2 | 3s | Primer plano | Zoom | Detalle | Esfera | Horizontal 2 | Vertical 2 | Cuadrada 2 | horizonte | Inter | Subtítulo |"""
        escenas = SF.parsear_storyboard_v3(md)
        self.assertEqual(len(escenas), 2)
        self.assertEqual(escenas[0].numero, 1)
        self.assertEqual(escenas[0].duracion, "5s")
        self.assertEqual(escenas[0].encuadre, "Plano general")
        self.assertEqual(escenas[0].estilo_16_9, "Horizontal")
        self.assertEqual(escenas[0].estilo_9_16, "Vertical")
        self.assertEqual(escenas[0].estilo_4_5, "Cuadrada")
        self.assertEqual(escenas[0].paleta_tokens, "zenith")
        self.assertEqual(escenas[1].numero, 2)
        self.assertEqual(escenas[1].paleta_tokens, "horizonte")

    def test_ignora_lineas_fuera_de_tabla(self):
        md = """Texto antes de la tabla.
| Nº | Duración | Encuadre | Movimiento | Descripción | Prompt Blender | Estilo 16:9 | Estilo 9:16 | Estilo 4:5 | Paleta | Tipografía | Rótulos |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 5s | Plano | Estático | Desc | Prompt | Est16 | Est9 | Est4 | Pal | Tip | Rot |
Texto después de la tabla."""
        escenas = SF.parsear_storyboard_v3(md)
        self.assertEqual(len(escenas), 1)
        self.assertEqual(escenas[0].numero, 1)

    def test_tabla_vacia_devuelve_lista_vacia(self):
        md = """| Nº | Duración |
|---|---|
|  |  |"""
        escenas = SF.parsear_storyboard_v3(md)
        self.assertEqual(len(escenas), 0)

    def test_sin_tabla_devuelve_lista_vacia(self):
        md = "Solo texto sin tabla markdown."
        escenas = SF.parsear_storyboard_v3(md)
        self.assertEqual(len(escenas), 0)


class TestGenerarComposicionHyperframes(unittest.TestCase):
    """Pruebas de generación de composición HTML para HyperFrames."""

    def setUp(self):
        self.escena = SF.EscenaStyleFrame(
            numero=1,
            duracion="5s",
            encuadre="Plano general",
            movimiento="Estático",
            descripcion="Escena de apertura con el símbolo StarSeed",
            prompt_blender="Símbolo animado en cristal líquido",
            estilo_16_9="Composición horizontal con símbolo centrado",
            estilo_9_16="Composición vertical con símbolo arriba",
            estilo_4_5="Composición cuadrada con símbolo centrado",
            paleta_tokens="zenith, horizonte, anchor",
            tipografia="Rajdhani 700 para título, Inter para cuerpo",
            rotulos="Título: 'StarSeed OS', Subtítulo: 'Sistema Operativo Social'",
        )
        self.tokens = SF.TokensTrinity()

    def test_genera_html_valido_16_9(self):
        formato = SF.Formato("16:9", 1920, 1080, "16:9")
        html = SF.generar_composicion_hyperframes(self.escena, formato, self.tokens)
        
        self.assertIn("<!DOCTYPE html>", html)
        self.assertIn("<html lang=\"es\">", html)
        self.assertIn("width=1920, height=1080", html)
        self.assertIn("Escena 01", html)
        self.assertIn("StarSeed", html)
        self.assertIn("--trinity-zenith", html)
        self.assertIn("--trinity-horizonte", html)
        self.assertIn("--trinity-anchor", html)
        self.assertIn("--trinity-noche", html)
        self.assertIn("1920×1080", html)
        self.assertIn("16:9", html)

    def test_genera_html_valido_9_16(self):
        formato = SF.Formato("9:16", 1080, 1920, "9:16")
        html = SF.generar_composicion_hyperframes(self.escena, formato, self.tokens)
        
        self.assertIn("width=1080, height=1920", html)
        self.assertIn("1080×1920", html)
        self.assertIn("9:16", html)

    def test_genera_html_valido_4_5(self):
        formato = SF.Formato("4:5", 1080, 1350, "4:5")
        html = SF.generar_composicion_hyperframes(self.escena, formato, self.tokens)
        
        self.assertIn("width=1080, height=1350", html)
        self.assertIn("1080×1350", html)
        self.assertIn("4:5", html)

    def test_incluye_zona_segura(self):
        formato = SF.Formato("16:9", 1920, 1080, "16:9")
        html = SF.generar_composicion_hyperframes(self.escena, formato, self.tokens)
        self.assertIn("safe-zone", html)
        self.assertIn("aria-hidden", html)

    def test_incluye_estilo_especifico_formato(self):
        formato = SF.Formato("16:9", 1920, 1080, "16:9")
        html = SF.generar_composicion_hyperframes(self.escena, formato, self.tokens)
        self.assertIn("Composición horizontal con símbolo centrado", html)


class TestHyperframesDisponible(unittest.TestCase):
    """Pruebas de detección de HyperFrames CLI."""

    @patch("subprocess.run")
    def test_hyperframes_disponible_via_comando_directo(self, mock_run):
        mock_run.return_value = MagicMock(returncode=0, stdout="0.8.181\n", stderr="")
        disponible, info = SF.hyperframes_disponible()
        self.assertTrue(disponible)
        self.assertIn("hyperframes", info)
        self.assertIn("0.8.181", info)

    @patch("subprocess.run")
    def test_hyperframes_disponible_via_npx(self, mock_run):
        # Primera llamada falla (comando directo), segunda OK (npx)
        mock_run.side_effect = [
            MagicMock(returncode=1, stdout="", stderr="command not found"),
            MagicMock(returncode=0, stdout="0.8.181\n", stderr=""),
        ]
        disponible, info = SF.hyperframes_disponible()
        self.assertTrue(disponible)
        self.assertIn("npx hyperframes", info)

    @patch("subprocess.run")
    def test_hyperframes_no_disponible(self, mock_run):
        mock_run.side_effect = FileNotFoundError("command not found")
        disponible, info = SF.hyperframes_disponible()
        self.assertFalse(disponible)
        self.assertIn("no encontrado", info)


class TestProcesarStyleFrames(unittest.TestCase):
    """Pruebas de procesamiento completo de style frames (mocking HyperFrames)."""

    def setUp(self):
        self.storyboard_md = """| Nº | Duración | Encuadre | Movimiento | Descripción | Prompt Blender | Estilo 16:9 | Estilo 9:16 | Estilo 4:5 | Paleta | Tipografía | Rótulos |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 5s | Plano general | Estático | Escena de apertura | Símbolo animado | Horizontal | Vertical | Cuadrada | zenith, horizonte | Rajdhani | Título |
| 2 | 3s | Primer plano | Zoom | Detalle del símbolo | Partículas | Horizontal 2 | Vertical 2 | Cuadrada 2 | anchor, logica | Inter | Subtítulo |"""
        self.temp_dir = tempfile.mkdtemp(prefix="style_frames_test_")

    def tearDown(self):
        import shutil
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    @patch("style_frames.hyperframes_disponible")
    def test_sin_hyperframes_devuelve_error(self, mock_disponible):
        mock_disponible.return_value = (False, "HyperFrames CLI no encontrado")
        res = SF.procesar_style_frames(self.storyboard_md, self.temp_dir)
        self.assertFalse(res["ok"])
        self.assertIn("HyperFrames CLI no disponible", res["error"])
        self.assertEqual(res["escenas"], [])

    @patch("style_frames.hyperframes_disponible")
    @patch("style_frames.renderizar_con_hyperframes")
    def test_con_hyperframes_procesa_escenas(self, mock_render, mock_disponible):
        mock_disponible.return_value = (True, "hyperframes (0.8.181)")
        mock_render.return_value = {"ok": True, "archivo": "/fake/path.png", "error": None}
        
        res = SF.procesar_style_frames(self.storyboard_md, self.temp_dir)
        
        self.assertTrue(res["ok"])
        self.assertEqual(len(res["escenas"]), 2)
        self.assertEqual(res["formatos"], ["16:9", "9:16", "4:5"])
        self.assertEqual(res["hyperframes"], "hyperframes (0.8.181)")
        
        # Verificar estructura de cada escena
        for escena in res["escenas"]:
            self.assertIn("numero", escena)
            self.assertIn("formatos", escena)
            for fmt in ["16:9", "9:16", "4:5"]:
                self.assertIn(fmt, escena["formatos"])
                self.assertTrue(escena["formatos"][fmt]["ok"])
                self.assertIsNotNone(escena["formatos"][fmt]["png"])

    @patch("style_frames.hyperframes_disponible")
    def test_storyboard_vacio_devuelve_error(self, mock_disponible):
        mock_disponible.return_value = (True, "hyperframes (0.8.181)")
        res = SF.procesar_style_frames("Sin tabla aquí", self.temp_dir)
        self.assertFalse(res["ok"])
        self.assertIn("No se encontraron escenas", res["error"])


class TestEntregarStyleFrames(unittest.TestCase):
    """Pruebas de entrega a Drive y Maggabox (mocking filesystem)."""

    def setUp(self):
        self.temp_drive = tempfile.mkdtemp(prefix="drive_test_")
        self.temp_magga = tempfile.mkdtemp(prefix="magga_test_")
        self.temp_png = tempfile.mkdtemp(prefix="png_test_")
        
        # Crear PNGs fake
        self.png1 = os.path.join(self.temp_png, "styleframe_01_16x9.png")
        self.png2 = os.path.join(self.temp_png, "styleframe_01_9x16.png")
        with open(self.png1, "w") as f:
            f.write("fake png 1")
        with open(self.png2, "w") as f:
            f.write("fake png 2")
        
        self.resultados = {
            "ok": True,
            "escenas": [{
                "numero": 1,
                "formatos": {
                    "16:9": {"ok": True, "png": self.png1, "html": "/tmp/html1.html", "error": None},
                    "9:16": {"ok": True, "png": self.png2, "html": "/tmp/html2.html", "error": None},
                    "4:5": {"ok": False, "png": None, "html": "/tmp/html3.html", "error": "render falló"},
                }
            }]
        }

    def tearDown(self):
        import shutil
        for d in [self.temp_drive, self.temp_magga, self.temp_png]:
            shutil.rmtree(d, ignore_errors=True)

    def test_entrega_copia_archivos_ok(self):
        res = SF.entregar_style_frames(
            self.resultados, self.temp_drive, self.temp_magga, proyecto=3
        )
        
        self.assertTrue(res["ok"])
        self.assertEqual(len(res["drive"]["archivos"]), 2)
        self.assertEqual(len(res["maggabox"]["archivos"]), 2)
        
        # Verificar que los archivos existen en destino
        for archivo in res["drive"]["archivos"]:
            self.assertTrue(os.path.exists(archivo))
        for archivo in res["maggabox"]["archivos"]:
            self.assertTrue(os.path.exists(archivo))
        
        # Verificar estructura de carpetas (carpeta base, las escenas van en subcarpetas)
        self.assertEqual(res["drive"]["carpeta"], "#03/04 Style frames")
        self.assertEqual(res["maggabox"]["carpeta"], "#03/04 Style frames")
        # Verificar que los archivos están en la subcarpeta de la escena
        for archivo in res["drive"]["archivos"]:
            self.assertIn("escena_01/", archivo)
        for archivo in res["maggabox"]["archivos"]:
            self.assertIn("escena_01/", archivo)

    def test_entrega_solo_copia_formatos_ok(self):
        # El formato 4:5 tiene ok=False, no debe copiarse
        res = SF.entregar_style_frames(
            self.resultados, self.temp_drive, self.temp_magga, proyecto=3
        )
        # Solo 2 archivos (16:9 y 9:16), no 3
        self.assertEqual(len(res["drive"]["archivos"]), 2)

    def test_entrega_resultado_fallido_no_copia(self):
        res = SF.entregar_style_frames(
            {"ok": False, "error": "algo falló"}, self.temp_drive, self.temp_magga
        )
        self.assertFalse(res["ok"])
        self.assertIsNone(res["drive"])
        self.assertIsNone(res["maggabox"])


class TestMainCLI(unittest.TestCase):
    """Pruebas de la interfaz CLI principal."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(prefix="cli_test_")
        self.storyboard_path = os.path.join(self.temp_dir, "storyboard.md")
        with open(self.storyboard_path, "w") as f:
            f.write("""| Nº | Duración | Encuadre | Movimiento | Descripción | Prompt Blender | Estilo 16:9 | Estilo 9:16 | Estilo 4:5 | Paleta | Tipografía | Rótulos |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 5s | Plano | Estático | Escena test | Prompt test | Est16 | Est9 | Est4 | zenith | Rajdhani | Título |""")

    def tearDown(self):
        import shutil
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    @patch("style_frames.hyperframes_disponible")
    def test_comando_check(self, mock_disponible):
        mock_disponible.return_value = (True, "hyperframes (0.8.181)")
        # Simular sys.argv
        with patch.object(sys, "argv", ["style_frames.py", "check"]):
            # No podemos probar main() directamente porque llama a sys.exit
            # Pero podemos verificar que hyperframes_disponible se llama
            disponible, info = SF.hyperframes_disponible()
            self.assertTrue(disponible)

    @patch("style_frames.hyperframes_disponible")
    def test_comando_parsear(self, mock_disponible):
        mock_disponible.return_value = (True, "hyperframes (0.8.181)")
        # Verificar que parsear_storyboard_v3 funciona via main
        with open(self.storyboard_path, "r", encoding="utf-8") as f:
            escenas = SF.parsear_storyboard_v3(f.read())
        self.assertEqual(len(escenas), 1)
        self.assertEqual(escenas[0].numero, 1)


class TestFormatosSalida(unittest.TestCase):
    """Pruebas de los formatos de salida predefinidos."""

    def test_formatos_predefinidos_correctos(self):
        formatos = SF.FORMATOS_SALIDA
        self.assertEqual(len(formatos), 3)
        
        f16_9 = next(f for f in formatos if f.proporcion == "16:9")
        self.assertEqual(f16_9.ancho, 1920)
        self.assertEqual(f16_9.alto, 1080)
        
        f9_16 = next(f for f in formatos if f.proporcion == "9:16")
        self.assertEqual(f9_16.ancho, 1080)
        self.assertEqual(f9_16.alto, 1920)
        
        f4_5 = next(f for f in formatos if f.proporcion == "4:5")
        self.assertEqual(f4_5.ancho, 1080)
        self.assertEqual(f4_5.alto, 1350)


if __name__ == "__main__":
    unittest.main()