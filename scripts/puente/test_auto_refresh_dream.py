"""Pruebas de auto-refresh del catálogo en el Dream: si falla, el Dream sigue soñando."""

import os
import subprocess
import sys
import tempfile

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(DIRECTORIO))
DREAM_SH = os.path.join(REPO, "scripts", "hermes", "starseed-dream.sh")


def test_el_script_tiene_manejo_de_error_en_refresh():
    """El script tiene un if/else que captura el fallo de refresh y continúa."""
    with open(DREAM_SH, encoding="utf-8") as f:
        contenido = f.read()

    # Debe tener el bloque if/else para hermes model --refresh
    assert "hermes model --refresh" in contenido
    assert "if hermes model --refresh" in contenido
    assert "else" in contenido
    assert "Error al refrescar catálogo de modelos" in contenido
    # No debe tener 'exit' o 'return' en el else que detenga el script
    lineas = contenido.splitlines()
    en_else = False
    for linea in lineas:
        if "else" in linea and "if hermes model --refresh" not in linea:
            en_else = True
        elif en_else and linea.strip().startswith("fi"):
            en_else = False
        elif en_else and ("exit" in linea or "return" in linea):
            raise AssertionError("El bloque else no debe salir del script: " + linea)


def test_si_refresh_falla_el_dream_sigue_soando():
    """Si `hermes model --refresh` falla, el script no sale: sigue y procesa modelos."""
    with tempfile.TemporaryDirectory() as tmp:
        root = os.path.join(tmp, "starseed_memory_root")
        os.makedirs(os.path.join(root, "dream"))
        os.makedirs(os.path.join(root, "relevo"))
        os.makedirs(os.path.join(tmp, "src"))

        # Archivos mínimos que el script lee
        open(os.path.join(root, "current-status.md"), "w").close()
        open(os.path.join(root, "metodologia-ia.md"), "w").close()
        os.makedirs(os.path.join(root, "tasks"), exist_ok=True)
        open(os.path.join(root, "tasks", "tasks.md"), "w").close()
        os.makedirs(os.path.join(root, "logs"), exist_ok=True)
        open(os.path.join(root, "logs", "logs.md"), "w").close()

        # Creamos una versión del script con paths override
        with open(DREAM_SH, encoding="utf-8") as f:
            script = f.read()

        # Reemplazamos los paths hardcoded
        script = script.replace(
            'ROOT="/Users/alex/Documents/starseed-os-main/starseed_memory_root"',
            f'ROOT="{root}"'
        )
        script = script.replace(
            'REPO="/Users/alex/Documents/starseed-os-main"',
            f'REPO="{tmp}"'
        )
        # Acortamos MODELS para que sea rápido (solo 1 modelo fake)
        script = script.replace(
            'MODELS=(\n  "apinex|free/glm-5.3-flash"\n  "apinex|free/deepseek-v4-pro-0813"\n  "apinex|free/gemini-3.1-pro"\n  "apinex|free/qwen-3.8-max"\n  "nvidia|moonshotai/kimi-k3"\n  "openrouter|nvidia/nemotron-3-ultra-550b-a55b:free"\n  "openrouter|nvidia/nemotron-3-super-120b-a12b:free"\n  "xkiro|qwen/qwen3.7-plus:free"\n  "xkiro|minimax/minimax-m3:free"\n  "openrouter|poolside/laguna-xs-2.1:free"\n  "openrouter|nvidia/nemotron-nano-9b-v2:free"\n)',
            'MODELS=("fake|provider/fake-model")'
        )
        # LIMIT bajo
        script = script.replace("LIMIT=420", "LIMIT=2")

        # Mock de hermes que falla en refresh pero ok en dream
        hermes_mock = f"""#!/bin/bash
if [[ "$1" == "model" && "$2" == "--refresh" ]]; then
    echo "fallo refresh" >&2
    exit 1
fi
# hermes -z ... (el dream)
echo "# 🌙 Dream — Sugerencias $(date +%Y-%m-%d)"
echo
echo "## Top 3 accionables"
echo
echo "1. **Algo** — detalle"
exit 0
"""
        hermes_path = os.path.join(tmp, "hermes")
        with open(hermes_path, "w") as f:
            f.write(hermes_mock)
        os.chmod(hermes_path, 0o755)

        # Mock de starseed-contexto-vivo
        contexto_path = os.path.join(tmp, "starseed-contexto-vivo")
        with open(contexto_path, "w") as f:
            f.write("#!/bin/bash\necho 'contexto vivo ok'\n")
        os.chmod(contexto_path, 0o755)

        # Mock de git
        git_path = os.path.join(tmp, "git")
        with open(git_path, "w") as f:
            f.write("#!/bin/bash\necho 'abc1234 commit'\n")
        os.chmod(git_path, 0o755)

        env = os.environ.copy()
        env["PATH"] = tmp + ":" + env["PATH"]
        env["HOME"] = tmp

        # Guardamos el script modificado
        script_path = os.path.join(tmp, "starseed-dream-test.sh")
        with open(script_path, "w") as f:
            f.write(script)
        os.chmod(script_path, 0o755)

        # Ejecutamos
        r = subprocess.run(
            ["bash", script_path],
            capture_output=True,
            text=True,
            timeout=30,
            env=env,
            cwd=tmp,
        )

        # El script NO debe fallar por el refresh (exit code 0 o 1 por 'ningún modelo respondió')
        # Lo importante es que NO sea exit code por error de refresh
        assert r.returncode in (0, 1), f"Exit code inesperado: {r.returncode}, stderr: {r.stderr}"

        # Debe haber avisado del error de refresh
        assert "Error al refrescar catálogo de modelos" in r.stdout or "Error al refrescar catálogo de modelos" in r.stderr

        # Debe haber intentado soñar (llegar al loop de modelos)
        assert "Dream" in r.stdout or "Dream" in r.stderr


if __name__ == "__main__":
    test_el_script_tiene_manejo_de_error_en_refresh()
    test_si_refresh_falla_el_dream_sigue_soando()
    print("OK: todas las pruebas pasaron")
