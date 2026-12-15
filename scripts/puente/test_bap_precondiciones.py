#!/usr/bin/env python3
"""Tests for bap_precondiciones module."""

import pytest
from bap_precondiciones import evaluar_precondiciones


class TestEvaluarPrecondiciones:
    """Tests for evaluar_precondiciones function."""

    def test_disco_ausente(self):
        """Missing disk space should fail with 'disco' code."""
        datos = {
            "disco_libre_bytes": None,
            "dispositivos": [],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, 1000.0)
        assert resultado["ok"] is False
        assert any(f["codigo"] == "disco" for f in resultado["faltas"])
        assert "10 GB" in next(f["texto"] for f in resultado["faltas"] if f["codigo"] == "disco")

    def test_disco_insuficiente(self):
        """Disk space < 10 GB should fail with 'disco' code."""
        datos = {
            "disco_libre_bytes": 9 * 1024**3,  # 9 GB
            "dispositivos": [],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, 1000.0)
        assert resultado["ok"] is False
        assert any(f["codigo"] == "disco" for f in resultado["faltas"])
        assert "10 GB" in next(f["texto"] for f in resultado["faltas"] if f["codigo"] == "disco")

    def test_disco_suficiente(self):
        """Disk space >= 10 GB should not have 'disco' failure."""
        datos = {
            "disco_libre_bytes": 10 * 1024**3,  # 10 GB
            "dispositivos": [],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, 1000.0)
        assert not any(f["codigo"] == "disco" for f in resultado["faltas"])

    def test_ronda_en_curso(self):
        """Active round should fail with 'ronda' code."""
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [],
            "ronda_en_curso": True,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, 1000.0)
        assert resultado["ok"] is False
        assert any(f["codigo"] == "ronda" for f in resultado["faltas"])
        assert "otra ronda" in next(f["texto"] for f in resultado["faltas"] if f["codigo"] == "ronda")

    def test_dispositivo_listo_todas_condiciones(self):
        """Device with all conditions met should be in dispositivos_listos."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [{
                "id": "dev1",
                "plataforma": "mac",
                "censo_t": ahora - 60,  # 60 seconds ago
                "diagnostico": True,
                "capa": "build-123",
                "build": "build-123",
            }],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert "dev1" in resultado["dispositivos_listos"]

    def test_dispositivo_censo_expirado(self):
        """Device with censo_t >= 120s ago should not be ready."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [{
                "id": "dev1",
                "plataforma": "mac",
                "censo_t": ahora - 121,  # 121 seconds ago
                "diagnostico": True,
                "capa": "build-123",
                "build": "build-123",
            }],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert "dev1" not in resultado["dispositivos_listos"]

    def test_dispositivo_censo_limite_119(self):
        """Device with censo_t = 119s ago should be ready."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [{
                "id": "dev1",
                "plataforma": "mac",
                "censo_t": ahora - 119,
                "diagnostico": True,
                "capa": "build-123",
                "build": "build-123",
            }],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert "dev1" in resultado["dispositivos_listos"]

    def test_dispositivo_sin_diagnostico(self):
        """Device without diagnostico should not be ready."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [{
                "id": "dev1",
                "plataforma": "mac",
                "censo_t": ahora - 60,
                "diagnostico": False,
                "capa": "build-123",
                "build": "build-123",
            }],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert "dev1" not in resultado["dispositivos_listos"]

    def test_dispositivo_capa_distinta_build(self):
        """Device with capa != build should not be ready."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [{
                "id": "dev1",
                "plataforma": "mac",
                "censo_t": ahora - 60,
                "diagnostico": True,
                "capa": "build-123",
                "build": "build-456",
            }],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert "dev1" not in resultado["dispositivos_listos"]

    def test_dispositivo_capa_none(self):
        """Device with capa=None should not be ready."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [{
                "id": "dev1",
                "plataforma": "mac",
                "censo_t": ahora - 60,
                "diagnostico": True,
                "capa": None,
                "build": "build-123",
            }],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert "dev1" not in resultado["dispositivos_listos"]

    def test_dispositivo_build_none(self):
        """Device with build=None should not be ready."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [{
                "id": "dev1",
                "plataforma": "mac",
                "censo_t": ahora - 60,
                "diagnostico": True,
                "capa": "build-123",
                "build": None,
            }],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert "dev1" not in resultado["dispositivos_listos"]

    def test_plataforma_faltante(self):
        """Missing minimum platform among ready devices should fail with 'plataforma' code."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [{
                "id": "dev1",
                "plataforma": "mac",
                "censo_t": ahora - 60,
                "diagnostico": True,
                "capa": "build-123",
                "build": "build-123",
            }],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert resultado["ok"] is False
        assert any(f["codigo"] == "plataforma" for f in resultado["faltas"])
        assert "android" in next(f["texto"] for f in resultado["faltas"] if f["codigo"] == "plataforma")

    def test_todas_plataformas_presentes(self):
        """All minimum platforms present should not have 'plataforma' failure."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [
                {"id": "dev1", "plataforma": "mac", "censo_t": ahora - 60, "diagnostico": True, "capa": "b", "build": "b"},
                {"id": "dev2", "plataforma": "linux", "censo_t": ahora - 60, "diagnostico": True, "capa": "b", "build": "b"},
                {"id": "dev3", "plataforma": "android", "censo_t": ahora - 60, "diagnostico": True, "capa": "b", "build": "b"},
            ],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert not any(f["codigo"] == "plataforma" for f in resultado["faltas"])

    def test_entrada_vacia(self):
        """Empty input should fail without launching."""
        datos = {
            "disco_libre_bytes": None,
            "dispositivos": [],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, 1000.0)
        assert resultado["ok"] is False
        assert len(resultado["faltas"]) > 0

    def test_dos_faltas_a_la_vez(self):
        """Two simultaneous failures should both be reported."""
        datos = {
            "disco_libre_bytes": 5 * 1024**3,  # 5 GB
            "dispositivos": [],
            "ronda_en_curso": True,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, 1000.0)
        assert resultado["ok"] is False
        codigos = {f["codigo"] for f in resultado["faltas"]}
        assert "disco" in codigos
        assert "ronda" in codigos

    def test_dispositivos_datos_incompletos_no_cuentan(self):
        """Devices with incomplete data never count as ready and don't launch."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [
                {"id": "dev1", "plataforma": "mac", "censo_t": None, "diagnostico": True, "capa": "b", "build": "b"},
                {"id": "dev2", "plataforma": "linux", "censo_t": ahora - 60, "diagnostico": True, "capa": None, "build": "b"},
            ],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert resultado["dispositivos_listos"] == []
        assert resultado["ok"] is False
        assert any(f["codigo"] == "plataforma" for f in resultado["faltas"])

    def test_ok_cuando_todo_correcto(self):
        """ok should be True only when no failures."""
        ahora = 1000.0
        datos = {
            "disco_libre_bytes": 20 * 1024**3,
            "dispositivos": [
                {"id": "dev1", "plataforma": "mac", "censo_t": ahora - 60, "diagnostico": True, "capa": "b", "build": "b"},
                {"id": "dev2", "plataforma": "linux", "censo_t": ahora - 60, "diagnostico": True, "capa": "b", "build": "b"},
                {"id": "dev3", "plataforma": "android", "censo_t": ahora - 60, "diagnostico": True, "capa": "b", "build": "b"},
            ],
            "ronda_en_curso": False,
            "plataformas_minimas": ["mac", "linux", "android"],
        }
        resultado = evaluar_precondiciones(datos, ahora)
        assert resultado["ok"] is True
        assert resultado["faltas"] == []
        assert set(resultado["dispositivos_listos"]) == {"dev1", "dev2", "dev3"}


if __name__ == "__main__":
    pytest.main([__file__, "-v"])