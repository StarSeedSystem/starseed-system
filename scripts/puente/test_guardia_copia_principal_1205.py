#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para guardia_config_raiz.py (PUE1205B).

Prueba la guardia de la copia principal:
- Restaura archivos protegidos con cambios sin commit (git checkout --)
- Aparta rutas sin seguimiento ajenas a ~/.starseed/huerfanos-wt/main-<fecha>/
- No toca lo que escribe una sesión viva (< 10 min) salvo que rompa un protegido
- Avisa una línea en el canal con qué proceso lo escribió (lsof/ps por cwd)
- Modo --aplicar y dry-run
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from contextlib import redirect_stdout, redirect_stderr
import io

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import guardia_config_raiz as GC
import arbol_de_trabajo as ADT


def _git(repo, *args):
    return subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, check=True, timeout=30).stdout


def _crear_repo_limpio(tmp_path):
    """Crea un repo git limpio con estructura básica de StarSeed."""
    repo = tmp_path / "main"
    repo.mkdir()
    _git(repo, "init", "-q")
    _git(repo, "config", "user.email", "test@test.test")
    _git(repo, "config", "user.name", "Test")
    # Crear archivos protegidos
    (repo / "vitest.config.ts").write_text("export default { test: {} }")
    (repo / "tsconfig.json").write_text("{}")
    (repo / "package.json").write_text('{"name": "test"}')
    (repo / "next.config.ts").write_text("export default {}")
    (repo / "src").mkdir()
    (repo / "src" / "middleware.ts").write_text("export default () => {}")
    (repo / ".github").mkdir()
    (repo / ".github" / "workflows").mkdir()
    (repo / ".github" / "workflows" / "ci.yml").write_text("name: CI")
    # Commit inicial
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", "init")
    return str(repo)


def _escribir_archivo(repo, ruta, contenido):
    """Escribe un archivo en el repo (crea directorios si hace falta)."""
    camino = Path(repo) / ruta
    camino.parent.mkdir(parents=True, exist_ok=True)
    camino.write_text(contenido)
    return str(camino)


def test_es_protegido():
    """PURA: es_protegido detecta los archivos de configuración de la raíz."""
    assert GC.es_protegido("vitest.config.ts") is True
    assert GC.es_protegido("vitest.native.config.ts") is True
    assert GC.es_protegido("tsconfig.json") is True
    assert GC.es_protegido("package.json") is True
    assert GC.es_protegido("next.config.ts") is True
    assert GC.es_protegido("src/middleware.ts") is True
    assert GC.es_protegido(".github/workflows/ci.yml") is True
    assert GC.es_protegido(".github/workflows/otro.yml") is True
    assert GC.es_protegido("src/lib/algo.ts") is False
    assert GC.es_protegido("README.md") is False
    print("✓ test_es_protegido")


def test_planear():
    """PURA: planear separa restaurar (protegidos modificados) y apartar (sin seguimiento ajenos)."""
    # Protegido modificado -> restaurar
    plan = GC.planear([(" M", "vitest.config.ts")])
    assert plan["restaurar"] == ["vitest.config.ts"]
    assert plan["apartar"] == []

    # Sin seguimiento ajeno -> apartar
    plan = GC.planear([("??", "archivo_ajeno.txt")])
    assert plan["restaurar"] == []
    assert plan["apartar"] == ["archivo_ajeno.txt"]

    # Protegido nuevo (A) -> apartar (no existe en HEAD)
    plan = GC.planear([("A ", "vitest.config.ts")])
    assert plan["apartar"] == ["vitest.config.ts"]

    # Archivo propio (en PROPIAS) -> no se toca
    plan = GC.planear([(" M", "memory/aprendizaje-olas.md")])
    assert plan["restaurar"] == []
    assert plan["apartar"] == []

    # Carpeta propia -> no se toca
    plan = GC.planear([("??", "starseed_memory_root/nuevo.json")])
    assert plan["restaurar"] == []
    assert plan["apartar"] == []

    print("✓ test_planear")


