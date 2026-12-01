#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de agenda_directores.py: reloj simulado, disparos, enfriamientos, uno a la vez, aprendizaje."""
from __future__ import annotations

import json
import os
import tempfile
import time
from unittest.mock import patch

import pytest

import agenda_directores as AD


# ── Fixtures ────────────────────────────────────────────────────────────────────

@pytest.fixture(autouse=True)
def aislar_agenda(monkeypatch):
    """Aísla cada prueba con su propio agenda.json temporal."""
    with tempfile.TemporaryDirectory() as tmp:
        agenda_path = os.path.join(tmp, "agenda_directores.json")
        cerrojo_dir = os.path.join(tmp, "cerrojos")
        monkeypatch.setattr(AD, "AGENDA_JSON", agenda_path)
        monkeypatch.setattr(AD, "CERROJO_REACTIVADOR", os.path.join(cerrojo_dir, "reactivador.lock"))
        AD.reiniciar_agenda()
        yield
        AD.reiniciar_agenda()


@pytest.fixture
def reloj_fijo():
    """Reloj base fijo para pruebas deterministas."""
    return 1_700_000_000.0  # 2023-11-15 01:33:20 UTC


# ── parsear_ritmo ────────────────────────────────────────────────────────────────

def test_parsear_ritmo_segundos():
    assert AD.parsear_ritmo("30s") == 30
    assert AD.parsear_ritmo("30seg") == 30
    assert AD.parsear_ritmo("  45 s  ") == 45


def test_parsear_ritmo_minutos():
    assert AD.parsear_ritmo("1min") == 60
    assert AD.parsear_ritmo("2mins") == 120
    assert AD.parsear_ritmo("15min") == 900
    assert AD.parsear_ritmo("  5 min  ") == 300


def test_parsear_ritmo_horas():
    assert AD.parsear_ritmo("1h") == 3600
    assert AD.parsear_ritmo("3hrs") == 10800
    assert AD.parsear_ritmo("  2 h  ") == 7200


def test_parsear_ritmo_decimales():
    assert AD.parsear_ritmo("1.5min") == 90
    assert AD.parsear_ritmo("0.5h") == 1800


def test_parsear_ritmo_invalido_lanza():
    with pytest.raises(ValueError):
        AD.parsear_ritmo("invalido")
    with pytest.raises(ValueError):
        AD.parsear_ritmo("5x")
    with pytest.raises(ValueError):
        AD.parsear_ritmo("")


# ── schedule con reloj simulado ──────────────────────────────────────────────────

def test_schedule_vacio_al_inicio(reloj_fijo):
    """Al inicio, todos los directores tienen próxima_programada = ahora + ritmo, así que none toca ya."""
    a = AD.agenda()
    # Forzar próximo = ahora + ritmo para todos
    for tipo, est in a.directores.items():
        est.proxima_programada = reloj_fijo + a.ritmo_segundos(tipo)
        est.ultima_actividad = 0.0
    a.guardar()

    tocados = a.schedule(reloj_fijo)
    assert tocados == []


def test_schedule_toca_cuando_pasa_ritmo(reloj_fijo):
    """Si pasa el ritmo, el director toca."""
    a = AD.agenda()
    # Presidente: ritmo 15min = 900s
    est = a.directores["presidente"]
    est.ultima_actividad = reloj_fijo - 1000  # hace más de 15 min
    est.proxima_programada = reloj_fijo - 100
    a.guardar()

    tocados = a.schedule(reloj_fijo)
    assert "presidente" in tocados


def test_schedule_disparador_adelanta(reloj_fijo):
    """Un disparador relevante adelanta la comprobación a ahora."""
    a = AD.agenda()
    est = a.directores["produccion"]
    est.ultima_actividad = reloj_fijo - 100  # hace poco
    est.proxima_programada = reloj_fijo + 300  # tocaría en 5 min
    a.guardar()

    # Sin disparador: no toca
    assert a.schedule(reloj_fijo) == []

    # Con disparador relevante: toca ya
    tocados = a.schedule(reloj_fijo, disparos=["cola_con_pendientes_y_cero_en_curso"])
    assert "produccion" in tocados


def test_schedule_enfriamiento_bloquea(reloj_fijo):
    """Enfriamiento anti-rebotes impide ejecución inmediata repetida."""
    a = AD.agenda()
    est = a.directores["supervisores"]
    est.ultima_actividad = reloj_fijo - 1000
    est.proxima_programada = reloj_fijo - 100
    est.enfriamiento_hasta = reloj_fijo + 30  # enfriamiento activo
    a.guardar()

    tocados = a.schedule(reloj_fijo)
    assert "supervisores" not in tocados


