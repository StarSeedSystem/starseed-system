# -*- coding: utf-8 -*-
"""Pruebas para BLQ1220D: objeción extraída, recortada, y marca «sin confirmar» cuando falta segunda opinión."""
import importlib.util
import os
import sys

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules.setdefault("enjambre", enjambre)
ESPEC.loader.exec_module(enjambre)


def test_extraer_objecion_despues_de_si_bloqueante():
    """Extrae el texto que sigue a 'sí, bloqueante —' (con raya em), recortado a 400 chars."""
    rev = (
        "**Riesgos reales**\n1. Fuga de datos en auth.ts\n\n"
        "**Seguimiento:** sí, bloqueante — hay una fuga de claves en el middleware "
        "que expone tokens de sesión en la respuesta JSON. Esto rompe la seguridad "
        "porque cualquier cliente puede leer tokens ajenos."
    )
    objecion = enjambre._extraer_objecion(rev)
    assert objecion is not None
    assert objecion.startswith("hay una fuga de claves")
    assert len(objecion) <= 400


def test_extraer_objecion_recorta_a_400():
    """Si la objeción supera 400 caracteres, se recorta."""
    largo = "x" * 500
    rev = f"**Seguimiento:** sí, bloqueante — {largo}"
    objecion = enjambre._extraer_objecion(rev)
    assert objecion is not None
    assert len(objecion) == 400
    assert objecion == "x" * 400


def test_sin_seguimiento_si_bloqueante_no_tiene_objecion():
    """Si no hay 'Seguimiento: sí, bloqueante —', no hay objeción extraíble."""
    rev = "Esto es bloqueante por defecto grave."
    objecion = enjambre._extraer_objecion(rev)
    assert objecion is None


def test_seguimiento_no_no_tiene_objecion():
    """Si el seguimiento dice 'no', no hay objeción."""
    rev = "**Seguimiento:** no"
    objecion = enjambre._extraer_objecion(rev)
    assert objecion is None


def test_si_bloqueante_con_raya_normal_tambien_funciona():
    """También acepta 'si, bloqueante -' con raya normal (ASCII)."""
    rev = "**Seguimiento:** si, bloqueante - defecto en validación de entrada"
    objecion = enjambre._extraer_objecion(rev)
    assert objecion is not None
    assert objecion.startswith("defecto en validación")


def test_debe_pedir_visto_bueno_bloqueante_confirmado_pide():
    """Bloqueo CONFIRMADO (bloqueante_confirmado=True) pide visto bueno."""
    pedir, motivo = enjambre.debe_pedir_visto_bueno(True, [], False, [])
    assert pedir is True
    assert "bloqueante" in motivo


def test_debe_pedir_visto_bueno_bloqueante_sin_confirmar_no_pide():
    """Bloqueo SIN confirmar (bloqueante_confirmado=False) NO pide visto bueno por sí solo."""
    pedir, motivo = enjambre.debe_pedir_visto_bueno(False, [], False, [])
    assert pedir is False
    assert motivo == ""


def test_debe_pedir_visto_bueno_alcance_incompleto_sigue_pidiendo():
    """Alcance incompleto sigue pidiendo visto bueno aunque no haya bloqueo confirmado."""
    pedir, motivo = enjambre.debe_pedir_visto_bueno(False, ["a.ts"], False, [])
    assert pedir is True
    assert "alcance" in motivo
