#!/usr/bin/env python3
"""Tests for style_frames.py — style frames de formato por escena con HyperFrames."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, AQUI)

import style_frames as SF


class TestFormatosObjetivo:
    """Los tres formatos de salida requeridos."""

    def test_formatos_definidos(self):
        assert hasattr(SF, "FORMATOS")
        assert isinstance(SF.FORMATOS, dict)
        assert "16:9" in SF.FORMATOS
        assert "9:16" in SF.FORMATOS
        assert "4:5" in SF.FORMATOS

    def test_formato_16_9(self):
        f = SF.FORMATOS["16:9"]
        assert f["width"] == 1920
        assert f["height"] == 1080
        assert f["aspect"] == "16:9"

    def test_formato_9_16(self):
        f = SF.FORMATOS["9:16"]
        assert f["width"] == 1080
        assert f["height"] == 1920
        assert f["aspect"] == "9:16"

    def test_formato_4_5(self):
        f = SF.FORMATOS["4:5"]
        assert f["width"] == 1080
        assert f["height"] == 1350
        assert f["aspect"] == "4:5"


class TestTokensTrinity:
    """Tokens de la marca Trinity Liquid Crystal."""

    def test_tokens_trinity_definidos(self):
        assert hasattr(SF, "TOKENS_TRINITY")
        assert isinstance(SF.TOKENS_TRINITY, dict)

    def test_token_zenith(self):
        assert "zenith" in SF.TOKENS_TRINITY
        assert SF.TOKENS_TRINITY["zenith"] == "#007FFF"

    def test_token_horizonte(self):
        assert "horizonte" in SF.TOKENS_TRINITY
        assert SF.TOKENS_TRINITY["horizonte"] == "#10B981"

    def test_token_logica(self):
        assert "logica" in SF.TOKENS_TRINITY
        assert SF.TOKENS_TRINITY["logica"] == "#FFBF00"

    def test_token_anchor(self):
        assert "anchor" in SF.TOKENS_TRINITY
        assert SF.TOKENS_TRINITY["anchor"] == "#DC143C"

    def test_token_noche(self):
        assert "noche" in SF.TOKENS_TRINITY
        assert SF.TOKENS_TRINITY["noche"] == "#0A0F1D"


class TestHyperFramesCLI:
    """Detección y uso del CLI de HyperFrames."""

    def test_cli_disponible_falso_si_no_existe(self):
        with patch("shutil.which", return_value=None):
            assert SF.hyperframes_disponible() is False

    def test_cli_disponible_verdadero_si_existe(self):
        with patch("shutil.which", return_value="/usr/local/bin/hyperframes"):
            assert SF.hyperframes_disponible() is True

    def test_version_cli(self):
        with patch("subprocess.run") as mock_run:
            mock_run.return_value = MagicMock(stdout="HyperFrames 1.2.3\n", returncode=0)
            version = SF.obtener_version_hyperframes()
            assert version == "1.2.3"

    def test_version_cli_fallo(self):
        with patch("subprocess.run", side_effect=FileNotFoundError()):
            version = SF.obtener_version_hyperframes()
            assert version is None


class TestEscenaStoryboard:
    """Parsing de escenas del storyboard v3."""

    def test_escena_desde_dict(self):
        data = {
            "numero": 1,
            "duracion": "5s",
            "encuadre": "Gran angular",
            "movimiento": "Cámara lenta hacia adelante",
            "descripcion": "Amanecer sobre la ciudad",
            "prompt_blender": "Escena 1: amanecer, ciudad, luz dorada",
            "style_frame": {
                "composicion": "Regla de tercios, horizonte en tercio inferior",
                "paleta": ["zenith", "horizonte"],
                "tipografia": "Rajdhani 700",
                "rotulos": "Título: 'Nuevo amanecer'",
            },
        }
        escena = SF.EscenaStoryboard.from_dict(data)
        assert escena.numero == 1
        assert escena.duracion == "5s"
        assert escena.style_frame is not None
        assert "composicion" in escena.style_frame

    def test_escena_sin_style_frame(self):
        data = {
            "numero": 2,
            "duracion": "3s",
            "encuadre": "Primer plano",
            "movimiento": "Estático",
            "descripcion": "Detalle de una mano",
            "prompt_blender": "Escena 2: mano, detalle",
        }
        escena = SF.EscenaStoryboard.from_dict(data)
        assert escena.style_frame is None


class TestGeneracionStyleFrames:
    """Generación de style frames con HyperFrames."""

    def test_comando_hyperframes_render(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            escena = SF.EscenaStoryboard(
                numero=1,
                duracion="5s",
                encuadre="Gran angular",
                movimiento="Cámara lenta",
                descripcion="Test",
                prompt_blender="Test prompt",
                style_frame={
                    "composicion": "Centrada",
                    "paleta": ["zenith", "noche"],
                    "tipografia": "Rajdhani",
                    "rotulos": "Test",
                },
            )
            cmd = SF.construir_comando_hyperframes(escena, "16:9", tmpdir)
            assert "hyperframes" in cmd[0]
            assert "--format" in cmd
            assert "16:9" in cmd
            assert "--output" in cmd

    def test_generar_todos_formatos(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            escena = SF.EscenaStoryboard(
                numero=1,
                duracion="5s",
                encuadre="Gran angular",
                movimiento="Cámara lenta",
                descripcion="Test",
                prompt_blender="Test prompt",
                style_frame={
                    "composicion": "Centrada",
                    "paleta": ["zenith", "noche"],
                    "tipografia": "Rajdhani",
                    "rotulos": "Test",
                },
            )
            with patch.object(SF, "hyperframes_disponible", return_value=False):
                resultados = SF.generar_style_frames_escena(escena, tmpdir)
                assert resultados["ok"] is False
                assert "hyperframes no disponible" in resultados["error"].lower()

    def test_generar_escena_sin_style_frame(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            escena = SF.EscenaStoryboard(
                numero=2,
                duracion="3s",
                encuadre="Primer plano",
                movimiento="Estático",
                descripcion="Detalle",
                prompt_blender="Prompt",
            )
            resultados = SF.generar_style_frames_escena(escena, tmpdir)
            assert resultados["ok"] is False
            assert "sin style frame" in resultados["error"].lower()


class TestEntregaMAT1201B:
    """Entrega en formato MAT1201B (Drive + Maggabox)."""

    def test_estructura_entrega(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            escena = SF.EscenaStoryboard(
                numero=1,
                duracion="5s",
                encuadre="Gran angular",
                movimiento="Cámara lenta",
                descripcion="Test",
                prompt_blender="Test",
                style_frame={"composicion": "Centrada", "paleta": ["zenith"]},
            )
            # Simular archivos generados
            for fmt in ["16:9", "9:16", "4:5"]:
                fmt_dir = Path(tmpdir) / fmt
                fmt_dir.mkdir()
                (fmt_dir / f"escena_01_{fmt.replace(':', 'x')}.png").write_bytes(b"fake png")

            entrega = SF.preparar_entrega_mat1201b(1, tmpdir, "drive_base", "maggabox_base")
            assert "drive" in entrega
            assert "maggabox" in entrega
            assert "16:9" in entrega["drive"]
            assert "9:16" in entrega["drive"]
            assert "4:5" in entrega["drive"]


class TestProcesamientoStoryboard:
    """Procesamiento completo del storyboard v3."""

    def test_parsear_storyboard_v3(self):
        markdown = """
