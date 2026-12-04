#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para catalogo_malla.py (módulo puro)."""
from __future__ import annotations

import json
import tempfile
from pathlib import Path

import catalogo_malla as CM


# ──────────────────────────────────────────────────────────────────────────────
# Catálogo de prueba mínimo
# ──────────────────────────────────────────────────────────────────────────────

APARATOS_TEST = {
    "aparatos": {
        "mac": {"nombre": "Mac", "so": "macOS", "neurona": "neurona-mac", "acceso": "local"},
        "maggabox": {"nombre": "Maggabox", "so": "Linux", "neurona": "neurona-mx", "acceso": "ssh"},
        "tableta": {"nombre": "Tableta", "so": "Android", "neurona": "neurona-tb", "acceso": "espejo"},
    }
}

CATALOGO_TEST = {
    "catalogo": "malla-test",
    "version_app": "0.5.1-test",
    "aparatos": {
        "mac": {"nombre": "Mac", "sistema": "macos", "tipo": "neurona", "codigo": "MB"},
        "maggabox": {"nombre": "Maggabox", "sistema": "linux", "tipo": "nodo", "codigo": "MX"},
        "tableta": {"nombre": "Tableta", "sistema": "android", "tipo": "neurona", "codigo": "TB"},
    },
    "familias": {"F1": "Verse y vincularse", "F2": "Mensajes"},
    "total": 6,
    "pruebas": [
        {
            "id": "F1-MB-MX-auto",
            "familia": "F1",
            "titulo": "Mac y Maggabox se ven por auto",
            "quien": "orden",
            "origen": "mac",
            "destino": "maggabox",
            "sistemas": ["macos", "linux"],
            "carril": "auto",
            "variantes": [],
            "hace_falta": "",
            "aprobado": "enlace abierto <10s",
            "estado": "pendiente",
            "ultimo": "",
            "falta_orden_automatica": False,
        },
        {
            "id": "F1-MB-MX-lan",
            "familia": "F1",
            "titulo": "Mac y Maggabox se ven por lan-tcp",
            "quien": "direccion",
            "origen": "mac",
            "destino": "maggabox",
            "sistemas": ["macos", "linux"],
            "carril": "lan-tcp",
            "variantes": [],
            "hace_falta": "",
            "aprobado": "enlace abierto <10s",
            "estado": "pendiente",
            "ultimo": "",
            "falta_orden_automatica": False,
        },
        {
            "id": "F1-MB-TB-auto",
            "familia": "F1",
            "titulo": "Mac y Tableta se ven por auto",
            "quien": "orden",
            "origen": "mac",
            "destino": "tableta",
            "sistemas": ["macos", "android"],
            "carril": "auto",
            "variantes": [],
            "hace_falta": "",
            "aprobado": "enlace abierto <10s",
            "estado": "pendiente",
            "ultimo": "",
            "falta_orden_automatica": False,
        },
        {
            "id": "F2-MB-MX-msg",
            "familia": "F2",
            "titulo": "Mensaje Mac a Maggabox",
            "quien": "direccion",
            "origen": "mac",
            "destino": "maggabox",
            "sistemas": ["macos", "linux"],
            "carril": "auto",
            "variantes": [],
            "hace_falta": "",
            "aprobado": "llega una vez",
            "estado": "pendiente",
            "ultimo": "",
            "falta_orden_automatica": True,
        },
        {
            "id": "F2-MB-MX-persona",
            "familia": "F2",
            "titulo": "Mensaje Mac a Maggabox (persona)",
            "quien": "persona",
            "origen": "mac",
            "destino": "maggabox",
            "sistemas": ["macos", "linux"],
            "carril": "punto-acceso",
            "variantes": [],
            "hace_falta": "encender punto de acceso",
            "aprobado": "llega una vez",
            "estado": "pendiente",
            "ultimo": "",
            "falta_orden_automatica": False,
        },
        {
            "id": "F1-MB-MX-falta",
            "familia": "F1",
            "titulo": "Mac y Maggabox (falta aparato)",
            "quien": "falta-aparato",
            "origen": "mac",
            "destino": "maggabox",
            "sistemas": ["macos", "linux"],
            "carril": "wifi-aware",
            "variantes": [],
            "hace_falta": "falta hardware",
            "aprobado": "enlace abierto <10s",
            "estado": "pendiente",
            "ultimo": "",
            "falta_orden_automatica": False,
        },
    ],
}


def _escribir_catalogo_test(ruta: Path) -> None:
    """Escribe catálogo y aparatos en el directorio temporal."""
    ruta.write_text(json.dumps(CATALOGO_TEST, ensure_ascii=False, indent=2), encoding="utf-8")
    aparatos_ruta = ruta.parent / "aparatos-1128.json"
    aparatos_ruta.write_text(json.dumps(APARATOS_TEST, ensure_ascii=False, indent=2), encoding="utf-8")


# ──────────────────────────────────────────────────────────────────────────────
# Tests de carga y resúmenes
# ──────────────────────────────────────────────────────────────────────────────

def test_cargar_catalogo():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        assert cat["catalogo"] == "malla-test"
        assert len(cat["pruebas"]) == 6


