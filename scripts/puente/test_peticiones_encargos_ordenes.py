#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para peticiones_encargos_ordenes.py — lógica pura de /encargos, /pausa, /sigue, /cancela."""
import os
import sys
sys.path.insert(0, os.path.dirname(__file__))

from peticiones_encargos_ordenes import listar_encargos, cambiar_estado


def cola_base():
    """Cola de ejemplo con varios estados."""
    return [
        {"id": 10, "estado": "hecha", "texto": "encargo ya terminado", "recibida": 1000.0},
        {"id": 9, "estado": "en_curso", "texto": "encargo en marcha ahora", "recibida": 2000.0},
        {"id": 8, "estado": "fallida", "texto": "encargo que falló", "recibida": 3000.0},
        {"id": 7, "estado": "nueva", "texto": "encargo nuevo sin empezar", "recibida": 4000.0},
        {"id": 6, "estado": "reintentar", "texto": "encargo para reintentar", "recibida": 5000.0},
        {"id": 5, "estado": "esperando_sesion", "texto": "encargo esperando sesión", "recibida": 6000.0},
        {"id": 4, "estado": "en_direccion", "texto": "encargo en dirección", "recibida": 7000.0},
        {"id": 3, "estado": "pausada", "texto": "encargo pausado anteriormente", "recibida": 8000.0},
        {"id": 2, "estado": "nueva", "texto": "otro encargo nuevo", "recibida": 9000.0},
        {"id": 1, "estado": "nueva", "texto": "encargo más antiguo", "recibida": 10000.0},
    ]


# ---- listar_encargos ----

def test_listar_encargos_solo_abiertos():
    """Solo muestra estados no terminados (incluye en_curso, excluye hecha y fallida)."""
    cola = cola_base()
    texto = listar_encargos(cola)
    lineas = texto.strip().split("\n")
    # Debe haber 8 encargos no terminados: nueva(3), en_curso(1), reintentar(1), esperando_sesion(1), en_direccion(1), pausada(1)
    assert len(lineas) == 8
    # Verifica que no aparecen los cerrados
    assert "encargo ya terminado" not in texto
    assert "encargo que falló" not in texto
    # en_curso SÍ se lista (según especificación)
    assert "en marcha ahora" in texto


def test_listar_encargos_orden_recientes_primero():
    """Más recientes primero (mayor recibida primero)."""
    cola = cola_base()
    texto = listar_encargos(cola)
    lineas = texto.strip().split("\n")
    # Orden descendente por recibida: id=1 (10000), id=2 (9000), id=3 (8000), id=4 (7000), id=5 (6000), id=6 (5000), id=7 (4000), id=9 (2000), id=10 (1000), id=8 (3000)
    # Pero solo estados listables: nueva, en_curso, reintentar, esperando_sesion, pausada, en_direccion
    # id=1 (nueva, 10000), id=2 (nueva, 9000), id=3 (pausada, 8000), id=4 (en_direccion, 7000), id=5 (esperando_sesion, 6000), id=6 (reintentar, 5000), id=7 (nueva, 4000), id=9 (en_curso, 2000)
    assert "encargo más antiguo" in lineas[0]  # id=1, recibida=10000
    assert "otro encargo nuevo" in lineas[1]  # id=2, recibida=9000
    assert "encargo pausado anteriormente" in lineas[2]  # id=3, recibida=8000
    assert "encargo en dirección" in lineas[3]  # id=4, recibida=7000
    assert "encargo esperando sesión" in lineas[4]  # id=5, recibida=6000
    assert "encargo para reintentar" in lineas[5]  # id=6, recibida=5000
    assert "encargo nuevo sin empezar" in lineas[6]  # id=7, recibida=4000
    assert "encargo en marcha ahora" in lineas[7]  # id=9, recibida=2000


def test_listar_encargos_limite():
    """Respeta el límite de líneas."""
    cola = cola_base()
    texto = listar_encargos(cola, limite=3)
    lineas = texto.strip().split("\n")
    assert len(lineas) == 3


