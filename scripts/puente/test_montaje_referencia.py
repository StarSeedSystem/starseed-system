"""TPR1201C: montaje de referencia por bloques y cápsulas 9:16 con ffmpeg (sin red, sin Higgsfield)."""
import json
import os
import tempfile
import unittest
from unittest import mock

import montaje_referencia as M


class MontajeReferencia(unittest.TestCase):
    """Pruebas puras de la lógica de montaje (sin ffmpeg real)."""

    def test_intro_canonica_datos(self):
        """La intro canónica 'Génesis del símbolo' tiene 29.6 s y se usa en piezas ≥ 60 s."""
        intro = M.INTRO_CANONICA
        self.assertEqual(intro["duracion_s"], 29.6)
        self.assertEqual(intro["archivo"], "escena1-v4.mp4")
        self.assertTrue(intro["con_sonido"])

    def test_decidir_intro_segun_duracion(self):
        """Piezas de 60 s o más llevan la intro; las menores no."""
        self.assertFalse(M.debe_llevar_intro(59.9))
        self.assertTrue(M.debe_llevar_intro(60.0))
        self.assertTrue(M.debe_llevar_intro(120.0))
        self.assertFalse(M.debe_llevar_intro(30.0))
        self.assertFalse(M.debe_llevar_intro(45.0))

    def test_bloques_desde_linea_tiempo(self):
        """De la línea de tiempo del guion se extraen bloques con inicio, fin y escenas."""
        linea = [
            {"bloque": "A", "inicio_s": 0, "fin_s": 180, "escenas": ["esc01", "esc02", "esc03"]},
            {"bloque": "B", "inicio_s": 180, "fin_s": 360, "escenas": ["esc04", "esc05"]},
            {"bloque": "C", "inicio_s": 360, "fin_s": 510, "escenas": ["esc06"]},
        ]
        bloques = M.bloques_desde_linea_tiempo(linea)
        self.assertEqual(len(bloques), 3)
        self.assertEqual(bloques[0].duracion_s, 180)
        self.assertEqual(bloques[1].duracion_s, 180)
        self.assertEqual(bloques[2].duracion_s, 150)

    def test_capsulas_9x16_desde_bloques(self):
        """Tres cápsulas 9:16 derivadas de los bloques (una por acto/fase)."""
        bloques = [
            M.Bloque(id="A", inicio_s=0, fin_s=180, escenas=[], fase="semilla"),
            M.Bloque(id="B", inicio_s=180, fin_s=360, escenas=[], fase="fruto"),
            M.Bloque(id="C", inicio_s=360, fin_s=510, escenas=[], fase="mente"),
        ]
        capsulas = M.capsulas_9x16_desde_bloques(bloques, max_duracion_s=60)
        self.assertEqual(len(capsulas), 3)
        for c in capsulas:
            self.assertEqual(c.aspecto, "9:16")
            self.assertLessEqual(c.duracion_s, 60)

    def test_comando_ffmpeg_concat_con_intro(self):
        """Comando ffmpeg para concatenar intro + bloques con filtros de escala 9:16."""
        with tempfile.TemporaryDirectory() as d:
            intro = os.path.join(d, "intro.mp4")
            bloque = os.path.join(d, "bloque_A.mp4")
            salida = os.path.join(d, "montaje_A.mp4")
            open(intro, "w").close()
            open(bloque, "w").close()

            cmd = M.comando_ffmpeg_concat([intro, bloque], salida, aspecto="9:16")
            self.assertIn("ffmpeg", cmd[0])
            self.assertIn("-filter_complex", " ".join(cmd))
            self.assertIn("scale=1080:1920", " ".join(cmd))  # 9:16
            self.assertIn(salida, cmd)

    def test_comando_ffmpeg_concat_sin_intro(self):
        """Comando ffmpeg para bloques cortos SIN intro."""
        with tempfile.TemporaryDirectory() as d:
            bloque = os.path.join(d, "bloque_corto.mp4")
            salida = os.path.join(d, "capsula.mp4")
            open(bloque, "w").close()

            cmd = M.comando_ffmpeg_concat([bloque], salida, aspecto="9:16", con_intro=False)
            self.assertIn("ffmpeg", cmd[0])
            self.assertNotIn("intro", " ".join(cmd))

    def test_comando_ffmpeg_escala_16x9(self):
        """Montaje de referencia 16:9 usa escala 1920x1080."""
        with tempfile.TemporaryDirectory() as d:
            archivos = [os.path.join(d, f"b{i}.mp4") for i in range(2)]
            for a in archivos:
                open(a, "w").close()
            salida = os.path.join(d, "montaje_16x9.mp4")

            cmd = M.comando_ffmpeg_concat(archivos, salida, aspecto="16:9")
            self.assertIn("scale=1920:1080", " ".join(cmd))

    def test_lista_concat_para_ffmpeg(self):
        """Archivo lista.txt para concat demuxer de ffmpeg."""
        with tempfile.TemporaryDirectory() as d:
            archivos = [os.path.join(d, f"a{i}.mp4") for i in range(3)]
            for a in archivos:
                open(a, "w").close()
            lista = M.crear_lista_concat(archivos, d)
            self.assertTrue(os.path.exists(lista))
            with open(lista, encoding="utf-8") as f:
                contenido = f.read()
            self.assertEqual(contenido.count("file '"), 3)

    def test_montaje_referencia_por_bloque_estructura(self):
        """Estructura del resultado: montajes 16:9 por bloque + 3 cápsulas 9:16."""
        with tempfile.TemporaryDirectory() as d:
            # Simular estructura de carpetas del taller
            animaticas = os.path.join(d, "04", "material", "animaticas")
            tarjetas = os.path.join(d, "05", "material", "tarjetas")
            rotulos = os.path.join(d, "05", "material", "rotulos")
            os.makedirs(animaticas, exist_ok=True)
            os.makedirs(tarjetas, exist_ok=True)
            os.makedirs(rotulos, exist_ok=True)

            # Crear archivos ficticios
            for esc in ["esc01", "esc02", "esc03"]:
                open(os.path.join(animaticas, f"{esc}.mp4"), "w").close()
            for esc in ["esc01", "esc02"]:
                open(os.path.join(tarjetas, f"{esc}_16x9.png"), "w").close()
                open(os.path.join(rotulos, f"{esc}_rotulo.png"), "w").close()

            linea_tiempo = [
                {"bloque": "A", "inicio_s": 0, "fin_s": 180, "escenas": ["esc01", "esc02", "esc03"]},
                {"bloque": "B", "inicio_s": 180, "fin_s": 300, "escenas": ["esc04", "esc05"]},
            ]
            intro_path = os.path.join(d, "intro", "escena1-v4.mp4")
            os.makedirs(os.path.dirname(intro_path), exist_ok=True)
            open(intro_path, "w").close()

            # La función principal debe devolver la estructura esperada
            res = M.planificar_montaje(
                base_taller=d,
                linea_tiempo=linea_tiempo,
                intro_path=intro_path,
                salida_base=os.path.join(d, "08", "material"),
            )
            self.assertTrue(hasattr(res, "montajes_16x9"))
            self.assertTrue(hasattr(res, "capsulas_9x16"))
            self.assertEqual(len(res.montajes_16x9), 2)
            self.assertEqual(len(res.capsulas_9x16), 3)

    def test_sin_higgsfield(self):
        """Nada de Higgsfield en el montaje de referencia."""
        self.assertFalse(M.USA_HIGGSFIELD)


