#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas unitarias para el gestor de versiones y compatibilidad de modelos Bonsai."""

import os
import sys
import tempfile
from pathlib import Path

# Añadir el directorio scripts/puente al path para importar el módulo
sys.path.insert(0, str(Path(__file__).parent.parent / "scripts" / "puente"))

from gestor_versiones_bonsai import (
    Version,
    ComponenteModelo,
    ModeloBonsai,
    RegistroVersiones,
    GestorVersionesBonsai,
    EstadoCompatibilidad,
    parsear_version,
    comparar_versiones,
    verificar_compatibilidad,
    generar_reporte_compatibilidad,
)


class TestVersion:
    """Pruebas para la clase Version y funciones de comparación."""

    def test_parsear_version_basica(self):
        v = parsear_version("1.0.0")
        assert v.major == 1
        assert v.minor == 0
        assert v.patch == 0
        assert v.prerelease is None
        assert v.build is None

    def test_parsear_version_con_prerelease(self):
        v = parsear_version("2.1.0-alpha.1")
        assert v.major == 2
        assert v.minor == 1
        assert v.patch == 0
        assert v.prerelease == "alpha.1"
        assert v.build is None

    def test_parsear_version_con_build(self):
        v = parsear_version("1.0.0+build.123")
        assert v.major == 1
        assert v.minor == 0
        assert v.patch == 0
        assert v.prerelease is None
        assert v.build == "build.123"

    def test_parsear_version_completa(self):
        v = parsear_version("3.2.1-beta.2+sha.abc123")
        assert v.major == 3
        assert v.minor == 2
        assert v.patch == 1
        assert v.prerelease == "beta.2"
        assert v.build == "sha.abc123"

    def test_parsear_version_invalida(self):
        try:
            parsear_version("no-es-version")
            assert False, "Debería haber lanzado ValueError"
        except ValueError:
            pass

    def test_comparar_versiones_mayor(self):
        assert comparar_versiones("2.0.0", "1.9.9") > 0
        assert comparar_versiones("1.1.0", "1.0.9") > 0
        assert comparar_versiones("1.0.1", "1.0.0") > 0

    def test_comparar_versiones_menor(self):
        assert comparar_versiones("1.0.0", "2.0.0") < 0
        assert comparar_versiones("1.0.0", "1.1.0") < 0
        assert comparar_versiones("1.0.0", "1.0.1") < 0

    def test_comparar_versiones_igual(self):
        assert comparar_versiones("1.0.0", "1.0.0") == 0
        assert comparar_versiones("2.1.3", "2.1.3") == 0

    def test_comparar_con_prerelease(self):
        assert comparar_versiones("1.0.0", "1.0.0-alpha") > 0
        assert comparar_versiones("1.0.0-beta", "1.0.0-alpha") > 0
        assert comparar_versiones("1.0.0-rc.1", "1.0.0-beta.2") > 0


class TestComponenteModelo:
    """Pruebas para componentes de modelo (GGUF, mmproj, tokenizer)."""

    def test_crear_componente(self):
        comp = ComponenteModelo(
            nombre="gguf",
            version="1.0.0",
            checksum="sha256:abc123",
            url="https://example.com/model.gguf"
        )
        assert comp.nombre == "gguf"
        assert comp.version == "1.0.0"
        assert comp.checksum == "sha256:abc123"

    def test_componente_sin_url(self):
        comp = ComponenteModelo(nombre="tokenizer", version="1.0.0")
        assert comp.url is None
        assert comp.checksum is None


class TestModeloBonsai:
    """Pruebas para el modelo Bonsai completo."""

    def test_crear_modelo_basico(self):
        modelo = ModeloBonsai(
            id="bonsai-9b",
            nombre="Ternary Bonsai 9B",
            version="1.0.0",
            arquitectura="1.58-bit ternario",
            parametros="9B",
            componentes={
                "gguf": ComponenteModelo("gguf", "1.0.0"),
                "mmproj": ComponenteModelo("mmproj", "1.0.0"),
                "tokenizer": ComponenteModelo("tokenizer", "1.0.0"),
            }
        )
        assert modelo.id == "bonsai-9b"
        assert len(modelo.componentes) == 3

    def test_modelo_version_compatible(self):
        modelo = ModeloBonsai(
            id="test",
            nombre="Test",
            version="2.0.0",
            arquitectura="test",
            parametros="1B",
            componentes={
                "gguf": ComponenteModelo("gguf", "2.0.0"),
                "mmproj": ComponenteModelo("mmproj", "2.0.0"),
                "tokenizer": ComponenteModelo("tokenizer", "2.0.0"),
            }
        )
        assert modelo.version == "2.0.0"


