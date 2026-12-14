#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Prueba de guardia DIR1214A: ninguna prueba del cartero escribe el direccion-motor.json real.

Verifica que:
1. Las pruebas en test_hermes_sesion_atascada_1212.py no tocan ~/.starseed/direccion-motor.json real
2. Ningún test_*.py de scripts/puente llama a _entregar_hermes sin parchear DIRECCION en el mismo archivo
"""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cartero_director
import motores_director


def test_guardia_home_vacia_no_escribe_direccion_motor_real():
    """Ejecuta test_hermes_sesion_atascada_1212.py con HOME vacío y verifica que no se crea direccion-motor.json real."""
    repo_root = Path(__file__).parent.parent.parent
    with tempfile.TemporaryDirectory() as home_vacio:
        # Configurar HOME a un directorio temporal vacío
        env = os.environ.copy()
        env["HOME"] = home_vacio

        # Ejecutar la prueba anterior desde la raíz del repo
        resultado = subprocess.run(
            [sys.executable, "-m", "pytest", "scripts/puente/test_hermes_sesion_atascada_1212.py", "-v"],
            capture_output=True,
            text=True,
            env=env,
            cwd=str(repo_root),
        )

        # La prueba debe pasar
        assert resultado.returncode == 0, f"La prueba falló:\nSTDOUT:\n{resultado.stdout}\nSTDERR:\n{resultado.stderr}"

        # Verificar que NO se creó ~/.starseed/direccion-motor.json en el HOME vacío
        direccion_motor_real = Path(home_vacio) / ".starseed" / "direccion-motor.json"
        assert not direccion_motor_real.exists(), (
            f"¡ALERTA! Se creó direccion-motor.json REAL en {direccion_motor_real}. "
            "Las pruebas están escribiendo fuera del tmp."
        )

        # Verificar que tampoco se creó ningún otro archivo en ~/.starseed/
        starseed_dir = Path(home_vacio) / ".starseed"
        if starseed_dir.exists():
            archivos = list(starseed_dir.rglob("*"))
            assert not archivos, (
                f"¡ALERTA! Se crearon archivos en {starseed_dir}: {archivos}. "
                "Las pruebas no deben tocar el HOME real."
            )


def test_guardia_ningun_test_llama_entregar_hermes_sin_parchear():
    """Verifica por texto que ningún test_*.py de scripts/puente llama a _entregar_hermes sin parchear DIRECCION."""
    puente_dir = Path(__file__).parent
    test_files = list(puente_dir.glob("test_*.py"))

    archivos_con_problema = []

    for test_file in test_files:
        contenido = test_file.read_text(encoding="utf-8")

        # Buscar llamadas a _entregar_hermes
        if "_entregar_hermes" in contenido:
            # Verificar si en el mismo archivo hay parcheo de DIRECCION (patch.object o self.mock.patch.object)
            if 'patch.object(motores_director, "DIRECCION"' not in contenido \
               and 'patch.object(C.motores_director, "DIRECCION"' not in contenido \
               and 'self.mock.patch.object' not in contenido:
                archivos_con_problema.append(test_file.name)

    assert not archivos_con_problema, (
        "Los siguientes archivos llaman a _entregar_hermes SIN parchear motores_director.DIRECCION:\n"
        + "\n".join(f"  - {f}" for f in archivos_con_problema)
        + "\n\nCada prueba que llama a _entregar_hermes DEBE incluir parcheo de DIRECCION, p.ej.:"
        '\n  with patch.object(motores_director, "DIRECCION", str(ruta_tmp)):'
        '\n  o con unittest.mock:'
        '\n  with self.mock.patch.object(C.motores_director, "DIRECCION", str(ruta_tmp)):'
    )


def test_direccion_motor_apunta_a_tmp_en_todos_los_tests_hermes():
    """Verifica que todos los tests en test_hermes_sesion_atascada_1212.py que usan _entregar_hermes parchean DIRECCION."""
    test_file = Path(__file__).parent / "test_hermes_sesion_atascada_1212.py"
    contenido = test_file.read_text(encoding="utf-8")

    # Contar cuántas funciones de test llaman a _entregar_hermes
    import re
    test_funcs = re.findall(r"def (test_\w+)\(", contenido)
    tests_con_entregar = []
    for func in test_funcs:
        # Buscar el cuerpo de la función (hasta la siguiente def o final de archivo)
        inicio = contenido.find(f"def {func}(")
        if inicio == -1:
            continue
        fin = contenido.find("\ndef ", inicio + 1)
        if fin == -1:
            fin = len(contenido)
        cuerpo = contenido[inicio:fin]
        if "_entregar_hermes" in cuerpo:
            tests_con_entregar.append(func)

    # Verificar que cada uno de esos tests tiene el patch de DIRECCION
    tests_sin_parche = []
    for func in tests_con_entregar:
        inicio = contenido.find(f"def {func}(")
        fin = contenido.find("\ndef ", inicio + 1)
        if fin == -1:
            fin = len(contenido)
        cuerpo = contenido[inicio:fin]
        if 'patch.object(motores_director, "DIRECCION"' not in cuerpo:
            tests_sin_parche.append(func)

    assert not tests_sin_parche, (
        f"En test_hermes_sesion_atascada_1212.py, las siguientes funciones de test llaman a _entregar_hermes "
        f"SIN parchear motores_director.DIRECCION:\n"
        + "\n".join(f"  - {f}" for f in tests_sin_parche)
    )

    # Verificar que hay al menos 4 tests que llaman a _entregar_hermes (los 4 actuales)
    assert len(tests_con_entregar) >= 4, (
        f"Se esperaban al menos 4 tests llamando a _entregar_hermes, encontrados: {len(tests_con_entregar)}"
    )


if __name__ == "__main__":
    import pytest
    sys.exit(pytest.main([__file__, "-v"]))