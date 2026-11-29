#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para estado_direccion_publico.py - funciones puras de resumen y sanitización."""

import pytest
import time
from estado_direccion_publico import resumen, seguro


class TestResumen:
    """Pruebas de la función pura resumen()."""

    def test_resumen_con_datos_completos(self):
        """resumen devuelve la estructura esperada con todos los campos."""
        ahora = time.time()
        progreso = {
            "en_curso": 3,
            "pendientes": 12,
            "integradas_24h": 8,
            "bloqueantes": 2,
            "ultimas": [
                {"id": "TG1", "estado": "en_curso"},
                {"id": "TG2", "estado": "pendiente"},
                {"id": "TG3", "estado": "integrada"},
                {"id": "TG4", "estado": "bloqueada"},
                {"id": "TG5", "estado": "en_curso"},
                {"id": "TG6", "estado": "pendiente"},
                {"id": "TG7", "estado": "integrada"},
                {"id": "TG8", "estado": "bloqueada"},
                {"id": "TG9", "estado": "en_curso"},  # debería truncarse a 8
            ],
        }
        autopublicar = {
            "fase": "publicando",
            "detalle": "Subiendo artefactos a Vercel...",
            "sha8": "abc123de",
            "pendientes": 3,
        }
        pruebas = {
            "numero": 42,
            "version": "v0.5.1-prueba.42",
            "estado": "compilando",
            "plataformas": [
                {"id": "escritorio", "estado": "compilada"},
                {"id": "android", "estado": "compilando"},
            ],
        }

        resultado = resumen(progreso, autopublicar, pruebas, ahora)

        assert resultado["v"] == 1
        assert resultado["t"] == int(ahora)
        assert resultado["enjambre"]["en_curso"] == 3
        assert resultado["enjambre"]["pendientes"] == 12
        assert resultado["enjambre"]["integradas_24h"] == 8
        assert resultado["enjambre"]["bloqueantes"] == 2
        assert len(resultado["enjambre"]["ultimas"]) == 8
        assert resultado["enjambre"]["ultimas"][0]["id"] == "TG1"
        assert resultado["publicacion"]["fase"] == "publicando"
        assert resultado["publicacion"]["detalle"] == "Subiendo artefactos a Vercel..."
        assert resultado["publicacion"]["sha8"] == "abc123de"
        assert resultado["publicacion"]["pendientes"] == 3
        assert resultado["pruebas"]["numero"] == 42
        assert resultado["pruebas"]["version"] == "v0.5.1-prueba.42"
        assert resultado["pruebas"]["estado"] == "compilando"
        assert len(resultado["pruebas"]["plataformas"]) == 2
        assert "disco_gb" in resultado["mac"]
        assert "ram_libre_mb" in resultado["mac"]

    def test_resumen_con_datos_vacios_o_nulos(self):
        """resumen maneja correctamente entradas None o vacías."""
        ahora = time.time()
        resultado = resumen(None, None, None, ahora)

        assert resultado["v"] == 1
        assert resultado["t"] == int(ahora)
        assert resultado["enjambre"]["en_curso"] == 0
        assert resultado["enjambre"]["pendientes"] == 0
        assert resultado["enjambre"]["integradas_24h"] == 0
        assert resultado["enjambre"]["bloqueantes"] == 0
        assert resultado["enjambre"]["ultimas"] == []
        assert resultado["publicacion"]["fase"] == "sin_datos"
        assert resultado["publicacion"]["detalle"] == ""
        assert resultado["publicacion"]["sha8"] == ""
        assert resultado["publicacion"]["pendientes"] == 0
        assert resultado["pruebas"]["numero"] == 0
        assert resultado["pruebas"]["version"] == ""
        assert resultado["pruebas"]["estado"] == "sin_datos"
        assert resultado["pruebas"]["plataformas"] == []
        assert "disco_gb" in resultado["mac"]
        assert "ram_libre_mb" in resultado["mac"]

    def test_resumen_trunca_ultimas_a_8(self):
        """resumen limita ultimas a 8 elementos."""
        ahora = time.time()
        progreso = {
            "ultimas": [{"id": f"T{i}", "estado": "en_curso"} for i in range(15)],
        }
        resultado = resumen(progreso, {}, {}, ahora)
        assert len(resultado["enjambre"]["ultimas"]) == 8

    def test_resumen_recorta_detalle_a_120(self):
        """resumen recorta el detalle de publicación a 120 caracteres."""
        ahora = time.time()
        autopublicar = {
            "detalle": "x" * 200,
        }
        resultado = resumen({}, autopublicar, {}, ahora)
        assert len(resultado["publicacion"]["detalle"]) <= 120


