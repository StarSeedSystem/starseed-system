import json
import tempfile
from pathlib import Path

import pytest

from pasada_encargos import encargos_desde_auditoria, escribir


def fila_base(ruta: str, puntos: int, **kwargs) -> dict:
    base = {
        "ruta": ruta,
        "hex": 0,
        "importantes": 0,
        "px_grandes": 0,
        "sin_carga": False,
        "sin_error": False,
        "puntos": puntos,
    }
    base.update(kwargs)
    return base


def test_encargos_desde_auditoria_doce_filas_altas_devuelve_diez():
    filas = [
        fila_base(f"/app/page-{i}.tsx", 10 + i, hex=2, importantes=1, px_grandes=1, sin_carga=True, sin_error=True)
        for i in range(12)
    ]
    encargos = encargos_desde_auditoria(filas, maximo=10, minimo_puntos=8)
    assert len(encargos) == 10
    assert all(e["prioridad"] >= 60 and e["prioridad"] <= 95 for e in encargos)
    assert all(e["puntos"] >= 8 for e in encargos)


def test_encargos_desde_auditoria_filas_bajo_minimo_no_generan():
    filas = [
        fila_base("/app/page-bajo.tsx", 5, hex=1),
        fila_base("/app/page-alto.tsx", 10, hex=1),
    ]
    encargos = encargos_desde_auditoria(filas, maximo=10, minimo_puntos=8)
    assert len(encargos) == 1
    assert encargos[0]["ruta"] == "/app/page-alto.tsx"


def test_encargos_desde_auditoria_omite_ids_existentes():
    filas = [
        fila_base("/app/page-1.tsx", 10, hex=1),
        fila_base("/app/page-2.tsx", 10, hex=1),
    ]
    existentes = ["pasada-app-page-1.tsx"]
    encargos = encargos_desde_auditoria(filas, maximo=10, minimo_puntos=8, existentes=existentes)
    assert len(encargos) == 1
    assert encargos[0]["id"] == "pasada-app-page-2.tsx"


def test_encargos_desde_auditoria_texto_menciona_problemas_y_frase_no_quitar():
    filas = [
        fila_base("/app/page-hex.tsx", 10, hex=3),
        fila_base("/app/page-carga.tsx", 10, sin_carga=True),
        fila_base("/app/page-error.tsx", 10, sin_error=True),
        fila_base("/app/page-px.tsx", 10, px_grandes=2),
        fila_base("/app/page-importantes.tsx", 10, importantes=2),
    ]
    encargos = encargos_desde_auditoria(filas, maximo=10, minimo_puntos=8)
    for e in encargos:
        assert "No quites funciones ni cambies el diseño aprobado" in e["texto"]
    texto_hex = next(e["texto"] for e in encargos if e["ruta"] == "/app/page-hex.tsx")
    assert "Sustituir 3 colores sueltos por tokens del tema" in texto_hex
    texto_carga = next(e["texto"] for e in encargos if e["ruta"] == "/app/page-carga.tsx")
    assert "Añadir estado de carga con Skeleton" in texto_carga
    texto_error = next(e["texto"] for e in encargos if e["ruta"] == "/app/page-error.tsx")
    assert "Añadir estado de error con ErrorBoundary" in texto_error
    texto_px = next(e["texto"] for e in encargos if e["ruta"] == "/app/page-px.tsx")
    assert "Reducir 2 valores px grandes a rem/tokens" in texto_px
    texto_imp = next(e["texto"] for e in encargos if e["ruta"] == "/app/page-importantes.tsx")
    assert "Revisar 2 elementos importantes sin token" in texto_imp


def test_encargos_desde_auditoria_prioridad_proporcional_a_puntos():
    filas = [
        fila_base("/app/page-min.tsx", 8),
        fila_base("/app/page-max.tsx", 20),
    ]
    encargos = encargos_desde_auditoria(filas, maximo=10, minimo_puntos=8)
    prioridad_min = next(e["prioridad"] for e in encargos if e["ruta"] == "/app/page-min.tsx")
    prioridad_max = next(e["prioridad"] for e in encargos if e["ruta"] == "/app/page-max.tsx")
    assert prioridad_min >= 60 and prioridad_min <= 95
    assert prioridad_max >= 60 and prioridad_max <= 95
    assert prioridad_max > prioridad_min


def test_encargos_desde_auditoria_id_formato_pasada_ruta_saneada():
    filas = [fila_base("/app/mi-pagina.tsx", 10)]
    encargos = encargos_desde_auditoria(filas, maximo=10, minimo_puntos=8)
    assert encargos[0]["id"] == "pasada-app-mi-pagina.tsx"


def test_escribir_crea_json_en_ruta():
    encargos = [
        {"id": "pasada-test", "ruta": "/app/test.tsx", "prioridad": 80, "titulo": "Test", "texto": "Test"}
    ]
    with tempfile.TemporaryDirectory() as tmp:
        ruta = Path(tmp) / "encargos.json"
        escribir(encargos, ruta)
        assert ruta.exists()
        with open(ruta, "r", encoding="utf-8") as f:
            data = json.load(f)
        assert data == encargos


def test_encargos_desde_auditoria_ordena_por_puntos_descendente():
    filas = [
        fila_base("/app/page-bajo.tsx", 8),
        fila_base("/app/page-medio.tsx", 15),
        fila_base("/app/page-alto.tsx", 20),
    ]
    encargos = encargos_desde_auditoria(filas, maximo=10, minimo_puntos=8)
    puntos = [e["puntos"] for e in encargos]
    assert puntos == sorted(puntos, reverse=True)


def test_encargos_desde_auditoria_combina_multiples_problemas_en_texto():
    filas = [
        fila_base("/app/page-multi.tsx", 15, hex=2, sin_carga=True, sin_error=True, px_grandes=1, importantes=1)
    ]
    encargos = encargos_desde_auditoria(filas, maximo=10, minimo_puntos=8)
    texto = encargos[0]["texto"]
    assert "Sustituir 2 colores sueltos por tokens del tema" in texto
    assert "Añadir estado de carga con Skeleton" in texto
    assert "Añadir estado de error con ErrorBoundary" in texto
    assert "Reducir 1 valores px grandes a rem/tokens" in texto
    assert "Revisar 1 elementos importantes sin token" in texto
    assert "No quites funciones ni cambies el diseño aprobado" in texto


def test_encargos_desde_auditoria_sin_problemas_conocidos_solo_frase_no_quitar():
    filas = [fila_base("/app/page-limpio.tsx", 10)]
    encargos = encargos_desde_auditoria(filas, maximo=10, minimo_puntos=8)
    texto = encargos[0]["texto"]
    assert texto == "No quites funciones ni cambies el diseño aprobado"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])