class IntegracionFFmpeg(unittest.TestCase):
    """Pruebas de integración con ffmpeg (mock)."""

    @mock.patch("subprocess.run")
    def test_ejecutar_montaje_llama_ffmpeg(self, mock_run):
        """El montaje ejecuta ffmpeg con los parámetros correctos."""
        mock_run.return_value = mock.Mock(returncode=0, stdout="", stderr="")
        with tempfile.TemporaryDirectory() as d:
            archivos = [os.path.join(d, f"b{i}.mp4") for i in range(2)]
            for a in archivos:
                open(a, "w").close()
            salida = os.path.join(d, "out.mp4")
            M.ejecutar_ffmpeg_concat(archivos, salida, aspecto="9:16")
            mock_run.assert_called_once()
            args = mock_run.call_args[0][0]
            self.assertIn("ffmpeg", args[0])
            self.assertIn("-filter_complex", " ".join(args))

    @mock.patch("subprocess.run")
    def test_ffmpeg_falla_lanza_excepcion(self, mock_run):
        """Si ffmpeg falla, se lanza excepción con el stderr."""
        mock_run.return_value = mock.Mock(returncode=1, stderr="error de codec")
        with tempfile.TemporaryDirectory() as d:
            open(os.path.join(d, "a.mp4"), "w").close()
            with self.assertRaises(RuntimeError) as ctx:
                M.ejecutar_ffmpeg_concat([os.path.join(d, "a.mp4")], os.path.join(d, "out.mp4"))
            self.assertIn("ffmpeg", str(ctx.exception).lower())


if __name__ == "__main__":
    unittest.main()
