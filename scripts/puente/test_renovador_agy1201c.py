# -*- coding: utf-8 -*-
"""AGY1201C: los mejores modelos gratuitos de la API de Gemini en la flota capaz.

El renovador de pasarelas consulta `models` de la API de Gemini con la clave del nodo,
elige los mejores gratuitos (flash antes que flash-lite; pro si es gratuito) y los
publica en `modelos_extra` de la pasarela `google`, para que la flota capaz los use.
Nunca modelos de pago. Pruebas sin red."""
import importlib.util
import json
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import pasarelas as P

_spec = importlib.util.spec_from_file_location("renovador_agy1201c", os.path.join(AQUI, "renovador-pasarelas.py"))
_R = importlib.util.module_from_spec(_spec)  # type: ignore
_spec.loader.exec_module(_R)  # type: ignore


def _catalogo_gemini():
    """Construye un catálogo de modelos de Gemini para testing.

    Los modelos gratuitos deben tener pricing 0 o id con :free, y soportar tools.
    """
    return {
        "data": [
            {
                "id": "gemini-3.5-flash-lite",
                "pricing": {"prompt": "0", "completion": "0"},
                "context_length": 1000000,
                "supported_parameters": ["tools", "temperature", "system_parameter"],
            },
            {
                "id": "gemini-3.5-flash",
                "pricing": {"prompt": "0", "completion": "0"},
                "context_length": 2000000,
                "supported_parameters": ["tools", "temperature", "system_parameter"],
            },
            {
                "id": "gemini-3.5-flash-002",
                "pricing": {"prompt": "0", "completion": "0"},
                "context_length": 1048576,
                "supported_parameters": ["tools", "temperature", "system_parameter"],
            },
            {
                "id": "gemini-2.5-pro",
                "pricing": {"prompt": "0", "completion": "0"},
                "context_length": 2000000,
                "supported_parameters": ["tools", "temperature", "system_parameter"],
            },
            {
                "id": "gemini-1.5-flash",
                "pricing": {"prompt": "0", "completion": "0"},
                "context_length": 1048576,
                "supported_parameters": ["tools", "temperature", "system_parameter"],
            },
        ]
    }


class TestGoogleGratuitos:
    """Los gratuitos de Gemini van a modelos_extra, no solo flash-lite."""

    def test_fija_prioridad_flash_sobre_flash_lite(self):
        """Los modelos flash van antes que flash-lite por tener más contexto."""
        datos = _catalogo_gemini()
        ids = _R.google_gratuitos(datos)
        assert "gemini-3.5-flash" in ids
        assert ids.index("gemini-3.5-flash") < ids.index("gemini-3.5-flash-lite")

    def test_acepta_modelos_pro_si_son_gratis(self):
        """Gemini pro puede ser gratuito si tiene precio 0."""
        datos = {"data": [{"id": "gemini-2.5-pro", "pricing": {"prompt": "0", "completion": "0"}, "context_length": 2000000, "supported_parameters": ["tools"]}]}
        ids = _R.google_gratuitos(datos)
        assert "gemini-2.5-pro" in ids

    def test_descarta_modelos_de_pago(self):
        """Modelos con precio distinto de 0 no van a modelos_extra."""
        datos = {
            "data": [
                {"id": "gemini-3.5-flash", "pricing": {"prompt": "0.0000003", "completion": "0.0000025"}, "context_length": 2000000, "supported_parameters": ["tools"]},
                {"id": "gemini-2.5-pro", "pricing": {"prompt": "0", "completion": "0"}, "context_length": 2000000, "supported_parameters": ["tools"]},
            ]
        }
        ids = _R.google_gratuitos(datos)
        assert "gemini-3.5-flash" not in ids
        assert "gemini-2.5-pro" in ids

    def test_filtro_contexto_minimo(self):
        """Solo modelos con contexto >= 32000 entran."""
        datos = {
            "data": [
                {"id": "gemini-3.5-flash", "pricing": {"prompt": "0", "completion": "0"}, "context_length": 1000000, "supported_parameters": ["tools"]},
                {"id": "gemini-3.5-flash-lite", "pricing": {"prompt": "0", "completion": "0"}, "context_length": 30000, "supported_parameters": ["tools"]},
            ]
        }
        ids = _R.google_gratuitos(datos, contexto_min=32000)
        assert "gemini-3.5-flash-lite" not in ids
        assert "gemini-3.5-flash" in ids

    def test_filtro_herramientas(self):
        """Modelos sin tools no entran en modelos_extra para la flota capaz."""
        datos = {
            "data": [
                {"id": "gemini-3.5-flash", "pricing": {"prompt": "0", "completion": "0"}, "context_length": 1000000, "supported_parameters": ["tools"]},
                {"id": "gemini-3.5-flash-lite", "pricing": {"prompt": "0", "completion": "0"}, "context_length": 1000000, "supported_parameters": []},
            ]
        }
        ids = _R.google_gratuitos(datos)
        assert "gemini-3.5-flash-lite" not in ids
        assert "gemini-3.5-flash" in ids

    def test_acepta_id_con_free(self):
        """Modelos con :free en el id son gratuitos incluso sin pricing."""
        datos = {
            "data": [
                {"id": "gemini-flash-free", "context_length": 1000000, "supported_parameters": ["tools"]},
            ]
        }
        ids = _R.google_gratuitos(datos)
        assert "gemini-flash-free" in ids

    def test_limita_cantidad(self):
        """Solo los n primeros modelos con más contexto."""
        datos = _catalogo_gemini()
        ids = _R.google_gratuitos(datos, n=2)
        assert len(ids) <= 2


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])