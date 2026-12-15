"""Tests para bap_bucle_logica.py (pytest / vitest style con imports de vitest)."""

from __future__ import annotations

import bap_bucle_logica as B


def _estado_base(**overrides):
    base = {
        "fase": "espera-candidata",
        "iteracion": 0,
        "huellas": [],
        "candidata": None,
        "veredicto": None,
    }
    base.update(overrides)
    return base


def _entorno_base(**overrides):
    base = {
        "precondiciones_ok": True,
        "aparato_actualizado": True,
        "hay_candidata": True,
        "integrada": True,
        "parar": False,
        "huella_fallo": None,
    }
    base.update(overrides)
    return base


def test_estados_tupla():
    assert B.ESTADOS == (
        "espera-candidata",
        "promoviendo",
        "actualizando",
        "precondiciones",
        "probando",
        "evaluando",
        "verde",
        "analizando",
        "esperando-integracion",
        "parado",
    )


def test_espera_candidata_sin_candidata():
    e = _estado_base()
    r = B.siguiente_paso(e, _entorno_base(hay_candidata=False))
    assert r["fase"] == "espera-candidata"
    assert r["accion"] == "esperar"
    assert "Sin candidata" in r["motivo"]
    assert r["iteracion"] == 0


def test_espera_candidata_con_candidata():
    e = _estado_base()
    r = B.siguiente_paso(e, _entorno_base(hay_candidata=True))
    assert r["fase"] == "promoviendo"
    assert r["accion"] == "promover"
    assert r["iteracion"] == 0


def test_promoviendo_a_actualizando():
    e = _estado_base(fase="promoviendo")
    r = B.siguiente_paso(e, _entorno_base())
    assert r["fase"] == "actualizando"
    assert r["accion"] == "actualizar"


def test_actualizando_sin_aparato():
    e = _estado_base(fase="actualizando", iteracion=1)
    r = B.siguiente_paso(e, _entorno_base(aparato_actualizado=False))
    assert r["fase"] == "actualizando"
    assert r["accion"] == "esperar_actualizacion"
    assert r["iteracion"] == 1


def test_actualizando_con_aparato():
    e = _estado_base(fase="actualizando", iteracion=1)
    r = B.siguiente_paso(e, _entorno_base(aparato_actualizado=True))
    assert r["fase"] == "precondiciones"
    assert r["accion"] == "verificar_precondiciones"
    assert r["iteracion"] == 1


def test_precondiciones_ok():
    e = _estado_base(fase="precondiciones", iteracion=2)
    r = B.siguiente_paso(e, _entorno_base(precondiciones_ok=True))
    assert r["fase"] == "probando"
    assert r["accion"] == "lanzar_pruebas"
    assert r["iteracion"] == 2


def test_precondiciones_no_ok():
    e = _estado_base(fase="precondiciones", iteracion=2)
    r = B.siguiente_paso(e, _entorno_base(precondiciones_ok=False))
    assert r["fase"] == "precondiciones"
    assert r["accion"] == "esperar_precondiciones"
    assert "no cumplidas" in r["motivo"]


def test_probando_a_evaluando():
    e = _estado_base(fase="probando", iteracion=3)
    r = B.siguiente_paso(e, _entorno_base())
    assert r["fase"] == "evaluando"
    assert r["accion"] == "evaluar"
    assert r["iteracion"] == 3


def test_evaluando_verde():
    e = _estado_base(fase="evaluando", iteracion=3, veredicto="verde")
    r = B.siguiente_paso(e, _entorno_base())
    assert r["fase"] == "verde"
    assert r["accion"] == "verde"


def test_evaluando_rojo():
    e = _estado_base(fase="evaluando", iteracion=3, veredicto="rojo")
    r = B.siguiente_paso(e, _entorno_base())
    assert r["fase"] == "analizando"
    assert r["accion"] == "analizar"


def test_evaluando_sin_veredicto():
    e = _estado_base(fase="evaluando", iteracion=3, veredicto=None)
    r = B.siguiente_paso(e, _entorno_base())
    assert r["fase"] == "analizando"


def test_verde_a_esperando_integracion():
    e = _estado_base(fase="verde", iteracion=3)
    r = B.siguiente_paso(e, _entorno_base())
    assert r["fase"] == "esperando-integracion"
    assert r["accion"] == "esperar_integracion"
    # NUNCA aprueba - la aprobación es solo de Maggasukha
    assert "integración manual" in r["motivo"]


def test_esperando_integracion_sin_integrar():
    e = _estado_base(fase="esperando-integracion", iteracion=3)
    r = B.siguiente_paso(e, _entorno_base(integrada=False))
    assert r["fase"] == "esperando-integracion"


def test_esperando_integracion_integrada():
    e = _estado_base(fase="esperando-integracion", iteracion=3)
    r = B.siguiente_paso(e, _entorno_base(integrada=True))
    assert r["fase"] == "espera-candidata"
    assert r["iteracion"] == 0
    assert r["huellas"] == []


