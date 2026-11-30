#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para deploy/nodo/higgsfield-guardia.sh (HGF1129B).
Usa binarios falsos (echo) y directorios temporales; nunca el binario real.
"""
from __future__ import annotations
import json, os, subprocess, tempfile, shutil
from pathlib import Path

import pytest

GUARDIA = Path(__file__).parent.parent.parent / "deploy" / "nodo" / "higgsfield-guardia.sh"


def _escribir_aprobaciones(dir_tmp: Path, aprobaciones: dict) -> None:
    target = dir_tmp / "starseed_memory_root" / "produccion" / "higgsfield" / "aprobaciones.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(aprobaciones, ensure_ascii=False))


def _correr_guardia(args: list[str], env: dict, cwd: Path) -> subprocess.CompletedProcess:
    e = os.environ.copy()
    e.update(env)
    return subprocess.run(
        [str(GUARDIA), *args],
        capture_output=True,
        text=True,
        cwd=cwd,
        env=e,
    )


def test_sin_id_sale_3() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        _escribir_aprobaciones(tmp_path, {})
        r = _correr_guardia(
            ["generate", "create", "--model", "magi_2"],
            {"HIGGSFIELD_REAL": "echo", "STARSEED_REPO": str(tmp_path)},
            tmp_path,
        )
        assert r.returncode == 3


def test_id_inexistente_sale_3() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        _escribir_aprobaciones(tmp_path, {"pid-1": {"estado": "aprobada", "sha256": "abc"}})
        r = _correr_guardia(
            ["generate", "create", "--model", "magi_2"],
            {"HIGGSFIELD_APROBACION": "pid-999", "HIGGSFIELD_REAL": "echo", "STARSEED_REPO": str(tmp_path)},
            tmp_path,
        )
        assert r.returncode == 3


def test_aprobada_pero_orden_distinto_sale_3() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        # Aprobación para un comando específico
        cmd_aprobado = ["generate", "create", "--model", "magi_2", "--duration", "5"]
        import hashlib
        sha = hashlib.sha256(json.dumps(cmd_aprobado, separators=(",", ":")).encode()).hexdigest()
        _escribir_aprobaciones(tmp_path, {
            "pid-1": {"estado": "aprobada", "sha256": sha, "proyecto": "test"}
        })
        # Lanzar con orden distinto (argumento extra)
        r = _correr_guardia(
            ["generate", "create", "--model", "magi_2", "--duration", "10"],
            {"HIGGSFIELD_APROBACION": "pid-1", "HIGGSFIELD_REAL": "echo", "STARSEED_REPO": str(tmp_path)},
            tmp_path,
        )
        assert r.returncode == 3


def test_aprobada_y_mismo_orden_pasa() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        cmd_aprobado = ["generate", "create", "--model", "magi_2", "--duration", "5"]
        import hashlib
        sha = hashlib.sha256(json.dumps(cmd_aprobado, separators=(",", ":")).encode()).hexdigest()
        _escribir_aprobaciones(tmp_path, {
            "pid-1": {"estado": "aprobada", "sha256": sha, "proyecto": "test"}
        })
        r = _correr_guardia(
            cmd_aprobado,
            {"HIGGSFIELD_APROBACION": "pid-1", "HIGGSFIELD_REAL": "echo", "STARSEED_REPO": str(tmp_path)},
            tmp_path,
        )
        assert r.returncode == 0
        # echo imprime los args
        assert "generate" in r.stdout
        assert "create" in r.stdout
        assert "magi_2" in r.stdout
        assert "5" in r.stdout


def test_comando_no_gasta_sin_id_pasa() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        _escribir_aprobaciones(tmp_path, {})
        r = _correr_guardia(
            ["account", "status", "--json"],
            {"HIGGSFIELD_REAL": "echo", "STARSEED_REPO": str(tmp_path)},
            tmp_path,
        )
        assert r.returncode == 0
        assert "account" in r.stdout
        assert "status" in r.stdout


def test_comando_no_gasta_con_id_invalido_tambien_pasa() -> None:
    """Los comandos que no gastan pasan aunque el id sea inválido."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        _escribir_aprobaciones(tmp_path, {})
        r = _correr_guardia(
            ["models"],
            {"HIGGSFIELD_APROBACION": "pid-falso", "HIGGSFIELD_REAL": "echo", "STARSEED_REPO": str(tmp_path)},
            tmp_path,
        )
        assert r.returncode == 0
        assert "models" in r.stdout


if __name__ == "__main__":
    pytest.main([__file__, "-v"])