| Nº | Duración | Encuadre | Movimiento | Descripción | Prompt Blender | Style Frame |
|---|---|---|---|---|---|---|
| 1 | 5s | Gran angular | Cámara lenta | Amanecer | Prompt 1 | Composición: Centrada; Paleta: zenith, noche; Tipografía: Rajdhani; Rótulos: Título |
| 2 | 3s | Primer plano | Estático | Detalle mano | Prompt 2 | Composición: Regla de tercios; Paleta: horizonte, logica; Tipografía: Inter; Rótulos: Subtítulo |
"""
        escenas = SF.parsear_storyboard_v3(markdown)
        assert len(escenas) == 2
        assert escenas[0].numero == 1
        assert escenas[0].style_frame is not None
        assert "zenith" in escenas[0].style_frame["paleta"]
        assert escenas[1].style_frame["paleta"] == ["horizonte", "logica"]


class TestMainCLI:
    """Interfaz de línea de comandos."""

    def test_main_parsear(self, capsys):
        markdown = "| Nº | Duración | Encuadre | Movimiento | Descripción | Prompt Blender | Style Frame |\n|---|---|---|---|---|---|---|\n| 1 | 5s | Test | Test | Test | Test | Composición: Test; Paleta: zenith; Tipografía: Rajdhani; Rótulos: Test |"
        with tempfile.NamedTemporaryFile(mode="w", suffix=".md", delete=False) as f:
            f.write(markdown)
            f.flush()
            try:
                sys.argv = ["style_frames.py", "parsear", f.name]
                SF.main()
                out = capsys.readouterr().out
                assert "zenith" in out
            finally:
                os.unlink(f.name)

    def test_main_hyperframes_sin_cli(self, capsys):
        with patch.object(SF, "hyperframes_disponible", return_value=False):
            sys.argv = ["style_frames.py", "hyperframes", "[]", "/tmp/out", "4"]
            SF.main()
            out = capsys.readouterr().out
            assert "hyperframes no disponible" in out.lower()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])