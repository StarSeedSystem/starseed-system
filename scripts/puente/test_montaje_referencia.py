#!/usr/bin/env python3
"""Tests para montaje_referencia.py (TPR1201C).

Pruebas sin red: se mockea ffmpeg y se verifica la construcción de comandos
y la lógica de decisión (bloques, cápsulas 9:16, intro canónica ≥ 60 s).
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch, MagicMock, call

import pytest

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)

import montaje_referencia as MR


# ─────────────────────────────── fixtures ───────────────────────────────

@pytest.fixture
def tmp_workspace():
    with tempfile.TemporaryDirectory(prefix="montaje-test-") as tmp:
        yield Path(tmp)


@pytest.fixture
def animaticas_dir(tmp_workspace):
    """Crea estructura de animáticas de prueba (salida de 04 Bocetos)."""
    d = tmp_workspace / "04" / "material" / "animaticas"
    d.mkdir(parents=True)
    # 6 escenas horizontales 16:9 (960x540)
    for i in range(1, 7):
        mp4 = d / f"esc{i:02d}.mp4"
        mp4.write_bytes(b"fake mp4 content")
    # 2 escenas verticales 9:16 (540x960) para cápsulas
    for i in range(7, 9):
        mp4 = d / f"esc{i:02d}.mp4"
        mp4.write_bytes(b"fake mp4 content")
    # lista.txt para concat
    lista = d / "lista.txt"
    lista.write_text("\n".join(f"file 'esc{i:02d}.mp4'" for i in range(1, 7)))
    return d


@pytest.fixture
def referencias_dir(tmp_workspace):
    """Crea tarjetas y rótulos de prueba (salida de 05 Referencias)."""
    d = tmp_workspace / "05" / "material"
    tarjetas = d / "tarjetas"
    rotulos = d / "rotulos"
    tarjetas.mkdir(parents=True)
    rotulos.mkdir(parents=True)
    # tarjetas 16:9, 9:16, 4:5
    for i in range(1, 4):
        for fmt in ("16x9", "9x16", "4x5"):
            (tarjetas / f"R{i:02d}_{fmt}.png").write_bytes(b"fake png")
    # rótulos con transparencia
    for i in range(1, 4):
        (rotulos / f"R{i:02d}_rotulo.png").write_bytes(b"fake png")
    return d


@pytest.fixture
def guion_aprobado(tmp_workspace):
    """Línea de tiempo del guion aprobado (etapa 01)."""
    d = tmp_workspace / "01" / "material"
    d.mkdir(parents=True)
    guion = d / "guion.json"
    data = {
        "bloques": [
            {"id": "B1", "titulo": "Semilla", "escenas": ["esc01", "esc02"], "duracion_estimada_s": 45},
            {"id": "B2", "titulo": "Fruto y Cosecha", "escenas": ["esc03", "esc04", "esc05"], "duracion_estimada_s": 75},
            {"id": "B3", "titulo": "Mente Digital", "escenas": ["esc06", "esc07", "esc08"], "duracion_estimada_s": 90},
        ],
        "capsulas_9x16": [
            {"id": "C1", "titulo": "Gancho Semilla", "escenas": ["esc01"], "duracion_objetivo_s": 30},
            {"id": "C2", "titulo": "Corazón Fruto", "escenas": ["esc03", "esc04"], "duracion_objetivo_s": 55},
            {"id": "C3", "titulo": "Cierre Mente", "escenas": ["esc06", "esc07", "esc08"], "duracion_objetivo_s": 65},
        ],
        "intro_canonica": "escena1-v4.mp4",  # 29.6 s
    }
    guion.write_text(json.dumps(data, ensure_ascii=False))
    return guion


@pytest.fixture
def intro_canonica(tmp_workspace):
    """Intro canónica «Génesis del símbolo» (29.6 s, 1920x1080)."""
    d = tmp_workspace / "identidad" / "intro"
    d.mkdir(parents=True)
    mp4 = d / "escena1-v4.mp4"
    mp4.write_bytes(b"fake intro mp4")
    return mp4


# ─────────────────────────────── tests PURAS (sin ffmpeg) ───────────────────────────────

def test_duracion_intro_canonica():
    """La intro canónica dura 29.6 s (constante del diseño)."""
    assert MR.DURACION_INTRO == 29.6


def test_umbral_intro():
    """Piezas ≥ 60 s llevan intro canónica delante."""
    assert MR.UMBRAL_INTRO_S == 60
    assert MR.debe_llevar_intro(59.9) is False
    assert MR.debe_llevar_intro(60.0) is True
    assert MR.debe_llevar_intro(120) is True


def test_escalar_a_9x16():
    """Escalado de 16:9 a 9:16 con letterbox/pillarbox según modo."""
    # Modo "cover": recorta arriba/abajo para llenar 9:16
    vf = MR.filtro_escalar_9x16("cover")
    assert "crop=" in vf or "scale=" in vf
    # Modo "contain": letterbox (bandas negras)
    vf = MR.filtro_escalar_9x16("contain")
    assert "scale=" in vf
    assert "pad=" in vf or "setsar=" in vf


def test_construir_comando_concat_horizontal(animaticas_dir):
    """Comando ffmpeg para concatenar animáticas 16:9."""
    lista = animaticas_dir / "lista.txt"
    salida = animaticas_dir / "montaje_16x9.mp4"
    cmd = MR.comando_concat(lista, salida)
    assert cmd[0] == "ffmpeg"
    assert "-f" in cmd and "concat" in cmd
    assert "-safe" in cmd and "0" in cmd
    assert "-i" in cmd
    assert str(lista) in cmd
    assert "-c" in cmd and "copy" in cmd
    assert str(salida) in cmd


def test_construir_comando_bloque_con_referencias(animaticas_dir, referencias_dir, guion_aprobado):
    """Comando para un bloque: animáticas + tarjetas/rótulos superpuestos."""
    guion = json.loads(guion_aprobado.read_text())
    bloque = guion["bloques"][0]  # B1: 45 s, 2 escenas
    cmd = MR.comando_bloque(
        bloque=bloque,
        animaticas_dir=animaticas_dir,
        referencias_dir=referencias_dir,
        salida=Path("/tmp/bloque_B1.mp4"),
        intro_path=None,  # < 60 s, sin intro
    )
    # Debe incluir inputs de animáticas y overlays de tarjetas/rótulos
    assert "ffmpeg" == cmd[0]
    assert any(".mp4" in c for c in cmd)
    assert any(".png" in c for c in cmd)
    assert "-filter_complex" in cmd


def test_construir_comando_bloque_con_intro(animaticas_dir, referencias_dir, guion_aprobado, intro_canonica):
    """Bloque ≥ 60 s: comando incluye intro canónica al principio."""
    guion = json.loads(guion_aprobado.read_text())
    bloque = guion["bloques"][1]  # B2: 75 s → con intro
    cmd = MR.comando_bloque(
        bloque=bloque,
        animaticas_dir=animaticas_dir,
        referencias_dir=referencias_dir,
        salida=Path("/tmp/bloque_B2.mp4"),
        intro_path=intro_canonica,
    )
    assert "ffmpeg" == cmd[0]
    # La intro debe estar como primer input
    assert str(intro_canonica) in cmd
    # filter_complex debe concatenar intro + bloque
    fc_idx = cmd.index("-filter_complex")
    filter_graph = cmd[fc_idx + 1]
    assert "concat" in filter_graph.lower() or "[0:v]" in filter_graph


def test_construir_comando_capsula_9x16(animaticas_dir, referencias_dir, guion_aprobado, intro_canonica):
    """Cápsula 9:16: escalado vertical + intro si ≥ 60 s."""
    guion = json.loads(guion_aprobado.read_text())
    capsula = guion["capsulas_9x16"][0]  # C1: 30 s, sin intro
    cmd = MR.comando_capsula(
        capsula=capsula,
        animaticas_dir=animaticas_dir,
        referencias_dir=referencias_dir,
        salida=Path("/tmp/capsula_C1.mp4"),
        intro_path=None,
    )
    assert "ffmpeg" == cmd[0]
    fc_idx = cmd.index("-filter_complex")
    filter_graph = cmd[fc_idx + 1]
    # Debe escalar a 1080x1920 (9:16)
    assert "1080" in filter_graph and "1920" in filter_graph
    # C1 dura 30 s → sin intro
    assert str(intro_canonica) not in cmd


def test_construir_comando_capsula_9x16_con_intro(animaticas_dir, referencias_dir, guion_aprobado, intro_canonica):
    """Cápsula ≥ 60 s (C3: 65 s) lleva intro canónica escalada a 9:16."""
    guion = json.loads(guion_aprobado.read_text())
    capsula = guion["capsulas_9x16"][2]  # C3: 65 s → con intro
    cmd = MR.comando_capsula(
        capsula=capsula,
        animaticas_dir=animaticas_dir,
        referencias_dir=referencias_dir,
        salida=Path("/tmp/capsula_C3.mp4"),
        intro_path=intro_canonica,
    )
    assert "ffmpeg" == cmd[0]
    assert str(intro_canonica) in cmd
    fc_idx = cmd.index("-filter_complex")
    filter_graph = cmd[fc_idx + 1]
    # Intro escalada a 9:16
    assert "1080" in filter_graph and "1920" in filter_graph


def test_parsear_guion(guion_aprobado):
    """Parseo del JSON del guion aprobado."""
    bloques, capsulas, intro = MR.parsear_guion(guion_aprobado)
    assert len(bloques) == 3
    assert bloques[0]["id"] == "B1"
    assert bloques[1]["duracion_estimada_s"] == 75
    assert len(capsulas) == 3
    assert capsulas[2]["id"] == "C3"
    assert intro == "escena1-v4.mp4"


# ─────────────────────────────── tests con ffmpeg mockeado ───────────────────────────────

@patch("montaje_referencia.subprocess.run")
def test_ejecutar_montaje_bloques(mock_run, tmp_workspace, animaticas_dir, referencias_dir, guion_aprobado, intro_canonica):
    """Ejecución completa: 3 bloques + 3 cápsulas."""
    mock_run.return_value = MagicMock(returncode=0, stdout="", stderr="")

    guion = json.loads(guion_aprobado.read_text())
    intro_path = intro_canonica

    MR.montar_bloques(
        bloques=guion["bloques"],
        animaticas_dir=animaticas_dir,
        referencias_dir=referencias_dir,
        salida_dir=tmp_workspace / "bloques",
        intro_path=intro_path,
    )
    MR.montar_capsulas(
        capsulas=guion["capsulas_9x16"],
        animaticas_dir=animaticas_dir,
        referencias_dir=referencias_dir,
        salida_dir=tmp_workspace / "capsulas",
        intro_path=intro_path,
    )

    # 3 bloques + 3 cápsulas = 6 llamadas a ffmpeg
    assert mock_run.call_count == 6
    for c in mock_run.call_args_list:
        args = c[0][0]
        assert args[0] == "ffmpeg"
        assert "-y" in args  # sobrescribir


@patch("montaje_referencia.subprocess.run")
def test_ffmpeg_fallo_propaga_error(mock_run, tmp_workspace, animaticas_dir, referencias_dir, guion_aprobado):
    """Si ffmpeg falla, se lanza excepción con detalle."""
    mock_run.return_value = MagicMock(returncode=1, stderr="Error: Invalid data found")

    guion = json.loads(guion_aprobado.read_text())
    with pytest.raises(RuntimeError, match="ffmpeg falló"):
        MR.montar_bloques(
            bloques=guion["bloques"][:1],
            animaticas_dir=animaticas_dir,
            referencias_dir=referencias_dir,
            salida_dir=tmp_workspace / "bloques",
            intro_path=None,
        )


def test_salida_esperada_bloques(tmp_workspace, animaticas_dir, referencias_dir, guion_aprobado, intro_canonica):
    """Verifica nombres de archivo de salida esperados."""
    guion = json.loads(guion_aprobado.read_text())
    salidas = MR.nombres_salida_bloques(guion["bloques"], tmp_workspace / "bloques")
    assert len(salidas) == 3
    assert salidas[0].name == "bloque_B1.mp4"
    assert salidas[1].name == "bloque_B2.mp4"
    assert salidas[2].name == "bloque_B3.mp4"


def test_salida_esperada_capsulas(tmp_workspace, animaticas_dir, referencias_dir, guion_aprobado, intro_canonica):
    """Verifica nombres de archivo de salida esperados para cápsulas 9:16."""
    guion = json.loads(guion_aprobado.read_text())
    salidas = MR.nombres_salida_capsulas(guion["capsulas_9x16"], tmp_workspace / "capsulas")
    assert len(salidas) == 3
    assert salidas[0].name == "capsula_C1_9x16.mp4"
    assert salidas[1].name == "capsula_C2_9x16.mp4"
    assert salidas[2].name == "capsula_C3_9x16.mp4"


def test_resumen_montaje(tmp_workspace, animaticas_dir, referencias_dir, guion_aprobado, intro_canonica):
    """Resumen textual del montaje para el índice LEEME.md."""
    guion = json.loads(guion_aprobado.read_text())
    resumen = MR.resumen_montaje(
        bloques=guion["bloques"],
        capsulas=guion["capsulas_9x16"],
        intro_path=intro_canonica,
    )
    assert "3 bloques" in resumen
    assert "3 cápsulas 9:16" in resumen
    assert "intro canónica" in resumen
    assert "B2 (75 s) → con intro" in resumen
    assert "B3 (90 s) → con intro" in resumen
    assert "C3 (65 s) → con intro" in resumen
    assert "C1 (30 s) → sin intro" in resumen


# ─────────────────────────────── test de integración (CLI) ───────────────────────────────

@patch("montaje_referencia.subprocess.run")
def test_main_cli(mock_run, tmp_workspace, animaticas_dir, referencias_dir, guion_aprobado, intro_canonica, capsys):
    """CLI: montaje_referencia.py <guion.json> <animaticas> <referencias> <salida> [--intro <path>]."""
    mock_run.return_value = MagicMock(returncode=0, stdout="", stderr="")

    guion = json.loads(guion_aprobado.read_text())
    # Crear estructura esperada por el CLI
    base = tmp_workspace / "taller" / "PAZ1202" / "03" / "3"
    for p in ["04/material/animaticas", "05/material/tarjetas", "05/material/rotulos", "01/material"]:
        (base / p).mkdir(parents=True)
    # Copiar datos de prueba
    import shutil
    for f in animaticas_dir.glob("*.mp4"):
        shutil.copy(f, base / "04/material/animaticas" / f.name)
    for f in (animaticas_dir / "lista.txt").glob("*"):
        shutil.copy(f, base / "04/material/animaticas" / f.name)
    for f in referencias_dir.glob("tarjetas/*.png"):
        shutil.copy(f, base / "05/material/tarjetas" / f.name)
    for f in referencias_dir.glob("rotulos/*.png"):
        shutil.copy(f, base / "05/material/rotulos" / f.name)
    shutil.copy(guion_aprobado, base / "01/material/guion.json")
    # Intro canónica
    intro_dir = tmp_workspace / "identidad" / "intro"
    intro_dir.mkdir(parents=True)
    shutil.copy(intro_canonica, intro_dir / "escena1-v4.mp4")

    # Simular argv
    test_argv = [
        "montaje_referencia.py",
        str(base / "01/material/guion.json"),
        str(base / "04/material/animaticas"),
        str(base / "05/material"),
        str(tmp_workspace / "salida_montaje"),
        "--intro", str(intro_dir / "escena1-v4.mp4"),
    ]
    with patch.object(sys, "argv", test_argv):
        MR.main()

    out = capsys.readouterr().out
    assert "Montaje de referencia completado" in out
    assert "bloques" in out.lower()
    assert "cápsulas" in out.lower()


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