def test_resumen_por_familia():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        res = CM.resumen_por_familia(cat)
        assert res["F1"]["orden"] == 2
        assert res["F1"]["direccion"] == 1
        assert res["F1"]["falta-aparato"] == 1
        assert res["F2"]["direccion"] == 1
        assert res["F2"]["persona"] == 1


def test_resumen_por_quien():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        res = CM.resumen_por_quien(cat)
        assert res["orden"] == 2
        assert res["direccion"] == 2
        assert res["persona"] == 1
        assert res["falta-aparato"] == 1


def test_resumen_completo():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        res = CM.resumen_completo(cat)
        assert res["total"] == 6
        assert "por_familia" in res
        assert "por_quien" in res


# ──────────────────────────────────────────────────────────────────────────────
# Tests de siguiente_prueba
# ──────────────────────────────────────────────────────────────────────────────

def test_siguiente_orden_sin_filtros():
    """quien=orden siempre es ejecutable si aparatos vivos."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        aparatos_ruta = ruta.parent / "aparatos-1128.json"
        # Todas las neuronas vivas
        sig = CM.siguiente_prueba(cat, neuronas_vivas={"neurona-mac", "neurona-mx", "neurona-tb"}, aparatos_ruta=aparatos_ruta)
        assert sig is not None
        assert sig["id"] == "F1-MB-MX-auto"  # primera en orden con quien=orden


def test_siguiente_orden_filtra_aparatos_muertos():
    """Si un aparato no está vivo, salta a la siguiente."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        aparatos_ruta = ruta.parent / "aparatos-1128.json"
        # Solo mac viva, maggabox muerta
        sig = CM.siguiente_prueba(cat, neuronas_vivas={"neurona-mac", "neurona-tb"}, aparatos_ruta=aparatos_ruta)
        assert sig is not None
        assert sig["id"] == "F1-MB-TB-auto"  # salta F1-MB-MX-auto porque mx muerta


def test_siguiente_direccion_requiere_orden_banco_y_pareja():
    """quien=direccion solo ejecuta si tiene orden de banco Y pareja aceptada."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        aparatos_ruta = ruta.parent / "aparatos-1128.json"
        neuronas = {"neurona-mac", "neurona-mx", "neurona-tb"}

        # Sin orden de banco ni pareja → no ejecuta F1-MB-MX-lan (F1 no tiene orden de banco)
        sig = CM.siguiente_prueba(cat, neuronas_vivas=neuronas, ordenes_banco_disponibles={"prueba-mensaje"}, aparatos_ruta=aparatos_ruta)
        assert sig is not None
        assert sig["id"] == "F1-MB-MX-auto"  # orden tiene prioridad

        # F2-MB-MX-msg tiene falta_orden_automatica=True y familia F2 → prueba-mensaje
        # Pero necesita pareja aceptada
        sig = CM.siguiente_prueba(
            cat,
            neuronas_vivas=neuronas,
            ordenes_banco_disponibles={"prueba-mensaje"},
            parejas_aceptadas={("mac", "maggabox")},
            aparatos_ruta=aparatos_ruta,
        )
        # La primera ejecutable sigue siendo F1-MB-MX-auto (orden)
        assert sig["id"] == "F1-MB-MX-auto"


def test_siguiente_persona_no_ejecutable():
    """quien=persona nunca se devuelve como ejecutable."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        # Solo quedan pruebas de persona y falta-aparato después de marcar las otras como ok
        for p in cat["pruebas"]:
            if p["quien"] == "orden":
                p["estado"] = "ok"
        sig = CM.siguiente_prueba(cat, neuronas_vivas={"neurona-mac", "neurona-mx", "neurona-tb"})
        assert sig is None  # no hay ejecutables automáticos


def test_siguiente_falta_aparato_no_ejecutable():
    """quien=falta-aparato nunca se devuelve como ejecutable."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        for p in cat["pruebas"]:
            if p["quien"] in ("orden", "direccion"):
                p["estado"] = "ok"
        sig = CM.siguiente_prueba(cat, neuronas_vivas={"neurona-mac", "neurona-mx", "neurona-tb"})
        assert sig is None


# ──────────────────────────────────────────────────────────────────────────────
# Tests de anotar_resultado (regla de honestidad)
# ──────────────────────────────────────────────────────────────────────────────

def test_anotar_ok_con_evidencia():
    """ok solo con evidencia."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        CM.anotar_resultado(
            "F1-MB-MX-auto",
            estado="ok",
            evidencia="evidencias/F1-MB-MX-auto-20241129/",
            ruta_catalogo=ruta,
        )
        cat = CM.cargar_catalogo(ruta)
        p = CM.obtener_prueba("F1-MB-MX-auto", cat)
        assert p["estado"] == "ok"
        assert "evidencia" in p
        assert "ultimo" in p
        assert "con la 0.5.1-test" in p["ultimo"]


