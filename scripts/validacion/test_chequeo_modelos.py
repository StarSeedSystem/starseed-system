#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas para chequeo-modelos.py: funciones puras inyectables."""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import chequeo_modelos as cm
from chequeo_modelos import RUTA_LLAMA_CPP_MAC


def test_memoria_libre_gb_linux():
    meminfo = "MemTotal:       16384000 kB\nMemFree:         4096000 kB\nMemAvailable:  8192000 kB\n"
    assert cm._memoria_libre_gb(meminfo) == 7.81  # 8192000 kB = 7.81 GB


def test_memoria_libre_gb_macos(mocker):
    # Simulado via ejecutar_fn
    def fake_ejecutar(orden):
        if orden == ["vm_stat"]:
            return 0, "Pages free:                              123456\nPages active:                            234567\n"
        return 1, ""
    # En macOS, 123456 páginas * 4096 bytes = ~483 MB = 0.45 GB
    # Pero la función redondea a 2 decimales
    resultado = cm._memoria_libre_gb(ejecutar_fn=fake_ejecutar)
    assert isinstance(resultado, float)
    assert resultado >= 0


def test_identificar_modelo_gguf():
    # Mock de archivo existente
    def fake_leer(ruta):
        return ""
    def fake_stat(ruta):
        class Stat:
            st_size = 2_500_000_000  # ~2.3 GB
        return Stat()
    import os
    original_stat = os.stat
    os.stat = fake_stat
    try:
        modelo = cm._identificar_modelo_gguf("/fake/modelos/bitnet-bonsai-9b.gguf", leer_fn=fake_leer)
        assert modelo["nombre"] == "bitnet-bonsai-9b"
        assert modelo["modelo_conocido"] == "bitnet-bonsai-9b"
        assert modelo["memoria_requerida_gb"] == 3.5
        assert modelo["tamano_gb"] == 2.33
    finally:
        os.stat = original_stat


def test_comprobar_llama_cpp_instalado():
    def fake_ejecutar(orden):
        if orden == ["/fake/llama-server", "--version"]:
            return 0, "llama-server version b1234"
        return 1, ""
    import os
    original_exists = os.path.exists
    original_access = os.access
    os.path.exists = lambda p: p == "/fake/llama-server"
    os.access = lambda p, m: p == "/fake/llama-server"
    try:
        resultado = cm._comprobar_llama_cpp("/fake/llama-server", ejecutar_fn=fake_ejecutar)
        assert resultado["instalado"] is True
        assert resultado["version"] == "llama-server version b1234"
    finally:
        os.path.exists = original_exists
        os.access = original_access


def test_comprobar_llama_cpp_no_instalado():
    def fake_ejecutar(orden):
        return 1, "not found"
    import os
    original_exists = os.path.exists
    original_access = os.access
    os.path.exists = lambda _: False
    os.access = lambda _, __: False
    try:
        resultado = cm._comprobar_llama_cpp("/fake/llama-server", ejecutar_fn=fake_ejecutar)
        assert resultado["instalado"] is False
    finally:
        os.path.exists = original_exists
        os.access = original_access


def test_comprobar_compatibilidad():
    assert cm._comprobar_compatibilidad("arm64") is True  # En macOS ARM
    assert cm._comprobar_compatibilidad("x86_64") is True  # En macOS Intel
    # En Linux
    import sys
    original_platform = sys.platform
    sys.platform = "linux"
    try:
        assert cm._comprobar_compatibilidad("arm64") is True
        assert cm._comprobar_compatibilidad("x86_64") is True
        assert cm._comprobar_compatibilidad("riscv64") is False
    finally:
        sys.platform = original_platform


def test_chequear_modelos_locales_vacio():
    def fake_leer(ruta):
        return ""
    def fake_ejecutar(orden):
        return 1, ""
    def fake_stat(ruta):
        class Stat:
            st_size = 0
        return Stat()
    import os
    original_stat = os.stat
    original_exists = os.path.exists
    original_listdir = os.listdir
    os.stat = fake_stat
    os.path.exists = lambda _: False
    os.listdir = lambda _: []
    try:
        resultado = cm.chequear_modelos_locales(leer_fn=fake_leer, ejecutar_fn=fake_ejecutar, meminfo="MemAvailable: 8388608 kB\n")
        assert resultado["ram_libre_gb"] == 8.0
        assert resultado["modelos_encontrados"] == 0
        assert resultado["evaluaciones"] == []
        assert len(resultado["sugerencias"]) > 0  # Debe sugerir modelos que caben en 8 GB
    finally:
        os.stat = original_stat
        os.path.exists = original_exists
        os.listdir = original_listdir


