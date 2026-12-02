"""Tests for agenda_directores module covering the three DIR1201A issues."""
import json
import os
import time
import tempfile
import pytest
from scripts.puente import agenda_directores


def test_parsear_ritmo_15min():
    """Test that 15min is parsed as 900 seconds, not defaulting to 60."""
    resultado = agenda_directores._parsear_ritmo("15min")
    assert resultado == 900, f"Expected 900, got {resultado}"


def test_parsear_ritmo_3h():
    """Test that 3h is parsed as 10800 seconds."""
    resultado = agenda_directores._parsear_ritmo("3h")
    assert resultado == 10800, f"Expected 10800, got {resultado}"


def test_parsear_ritmo_60s():
    """Test that 60s is parsed as 60 seconds."""
    resultado = agenda_directores._parsear_ritmo("60s")
    assert resultado == 60, f"Expected 60, got {resultado}"


def test_parsear_ritmo_120():
    """Test that 120 (seconds) is parsed as 120."""
    resultado = agenda_directores._parsear_ritmo("120")
    assert resultado == 120, f"Expected 120, got {resultado}"


def test_director_schedule_uses_agenda_json():
    """Test that DirectorSchedule reads rhythm from agenda.json, not hardcoded."""
    original = agenda_directores.AGENDA_JSON
    # Create a temp agenda.json with non-second rhythm
    with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
        json.dump({
            "directores": {
                "presidente": {
                    "ritmo_s": "15min",
                    "disparadores": ["encargo_integrado"],
                    "enfriamiento_s": 300,
                    "descripcion": "Test president"
                }
            }
        }, f)
        agenda_path = f.name

    try:
        # Override the AGENDA_JSON path
        agenda_directores.AGENDA_JSON = agenda_path

        sched = agenda_directores.DirectorSchedule()
        estado = {"ahora": time.time()}
        r = sched.schedule("presidente", estado)

        # Should read "15min" from agenda.json and parse it as 900s
        assert r["ok"] is True, f"Expected ok=True, got {r}"
        # The ritmo_efectivo should be 900 (15 min), not 600 (10 min hardcoded)
        assert r.get("ritmo_efectivo") == 900, (
            f"Expected ritmo_efectivo=900 from '15min', got {r.get('ritmo_efectivo')}"
        )
    finally:
        agenda_directores.AGENDA_JSON = original
        os.unlink(agenda_path)


def test_director_schedule_respects_agenda_json_triggers():
    """Test that DirectorSchedule uses triggers from agenda.json."""
    original = agenda_directores.AGENDA_JSON
    with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
        json.dump({
            "directores": {
                "presidente": {
                    "ritmo_s": "10min",
                    "disparadores": ["encargo_integrado", "error_critico"],
                    "enfriamiento_s": 60,
                    "descripcion": "Test president"
                }
            }
        }, f)
        agenda_path = f.name

    try:
        agenda_directores.AGENDA_JSON = agenda_path

        sched = agenda_directores.DirectorSchedule()
        estado = {
            "ahora": time.time(),
            "colas": {"pendientes": 5, "en_curso": 0},
            "errores": [{"tipo": "build", "mensaje": "build failed"}]
        }
        r = sched.schedule("presidente", estado)

        assert r["ok"] is True
        # Should detect "encargo_integrado" trigger from agenda.json
        assert "encargo_integrado" in str(r.get("motivo", "")), (
            f"Expected 'encargo_integrado' in motivo, got: {r.get('motivo')}"
        )
    finally:
        agenda_directores.AGENDA_JSON = original
        os.unlink(agenda_path)


def test_director_schedule_learning_adelanta_ritmo():
    """Test that learning causes rhythm to be adelantado (halved)."""
    original = agenda_directores.AGENDA_JSON
    with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
        json.dump({
            "directores": {
                "presidente": {
                    "ritmo_s": "600",  # 10 min in seconds as string
                    "disparadores": ["encargo_integrado"],
                    "enfriamiento_s": 60,
                    "descripcion": "Test president"
                }
            }
        }, f)
        agenda_path = f.name

    try:
        agenda_directores.AGENDA_JSON = agenda_path

        # Add a recent repair with same cause
        sched = agenda_directores.DirectorSchedule()
        estado = {
            "ahora": time.time(),
            "historial_reparaciones": [
                {"causa": "encargo_integrado", "arreglo": "test", "t": time.time()}
            ]
        }
        r = sched.schedule("presidente", estado)

        assert r["ok"] is True
        # With learning, ritmo_efectivo should be halved: 600 * 0.5 = 300
        assert r.get("ritmo_efectivo") == 300, (
            f"Expected ritmo_efectivo=300 (halved from 600), got {r.get('ritmo_efectivo')}"
        )
    finally:
        agenda_directores.AGENDA_JSON = original
        os.unlink(agenda_path)


def test_generar_agenda_creates_valid_json():
    """Test that generar_agenda creates valid JSON with all directors."""
    agenda = agenda_directores.generar_agenda()
    assert "directores" in agenda
    assert "presidente" in agenda["directores"]
    assert "produccion" in agenda["directores"]
    assert "reactivador_completo" in agenda["directores"]
    # Verify ritmo_s is present for each director
    for nombre, cfg in agenda["directores"].items():
        assert "ritmo_s" in cfg, f"Missing ritmo_s for {nombre}"
        assert "disparadores" in cfg, f"Missing disparadores for {nombre}"