def test_schedule_orden_por_urgencia(reloj_fijo):
    """Directores ordenados por más urgente (objetivo más antiguo)."""
    a = AD.agenda()
    # Presidente: ritmo 15min=900s, ultima hace 1100s -> objetivo = -200s
    a.directores["presidente"].ultima_actividad = reloj_fijo - 1100
    # Capacidad: ritmo 5min=300s, ultima hace 600s -> objetivo = -300s (más urgente)
    a.directores["capacidad"].ultima_actividad = reloj_fijo - 600
    a.guardar()

    tocados = a.schedule(reloj_fijo)
    # Capacidad es más urgente (objetivo -300 < -200)
    assert tocados == ["capacidad", "presidente"]


def test_marcar_inicio_y_fin_actualiza_estado(reloj_fijo):
    """Marcar inicio/fin actualiza ultima_actividad, proxima_programada, enfriamiento."""
    a = AD.agenda()
    est = a.directores["verificacion"]
    est.ultima_actividad = 0.0
    est.proxima_programada = reloj_fijo
    a.guardar()

    a.marcar_inicio("verificacion", reloj_fijo, causa="revision_bloqueada")
    assert est.ultima_causa == "revision_bloqueada"
    assert est.enfriamiento_hasta == reloj_fijo + 30

    a.marcar_fin("verificacion", reloj_fijo + 10, reparacion="aprobé 3 tareas", exito=True)
    assert est.ultima_actividad == reloj_fijo + 10
    assert est.proxima_programada == reloj_fijo + 10 + a.ritmo_segundos("verificacion")
    assert est.enfriamiento_hasta == 0.0
    assert est.ejecuciones_consecutivas == 1
    assert est.ultima_reparacion == "aprobé 3 tareas"


def test_marcar_fin_fallo_resetea_consecutivas(reloj_fijo):
    """Si falla, ejecuciones_consecutivas vuelve a 0."""
    a = AD.agenda()
    est = a.directores["diseno"]
    est.ejecuciones_consecutivas = 5
    a.marcar_fin("diseno", reloj_fijo, exito=False)
    assert est.ejecuciones_consecutivas == 0


# ── Reactivador completo ─────────────────────────────────────────────────────────

def test_reactivador_completo_toca_cada_hora(reloj_fijo):
    a = AD.agenda()
    a.reactivador_ultimo = reloj_fijo - 3601  # hace más de 1h
    a.reactivador_ritmo_s = 3600
    a.guardar()
    assert a.reactivador_completo_toca(reloj_fijo) is True

    a.reactivador_ultimo = reloj_fijo - 100  # hace poco
    a.guardar()
    assert a.reactivador_completo_toca(reloj_fijo) is False


def test_reactivador_iniciar_adquiere_cerrojo(reloj_fijo):
    """reactivador_iniciar adquiere cerrojo y marca en marcha."""
    a = AD.agenda()
    assert a.reactivador_iniciar(reloj_fijo) is True
    assert a.reactivador_en_marcha is True
    assert a.reactivador_ultimo == reloj_fijo

    # Segundo intento falla porque ya está en marcha
    assert a.reactivador_iniciar(reloj_fijo) is False


def test_reactivador_terminar_libera(reloj_fijo):
    """reactivador_terminar libera cerrojo y actualiza último."""
    a = AD.agenda()
    a.reactivador_iniciar(reloj_fijo)
    a.reactivador_terminar(reloj_fijo + 60)
    assert a.reactivador_en_marcha is False
    assert a.reactivador_ultimo == reloj_fijo + 60


# ── Aprendizaje de causas repetidas ──────────────────────────────────────────────

def test_aprender_reparacion_encola_si_repetida(monkeypatch, reloj_fijo, tmp_path):
    """Si la misma causa se repite 3 veces y la reparación tuvo éxito, se encola tarea de fondo."""
    a = AD.agenda()

    # Mock historial_eventos para simular 2 repeticiones previas
    def mock_leer_partes(*args, **kwargs):
        return [
            {"tipo": "fallo", "texto": "cola con pendientes y 0 en curso"},
            {"tipo": "fallo", "texto": "cola con pendientes y 0 en curso"},
        ]

    monkeypatch.setattr("historial_eventos.leer_partes", mock_leer_partes)

    # Redirigir la carpeta olas a un directorio temporal
    # El código usa: STARSEED_ROOT/starseed_memory_root/olas
    monkeypatch.setenv("STARSEED_ROOT", str(tmp_path))

    a._aprender_reparacion("capacidad", "cola con pendientes y 0 en curso", "lancé 3 agentes", True, reloj_fijo)

    # Verificar que se creó el archivo de cola
    olas_tmp = tmp_path / "starseed_memory_root" / "olas"
    colas = list(olas_tmp.glob("cola-metagenesis-*.json"))
    assert len(colas) == 1
    with open(colas[0], encoding="utf-8") as f:
        datos = json.load(f)
    assert any("Reparación de fondo" in t.get("titulo", "") for t in datos)


