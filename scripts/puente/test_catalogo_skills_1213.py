#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para catalogo_skills_1213.py - 4 fallos corregidos."""
from __future__ import annotations
import json
import os
import tempfile
import shutil
from pathlib import Path
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import catalogo_skills_1213 as CAT


def _crear_repo_temporal(skills: list[dict], repo_name: str = "test/repo") -> tuple[Path, Path]:
    """Crea un repo temporal con skills dadas. Returns (base_dir, repo_dir)."""
    base_dir = Path(tempfile.mkdtemp(prefix="test_skills_"))
    repo_dir = base_dir / CAT.normalizar_repo(repo_name)
    for skill in skills:
        skill_dir = repo_dir / skill["path"]
        skill_dir.mkdir(parents=True, exist_ok=True)
        fm_lines = ["---"]
        for k, v in skill.get("frontmatter", {}).items():
            if isinstance(v, list):
                fm_lines.append(f"{k}: [{', '.join(f'\"{x}\"' for x in v)}]")
            else:
                fm_lines.append(f"{k}: \"{v}\"")
        fm_lines.append("---")
        (skill_dir / "SKILL.md").write_text("\n".join(fm_lines), encoding="utf-8")
    return base_dir, repo_dir


def _limpiar(base_dir: Path):
    shutil.rmtree(base_dir, ignore_errors=True)


def test_1_busqueda_multiples_palabras():
    """(1) Consulta de varias palabras puntúa por cobertura de palabras."""
    skills = [
        {"path": "skills/ffmpeg-tool", "frontmatter": {"name": "ffmpeg-tool", "description": "Herramienta para video", "tags": ["ffmpeg"]}},
        {"path": "skills/video-editor", "frontmatter": {"name": "video-editor", "description": "Editor de video con ffmpeg", "tags": ["video"]}},
        {"path": "skills/subtitle-extractor", "frontmatter": {"name": "subtitle-extractor", "description": "Extrae subtítulos de video usando ffmpeg", "tags": ["subtitles", "ffmpeg", "video"]}},
    ]
    base_dir, _ = _crear_repo_temporal(skills)
    catalogo_path = base_dir / "catalogo.jsonl"
    try:
        CAT.indexar_coleccion("test/repo", str(base_dir), {"test/repo": {}}, str(catalogo_path))
        
        resultados = CAT.buscar_capacidad("ffmpeg video subtitles", catalogo=str(catalogo_path), max_resultados=5, host="")
        
        assert len(resultados) > 0, "Debe haber resultados para consulta multi-palabra"
        assert resultados[0]["nombre"] == "subtitle-extractor", f"Esperaba subtitle-extractor primero, got {resultados[0]['nombre']}"
        print("✓ Test 1 pasado: búsqueda multi-palabra prioriza cobertura")
    finally:
        _limpiar(base_dir)


def test_2_deduplicacion_skills():
    """(2) Una skill repetida en varias rutas (incluyendo traducciones) → una entrada principal + alternativas."""
    skills = [
        {"path": "plugins/agentic-awesome-skills/ffmpeg-tool", "frontmatter": {"name": "ffmpeg-tool", "description": "Principal", "tags": []}},
        {"path": "plugins/agentic-awesome-skills-claude/ffmpeg-tool", "frontmatter": {"name": "ffmpeg-tool", "description": "Versión Claude", "tags": []}},
        {"path": "docs/ja-JP/plugins/agentic-awesome-skills/ffmpeg-tool", "frontmatter": {"name": "ffmpeg-tool", "description": "Traducción JP", "tags": []}},
        {"path": "docs/zh-CN/plugins/agentic-awesome-skills/ffmpeg-tool", "frontmatter": {"name": "ffmpeg-tool", "description": "Traducción CN", "tags": []}},
        {"path": "i18n/es/ffmpeg-tool", "frontmatter": {"name": "ffmpeg-tool", "description": "Traducción ES", "tags": []}},
    ]
    base_dir, _ = _crear_repo_temporal(skills, "owner/repo")
    catalogo_path = base_dir / "catalogo.jsonl"
    try:
        CAT.indexar_coleccion("owner/repo", str(base_dir), {"owner/repo": {}}, str(catalogo_path))
        
        lineas = catalogo_path.read_text(encoding="utf-8").strip().split("\n")
        entradas = [json.loads(l) for l in lineas if l]
        
        assert len(entradas) == 1, f"Esperaba 1 entrada, hay {len(entradas)}: {[e['nombre'] for e in entradas]}"
        entrada = entradas[0]
        assert entrada["nombre"] == "ffmpeg-tool"
        
        assert "agentic-awesome-skills/ffmpeg-tool" in entrada["ruta"] and "claude" not in entrada["ruta"], f"Ruta principal incorrecta: {entrada['ruta']}"
        
        assert "alternativas" in entrada, "Faltan alternativas"
        alt_rutas = [a["ruta"] for a in entrada["alternativas"]]
        assert any("agentic-awesome-skills-claude" in r for r in alt_rutas), "Falta alternativa claude"
        assert any("ja-JP" in r for r in alt_rutas), "Falta alternativa ja-JP"
        assert any("zh-CN" in r for r in alt_rutas), "Falta alternativa zh-CN"
        assert any("i18n/es" in r for r in alt_rutas), "Falta alternativa i18n/es"
        
        print("✓ Test 2 pasado: deduplicación con principal + alternativas")
    finally:
        _limpiar(base_dir)


