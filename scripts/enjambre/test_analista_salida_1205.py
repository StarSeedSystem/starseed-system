# -*- coding: utf-8 -*-
"""Test IMG1205A: análisis libre - las derivadas (reintentos -rN, escaladas -eN, partes -dN)
deben heredar la ruta de salida plana válida y ÚNICA de su familia, nunca una subcarpeta
ni la de otra tarea madre.

Medido el 05-12 entre 00:00-04:20: 80 fallos "ruta de salida no permitida", 17 "sin proveedores",
9 "la salida ya es de otra tarea". Las derivadas IMG-agentes-*-d1c, etc. fallan por esto.
"""
import json
import os
import sys
import tempfile

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
PUENTE = os.path.join(os.path.dirname(DIRECTORIO), "puente")
for _d in (DIRECTORIO, PUENTE):
    if _d not in sys.path:
        sys.path.insert(0, _d)

import analista as A
from test_analista_libre import SALIDA, Contexto, Llm, Corrida, tarea_libre, corrida  # noqa: E402


def _escribir(ruta, dueno):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    doc = {"tarea": dueno, "propuestas": [{"titulo": "x", "cuerpo": "y"}]}
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(doc, f)
    return doc


def test_derivada_hereda_salida_valida_y_no_falla_por_forma(corrida):
    """Una tarea derivada (id con -r1, -d1, -e3) con la misma salida que su madre
    debe detectar que la salida YA EXISTE y es de su familia -> estado 'informe' sin llamar a modelos."""
    # Preparamos la salida ya escrita por la tarea madre
    ruta = SALIDA  # starseed_memory_root/imaginacion/agentes/referencias-diseno-2026-10-24-1.json
    # La madre escribió su salida
    doc_madre = {
        "formato": "starseed-imaginacion-agentes",
        "version": 1,
        "fuente": "agentes",
        "agente": "referencias-diseno",
        "tarea": "IRD10241",  # id de la madre
        "propuestas": [{"id": "agentes:referencias-diseno:2026-10-24-1-1", "titulo": "Propuesta madre", "cuerpo": "x"}]
    }
    os.makedirs(os.path.dirname(corrida.ruta()), exist_ok=True)
    with open(corrida.ruta(), "w", encoding="utf-8") as f:
        json.dump(doc_madre, f)

    # Una derivada -r1 (reintento) con el MISMO archivo de salida
    llm = Llm()
    t_derivada = tarea_libre(id="IRD10241-r1", salida=ruta)
    doc = corrida(t_derivada, llm, contexto=Contexto())

    # NO debe llamar a ningún modelo (ya está hecho)
    assert llm.llamadas == [], f"Debería detectar que la salida ya existe y es de su familia, pero hizo {len(llm.llamadas)} llamadas"
    # Debe quedar en estado 'informe' con nota indicando que ya estaba
    assert corrida.estados[-1]["estado"] == "informe"
    assert "ya estaba" in corrida.estados[-1]["nota"]
    # Y devolver el documento existente
    assert doc == doc_madre


def test_derivada_d1c_con_salida_valida_no_falla_por_forma(corrida):
    """Las derivadas -d1c (partes) con salida en la carpeta plana correcta no deben
    fallar con 'ruta de salida no permitida'."""
    # Salida válida: .json directo en imaginacion/agentes/ (sin subcarpetas)
    # Usamos la ruta dentro del directorio temporal del fixture
    salida_valida = "starseed_memory_root/imaginacion/agentes/img-agentes-x-d1c.json"
    ruta_completa = corrida.ruta(salida_valida)
    # Pre-escribimos la salida (simulando que la madre o otra derivada ya la escribió)
    doc = {
        "formato": "starseed-imaginacion-agentes",
        "version": 1,
        "fuente": "agentes",
        "agente": "img-agentes-x",
        "tarea": "IMG-agentes-x-d1",
        "propuestas": [{"id": "agentes:img-agentes-x:d1c-1", "titulo": "Parte 1", "cuerpo": "x"}]
    }
    os.makedirs(os.path.dirname(ruta_completa), exist_ok=True)
    with open(ruta_completa, "w", encoding="utf-8") as f:
        json.dump(doc, f)

    # Derivada -d1c con la misma salida
    llm = Llm()
    t = tarea_libre(id="IMG-agentes-x-d1c", salida=salida_valida)
    resultado = corrida(t, llm, contexto=Contexto())

    # NO debe fallar por "ruta de salida no permitida"
    assert resultado is not None, f"La salida válida fue rechazada: {corrida.estados[-1]['nota'] if corrida.estados else 'sin estado'}"
    assert llm.llamadas == []