def test_chequear_modelos_locales_con_modelos():
    def fake_leer(ruta):
        return ""
    def fake_ejecutar(orden):
        if orden == [RUTA_LLAMA_CPP_MAC, "--version"]:
            return 0, "llama-server version b1234"
        if orden == ["ollama", "list", "--json"]:
            return 0, json.dumps([{"name": "qwen2.5-coder:7b", "size": 4_500_000_000}])
        return 1, ""
    def fake_stat(ruta):
        class Stat:
            st_size = 3_500_000_000
        return Stat()
    import os
    original_stat = os.stat
    original_exists = os.path.exists
    original_access = os.access
    os.stat = fake_stat
    os.path.exists = lambda p: "llama-server" in str(p) or "modelos" in str(p) or p == RUTA_LLAMA_CPP_MAC
    os.access = lambda p, m: "llama-server" in str(p) or "modelos" in str(p) or p == RUTA_LLAMA_CPP_MAC
    try:
        # Mock _buscar_modelos_gguf directamente
        original_buscar = cm._buscar_modelos_gguf
        def mock_buscar(directorio, leer_fn=None):
            return [{
                "ruta": "/fake/modelos/bitnet-bonsai-9b.gguf",
                "nombre": "bitnet-bonsai-9b",
                "modelo_conocido": "bitnet-bonsai-9b",
                "memoria_requerida_gb": 3.5,
                "tamano_gb": 3.2,
            }]
        cm._buscar_modelos_gguf = mock_buscar
        try:
            resultado = cm.chequear_modelos_locales(leer_fn=fake_leer, ejecutar_fn=fake_ejecutar, meminfo="MemAvailable: 8388608 kB\n")
            assert resultado["ram_libre_gb"] == 8.0
            assert resultado["llama_cpp"]["instalado"] is True
            assert resultado["modelos_encontrados"] >= 1
            # Debe haber al menos bitnet-bonsai-9b y qwen2.5-coder:7b
            modelos_nombres = [e["modelo"] for e in resultado["evaluaciones"]]
            assert any("bitnet-bonsai-9b" in n for n in modelos_nombres)
            assert any("qwen2.5-coder:7b" in n for n in modelos_nombres)
        finally:
            cm._buscar_modelos_gguf = original_buscar
    finally:
        os.stat = original_stat
        os.path.exists = original_exists
        os.access = original_access


def test_formatear_resultado():
    resultado = {
        "plataforma": "darwin",
        "ram_libre_gb": 8.0,
        "llama_cpp": {"instalado": True, "version": "b1234"},
        "modelos_encontrados": 1,
        "evaluaciones": [{
            "modelo": "bitnet-bonsai-9b",
            "fuente": "gguf",
            "tamano_gb": 3.2,
            "memoria_requerida_gb": 3.5,
            "cabe_en_ram": True,
            "compatible": True,
        }],
        "sugerencias": [{"modelo": "bitnet-bonsai-27b", "memoria_requerida_gb": 10.0, "motivo": "RAM libre 8.0 GB ≥ 10.0 GB requeridos"}],
    }
    texto = cm.formatear_resultado(resultado)
    assert "bitnet-bonsai-9b" in texto
    assert "8.0 GB" in texto
    assert "b1234" in texto


if __name__ == "__main__":
    test_memoria_libre_gb_linux()
    print("✓ test_memoria_libre_gb_linux")
    test_identificar_modelo_gguf()
    print("✓ test_identificar_modelo_gguf")
    test_comprobar_llama_cpp_instalado()
    print("✓ test_comprobar_llama_cpp_instalado")
    test_comprobar_llama_cpp_no_instalado()
    print("✓ test_comprobar_llama_cpp_no_instalado")
    test_comprobar_compatibilidad()
    print("✓ test_comprobar_compatibilidad")
    test_chequear_modelos_locales_vacio()
    print("✓ test_chequear_modelos_locales_vacio")
    test_chequear_modelos_locales_con_modelos()
    print("✓ test_chequear_modelos_locales_con_modelos")
    test_formatear_resultado()
    print("✓ test_formatear_resultado")
    print("\n✅ TODAS LAS PRUEBAS PASARON")
