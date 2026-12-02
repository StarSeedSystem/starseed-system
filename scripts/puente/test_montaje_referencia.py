#!/usr/bin/env python3
"""test_montaje_referencia.py — pruebas para montaje_referencia.py (TPR1201C)"""
from __future__ import annotations
import json
import os
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence
from unittest.mock import MagicMock, patch
import pytest

@dataclass
class Tiempo:
    segundo: float
    imagen: str
    texto: str

@pytest.fixture
def rutas_test(tmp_path: Path) -> dict:
    rutas = {"escenas": tmp_path / "escenas", "resultados": tmp_path / "resultados"}
    for d in rutas.values(): d.mkdir(parents=True, exist_ok=True)
    return {k: str(v) for k, v in rutas.items()}

@pytest.fixture
def guion_aprobado() -> Sequence:
    return [Tiempo(0.0, "logo", "Bienvenido"), Tiempo(5.0, "c1", "Cap1"), Tiempo(10.0, "c2", "Cap2")]

class TestMontajeReferencia:
    def test_crear_bloques_de_montaje_construye_estructura(self, guion_aprobado: Sequence) -> None:
        from montaje_referencia import crear_bloques_de_montaje, BloqueMontaje
        bloques = crear_bloques_de_montaje(guion_aprobado, 60)
        assert len(bloques) == 4
        assert all(isinstance(b, BloqueMontaje) for b in bloques)
        assert bloques[0].nombre == "pelicula_completa"
        assert bloques[0].formatos == ["16:9"]
        assert bloques[1].nombre == "capsula_1"
        assert bloques[1].formatos == ["9:16"]

    def test_fusionar_con_ffmpeg_crea_video_valido(self, rutas_test: dict) -> None:
        from montaje_referencia import fusionar_con_ffmpeg
        with patch.object(subprocess, 'run') as mock_run:
            mock_run.return_value = MagicMock(returncode=0, stdout=b"", stderr=b"")
            csv_lista = os.path.join(rutas_test["resultados"], "lista.txt")
            with open(csv_lista, "w") as f:
                f.write(f"file '{rutas_test['escenas']}/esc01.mp4'\n")
            resultado = fusionar_con_ffmpeg(rutas_test["resultados"], csv_lista, "mp4", 60)
            assert resultado["exitos"] == 1
            assert resultado["ruta"].endswith("montaje.mp4")

    def test_anadir_intro_si_duracion_gte_60(self, rutas_test: dict) -> None:
        from montaje_referencia import anadir_intro_si_duracion_gte_60
        with patch.object(subprocess, 'run') as mock_run:
            mock_run.return_value = MagicMock(returncode=0, stdout=b"", stderr=b"")
            resultado = anadir_intro_si_duracion_gte_60(
                os.path.join(rutas_test["resultados"], "intro.mp4"),
                os.path.join(rutas_test["resultados"], "main.mp4"),
                os.path.join(rutas_test["resultados"], "salida.mp4"), 60)
            assert resultado["exitos"] == 1

    def test_crear_capsulas_9x16_corta_de_mas_de_60s_tiene_intro(self, rutas_test: dict) -> None:
        from montaje_referencia import crear_capsulas_9x16
        with patch.object(subprocess, 'run') as mock_run:
            mock_run.return_value = MagicMock(returncode=0, stdout=b"", stderr=b"")
            main_path = os.path.join(rutas_test["resultados"], "main.mp4")
            with open(main_path, 'w') as f: f.write('dummy')
            salidas = crear_capsulas_9x16(main_path, [52, 48, 35], rutas_test["resultados"])
            for salida in salidas:
                assert salida.endswith(".mp4")

class TestFormatosSalida:
    def test_pelicula_completa_formato_16x9_con_intro_cuando_duracion_gte_60(self) -> None:
        from montaje_referencia import crear_bloques_de_montaje, Tiempo
        guion_largo = [Tiempo(0.0, "i", "i"), Tiempo(60.0, "c", "c")]
        bloques = crear_bloques_de_montaje(guion_largo, 70)
        assert bloques[0].tiene_intro is True
        assert "16:9" in bloques[0].formatos

    def test_capsulas_9x16_solo_formato_vertical(self, guion_aprobado: Sequence) -> None:
        from montaje_referencia import crear_bloques_de_montaje
        bloques = crear_bloques_de_montaje(guion_aprobado, 60)
        capsulas = [b for b in bloques if "capsula" in b.nombre]
        assert len(capsulas) == 3
        for c in capsulas: assert c.formatos == ["9:16"]

    def test_capsula_menor_de_60s_no_tiene_intro(self, guion_aprobado: Sequence) -> None:
        from montaje_referencia import crear_bloques_de_montaje
        bloques = crear_bloques_de_montaje(guion_aprobado, 60)
        for c in [b for b in bloques if "capsula" in b.nombre]:
            assert c.tiene_intro is False

class TestGuionEntrada:
    def test_crear_bloques_a_partir_de_dict_json(self, rutas_test: dict) -> None:
        from montaje_referencia import crear_bloques_de_montaje, Tiempo
        guion_path = os.path.join(rutas_test["resultados"], "guion.json")
        guion_data = {"tiempos": [{"segundo": 0.0, "imagen": "i", "texto": "t"}]}
        with open(guion_path, "w") as f: json.dump(guion_data, f)
        with open(guion_path, encoding="utf-8") as f: data = json.load(f)
        guion = [Tiempo(**t) for t in data.get("tiempos", [])]
        bloques = crear_bloques_de_montaje(guion, 60)
        assert len(bloques) == 4