def test_listar_encargos_titulo_recortado_60():
    """Título recortado a 60 caracteres."""
    cola = [{"id": 1, "estado": "nueva", "texto": "a" * 70, "recibida": 1000.0}]
    texto = listar_encargos(cola)
    assert "a" * 60 in texto
    assert "a" * 61 not in texto


def test_listar_encargos_vacia():
    """Cola vacía → mensaje específico."""
    texto = listar_encargos([])
    assert texto == "No tienes encargos abiertos."


def test_listar_encargos_solo_cerrados():
    """Cola solo con encargos cerrados → mensaje vacío."""
    cola = [
        {"id": 1, "estado": "hecha", "texto": "hecho", "recibida": 1000.0},
        {"id": 2, "estado": "fallida", "texto": "fallo", "recibida": 2000.0},
    ]
    texto = listar_encargos(cola)
    assert texto == "No tienes encargos abiertos."


def test_listar_encargos_formato_linea():
    """Cada línea: 'n. título (estado)'."""
    cola = [{"id": 42, "estado": "nueva", "texto": "mi encargo", "recibida": 1000.0}]
    texto = listar_encargos(cola)
    assert texto == "1. mi encargo (nueva)"


# ---- cambiar_estado ----

# Estados abiertos válidos para operaciones
ABIERTOS = {"nueva", "reintentar", "esperando_sesion", "pausada", "en_direccion"}