def test_salida_con_subcarpeta_se_rechaza_sin_llamar(corrida):
    """Una salida que incluya subcarpeta (ej. imaginacion/agentes/sub/archivo.json)
    debe fallar INMEDIATAMENTE sin llamar a ningún modelo."""
    salida_invalida = "starseed_memory_root/imaginacion/agentes/sub/archivo.json"
    llm = Llm()
    t = tarea_libre(id="IRD10241", salida=salida_invalida)
    resultado = corrida(t, llm, contexto=Contexto())

    assert resultado is None
    assert llm.llamadas == []
    assert corrida.estados[-1]["estado"] == "fallo"
    assert "salida no permitida" in corrida.estados[-1]["nota"]


def test_salida_fuera_de_la_carpeta_se_rechaza(corrida):
    """Una salida fuera de imaginacion/agentes/ debe fallar sin llamar a modelos."""
    for salida_invalida in [
        "starseed_memory_root/imaginacion/propuestas.json",
        "starseed_memory_root/imaginacion/agentes/../../fuera.json",
        "/etc/agentes.json",
        "src/lib/algo.json",
    ]:
        llm = Llm()
        t = tarea_libre(id="IRD10241", salida=salida_invalida)
        resultado = corrida(t, llm, contexto=Contexto())
        assert resultado is None, f"Debería rechazar {salida_invalida}"
        assert llm.llamadas == [], f"No debe llamar a modelos para {salida_invalida}"
        assert corrida.estados[-1]["estado"] == "fallo"
        assert "salida no permitida" in corrida.estados[-1]["nota"]


def test_ruta_salida_segura_valida_solo_json_directo():
    """La función ruta_salida_segura solo acepta .json DIRECTO en la carpeta agentes/."""
    raiz = "."
    # Válidas
    assert A.ruta_salida_segura(raiz, "starseed_memory_root/imaginacion/agentes/archivo.json") is not None
    assert A.ruta_salida_segura(raiz, "starseed_memory_root/imaginacion/agentes/a-b-c-1.json") is not None
    # Inválidas: subcarpeta
    assert A.ruta_salida_segura(raiz, "starseed_memory_root/imaginacion/agentes/sub/archivo.json") is None
    # Inválidas: no es .json
    assert A.ruta_salida_segura(raiz, "starseed_memory_root/imaginacion/agentes/archivo.txt") is None
    # Inválidas: fuera de la carpeta
    assert A.ruta_salida_segura(raiz, "starseed_memory_root/imaginacion/agentes/../../fuera.json") is None
    assert A.ruta_salida_segura(raiz, "/absoluto.json") is None
    assert A.ruta_salida_segura(raiz, "~/usuario.json") is None


def test_familia_de_tarea_quita_sufijos_derivacion():
    """La función _familia_de_tarea debe quitar -rN, -dN, -eN del final del ID."""
    assert A._familia_de_tarea("IRD10241-r1") == "IRD10241"
    assert A._familia_de_tarea("IRD10241-r2") == "IRD10241"
    assert A._familia_de_tarea("IMG-agentes-x-d1") == "IMG-agentes-x"
    assert A._familia_de_tarea("IMG-agentes-x-d1c") == "IMG-agentes-x"
    assert A._familia_de_tarea("PRD1201-03-ps-CRI-e3") == "PRD1201-03-ps-CRI"
    assert A._familia_de_tarea("PRD1201-09-01-FIN2-r1") == "PRD1201-09-01-FIN2"
    # Sin derivaciones
    assert A._familia_de_tarea("IRD10241") == "IRD10241"
    assert A._familia_de_tarea("IMG-agentes-x") == "IMG-agentes-x"


def test_salida_previa_reconoce_familia():
    """_salida_previa debe detectar 'propia' cuando la salida la escribió
    la madre o CUALQUIER derivación de la misma familia."""
    tmp = tempfile.mkdtemp()
    c = Corrida(tmp)
    ruta = c.ruta()

    # Escribimos la salida como si la hubiera escrito la madre
    doc = _escribir(ruta, "IRD10241")

    # La madre: propia
    assert A._salida_previa(ruta, {"id": "IRD10241", "modo": "libre"}) == ("propia", doc)
    # Derivada -r1: propia (misma familia)
    assert A._salida_previa(ruta, {"id": "IRD10241-r1", "modo": "libre"}) == ("propia", doc)
    # Derivada -d1: propia
    assert A._salida_previa(ruta, {"id": "IRD10241-d1", "modo": "libre"}) == ("propia", doc)
    # Derivada -e3: propia
    assert A._salida_previa(ruta, {"id": "IRD10241-e3", "modo": "libre"}) == ("propia", doc)

    # OTRA familia: ajena
    assert A._salida_previa(ruta, {"id": "IRD99999", "modo": "libre"}) == ("ajena", None)


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])