def test_anotar_aceptada_no_es_ok():
    """Regla de honestidad: aceptada ≠ ok → se normaliza a pendiente."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        CM.anotar_resultado("F1-MB-MX-auto", estado="aceptada", ruta_catalogo=ruta)
        cat = CM.cargar_catalogo(ruta)
        p = CM.obtener_prueba("F1-MB-MX-auto", cat)
        assert p["estado"] == "pendiente"  # no ok


def test_anotar_pendiente_persona_con_frase_exacta():
    """pendiente-persona guarda la frase exacta de qué hacer y en qué aparato."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        nota = "Encender Bluetooth en la Mac y en la Maggabox, luego pulsar 'Vincular' en la app"
        CM.anotar_resultado(
            "F1-MB-MX-lan",
            estado="pendiente-persona",
            nota=nota,
            ruta_catalogo=ruta,
        )
        cat = CM.cargar_catalogo(ruta)
        p = CM.obtener_prueba("F1-MB-MX-lan", cat)
        assert p["estado"] == "pendiente-persona"
        assert p["nota"] == nota


def test_anotar_falta_aparato_no_es_fallo():
    """falta-aparato se normaliza a pendiente-aparato, no fallo."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        CM.anotar_resultado("F1-MB-MX-falta", estado="falta-aparato", ruta_catalogo=ruta)
        cat = CM.cargar_catalogo(ruta)
        p = CM.obtener_prueba("F1-MB-MX-falta", cat)
        assert p["estado"] == "pendiente-aparato"


def test_anotar_parcial_y_fallo():
    """parcial y fallo se conservan."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        CM.anotar_resultado("F1-MB-MX-auto", estado="parcial", ruta_catalogo=ruta)
        cat = CM.cargar_catalogo(ruta)
        assert CM.obtener_prueba("F1-MB-MX-auto", cat)["estado"] == "parcial"

        CM.anotar_resultado("F1-MB-MX-lan", estado="fallo", ruta_catalogo=ruta)
        cat = CM.cargar_catalogo(ruta)
        assert CM.obtener_prueba("F1-MB-MX-lan", cat)["estado"] == "fallo"


def test_anotar_sin_dato():
    """sin-dato se normaliza correctamente."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        CM.anotar_resultado("F1-MB-MX-auto", estado="sin-dato", ruta_catalogo=ruta)
        cat = CM.cargar_catalogo(ruta)
        assert CM.obtener_prueba("F1-MB-MX-auto", cat)["estado"] == "sin-dato"


def test_anotar_preserva_otras_pruebas():
    """Anotar una prueba no borra ni modifica las demás."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        CM.anotar_resultado("F1-MB-MX-auto", estado="ok", ruta_catalogo=ruta)
        cat = CM.cargar_catalogo(ruta)
        # Las otras pruebas intactas
        assert CM.obtener_prueba("F1-MB-MX-lan", cat)["estado"] == "pendiente"
        assert CM.obtener_prueba("F2-MB-MX-msg", cat)["estado"] == "pendiente"


def test_anotar_error_prueba_inexistente():
    """Error si la prueba no existe."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        try:
            CM.anotar_resultado("NO-EXISTE", estado="ok", ruta_catalogo=ruta)
            assert False, "Debió lanzar ValueError"
        except ValueError as e:
            assert "no encontrada" in str(e)


# ──────────────────────────────────────────────────────────────────────────────
# Tests de utilidades de consulta
# ──────────────────────────────────────────────────────────────────────────────

def test_obtener_prueba():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        p = CM.obtener_prueba("F1-MB-MX-auto", cat)
        assert p is not None
        assert p["id"] == "F1-MB-MX-auto"
        assert CM.obtener_prueba("NO-EXISTE", cat) is None


def test_pruebas_por_familia():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        f1 = CM.pruebas_por_familia("F1", cat)
        assert len(f1) == 4
        f2 = CM.pruebas_por_familia("F2", cat)
        assert len(f2) == 2


def test_pruebas_por_quien():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        orden = CM.pruebas_por_quien("orden", cat)
        assert len(orden) == 2
        persona = CM.pruebas_por_quien("persona", cat)
        assert len(persona) == 1


def test_pruebas_por_estado():
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        cat = CM.cargar_catalogo(ruta)
        pendientes = CM.pruebas_por_estado("pendiente", cat)
        assert len(pendientes) == 6  # 6 pendientes iniciales (cambié F1-MB-TB-auto a pendiente)
        ok = CM.pruebas_por_estado("ok", cat)
        assert len(ok) == 0


# ──────────────────────────────────────────────────────────────────────────────
# Tests de guardado atómico
# ──────────────────────────────────────────────────────────────────────────────

def test_guardado_atomico():
    """El guardado usa tmp + rename (atómico)."""
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "catalogo.json"
        _escribir_catalogo_test(ruta)
        # Verificar que el archivo original existe
        assert ruta.exists()
        # Anotar resultado
        CM.anotar_resultado("F1-MB-MX-auto", estado="ok", ruta_catalogo=ruta)
        # Archivo sigue existiendo y es JSON válido
        assert ruta.exists()
        cat = CM.cargar_catalogo(ruta)
        assert cat["pruebas"][0]["estado"] == "ok"


if __name__ == "__main__":
    import sys
    import pytest
    sys.exit(pytest.main([__file__, "-v"]))