def test_cambiar_estado_pausa_exito_nueva():
    """pausa sobre nueva → pasa a pausada."""
    cola = [{"id": 1, "estado": "nueva", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "pausa", "1")
    assert nueva_cola[0]["estado"] == "pausada"
    assert "pausado" in msg.lower()
    # Original no mutada
    assert cola[0]["estado"] == "nueva"


def test_cambiar_estado_pausa_exito_reintentar():
    """pausa sobre reintentar → pasa a pausada."""
    cola = [{"id": 1, "estado": "reintentar", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "pausa", "1")
    assert nueva_cola[0]["estado"] == "pausada"


def test_cambiar_estado_pausa_exito_esperando_sesion():
    """pausa sobre esperando_sesion → pasa a pausada."""
    cola = [{"id": 1, "estado": "esperando_sesion", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "pausa", "1")
    assert nueva_cola[0]["estado"] == "pausada"


def test_cambiar_estado_pausa_error_en_curso():
    """pausa sobre en_curso → error, no se puede pausar."""
    cola = [{"id": 1, "estado": "en_curso", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "pausa", "1")
    assert nueva_cola[0]["estado"] == "en_curso"  # sin cambios
    assert "ya está en marcha" in msg
    assert "no se puede pausar" in msg


def test_cambiar_estado_pausa_error_ya_pausada():
    """pausa sobre pausada → error (ya está pausada)."""
    cola = [{"id": 1, "estado": "pausada", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "pausa", "1")
    assert nueva_cola[0]["estado"] == "pausada"
    assert "ya está pausad" in msg.lower()


def test_cambiar_estado_sigue_exito_pausada():
    """sigue sobre pausada → vuelve a nueva."""
    cola = [{"id": 1, "estado": "pausada", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "sigue", "1")
    assert nueva_cola[0]["estado"] == "nueva"
    assert "reanudado" in msg.lower() or "vuelve" in msg.lower()


def test_cambiar_estado_sigue_error_no_pausada():
    """sigue sobre estado no pausada → error."""
    for est in ["nueva", "reintentar", "esperando_sesion", "en_direccion"]:
        cola = [{"id": 1, "estado": est, "texto": "encargo", "recibida": 1000.0}]
        nueva_cola, msg = cambiar_estado(cola, "sigue", "1")
        assert nueva_cola[0]["estado"] == est
        assert "solo se puede reanudar" in msg.lower() or "no está pausad" in msg.lower()
    # en_curso tiene mensaje específico
    cola = [{"id": 1, "estado": "en_curso", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "sigue", "1")
    assert nueva_cola[0]["estado"] == "en_curso"
    assert "en marcha" in msg.lower()


def test_cambiar_estado_cancela_exito_nueva():
    """cancela sobre nueva → pasa a fallida con motivo cancelada por ti."""
    cola = [{"id": 1, "estado": "nueva", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "cancela", "1")
    assert nueva_cola[0]["estado"] == "fallida"
    assert nueva_cola[0].get("motivo") == "cancelada por ti"
    assert "cancelado" in msg.lower()


def test_cambiar_estado_cancela_exito_reintentar():
    """cancela sobre reintentar → fallida."""
    cola = [{"id": 1, "estado": "reintentar", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "cancela", "1")
    assert nueva_cola[0]["estado"] == "fallida"
    assert nueva_cola[0].get("motivo") == "cancelada por ti"


def test_cambiar_estado_cancela_exito_esperando_sesion():
    """cancela sobre esperando_sesion → fallida."""
    cola = [{"id": 1, "estado": "esperando_sesion", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "cancela", "1")
    assert nueva_cola[0]["estado"] == "fallida"


def test_cambiar_estado_cancela_exito_pausada():
    """cancela sobre pausada → fallida."""
    cola = [{"id": 1, "estado": "pausada", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "cancela", "1")
    assert nueva_cola[0]["estado"] == "fallida"


def test_cambiar_estado_cancela_exito_en_direccion():
    """cancela sobre en_direccion → fallida."""
    cola = [{"id": 1, "estado": "en_direccion", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "cancela", "1")
    assert nueva_cola[0]["estado"] == "fallida"


def test_cambiar_estado_cancela_error_en_curso():
    """cancela sobre en_curso → error (no se puede cancelar en marcha)."""
    cola = [{"id": 1, "estado": "en_curso", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "cancela", "1")
    assert nueva_cola[0]["estado"] == "en_curso"
    assert "en marcha" in msg.lower()
    assert "no se puede cancelar" in msg.lower()


def test_cambiar_estado_cancela_error_ya_hecha():
    """cancela sobre hecha → error."""
    cola = [{"id": 1, "estado": "hecha", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "cancela", "1")
    assert nueva_cola[0]["estado"] == "hecha"
    assert "ya está" in msg.lower() or "terminad" in msg.lower()


def test_cambiar_estado_cancela_error_ya_fallida():
    """cancela sobre fallida → error."""
    cola = [{"id": 1, "estado": "fallida", "texto": "encargo", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "cancela", "1")
    assert nueva_cola[0]["estado"] == "fallida"
    assert "ya está" in msg.lower() or "fallida" in msg.lower()


# ---- Referencias ----

def test_cambiar_estado_referencia_por_id():
    """Referencia por id numérico funciona."""
    cola = [
        {"id": 42, "estado": "nueva", "texto": "encargo A", "recibida": 1000.0},
        {"id": 99, "estado": "nueva", "texto": "encargo B", "recibida": 2000.0},
    ]
    nueva_cola, msg = cambiar_estado(cola, "cancela", "99")
    assert nueva_cola[1]["estado"] == "fallida"
    assert nueva_cola[0]["estado"] == "nueva"


def test_cambiar_estado_referencia_por_indice_lista():
    """Referencia por número de lista (1-based) funciona."""
    cola = [
        {"id": 42, "estado": "nueva", "texto": "encargo A", "recibida": 2000.0},  # más reciente = posición 1
        {"id": 99, "estado": "nueva", "texto": "encargo B", "recibida": 1000.0},  # más antiguo = posición 2
    ]
    # listar_encargos ordena por recibida desc, así que posición 1 = id=42
    nueva_cola, msg = cambiar_estado(cola, "cancela", "1")
    assert nueva_cola[0]["estado"] == "fallida"  # id=42 cancelado
    assert nueva_cola[1]["estado"] == "nueva"


def test_cambiar_estado_sin_referencia_unico_abierto():
    """Sin referencia y un solo encargo abierto → lo usa."""
    cola = [
        {"id": 1, "estado": "hecha", "texto": "hecho", "recibida": 1000.0},
        {"id": 2, "estado": "nueva", "texto": "el único abierto", "recibida": 2000.0},
    ]
    nueva_cola, msg = cambiar_estado(cola, "pausa", None)
    assert nueva_cola[1]["estado"] == "pausada"


def test_cambiar_estado_sin_referencia_varios_abiertos_pide_elegir():
    """Sin referencia y varios abiertos → pide elegir."""
    cola = [
        {"id": 1, "estado": "nueva", "texto": "A", "recibida": 1000.0},
        {"id": 2, "estado": "nueva", "texto": "B", "recibida": 2000.0},
    ]
    nueva_cola, msg = cambiar_estado(cola, "pausa", None)
    assert nueva_cola[0]["estado"] == "nueva"  # sin cambios
    assert nueva_cola[1]["estado"] == "nueva"
    assert "dime cuál" in msg.lower() or "elige" in msg.lower()


def test_cambiar_estado_referencia_fuera_rango():
    """Referencia numérica fuera de rango → error."""
    cola = [{"id": 1, "estado": "nueva", "texto": "A", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "pausa", "5")
    assert nueva_cola[0]["estado"] == "nueva"
    assert "no existe" in msg.lower() or "fuera" in msg.lower()


def test_cambiar_estado_referencia_id_inexistente():
    """ID que no existe → error."""
    cola = [{"id": 1, "estado": "nueva", "texto": "A", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "pausa", "999")
    assert nueva_cola[0]["estado"] == "nueva"
    assert "no existe" in msg.lower() or "encontrado" in msg.lower()


def test_cambiar_estado_cola_vacia():
    """Cola vacía → error."""
    nueva_cola, msg = cambiar_estado([], "pausa", "1")
    assert nueva_cola == []
    assert "no hay encargos" in msg.lower() or "vacía" in msg.lower()


def test_cambiar_estado_orden_desconocida():
    """Orden no válida → error."""
    cola = [{"id": 1, "estado": "nueva", "texto": "A", "recibida": 1000.0}]
    nueva_cola, msg = cambiar_estado(cola, "inventada", "1")
    assert nueva_cola[0]["estado"] == "nueva"
    assert "orden" in msg.lower() and ("no existe" in msg.lower() or "desconocida" in msg.lower())


def test_cambiar_estado_no_muta_original():
    """La cola original nunca se muta."""
    cola = [{"id": 1, "estado": "nueva", "texto": "A", "recibida": 1000.0}]
    original_estado = cola[0]["estado"]
    cambiar_estado(cola, "pausa", "1")
    assert cola[0]["estado"] == original_estado


def test_cambiar_estado_devuelve_copia():
    """Devuelve una nueva lista (copia), no la misma referencia."""
    cola = [{"id": 1, "estado": "nueva", "texto": "A", "recibida": 1000.0}]
    nueva_cola, _ = cambiar_estado(cola, "pausa", "1")
    assert nueva_cola is not cola
    assert nueva_cola[0] is not cola[0]


if __name__ == "__main__":
    import inspect
    fallos = 0
    for nombre, fn in list(globals().items()):
        if nombre.startswith("test_") and callable(fn):
            try:
                fn()
                print(f"✓ {nombre}")
            except AssertionError as e:
                print(f"✗ {nombre}: {e}")
                fallos += 1
            except Exception as e:
                print(f"✗ {nombre}: ERROR {type(e).__name__}: {e}")
                fallos += 1
    if fallos:
        print(f"\n{fallos} test(s) fallaron")
        sys.exit(1)
    else:
        print(f"\nTodos los tests pasaron")
        sys.exit(0)
