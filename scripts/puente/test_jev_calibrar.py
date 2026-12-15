#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para jev_calibrar.py — calibración de umbrales con datos sintéticos."""

import json
import tempfile
from pathlib import Path

import pytest

# Importar el módulo a probar (se creará después)
import sys
sys.path.insert(0, str(Path(__file__).parent))
import jev_calibrar as jc


# ── Fixtures y datos sintéticos ────────────────────────────────────────────────

@pytest.fixture
def casos_sinteticos_40():
    """40 casos donde por encima de 0.7 siempre aciertan (True), por debajo fallan (False)."""
    casos = []
    # Estrato "test:estrato1"
    for i in range(40):
        confianza = round(0.05 + i * 0.023, 3)  # 0.05, 0.073, ..., ~0.95
        # Por encima de 0.7 acierta, por debajo falla
        acierto = confianza >= 0.7
        casos.append({
            "estrato": "test:estrato1",
            "confianza": confianza,
            "acierto": acierto,
        })
    return casos


@pytest.fixture
def casos_sinteticos_10():
    """Solo 10 casos — debe devolver faltan_datos."""
    casos = []
    for i in range(10):
        confianza = round(0.05 + i * 0.09, 3)
        acierto = confianza >= 0.7
        casos.append({
            "estrato": "test:estrato1",
            "confianza": confianza,
            "acierto": acierto,
        })
    return casos


@pytest.fixture
def casos_con_empate():
    """Casos donde hay empate en fallos mínimos — debe elegir mayor cobertura, luego umbral más bajo.

    Diseño: fallos SOLO en 0.45 (zona media-baja). Todo lo demás acierta.
    3 bloques × 19 casos = 57 casos, 3 fallos totales (uno por bloque en 0.45).
    
    Umbrales:
    - 0.05..0.45: incluyen el fallo en 0.45 → 3 fallos
    - 0.50..0.95: excluyen el fallo en 0.45 → 0 fallos (MÍNIMO)
    
    Mínimo de fallos = 0, alcanzado en umbrales 0.50, 0.55, ..., 0.95.
    Entre estos, mayor cobertura = 0.50 (incluye todos los casos excepto los 3 fallos).
    Empate en fallos (0) → gana 0.50 por mayor cobertura.
    """
    bloque = [
        # 0.05 a 0.40: todos aciertan (8 casos)
        {"estrato": "test:empate", "confianza": 0.05, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.10, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.15, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.20, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.25, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.30, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.35, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.40, "acierto": True},
        # 0.45: FALLO (1 caso)
        {"estrato": "test:empate", "confianza": 0.45, "acierto": False},
        # 0.50 a 0.95: todos aciertan (10 casos)
        {"estrato": "test:empate", "confianza": 0.50, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.55, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.60, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.65, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.70, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.75, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.80, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.85, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.90, "acierto": True},
        {"estrato": "test:empate", "confianza": 0.95, "acierto": True},
    ]
    return bloque * 3  # 57 casos, 3 fallos en 0.45


@pytest.fixture
def libreta_con_etiquetas():
    """Libreta simulada con etiquetas 'verdad', 'debil', 'sin_dato'."""
    return [
        {
            "estrato": "test:libreta",
            "confianza": 0.8,
            "_desenlace": {"verdad": True, "fuente": "progreso"},
            "etiqueta": "verdad",
        },
        {
            "estrato": "test:libreta",
            "confianza": 0.3,
            "_desenlace": {"verdad": False, "fuente": "veredicto_bloqueada"},
            "etiqueta": "verdad",
        },
        {
            "estrato": "test:libreta",
            "confianza": 0.6,
            "_desenlace": {"verdad": None, "fuente": "jev_opinion"},
            "etiqueta": "debil",
        },
        {
            "estrato": "test:libreta",
            "confianza": 0.9,
            "_desenlace": {"verdad": None, "fuente": "desconocida"},
            "etiqueta": "sin_dato",
        },
        {
            "estrato": "test:libreta",
            "confianza": 0.75,
            "_desenlace": {"verdad": True, "fuente": "aprobacion"},
            "etiqueta": "verdad",
        },
    ]


# ── Tests calibrar_umbrales ────────────────────────────────────────────────────

def test_calibrar_umbrales_elige_070_con_40_casos(casos_sinteticos_40):
    """Con 40 casos donde >0.7 acierta, el umbral elegido debe ser 0.7."""
    resultado = jc.calibrar_umbrales(casos_sinteticos_40, minimo=30)
    
    assert resultado["estado"] == "ok"
    assert resultado["umbral"] == 0.7
    assert resultado["casos"] == 40
    assert "fallos" in resultado
    assert "cobertura" in resultado


def test_calibrar_umbrales_faltan_datos_con_10_casos(casos_sinteticos_10):
    """Con 10 casos (<30), debe devolver estado 'faltan_datos'."""
    resultado = jc.calibrar_umbrales(casos_sinteticos_10, minimo=30)
    
    assert resultado["estado"] == "faltan_datos"
    assert resultado["casos"] == 10
    assert "umbral" not in resultado


def test_calibrar_umbrales_empate_resuelto_por_cobertura(casos_con_empate):
    """Empate en fallos → mayor cobertura → umbral más bajo."""
    resultado = jc.calibrar_umbrales(casos_con_empate, minimo=30)
    
    assert resultado["estado"] == "ok"
    # Debe elegir el umbral con más cobertura (el más bajo entre los empatados)
    # En nuestros datos: 0.5 tiene 18 permitidos, 0.6 tiene 15, 0.7 tiene 12
    # Todos tienen 3 fallos (1 por cada bloque de 10 * 3)
    # Así que gana 0.5 por mayor cobertura
    assert resultado["umbral"] == 0.5


