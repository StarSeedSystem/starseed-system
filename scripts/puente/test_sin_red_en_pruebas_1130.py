#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Prueba de regresión SEG1130G: verifica que el entorno sin red bloquea gh y git push.

1. Con el entorno puesto, `gh --version` falla con la frase de bloqueo.
2. Escanea scripts/puente/test_*.py y falla si alguna construye un `Medios(` real
   de un director sin simular sus métodos de red (lista blanca explícita).
"""
import ast
import os
import subprocess
import sys
import tempfile
import unittest

# Añadir el directorio puente al path
DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import sin_red_en_pruebas as SIN_RED


class EntornoSinRedTest(unittest.TestCase):
    """Pruebas del entorno sin red."""

    def test_gh_bloqueado(self):
        """Con el entorno puesto, `gh --version` falla con la frase de bloqueo."""
        env = SIN_RED.entorno_sin_red()
        # Ejecutar gh --version con el entorno sin red
        resultado = subprocess.run(
            ["gh", "--version"],
            capture_output=True,
            text=True,
            env=env,
            timeout=10,
        )
        # Debe fallar (código != 0) y contener la frase de bloqueo
        self.assertNotEqual(resultado.returncode, 0, "gh --version debería fallar en entorno sin red")
        self.assertIn(
            "gh bloqueado: las pruebas no tocan GitHub",
            resultado.stderr,
            "El mensaje de bloqueo debe aparecer en stderr",
        )
        # Limpiar carpetas temporales
        SIN_RED.limpiar_entorno_sin_red(env)

    def test_git_push_bloqueado(self):
        """Con el entorno puesto, `git push` falla con la frase de bloqueo."""
        env = SIN_RED.entorno_sin_red()
        # Crear un repo temporal para probar git push
        with tempfile.TemporaryDirectory() as tmpdir:
            # Inicializar repo
            subprocess.run(["git", "init", "-q"], cwd=tmpdir, capture_output=True)
            subprocess.run(["git", "config", "user.email", "test@test"], cwd=tmpdir, capture_output=True)
            subprocess.run(["git", "config", "user.name", "Test"], cwd=tmpdir, capture_output=True)
            # Crear un commit
            test_file = os.path.join(tmpdir, "test.txt")
            with open(test_file, "w") as f:
                f.write("test")
            subprocess.run(["git", "add", "test.txt"], cwd=tmpdir, capture_output=True)
            subprocess.run(["git", "commit", "-qm", "test"], cwd=tmpdir, capture_output=True)
            # Intentar push (debe fallar)
            resultado = subprocess.run(
                ["git", "push", "origin", "main"],
                capture_output=True,
                text=True,
                env=env,
                timeout=10,
            )
            self.assertNotEqual(resultado.returncode, 0, "git push debería fallar en entorno sin red")
            self.assertIn(
                "git push bloqueado: las pruebas no tocan remotos",
                resultado.stderr,
                "El mensaje de bloqueo debe aparecer en stderr",
            )
        SIN_RED.limpiar_entorno_sin_red(env)

    def test_en_pruebas_detecta_entorno(self):
        """`en_pruebas()` devuelve True cuando el entorno está activo."""
        env = SIN_RED.entorno_sin_red()
        # Guardar entorno original
        original = dict(os.environ)
        try:
            os.environ.update(env)
            self.assertTrue(SIN_RED.en_pruebas(), "en_pruebas() debe ser True con entorno activo")
        finally:
            os.environ.clear()
            os.environ.update(original)
        SIN_RED.limpiar_entorno_sin_red(env)

    def test_en_pruebas_falso_sin_entorno(self):
        """`en_pruebas()` devuelve False sin el entorno."""
        # Asegurar que STARSEED_SIN_RED no está puesto
        original = os.environ.pop("STARSEED_SIN_RED", None)
        try:
            self.assertFalse(SIN_RED.en_pruebas(), "en_pruebas() debe ser False sin entorno")
        finally:
            if original is not None:
                os.environ["STARSEED_SIN_RED"] = original


# ─── Escaneo de tests para detectar Medios reales sin mockear ─────────────────

# Lista blanca: tests que SÍ construyen Medios real pero ya mockean correctamente
# (o no usan métodos de red). Mantener esta lista CORTA y EXPLÍCITA.
LISTA_BLANCA_MEDIOS_REAL = {
    # Tests que usan Falsos/Mocks propios y no construyen Medios real
    "test_director_lanzamientos.py",  # Usa clase Falsos propia
    "test_autopublicar.py",  # Usa mocks propios
    "test_director_pruebas.py",  # Usa mocks propios
    "test_autopublicar_jobs_1111.py",  # Usa mocks propios
    "test_aprobar_prueba.py",  # Usa mocks propios
    # Tests que definen su propia clase Medios heredando y mockeando métodos de red
    "test_autopublicar_ronda_1112.py",  # Define class Medios(A.Medios) con git y ronda_activa mockeados
    # Añadir aquí solo tests que se verifiquen manualmente
}

# Directores cuyos Medios tienen métodos de red que deben ser mockeados
DIRECTORES_CON_RED = {
    "autopublicar",
    "director_lanzamientos",
    "director_pruebas",
    "director_nube",
    "director_produccion",
    "director_nube_dir1121d",
    "director_suenos",
    "director_autodesarrollo",
    "director_presidente_dir1125z",
    "director_chat",
    "director_acciones",
}


def _importar_modulo_director(nombre_archivo: str):
    """Intenta importar el módulo director desde un nombre de archivo de test."""
    # test_director_lanzamientos.py -> director_lanzamientos
    # test_autopublicar.py -> autopublicar
    # test_director_pruebas.py -> director_pruebas
    base = nombre_archivo[:-3]  # quitar .py
    if base.startswith("test_"):
        base = base[5:]  # quitar test_
    # Intentar importar
    try:
        return __import__(base)
    except ImportError:
        return None


def _tiene_metodos_red_mockeados(clase_medios) -> bool:
    """Verifica si una clase Medios tiene los métodos de red mockeados (no usan subprocess/gh real)."""
    metodos_red = {"gh", "gh_json", "log_fallido", "http", "version_servida", "sh"}
    for metodo in metodos_red:
        if hasattr(clase_medios, metodo):
            func = getattr(clase_medios, metodo)
            # Verificar si el método está sobrescrito (no heredado de object)
            if func.__qualname__.split(".")[0] != clase_medios.__name__:
                # Es heredado, verificar si la implementación hace llamadas reales
                # Esto es una heurística: si el código fuente contiene 'subprocess' o 'gh '
                import inspect
                try:
                    source = inspect.getsource(func)
                    if "subprocess" in source or '"gh"' in source or "'gh'" in source:
                        return False
                except Exception:
                    pass
    return True


class EscaneoMediosTest(unittest.TestCase):
    """Escanea tests para detectar construcciones de Medios real sin mockear."""

    def test_no_hay_medios_real_sin_mockear(self):
        """Recorre scripts/puente/test_*.py y falla si encuentra Medios( real sin mockear."""
        violaciones = []
        test_dir = DIRECTORIO

        for nombre_archivo in sorted(os.listdir(test_dir)):
            if not nombre_archivo.startswith("test_") or not nombre_archivo.endswith(".py"):
                continue
            if nombre_archivo == "test_sin_red_en_pruebas_1130.py":
                continue  # Este archivo es el propio test, no se auto-escanea

            ruta = os.path.join(test_dir, nombre_archivo)
            if nombre_archivo in LISTA_BLANCA_MEDIOS_REAL:
                continue

            try:
                with open(ruta, encoding="utf-8") as f:
                    codigo = f.read()
            except Exception as e:
                violaciones.append(f"{nombre_archivo}: error leyendo archivo: {e}")
                continue

            # Parsear AST para buscar instanciaciones de Medios
            try:
                arbol = ast.parse(codigo, filename=nombre_archivo)
            except SyntaxError as e:
                violaciones.append(f"{nombre_archivo}: error de sintaxis: {e}")
                continue

            for nodo in ast.walk(arbol):
                if isinstance(nodo, ast.Call) and isinstance(nodo.func, ast.Name):
                    if nodo.func.id == "Medios":
                        # Verificar si es una instanciación directa (no mock)
                        # Buscar en el contexto si hay mocks definidos
                        # Heurística: si el test importa el director y crea Medios() directamente
                        violaciones.append(
                            f"{nombre_archivo}: línea {nodo.lineno}: "
                            f"construye `Medios(` real — verificar que mockea métodos de red "
                            f"(o añadir a LISTA_BLANCA_MEDIOS_REAL si ya lo hace)"
                        )
                # También buscar patrones como `autopublicar.Medios()` o `director_lanzamientos.Medios()`
                elif isinstance(nodo, ast.Call) and isinstance(nodo.func, ast.Attribute):
                    if nodo.func.attr == "Medios":
                        if isinstance(nodo.func.value, ast.Name):
                            modulo = nodo.func.value.id
                            if modulo in DIRECTORES_CON_RED:
                                violaciones.append(
                                    f"{nombre_archivo}: línea {nodo.lineno}: "
                                    f"construye `{modulo}.Medios(` real — verificar que mockea métodos de red "
                                    f"(o añadir a LISTA_BLANCA_MEDIOS_REAL si ya lo hace)"
                                )

        if violaciones:
            self.fail(
                "Se encontraron construcciones de Medios real sin mockear en tests:\n"
                + "\n".join(violaciones)
                + "\n\nSi un test YA mockea correctamente, añádalo a LISTA_BLANCA_MEDIOS_REAL "
                "en este mismo archivo (scripts/puente/test_sin_red_en_pruebas_1130.py)."
            )


if __name__ == "__main__":
    unittest.main()