def test_analizando_tope_8_iteraciones():
    e = _estado_base(fase="analizando", iteracion=8, huellas=["h1"] * 8)
    r = B.siguiente_paso(e, _entorno_base(huella_fallo="h1"))
    assert r["fase"] == "parado"
    assert "8 intentos" in r["motivo"]


def test_analizando_3_huellas_iguales():
    e = _estado_base(fase="analizando", iteracion=3, huellas=["fallo-x", "fallo-x", "fallo-x"])
    r = B.siguiente_paso(e, _entorno_base(huella_fallo="fallo-x"))
    assert r["fase"] == "parado"
    assert "3 veces" in r["motivo"]


def test_analizando_reintenta_con_huella():
    e = _estado_base(fase="analizando", iteracion=2, huellas=["f1", "f2"])
    r = B.siguiente_paso(e, _entorno_base(huella_fallo="f3"))
    assert r["fase"] == "actualizando"
    assert r["iteracion"] == 3
    assert r["huellas"] == ["f1", "f2", "f3"]
    assert r["accion"] == "reintentar"


def test_parar_absoluto_desde_cualquier_fase():
    for fase in B.ESTADOS:
        e = _estado_base(fase=fase, iteracion=5)
        r = B.siguiente_paso(e, _entorno_base(parar=True))
        assert r["fase"] == "parado", f"fase {fase}"
        assert r["motivo"] == "Detenido por el dueño."


def test_fase_desconocida():
    e = _estado_base(fase="no-existe")
    r = B.siguiente_paso(e, _entorno_base())
    assert r["fase"] == "parado"
    assert "no reconocido" in r["motivo"]


def test_no_muta_entrada():
    e = _estado_base(fase="analizando", iteracion=1, huellas=["a"])
    e_copia = dict(e)
    r = B.siguiente_paso(e, _entorno_base(huella_fallo="b"))
    assert e == e_copia, "El estado de entrada no debe mutar"


def test_camino_feliz_completo():
    """Recorrido completo: espera-candidata → verde → esperando-integracion → espera-candidata"""
    e = _estado_base()
    # 1. espera-candidata con candidata
    r = B.siguiente_paso(e, _entorno_base(hay_candidata=True))
    assert r["fase"] == "promoviendo"

    # 2. promoviendo → actualizando
    r = B.siguiente_paso(r, _entorno_base())
    assert r["fase"] == "actualizando"

    # 3. actualizando con aparato_actualizado → precondiciones
    r = B.siguiente_paso(r, _entorno_base(aparato_actualizado=True))
    assert r["fase"] == "precondiciones"

    # 4. precondiciones ok → probando
    r = B.siguiente_paso(r, _entorno_base(precondiciones_ok=True))
    assert r["fase"] == "probando"

    # 5. probando → evaluando
    r = B.siguiente_paso(r, _entorno_base())
    assert r["fase"] == "evaluando"

    # 6. evaluando con verde → verde
    r = B.siguiente_paso({**r, "veredicto": "verde"}, _entorno_base())
    assert r["fase"] == "verde"

    # 7. verde → esperando-integracion (NUNCA aprueba)
    r = B.siguiente_paso(r, _entorno_base())
    assert r["fase"] == "esperando-integracion"
    assert "manual" in r["motivo"]

    # 8. esperando-integracion con integrada → espera-candidata (iteracion=0, huellas=[])
    r = B.siguiente_paso(r, _entorno_base(integrada=True))
    assert r["fase"] == "espera-candidata"
    assert r["iteracion"] == 0
    assert r["huellas"] == []


def test_iteracion_incrementa_en_analizando():
    e = _estado_base(fase="analizando", iteracion=0, huellas=[])
    r = B.siguiente_paso(e, _entorno_base(huella_fallo="fallo-1"))
    assert r["fase"] == "actualizando"
    assert r["iteracion"] == 1
    assert r["huellas"] == ["fallo-1"]

    # Para el segundo incremento, necesitamos estar de nuevo en analizando
    r2 = B.siguiente_paso(
        _estado_base(fase="analizando", iteracion=1, huellas=["fallo-1"]),
        _entorno_base(huella_fallo="fallo-2"),
    )
    assert r2["fase"] == "actualizando"
    assert r2["iteracion"] == 2
    assert r2["huellas"] == ["fallo-1", "fallo-2"]


def test_huella_llega_en_entorno():
    """La huella de fallo viene en entorno['huella_fallo'], no en estado."""
    e = _estado_base(fase="analizando", iteracion=1, huellas=["prev"])
    r = B.siguiente_paso(e, _entorno_base(huella_fallo="nueva-huella"))
    assert r["huellas"] == ["prev", "nueva-huella"]