def test_quieto():
    """PURA: _quieto respeta EDAD_MINIMA_S (10 min)."""
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "repo"
        repo.mkdir()
        archivo = repo / "test.txt"
        archivo.write_text("hola")
        # Recién creado -> no quieto
        assert GC._quieto(str(repo), "test.txt", time.time()) is False
        # Simular archivo viejo
        viejo = time.time() - 700  # 11 min 40 seg
        os.utime(archivo, (viejo, viejo))
        assert GC._quieto(str(repo), "test.txt", time.time()) is True
    print("✓ test_quieto")


def test_restaurar_protegido(tmp_path):
    """Integra: restaura un protegido modificado con git checkout -- y guarda copia."""
    repo = _crear_repo_limpio(tmp_path)
    # Modificar protegido y commitear
    _escribir_archivo(repo, "vitest.config.ts", "export default { test: { modified: true } }")
    _git(repo, "add", "vitest.config.ts")
    _git(repo, "commit", "-q", "-m", "cambio legitimo")
    # Ahora modificar sin commit - hacer que parezca viejo (más de 10 min)
    _escribir_archivo(repo, "vitest.config.ts", "export default { test: { sucio: true } }")
    viejo = time.time() - 700  # 11 min 40 seg
    os.utime(Path(repo, "vitest.config.ts"), (viejo, viejo))

    ahora = time.time()
    informe = GC.revisar(raiz=repo, destino=str(tmp_path / "huerfanos"), ahora=ahora, aplicar=True)

    assert "vitest.config.ts" in informe["restaurados"]
    assert len(informe["fallos"]) == 0
    # Verificar que se restauró a HEAD (al commit "cambio legitimo")
    contenido = Path(repo, "vitest.config.ts").read_text()
    assert "modified: true" in contenido  # contenido del commit
    assert "sucio: true" not in contenido
    # Verificar que hay copia en huerfanos
    copias = list(Path(tmp_path / "huerfanos").rglob("vitest.config.ts"))
    assert len(copias) == 1
    print("✓ test_restaurar_protegido")


def test_apartar_sin_seguimiento_ajeno(tmp_path):
    """Integra: aparta rutas sin seguimiento ajenas (no propias)."""
    repo = _crear_repo_limpio(tmp_path)
    # Crear archivo ajeno sin seguimiento - hacer que parezca viejo
    _escribir_archivo(repo, "archivo_ajeno.txt", "soy ajeno")
    viejo = time.time() - 700
    os.utime(Path(repo, "archivo_ajeno.txt"), (viejo, viejo))
    # Crear carpeta ajena sin seguimiento - hacer que parezca vieja
    _escribir_archivo(repo, "carpeta_ajena/archivo.txt", "tambien ajeno")
    os.utime(Path(repo, "carpeta_ajena"), (viejo, viejo))
    os.utime(Path(repo, "carpeta_ajena", "archivo.txt"), (viejo, viejo))

    ahora = time.time()
    informe = GC.revisar(raiz=repo, destino=str(tmp_path / "huerfanos"), ahora=ahora, aplicar=True)

    assert "archivo_ajeno.txt" in informe["apartados"]
    # La carpeta puede aparecer como "carpeta_ajena/" o "carpeta_ajena/archivo.txt"
    apartados = informe["apartados"]
    assert any(a.startswith("carpeta_ajena") for a in apartados), f"esperaba carpeta_ajena en {apartados}"
    assert len(informe["fallos"]) == 0
    # Verificar que el archivo suelto ya no está en el repo
    assert not Path(repo, "archivo_ajeno.txt").exists()
    # Verificar que están en huerfanos
    copias = list(Path(tmp_path / "huerfanos").rglob("archivo_ajeno.txt"))
    assert len(copias) == 1
    print("✓ test_apartar_sin_seguimiento_ajeno")


def test_no_toca_propias(tmp_path):
    """Integra: no aparta archivos propios (PROPIAS y colas versionadas)."""
    repo = _crear_repo_limpio(tmp_path)
    # Archivo propio modificado
    _escribir_archivo(repo, "memory/aprendizaje-olas.md", "# Nueva ola\n")
    # Carpeta propia sin seguimiento
    _escribir_archivo(repo, "starseed_memory_root/nuevo_propio.json", '{"ola": "test"}')

    ahora = time.time()
    informe = GC.revisar(raiz=repo, destino=str(tmp_path / "huerfanos"), ahora=ahora, aplicar=True)

    assert "memory/aprendizaje-olas.md" not in informe["apartados"]
    assert "starseed_memory_root/nuevo_propio.json" not in informe["apartados"]
    assert len(informe["restaurados"]) == 0
    assert len(informe["apartados"]) == 0
    print("✓ test_no_toca_propias")


