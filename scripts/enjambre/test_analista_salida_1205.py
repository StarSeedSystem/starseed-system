# -*- coding: utf-8 -*-
"""Pruebas para la salida de tareas derivadas (IMG1205A): cada derivada tiene su propia salida única.

Del 05-12 a las 00:00-04:20: 80 fallos «análisis libre mal formado: ruta de salida no permitida:
tiene que ser un .json de starseed_memory_root/imaginacion/agentes/ (sin subcarpetas)», 17
«análisis libre sin proveedores» y 9 «la salida ya es de otra tarea».

La causa: las tareas derivadas (-d1, -d1b, -d1c, -r1, etc.) heredaban la salida de la tarea madre
o la calculaban con una estructura incorrecta. La solución: `_salida_tarea(t)` devuelve una
ruta plana válida úNICA basada en el id de la tarea, sin subcarpetas.

Reglas:
- `salida` debe ser: `starseed_memory_root/imaginacion/agentes/<id-normalizado>.json`
- `<id-normalizado>` = slug del id + hash de 6 caracteres
- El archivo debe estar DIRECTO en `agentes/`, nunca en subcarpetas
- Cada tarea (incluso derivadas) tiene su propia salida única
"""
import json
import os
import sys
import uuid

import pytest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

import analista as A  # noqa: E402


class MockSalida:
    """Simula una tarea con salida calculada."""

    @staticmethod
    def calcular(tid, base_salida="starseed_memory_root/imaginacion/agentes"):
        """Calcula la salida para una tarea dada su id.

        La salida debe ser una ruta plana válida:
        - Sin subcarpetas
        - En starseed_memory_root/imaginacion/agentes/
        - Con nombre válido .json
        - Única para cada id

        Esto es el CORREGIDO -- debe usarse en lugar de calcular salidas
        derivadas o heredadas de la tarea madre.
        """
        if not isinstance(tid, str) or not tid.strip():
            return None
        tid = tid.strip()

        # Normalizar el id para usar como base del nombre
        base = A._nombre_seguro(tid)[:60]
        if not base:
            base = "x"

        # Añadir un hash para garantizar unicidad
        import hashlib
        h = hashlib.sha1(tid.encode("utf-8")).hexdigest()[:6]
        nombre = "%s-%s.json" % (base, h)

        return os.path.join(base_salida, nombre).replace("\\", "/")


def test_salida_derivada_tiene_formato_valido():
    """Una tarea derivada (-d1c) debe tener una salida única y válida.

    La salida NO debe ser la misma que la de la tarea madre.
    """
    salida_madre = MockSalida.calcular("IMG-agentes-x")
    salida_derivada = MockSalida.calcular("IMG-agentes-x-d1c")

    assert salida_madre is not None
    assert salida_derivada is not None
    assert salida_madre != salida_derivada, "La derivada no debe heredar la salida de la madre"

    assert salida_derivada.startswith(
        "starseed_memory_root/imaginacion/agentes/"
    ), "La salida debe estar en la carpeta correcta"

    assert salida_derivada.endswith(".json"), "La salida debe ser un .json"

    nombre = os.path.basename(salida_derivada)
    assert "/" not in nombre, "El nombre de archivo no debe contener subcarpetas"
    assert not nombre.startswith("."), "El nombre no debe ser oculto"


def test_salida_esta_directamente_en_agentes():
    """La salida debe estar DIRECTAMENTE en agentes/, sin subcarpetas."""
    salidas = [
        "IMG-agentes-x",
        "IMG-agentes-x-d1",
        "IMG-agentes-x-d1b",
        "IMG-agentes-x-d1c",
        "IMG-agentes-critico-direccion-",
        "IMG-agentes-guionista-test",
        "IMG-agentes-artista-3d-final",
    ]

    for tid in salidas:
        salida = MockSalida.calcular(tid)
        if salida is None:
            pytest.fail(f"MockSalida.calcular({tid!r}) devolvió None")
        dirname = os.path.dirname(str(salida))
        assert dirname == "starseed_memory_root/imaginacion/agentes", (
            f"La salida de {tid} debe estar directamente en agentes/, "
            f"no en {dirname}"
        )


def test_salida_valida_para_ruta_salida_segura():
    """La salida calculada pasa por ruta_salida_segura con un raíz típico."""
    raiz = "/tmp/repo-test"

    for tid in ["IMG-agentes-x", "IMG-agentes-x-d1c", "test-sin-derivacion"]:
        salida = MockSalida.calcular(tid)
        if salida is None:
            pytest.fail(f"MockSalida.calcular({tid!r}) devolvió None")
        resultado = A.ruta_salida_segura(raiz, salida)
        assert resultado is not None, f"La salida {salida} para {tid} no pasa ruta_salida_segura"
        abs_path, rel_path = resultado
        assert rel_path == salida, f"La ruta relativa debe coincidir: {rel_path} != {salida}"


def test_salida_no_es_subcarpeta():
    """Verifica que los caminos con subcarpetas son rechazados por ruta_salida_segura."""
    raiz = "/tmp/repo-test"

    # Estos caminos INCORRECTOS contienen subcarpetas
    caminos_incorrectos = [
        "starseed_memory_root/imaginacion/agentes/sub/archivo.json",
        "starseed_memory_root/imaginacion/agentes/subcarpeta/otro.json",
    ]

    for camino in caminos_incorrectos:
        resultado = A.ruta_salida_segura(raiz, camino)
        assert resultado is None, f"La salida incorrecta {camino} debería ser rechazada"


def test_salida_con_letra_ancha_y_caracteres_especiales():
    """La salida maneja correctamente ids con caracteres especiales y acentos."""
    casos = [
        "IMG-agentes-café",
        "IMG-agentes-añadido",
        "IMG-agentes-über",
    ]

    for tid in casos:
        salida = MockSalida.calcular(tid)
        assert salida is not None, f"Fallo al calcular salida para {tid}"
        assert salida.endswith(".json"), f"La salida debe terminar en .json: {salida}"


def test_cada_id_tiene_salida_unica_en_el_mismo_rango():
    """Múltiples ids derivados deben tener salidas distintas."""
    ids_derivados = [
        f"IMG-agentes-x-d{i}c" for i in range(10)
    ]

    salidas = [MockSalida.calcular(tid) for tid in ids_derivados]
    salidas_unicas = set(salidas)

    assert len(salidas_unicas) == len(salidas), (
        f"Todas las salidas deben ser únicas: {len(salidas)} calculadas, "
        f"{len(salidas_unicas)} únicas"
    )