class TestRegistroVersiones:
    """Pruebas para el registro de versiones."""

    def test_crear_registro_vacio(self):
        registro = RegistroVersiones()
        assert len(registro.modelos) == 0

    def test_agregar_modelo(self):
        registro = RegistroVersiones()
        modelo = ModeloBonsai(
            id="test-model",
            nombre="Test Model",
            version="1.0.0",
            arquitectura="test",
            parametros="1B",
            componentes={
                "gguf": ComponenteModelo("gguf", "1.0.0"),
                "mmproj": ComponenteModelo("mmproj", "1.0.0"),
                "tokenizer": ComponenteModelo("tokenizer", "1.0.0"),
            }
        )
        registro.agregar_modelo(modelo)
        assert "test-model" in registro.modelos
        assert registro.modelos["test-model"] == modelo

    def test_obtener_modelo(self):
        registro = RegistroVersiones()
        modelo = ModeloBonsai(
            id="test-model",
            nombre="Test Model",
            version="1.0.0",
            arquitectura="test",
            parametros="1B",
            componentes={}
        )
        registro.agregar_modelo(modelo)
        assert registro.obtener_modelo("test-model") == modelo
        assert registro.obtener_modelo("inexistente") is None

    def test_listar_modelos(self):
        registro = RegistroVersiones()
        for i in range(3):
            modelo = ModeloBonsai(
                id=f"model-{i}",
                nombre=f"Model {i}",
                version="1.0.0",
                arquitectura="test",
                parametros="1B",
                componentes={}
            )
            registro.agregar_modelo(modelo)
        assert len(registro.listar_modelos()) == 3