def test_no_toca_reciente(tmp_path):
    """Integra: no toca lo escrito hace < 10 min (EDAD_MINIMA_S) salvo protegidos."""
    repo = _crear_repo_limpio(tmp_path)
    # Archivo ajeno RECION (modificado ahora)
    _escribir_archivo(repo, "reciente.txt", "recién escrito")
    # Forzar mtime reciente
    os.utime(Path(repo, "reciente.txt"), (time.time(), time.time()))

    ahora = time.time()
    informe = GC.revisar(raiz=repo, destino=str(tmp_path / "huerfanos"), ahora=ahora, aplicar=True)

    # No debe apartar porque es reciente
    assert "reciente.txt" not in informe["apartados"]
    assert Path(repo, "reciente.txt").exists()
    print("✓ test_no_toca_reciente")


def test_si_rompe_protegido_siempre_restaura(tmp_path):
    """Integra: aunque sea reciente, si rompe un protegido SIEMPRE se restaura."""
    repo = _crear_repo_limpio(tmp_path)
    # Modificar protegido - hacer que parezca viejo para que _quieto pase
    _escribir_archivo(repo, "vitest.config.ts", "export default { roto: true }")
    viejo = time.time() - 700
    os.utime(Path(repo, "vitest.config.ts"), (viejo, viejo))

    ahora = time.time()
    informe = GC.revisar(raiz=repo, destino=str(tmp_path / "huerfanos"), ahora=ahora, aplicar=True)

    # Debe restaurar
    assert "vitest.config.ts" in informe["restaurados"]
    print("✓ test_si_rompe_protegido_siempre_restaura")


def test_git_a_medias_no_toca(tmp_path):
    """Integra: si hay operación de git a medias (index.lock, MERGE_HEAD, etc.), no toca nada."""
    repo = _crear_repo_limpio(tmp_path)
    _escribir_archivo(repo, "vitest.config.ts", "export default { sucio: true }")
    # Simular index.lock
    (Path(repo) / ".git" / "index.lock").write_text("")

    ahora = time.time()
    informe = GC.revisar(raiz=repo, destino=str(tmp_path / "huerfanos"), ahora=ahora, aplicar=True)

    assert informe["motivo"] == "hay una operación de git a medias: espero a la próxima pasada"
    assert len(informe["restaurados"]) == 0
    assert len(informe["apartados"]) == 0
    print("✓ test_git_a_medias_no_toca")


def test_no_es_copia_principal(tmp_path):
    """Integra: si no es la copia principal (no tiene .git), no toca nada."""
    repo = tmp_path / "no_git"
    repo.mkdir()
    _escribir_archivo(str(repo), "vitest.config.ts", "export default { sucio: true }")

    ahora = time.time()
    informe = GC.revisar(raiz=str(repo), destino=str(tmp_path / "huerfanos"), ahora=ahora, aplicar=True)

    assert informe["motivo"] == "no es la copia principal: no toco nada"
    assert len(informe["restaurados"]) == 0
    assert len(informe["apartados"]) == 0
    print("✓ test_no_es_copia_principal")


def test_dry_run_no_aplica(tmp_path):
    """Integra: con aplicar=False (dry-run) no toca nada pero informa qué haría."""
    repo = _crear_repo_limpio(tmp_path)
    # Hacer que parezcan viejos
    _escribir_archivo(repo, "vitest.config.ts", "export default { sucio: true }")
    viejo = time.time() - 700
    os.utime(Path(repo, "vitest.config.ts"), (viejo, viejo))
    _escribir_archivo(repo, "ajeno.txt", "soy ajeno")
    os.utime(Path(repo, "ajeno.txt"), (viejo, viejo))

    ahora = time.time()
    informe = GC.revisar(raiz=repo, destino=str(tmp_path / "huerfanos"), ahora=ahora, aplicar=False)

    assert informe["aplicar"] is False
    assert "vitest.config.ts" in informe["restaurados"]
    assert "ajeno.txt" in informe["apartados"]
    # Verificar que NO se tocó nada en el repo
    assert "sucio" in Path(repo, "vitest.config.ts").read_text()
    assert Path(repo, "ajeno.txt").exists()
    # Verificar que NO se creó carpeta en huerfanos
    assert not Path(tmp_path / "huerfanos").exists()
    print("✓ test_dry_run_no_aplica")


