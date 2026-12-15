#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Pruebas para scripts/imagenes/explorador_modelos.py
"""

import pytest
from explorador_modelos import (
    obtener_modelos_recientes,
    buscar_familia,
    variantes_nuevas,
    informe_variantes,
)


# Respuestas JSON de ejemplo para pruebas

MODELOS_RECIENTES_JSON = [
    {
        "modelId": "Qwen/Qwen-Image-2.1-Turbo",
        "author": "Qwen",
        "lastModified": "2026-10-15T10:00:00.000Z",
        "tags": ["text-to-image"],
        "likes": 100,
        "downloads": 5000,
        "license": "apache-2.0",
        "gated": False,
    },
    {
        "modelId": "Qwen/Qwen-Image-2.0",
        "author": "Qwen",
        "lastModified": "2026-10-10T10:00:00.000Z",
        "tags": ["text-to-image"],
        "likes": 200,
        "downloads": 10000,
        "license": "apache-2.0",
        "gated": False,
    },
    {
        "modelId": "black-forest-labs/FLUX.1-dev",
        "author": "black-forest-labs",
        "lastModified": "2026-10-14T10:00:00.000Z",
        "tags": ["text-to-image"],
        "likes": 500,
        "downloads": 20000,
        "license": "other",
        "gated": True,
    },
    {
        "modelId": "stabilityai/stable-diffusion-3.5-large",
        "author": "stabilityai",
        "lastModified": "2026-10-13T10:00:00.000Z",
        "tags": ["text-to-image"],
        "likes": 300,
        "downloads": 15000,
        "license": "creativeml-openrail++-m",
        "gated": False,
    },
    {
        "modelId": "Qwen/Qwen-Image-Edit",
        "author": "Qwen",
        "lastModified": "2026-10-12T10:00:00.000Z",
        "tags": ["text-to-image"],
        "likes": 150,
        "downloads": 8000,
        "license": "apache-2.0",
        "gated": False,
    },
]

BUSCAR_FAMILIA_QWEN_JSON = [
    {
        "modelId": "Qwen/Qwen-Image-2.1-Turbo",
        "author": "Qwen",
        "lastModified": "2026-10-15T10:00:00.000Z",
        "tags": ["text-to-image"],
        "likes": 100,
        "license": "apache-2.0",
        "gated": False,
    },
    {
        "modelId": "Qwen/Qwen-Image-2.0",
        "author": "Qwen",
        "lastModified": "2026-10-10T10:00:00.000Z",
        "tags": ["text-to-image"],
        "likes": 200,
        "license": "apache-2.0",
        "gated": False,
    },
    {
        "modelId": "Qwen/Qwen-Image-Edit",
        "author": "Qwen",
        "lastModified": "2026-10-12T10:00:00.000Z",
        "tags": ["text-to-image"],
        "likes": 150,
        "license": "apache-2.0",
        "gated": False,
    },
]

BUSCAR_FAMILIA_FLUX_JSON = [
    {
        "modelId": "black-forest-labs/FLUX.1-dev",
        "author": "black-forest-labs",
        "lastModified": "2026-10-14T10:00:00.000Z",
        "tags": ["text-to-image"],
        "likes": 500,
        "license": "other",
        "gated": True,
    },
    {
        "modelId": "black-forest-labs/FLUX.1-schnell",
        "author": "black-forest-labs",
        "lastModified": "2026-10-11T10:00:00.000Z",
        "tags": ["text-to-image"],
        "likes": 400,
        "license": "apache-2.0",
        "gated": False,
    },
]


def _json_recientes_ok(url: str):
    """Mock _json que devuelve MODELOS_RECIENTES_JSON para la URL de recientes."""
    assert "sort=lastModified" in url
    assert "direction=-1" in url
    assert "pipeline_tag=text-to-image" in url
    return (200, {}, MODELOS_RECIENTES_JSON)


def _json_recientes_vacio(url: str):
    """Mock _json que devuelve lista vacía."""
    assert "sort=lastModified" in url
    return (200, {}, [])


def _json_buscar_qwen(url: str):
    """Mock _json para búsqueda de familia Qwen."""
    assert "search=Qwen" in url
    assert "pipeline_tag=text-to-image" in url
    return (200, {}, BUSCAR_FAMILIA_QWEN_JSON)


def _json_buscar_flux(url: str):
    """Mock _json para búsqueda de familia FLUX."""
    assert "search=FLUX" in url
    assert "pipeline_tag=text-to-image" in url
    return (200, {}, BUSCAR_FAMILIA_FLUX_JSON)


def _json_buscar_vacio(url: str):
    """Mock _json que devuelve lista vacía para búsqueda."""
    assert "search=" in url
    return (200, {}, [])


def _json_error(url: str):
    """Mock _json que simula error de red."""
    return (500, {}, None)


class TestObtenerModelosRecientes:
    """Pruebas para obtener_modelos_recientes."""

    def test_arma_url_con_lastModified(self):
        """Verifica que la URL incluye sort=lastModified&direction=-1."""
        resultados = obtener_modelos_recientes(limite=30, _json=_json_recientes_ok)
        assert len(resultados) == 5
        assert resultados[0]["modelId"] == "Qwen/Qwen-Image-2.1-Turbo"

    def test_lista_vacia(self):
        """Verifica que devuelve lista vacía si no hay resultados."""
        resultados = obtener_modelos_recientes(limite=10, _json=_json_recientes_vacio)
        assert resultados == []

    def test_error_red(self):
        """Verifica que devuelve lista vacía en caso de error."""
        resultados = obtener_modelos_recientes(limite=10, _json=_json_error)
        assert resultados == []


class TestBuscarFamilia:
    """Pruebas para buscar_familia."""

    def test_buscar_qwen(self):
        """Verifica búsqueda de familia Qwen."""
        resultados = buscar_familia("Qwen", limite=20, _json=_json_buscar_qwen)
        assert len(resultados) == 3
        assert all("Qwen" in m["modelId"] for m in resultados)

    def test_buscar_flux(self):
        """Verifica búsqueda de familia FLUX."""
        resultados = buscar_familia("FLUX", limite=20, _json=_json_buscar_flux)
        assert len(resultados) == 2
        assert all("FLUX" in m["modelId"].upper() for m in resultados)

    def test_familia_sin_resultados(self):
        """Verifica que devuelve lista vacía si no hay resultados."""
        resultados = buscar_familia("Inexistente", limite=20, _json=_json_buscar_vacio)
        assert resultados == []


class TestVariantesNuevas:
    """Pruebas para variantes_nuevas (función PURA)."""

    def test_variantes_nuevas_qwen(self):
        """Verifica detección de variantes nuevas de Qwen-Image."""
        conocidos = {"Qwen/Qwen-Image-2.0", "Qwen/Qwen-Image-Edit"}
        resultados = variantes_nuevas("Qwen-Image", BUSCAR_FAMILIA_QWEN_JSON, conocidos)

        assert len(resultados) == 1
        assert resultados[0]["modelId"] == "Qwen/Qwen-Image-2.1-Turbo"
        assert resultados[0]["sufijo"] == "2.1-Turbo"
        # Verificar orden por lastModified descendente
        assert resultados[0]["lastModified"] == "2026-10-15T10:00:00.000Z"

    def test_variantes_nuevas_todas_nuevas(self):
        """Verifica cuando todas son nuevas."""
        conocidos = set()
        resultados = variantes_nuevas("Qwen-Image", BUSCAR_FAMILIA_QWEN_JSON, conocidos)

        assert len(resultados) == 3
        # Orden por fecha descendente
        assert resultados[0]["modelId"] == "Qwen/Qwen-Image-2.1-Turbo"
        assert resultados[1]["modelId"] == "Qwen/Qwen-Image-Edit"
        assert resultados[2]["modelId"] == "Qwen/Qwen-Image-2.0"

    def test_variantes_nuevas_ninguna_nueva(self):
        """Verifica cuando todas ya son conocidas."""
        conocidos = {"Qwen/Qwen-Image-2.1-Turbo", "Qwen/Qwen-Image-2.0", "Qwen/Qwen-Image-Edit"}
        resultados = variantes_nuevas("Qwen-Image", BUSCAR_FAMILIA_QWEN_JSON, conocidos)

        assert resultados == []

    def test_variantes_nuevas_familia_sin_coincidencias(self):
        """Verifica familia que no coincide con ningún modelo en resultados."""
        resultados = variantes_nuevas("StableDiffusion", BUSCAR_FAMILIA_QWEN_JSON, set())
        assert resultados == []

    def test_variantes_nuevas_case_insensitive(self):
        """Verifica que la coincidencia de familia es case-insensitive."""
        conocidos = set()
        resultados = variantes_nuevas("qwen-image", BUSCAR_FAMILIA_QWEN_JSON, conocidos)
        assert len(resultados) == 3

    def test_variantes_nuevas_sufijo_correcto(self):
        """Verifica que el sufijo se extrae correctamente."""
        conocidos = {"Qwen/Qwen-Image-2.0"}
        resultados = variantes_nuevas("Qwen-Image", BUSCAR_FAMILIA_QWEN_JSON, conocidos)

        # Buscar la variante 2.1-Turbo
        v_turbo = next(v for v in resultados if v["modelId"] == "Qwen/Qwen-Image-2.1-Turbo")
        assert v_turbo["sufijo"] == "2.1-Turbo"

        # Buscar la variante Edit
        v_edit = next(v for v in resultados if v["modelId"] == "Qwen/Qwen-Image-Edit")
        assert v_edit["sufijo"] == "Edit"


class TestInformeVariantes:
    """Pruebas para informe_variantes."""

    def test_informe_variantes_qwen(self):
        """Verifica informe para familia Qwen."""
        conocidos = {"Qwen/Qwen-Image-2.0"}
        informe = informe_variantes(
            ["Qwen-Image"],
            conocidos,
            _json=_json_buscar_qwen
        )

        assert "Qwen-Image" in informe
        assert len(informe["Qwen-Image"]) == 2  # 2.1-Turbo y Edit son nuevas

    def test_informe_variantes_multiple_familias(self):
        """Verifica informe con múltiples familias."""

        def _json_multi(url: str):
            if "search=Qwen" in url:
                return (200, {}, BUSCAR_FAMILIA_QWEN_JSON)
            if "search=FLUX" in url:
                return (200, {}, BUSCAR_FAMILIA_FLUX_JSON)
            return (200, {}, [])

        conocidos = {"Qwen/Qwen-Image-2.0", "black-forest-labs/FLUX.1-dev"}
        informe = informe_variantes(
            ["Qwen-Image", "FLUX"],
            conocidos,
            _json=_json_multi
        )

        assert "Qwen-Image" in informe
        assert "FLUX" in informe
        assert len(informe["Qwen-Image"]) == 2
        assert len(informe["FLUX"]) == 1  # solo FLUX.1-schnell es nueva

    def test_informe_variantes_familia_vacia(self):
        """Verifica familia sin resultados devuelve lista vacía."""
        def _json_vacio(url: str):
            return (200, {}, [])

        informe = informe_variantes(
            ["Inexistente"],
            set(),
            _json=_json_vacio
        )

        assert informe["Inexistente"] == []


if __name__ == "__main__":
    pytest.main([__file__, "-v"])