# ── Medidor honesto ──────────────────────────────────────────────────────────────

def test_medidor_honesto_contiene_todos(reloj_fijo):
    """Medidor devuelve entrada para cada director + reactivador."""
    a = AD.agenda()
    a.directores["presidente"].ultima_actividad = reloj_fijo - 100
    a.directores["presidente"].proxima_programada = reloj_fijo + 800
    a.guardar()

    m = a.medidor_honesto()
    assert "presidente" in m
    assert "reactivador_completo" in m
    assert len(m) == len(AD.DIRECTORES) + 1

    p = m["presidente"]
    assert "ultima_actividad" in p
    assert "proxima_programada" in p
    assert "segundos_desde_ultima" in p
    assert "segundos_hasta_proxima" in p
    assert "ritmo" in p
    assert p["ritmo"] == "15min"


def test_medidor_nunca_tiene_ultima_nunca(reloj_fijo):
    """Directores sin actividad muestran 'nunca'."""
    a = AD.agenda()
    a.directores["optimizador"].ultima_actividad = 0.0
    a.directores["optimizador"].proxima_programada = reloj_fijo + 3600
    a.guardar()

    m = a.medidor_honesto()
    assert m["optimizador"]["ultima_actividad"] == "nunca"
    assert m["optimizador"]["segundos_desde_ultima"] is None


# ── Persistencia agenda.json ─────────────────────────────────────────────────────

def test_agenda_se_persiste_y_recarga(reloj_fijo):
    """Cambios se guardan en agenda.json y sobreviven a reinicialización."""
    a = AD.agenda()
    a.marcar_inicio("produccion", reloj_fijo, causa="encargo_integrado")
    a.marcar_fin("produccion", reloj_fijo + 5, reparacion="integré TG1", exito=True)
    a.guardar()

    # Recargar desde cero
    AD.reiniciar_agenda()
    a2 = AD.agenda()

    assert a2.directores["produccion"].ultima_actividad == reloj_fijo + 5
    assert a2.directores["produccion"].ultima_reparacion == "integré TG1"
    assert a2.directores["produccion"].ejecuciones_consecutivas == 1


def test_agenda_json_contiene_todos_los_campos(reloj_fijo):
    """agenda.json tiene reactivador_en_marcha, reactivador_ultimo, reactivador_ritmo_s, directores."""
    a = AD.agenda()
    a.reactivador_ritmo_s = 1800
    a.guardar()

    with open(AD.AGENDA_JSON, encoding="utf-8") as f:
        datos = json.load(f)

    assert "reactivador_en_marcha" in datos
    assert "reactivador_ultimo" in datos
    assert "reactivador_ritmo_s" in datos
    assert "directores" in datos
    assert datos["reactivador_ritmo_s"] == 1800
    assert set(datos["directores"].keys()) == set(AD.DIRECTORES.keys())


# ── Integración con funciones de conveniencia ────────────────────────────────────

def test_schedule_funcion_conveniente(reloj_fijo):
    """schedule() usa la agenda singleton."""
    a = AD.agenda()
    a.directores["restauradores"].ultima_actividad = reloj_fijo - 700
    a.directores["restauradores"].proxima_programada = reloj_fijo - 100
    a.guardar()

    assert "restauradores" in AD.schedule(reloj_fijo)


def test_medidor_funcion_conveniente(reloj_fijo):
    """medidor() devuelve medidor honesto."""
    m = AD.medidor()
    assert "presidente" in m
    assert "reactivador_completo" in m


# ── Un solo reactivador a la vez (cerrojo) ──────────────────────────────────────

def test_un_solo_reactivador_a_la_vez(reloj_fijo):
    """Dos llamadas simultáneas a reactivador_iniciar: solo la primera consigue el cerrojo."""
    a = AD.agenda()
    assert a.reactivador_iniciar(reloj_fijo) is True
    assert a.reactivador_iniciar(reloj_fijo) is False
    a.reactivador_terminar(reloj_fijo + 10)
    assert a.reactivador_iniciar(reloj_fijo + 10) is True


if __name__ == "__main__":
    pytest.main([__file__, "-v"])