class TestSeguro:
    """Pruebas de la función de sanitización seguro()."""

    def test_seguro_solo_campos_permitidos(self):
        """seguro elimina campos que no están en la lista blanca."""
        datos = {
            "v": 1,
            "t": 1234567890,
            "enjambre": {"en_curso": 1, "extra": "borrar"},
            "publicacion": {"fase": "ok", "secreto": "clave123"},
            "pruebas": {"numero": 1, "interno": "borrar"},
            "mac": {"disco_gb": 100.0, "ram_libre_mb": 2048.0, "ruta": "/Users/alex/secret"},
            "campo_extra": "eliminar",
        }
        resultado = seguro(datos)

        assert "extra" not in resultado["enjambre"]
        assert "secreto" not in resultado["publicacion"]
        assert "interno" not in resultado["pruebas"]
        assert "ruta" not in resultado["mac"]
        assert "campo_extra" not in resultado
        assert resultado["v"] == 1
        assert resultado["enjambre"]["en_curso"] == 1
        assert resultado["publicacion"]["fase"] == "ok"
        assert resultado["pruebas"]["numero"] == 1
        assert resultado["mac"]["disco_gb"] == 100.0

    def test_seguro_elimina_rutas_de_disco(self):
        """seguro elimina cualquier ruta absoluta de disco."""
        datos = {
            "v": 1,
            "t": 1234567890,
            "enjambre": {"en_curso": 0, "pendientes": 0, "integradas_24h": 0, "bloqueantes": 0, "ultimas": []},
            "publicacion": {"fase": "ok", "detalle": "/home/user/secret/file.txt", "sha8": "", "pendientes": 0},
            "pruebas": {"numero": 1, "version": "v1", "estado": "ok", "plataformas": []},
            "mac": {"disco_gb": 100.0, "ram_libre_mb": 2048.0},
        }
        resultado = seguro(datos)
        assert "/home" not in resultado["publicacion"]["detalle"]
        assert "[ruta]" in resultado["publicacion"]["detalle"] or "ruta" not in resultado["publicacion"]["detalle"]

    def test_seguro_elimina_ips(self):
        """seguro elimina direcciones IP."""
        datos = {
            "v": 1,
            "t": 1234567890,
            "enjambre": {"en_curso": 0, "pendientes": 0, "integradas_24h": 0, "bloqueantes": 0, "ultimas": []},
            "publicacion": {"fase": "ok", "detalle": "Conectando a 192.168.1.100...", "sha8": "", "pendientes": 0},
            "pruebas": {"numero": 1, "version": "v1", "estado": "ok", "plataformas": []},
            "mac": {"disco_gb": 100.0, "ram_libre_mb": 2048.0},
        }
        resultado = seguro(datos)
        assert "192.168.1.100" not in resultado["publicacion"]["detalle"]

    def test_seguro_elimina_emails(self):
        """seguro elimina correos electrónicos."""
        datos = {
            "v": 1,
            "t": 1234567890,
            "enjambre": {"en_curso": 0, "pendientes": 0, "integradas_24h": 0, "bloqueantes": 0, "ultimas": []},
            "publicacion": {"fase": "ok", "detalle": "Notificado a usuario@ejemplo.com", "sha8": "", "pendientes": 0},
            "pruebas": {"numero": 1, "version": "v1", "estado": "ok", "plataformas": []},
            "mac": {"disco_gb": 100.0, "ram_libre_mb": 2048.0},
        }
        resultado = seguro(datos)
        assert "usuario@ejemplo.com" not in resultado["publicacion"]["detalle"]

    def test_seguro_elimina_claves_api(self):
        """seguro elimina patrones de claves API."""
        datos = {
            "v": 1,
            "t": 1234567890,
            "enjambre": {"en_curso": 0, "pendientes": 0, "integradas_24h": 0, "bloqueantes": 0, "ultimas": []},
            "publicacion": {"fase": "ok", "detalle": "Token: sk-abc123def456", "sha8": "", "pendientes": 0},
            "pruebas": {"numero": 1, "version": "v1", "estado": "ok", "plataformas": []},
            "mac": {"disco_gb": 100.0, "ram_libre_mb": 2048.0},
        }
        resultado = seguro(datos)
        assert "sk-abc123def456" not in resultado["publicacion"]["detalle"]
        assert "[oculto]" in resultado["publicacion"]["detalle"]

    def test_seguro_elimina_variables_entorno(self):
        """seguro elimina nombres de variables de entorno que parezcan claves."""
        datos = {
            "v": 1,
            "t": 1234567890,
            "enjambre": {"en_curso": 0, "pendientes": 0, "integradas_24h": 0, "bloqueantes": 0, "ultimas": []},
            "publicacion": {"fase": "ok", "detalle": "NEXT_PUBLIC_SUPABASE_ANON_KEY=abc123", "sha8": "", "pendientes": 0},
            "pruebas": {"numero": 1, "version": "v1", "estado": "ok", "plataformas": []},
            "mac": {"disco_gb": 100.0, "ram_libre_mb": 2048.0},
        }
        resultado = seguro(datos)
        # El valor de la variable debe ser sanitizado
        assert "abc123" not in resultado["publicacion"]["detalle"] or "[oculto]" in resultado["publicacion"]["detalle"]


class TestMainUnaPasada:
    """Pruebas de la función main con --una-pasada (integración ligera)."""

    def test_main_una_pasada_sin_archivos(self, tmp_path, monkeypatch):
        """main --una-pasada funciona aunque no existan los archivos de entrada."""
        import estado_direccion_publico as mod

        # Redirigir rutas a directorio temporal vacío
        monkeypatch.setattr(mod, "RUTA_PROGRESO", tmp_path / "progreso.json")
        monkeypatch.setattr(mod, "RUTA_AUTOPUBLICAR", tmp_path / "autopublicar-estado.json")
        monkeypatch.setattr(mod, "RUTA_ESTADO_PUBLICO", tmp_path / "estado-publico.json")

        # Mock de publicar_en_bus para no escribir realmente
        eventos_escritos = []

        def mock_publicar_en_bus(resumen_sanitizado):
            eventos_escritos.append(resumen_sanitizado)
            return True

        monkeypatch.setattr(mod, "publicar_en_bus", mock_publicar_en_bus)
        monkeypatch.setattr(mod, "_debe_publicar", lambda: True)

        # Ejecutar main --una-pasada
        import sys
        sys.argv = ["estado_direccion_publico.py", "--una-pasada"]
        mod.main()

        # Verificar que se intentó publicar
        assert len(eventos_escritos) == 1
        datos = eventos_escritos[0]
        assert datos["v"] == 1
        assert "enjambre" in datos
        assert "publicacion" in datos
        assert "pruebas" in datos
        assert "mac" in datos


if __name__ == "__main__":
    pytest.main([__file__, "-v"])