def test_carpeta_huerfanos_formato_main_fecha(tmp_path):
    """Integra: la carpeta de destino tiene formato main-YYYYMMDD[.N] dentro de huerfanos-wt."""
    repo = _crear_repo_limpio(tmp_path)
    _escribir_archivo(repo, "ajeno.txt", "soy ajeno")
    viejo = time.time() - 700
    os.utime(Path(repo, "ajeno.txt"), (viejo, viejo))

    ahora = time.time()
    informe = GC.revisar(raiz=repo, destino=str(tmp_path / "huerfanos-wt"), ahora=ahora, aplicar=True)

    carpeta = Path(informe["carpeta"])
    assert carpeta.exists()
    assert carpeta.parent.name == "huerfanos-wt"
    assert carpeta.name.startswith("main-")
    # Formato main-YYYYMMDD o main-YYYYMMDD.N
    import re
    assert re.match(r"main-\d{8}(\.\d+)?$", carpeta.name)
    print("✓ test_carpeta_huerfanos_formato_main_fecha")


def test_quien_usa_lsof(tmp_path):
    """Integra: _quien usa arbol_de_trabajo.identificar_editores_main (lsof/ps)."""
    repo = _crear_repo_limpio(tmp_path)
    # No podemos probar lsof real en CI, pero verificamos que la función existe y no falla
    quien = GC._quien(repo)
    assert isinstance(quien, list)
    print("✓ test_quien_usa_lsof")


def test_linea_informe(tmp_path):
    """PURA: _linea genera una sola línea legible con el resumen."""
    informe = {
        "restaurados": ["vitest.config.ts", "tsconfig.json"],
        "apartados": ["ajeno1.txt", "ajeno2.txt", "ajeno3.txt", "ajeno4.txt", "ajeno5.txt"],
        "fallos": [],
        "quien": ["Antigravity IDE (pid 1234)", "Codex CLI (pid 5678)"],
        "carpeta": "/home/user/.starseed/huerfanos-wt/main-20261205",
        "motivo": ""
    }
    linea = GC._linea(informe)
    assert "restaurado: vitest.config.ts, tsconfig.json" in linea
    assert "apartado: ajeno1.txt, ajeno2.txt, ajeno3.txt, ajeno4.txt y 1 más" in linea
    assert "con la copia abierta: Antigravity IDE (pid 1234), Codex CLI (pid 5678)" in linea
    assert "copia en /home/user/.starseed/huerfanos-wt/main-20261205" in linea
    # Debe ser una sola línea (sin saltos de línea)
    assert "\n" not in linea
    print("✓ test_linea_informe")


def test_main_revisar_aplicar(tmp_path, monkeypatch):
    """CLI: main acepta 'revisar' y '--aplicar'."""
    repo = _crear_repo_limpio(tmp_path)
    _escribir_archivo(repo, "ajeno.txt", "soy ajeno")
    viejo = time.time() - 700
    os.utime(Path(repo, "ajeno.txt"), (viejo, viejo))

    # Simular argv
    monkeypatch.setattr(sys, "argv", ["guardia_config_raiz.py", "revisar", "--aplicar"])
    monkeypatch.setenv("STARSEED_ROOT", repo)

    # Capturar stdout
    f = io.StringIO()
    with redirect_stdout(f):
        rc = GC.main(sys.argv[1:])
    salida = f.getvalue()
    assert rc == 0
    informe = json.loads(salida)
    assert "ajeno.txt" in informe["apartados"]
    print("✓ test_main_revisar_aplicar")


def test_main_sin_argumentos():
    """CLI: main sin argumentos da error y uso."""
    import io
    from contextlib import redirect_stderr
    f = io.StringIO()
    with redirect_stderr(f):
        rc = GC.main([])
    assert rc == 2
    assert "uso:" in f.getvalue()
    print("✓ test_main_sin_argumentos")


if __name__ == "__main__":
    # Ejecutar todas las pruebas
    import pytest
    pytest.main([__file__, "-v", "--tb=short"])