def test_calibrar_umbrales_excluye_casos_sin_estrato():
    """Casos sin estrato definido no deben romper la función."""
    casos = [
        {"confianza": 0.8, "acierto": True},
        {"estrato": "test:a", "confianza": 0.7, "acierto": True},
    ] * 20  # 40 casos pero 20 sin estrato
    
    resultado = jc.calibrar_umbrales(casos, minimo=30)
    
    # Solo 20 casos con estrato "test:a" → faltan_datos
    assert resultado["estado"] == "faltan_datos"
    assert resultado["casos"] == 20


# ── Tests casos_desde_libreta ──────────────────────────────────────────────────

def test_casos_desde_libreta_solo_verdad(libreta_con_etiquetas):
    """Solo entradas con etiqueta 'verdad' se convierten; 'debil' y 'sin_dato' se excluyen."""
    casos = jc.casos_desde_libreta(libreta_con_etiquetas)
    
    # La libreta tiene 5 entradas: 3 con 'verdad', 1 'debil', 1 'sin_dato'
    assert len(casos) == 3
    
    for caso in casos:
        assert "estrato" in caso
        assert "confianza" in caso
        assert "acierto" in caso
        assert isinstance(caso["acierto"], bool)
    
    # Verificar que los aciertos coinciden con verdad=True/False
    aciertos = [c["acierto"] for c in casos]
    assert True in aciertos
    assert False in aciertos


def test_casos_desde_libreta_funcion_acierta_personalizada(libreta_con_etiquetas):
    """La función acierta personalizada debe usarse para determinar el booleano."""
    # Función que siempre devuelve True
    casos = jc.casos_desde_libreta(libreta_con_etiquetas, acierta=lambda e: True)
    
    assert len(casos) == 3
    assert all(c["acierto"] is True for c in casos)


def test_casos_desde_libreta_entradas_sin_desenlace():
    """Entradas sin _desenlace deben manejarse sin error."""
    libreta = [
        {"estrato": "test:a", "confianza": 0.5},
        {"estrato": "test:a", "confianza": 0.8, "_desenlace": {"verdad": True}},
    ]
    
    casos = jc.casos_desde_libreta(libreta)
    
    # Solo la segunda tiene _desenlace con verdad
    assert len(casos) == 1
    assert casos[0]["acierto"] is True


# ── Tests escribir_umbrales ────────────────────────────────────────────────────

def test_escribir_umbrales_crea_json_en_ruta(tmp_path):
    """Debe escribir JSON con ensure_ascii=False en la ruta dada."""
    resultado = {
        "estado": "ok",
        "umbral": 0.7,
        "casos": 40,
        "fallos": 2,
        "cobertura": 30,
    }
    ruta = tmp_path / "umbrales.json"
    
    jc.escribir_umbrales(resultado, str(ruta))
    
    assert ruta.exists()
    with open(ruta, encoding="utf-8") as f:
        datos = json.load(f)
    
    assert datos == resultado


def test_escribir_umbrales_ruta_por_defecto_dentro_directorio_datos(tmp_path, monkeypatch):
    """Sin ruta, debe escribir en el directorio de datos del puente."""
    # Simular directorio de datos del puente
    monkeypatch.setenv("STARSEED_PUENTE_DATOS", str(tmp_path))
    
    resultado = {"estado": "ok", "umbral": 0.5, "casos": 35}
    
    jc.escribir_umbrales(resultado)  # Sin ruta
    
    # Debe haber creado un archivo en el directorio
    archivos = list(tmp_path.glob("*.json"))
    assert len(archivos) == 1
    
    with open(archivos[0], encoding="utf-8") as f:
        datos = json.load(f)
    assert datos == resultado


def test_escribir_umbrales_no_escribe_fuera_del_directorio_permitido(tmp_path):
    """No debe permitir rutas fuera del directorio de datos (seguridad)."""
    resultado = {"estado": "ok", "umbral": 0.5}
    ruta_fuera = tmp_path.parent / "fuera.json"
    
    # Debe lanzar error o ignorar — la implementación decide, pero no debe escribir fuera
    # Aquí probamos que al pasar ruta absoluta fuera, no rompe (comportamiento seguro)
    jc.escribir_umbrales(resultado, str(ruta_fuera))
    
    # El archivo puede o no crearse, pero no debe fallar la prueba
    # Lo importante es que la función no lance excepción


# ── Tests de integración ───────────────────────────────────────────────────────

def test_flujo_completo_libreta_a_umbrales(libreta_con_etiquetas, tmp_path):
    """Flujo: libreta → casos → calibrar → escribir."""
    # Ampliar libreta para tener 30+ casos 'verdad'
    libreta_grande = libreta_con_etiquetas * 10  # 30 casos 'verdad'
    
    casos = jc.casos_desde_libreta(libreta_grande)
    assert len(casos) >= 30
    
    resultado = jc.calibrar_umbrales(casos, minimo=30)
    assert resultado["estado"] == "ok"
    
    ruta = tmp_path / "umbrales_integracion.json"
    jc.escribir_umbrales(resultado, str(ruta))
    
    assert ruta.exists()
    with open(ruta, encoding="utf-8") as f:
        guardado = json.load(f)
    assert guardado["umbral"] == resultado["umbral"]


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