def test_3_host_rsync():
    """(3) Orden 'Traer' usa host para rsync fuera de Maggabox; sin host en Maggabox."""
    skills = [
        {"path": "skills/mi-skill", "frontmatter": {"name": "mi-skill", "description": "Test", "tags": []}},
    ]
    base_dir, _ = _crear_repo_temporal(skills, "owner/repo")
    catalogo_path = base_dir / "catalogo.jsonl"
    try:
        CAT.indexar_coleccion("owner/repo", str(base_dir), {"owner/repo": {}}, str(catalogo_path))
        
        resultados = CAT.buscar_capacidad("mi-skill", catalogo=str(catalogo_path), max_resultados=1, host="starseed-maggabox", ide_destino="claude")
        orden = resultados[0]["orden_traer"]
        assert "starseed-maggabox:" in orden, f"Falta host en rsync: {orden}"
        assert "rsync -a 'starseed-maggabox:" in orden, f"Formato rsync incorrecto: {orden}"
        
        resultados_local = CAT.buscar_capacidad("mi-skill", catalogo=str(catalogo_path), max_resultados=1, host="", ide_destino="claude")
        orden_local = resultados_local[0]["orden_traer"]
        assert "starseed-maggabox:" not in orden_local, f"Host no debe aparecer en local: {orden_local}"
        assert "rsync -a '" in orden_local and "starseed-maggabox:" not in orden_local, f"Formato local incorrecto: {orden_local}"
        
        print("✓ Test 3 pasado: host en rsync")
    finally:
        _limpiar(base_dir)


def test_4_ln_no_pisa_ide_destino():
    """(4) ln no pisa si existe; usa test -e || ln -s; soporta IDE destino (claude, agents, codex, hermes)."""
    skills = [
        {"path": "skills/mi-skill", "frontmatter": {"name": "mi-skill", "description": "Test", "tags": []}},
    ]
    base_dir, _ = _crear_repo_temporal(skills, "owner/repo")
    catalogo_path = base_dir / "catalogo.jsonl"
    try:
        CAT.indexar_coleccion("owner/repo", str(base_dir), {"owner/repo": {}}, str(catalogo_path))
        
        for ide in ["claude", "agents", "codex", "hermes"]:
            resultados = CAT.buscar_capacidad("mi-skill", catalogo=str(catalogo_path), max_resultados=1, host="", ide_destino=ide)
            orden = resultados[0]["orden_traer"]
            
            assert "ln -sfn" not in orden, f"Usa ln -sfn (pisa) en {ide}: {orden}"
            assert "test -e" in orden and "|| ln -s" in orden, f"Falta test -e || ln -s en {ide}: {orden}"
            
            if ide == "claude":
                assert "~/.claude/skills/mi-skill" in orden
            elif ide == "agents":
                assert "~/.config/opencode/agents/mi-skill" in orden
            elif ide == "codex":
                assert "~/.codex/skills/mi-skill" in orden
            elif ide == "hermes":
                assert "~/.hermes/skills/mi-skill" in orden
        
        print("✓ Test 4 pasado: ln no pisa + IDE destino")
    finally:
        _limpiar(base_dir)


if __name__ == "__main__":
    test_1_busqueda_multiples_palabras()
    test_2_deduplicacion_skills()
    test_3_host_rsync()
    test_4_ln_no_pisa_ide_destino()
    print("\n✅ Todos los tests pasaron")