class TestGestorVersionesBonsai:
    """Pruebas para el gestor principal."""

    def test_crear_gestor(self):
        gestor = GestorVersionesBonsai()
        assert gestor.registro is not None

    def test_cargar_desde_yaml(self):
        # Crear YAML temporal
        yaml_content = """
modelos:
  - id: "bonsai-9b"
    nombre: "Ternary Bonsai 9B"
    version: "1.0.0"
    arquitectura: "1.58-bit ternario"
    parametros: "9B"
    componentes:
      gguf:
        nombre: "gguf"
        version: "1.0.0"
      mmproj:
        nombre: "mmproj"
        version: "1.0.0"
      tokenizer:
        nombre: "tokenizer"
        version: "1.0.0"
"""
        with tempfile.NamedTemporaryFile(mode='w', suffix='.yaml', delete=False) as f:
            f.write(yaml_content)
            temp_path = f.name

        try:
            gestor = GestorVersionesBonsai.cargar_desde_yaml(temp_path)
            assert "bonsai-9b" in gestor.registro.modelos
            modelo = gestor.registro.modelos["bonsai-9b"]
            assert modelo.nombre == "Ternary Bonsai 9B"
            assert modelo.version == "1.0.0"
        finally:
            os.unlink(temp_path)

    def test_verificar_compatibilidad_compatible(self):
        gestor = GestorVersionesBonsai()
        modelo = ModeloBonsai(
            id="test",
            nombre="Test",
            version="1.0.0",
            arquitectura="test",
            parametros="1B",
            componentes={
                "gguf": ComponenteModelo("gguf", "1.0.0"),
                "mmproj": ComponenteModelo("mmproj", "1.0.0"),
                "tokenizer": ComponenteModelo("tokenizer", "1.0.0"),
            }
        )
        gestor.registro.agregar_modelo(modelo)

        # Verificar con las mismas versiones
        componentes_locales = {
            "gguf": "1.0.0",
            "mmproj": "1.0.0",
            "tokenizer": "1.0.0",
        }
        resultado = gestor.verificar_compatibilidad("test", componentes_locales)
        assert resultado.estado == EstadoCompatibilidad.COMPATIBLE
        assert len(resultado.incompatibilidades) == 0

    def test_verificar_compatibilidad_incompatible(self):
        gestor = GestorVersionesBonsai()
        modelo = ModeloBonsai(
            id="test",
            nombre="Test",
            version="2.0.0",
            arquitectura="test",
            parametros="1B",
            componentes={
                "gguf": ComponenteModelo("gguf", "2.0.0"),
                "mmproj": ComponenteModelo("mmproj", "2.0.0"),
                "tokenizer": ComponenteModelo("tokenizer", "2.0.0"),
            }
        )
        gestor.registro.agregar_modelo(modelo)

        # Verificar con versiones antiguas
        componentes_locales = {
            "gguf": "1.0.0",
            "mmproj": "1.0.0",
            "tokenizer": "1.0.0",
        }
        resultado = gestor.verificar_compatibilidad("test", componentes_locales)
        assert resultado.estado == EstadoCompatibilidad.INCOMPATIBLE
        assert len(resultado.incompatibilidades) > 0

    def test_verificar_compatibilidad_modelo_inexistente(self):
        gestor = GestorVersionesBonsai()
        resultado = gestor.verificar_compatibilidad("inexistente", {})
        assert resultado.estado == EstadoCompatibilidad.UNKNOWN

    def test_detectar_actualizaciones_disponibles(self):
        gestor = GestorVersionesBonsai()
        modelo = ModeloBonsai(
            id="test",
            nombre="Test",
            version="2.0.0",
            arquitectura="test",
            parametros="1B",
            componentes={
                "gguf": ComponenteModelo("gguf", "2.0.0"),
                "mmproj": ComponenteModelo("mmproj", "2.0.0"),
                "tokenizer": ComponenteModelo("tokenizer", "2.0.0"),
            }
        )
        gestor.registro.agregar_modelo(modelo)

        # Versión local más antigua
        actualizaciones = gestor.detectar_actualizaciones("test", "1.0.0")
        assert len(actualizaciones) > 0
        assert any(a.componente == "modelo" and a.version_nueva == "2.0.0" for a in actualizaciones)

    def test_detectar_actualizaciones_sin_novedades(self):
        gestor = GestorVersionesBonsai()
        modelo = ModeloBonsai(
            id="test",
            nombre="Test",
            version="1.0.0",
            arquitectura="test",
            parametros="1B",
            componentes={}
        )
        gestor.registro.agregar_modelo(modelo)

        actualizaciones = gestor.detectar_actualizaciones("test", "1.0.0")
        assert len(actualizaciones) == 0

    def test_generar_reporte_compatibilidad(self):
        gestor = GestorVersionesBonsai()
        modelo = ModeloBonsai(
            id="test",
            nombre="Test Model",
            version="1.0.0",
            arquitectura="test",
            parametros="1B",
            componentes={
                "gguf": ComponenteModelo("gguf", "1.0.0"),
                "mmproj": ComponenteModelo("mmproj", "1.0.0"),
                "tokenizer": ComponenteModelo("tokenizer", "1.0.0"),
            }
        )
        gestor.registro.agregar_modelo(modelo)

        reporte = gestor.generar_reporte("test", {
            "gguf": "1.0.0",
            "mmproj": "1.0.0",
            "tokenizer": "1.0.0",
        })
        assert "COMPATIBLE" in reporte
        assert "test" in reporte.lower()
        assert "gguf" in reporte.lower()


class TestFuncionesAuxiliares:
    """Pruebas para funciones auxiliares exportadas."""

    def test_parsear_version_exportada(self):
        v = parsear_version("1.2.3")
        assert v.major == 1
        assert v.minor == 2
        assert v.patch == 3

    def test_comparar_versiones_exportada(self):
        assert comparar_versiones("2.0.0", "1.0.0") > 0

    def test_verificar_compatibilidad_exportada(self):
        # Esta prueba usa la función auxiliar directamente
        from gestor_versiones_bonsai import verificar_compatibilidad as vc
        modelo = ModeloBonsai(
            id="test",
            nombre="Test",
            version="1.0.0",
            arquitectura="test",
            parametros="1B",
            componentes={
                "gguf": ComponenteModelo("gguf", "1.0.0"),
            }
        )
        registro = RegistroVersiones()
        registro.agregar_modelo(modelo)

        resultado = vc(registro, "test", {"gguf": "1.0.0"})
        assert resultado.estado == EstadoCompatibilidad.COMPATIBLE


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])