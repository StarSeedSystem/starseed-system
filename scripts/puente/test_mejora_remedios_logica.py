import pytest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).parent.parent.parent))
from scripts.puente.mejora_remedios_logica import resumir_remedios, proponer_pausas, proponer_destacados


class TestResumirRemedios:
    def test_libro_vacio(self):
        assert resumir_remedios([]) == {}

    def test_remedio_exitoso(self):
        libro = [
            {"remedio": "restart", "resultado": "ok", "t": 100.0},
            {"remedio": "restart", "resultado": "hecho", "t": 101.0},
        ]
        result = resumir_remedios(libro)
        assert "restart" in result
        assert result["restart"]["intentos"] == 2
        assert result["restart"]["exitos"] == 2
        assert result["restart"]["tasa"] == 1.0

    def test_remedio_mezcla_exitos_fallos(self):
        libro = [
            {"remedio": "cache", "resultado": "hecho", "t": 50.0},
            {"remedio": "cache", "resultado": "ok", "t": 51.0},
            {"remedio": "cache", "resultado": "resuelto", "t": 52.0},
            {"remedio": "cache", "resultado": "fallo", "t": 53.0},
        ]
        result = resumir_remedios(libro)
        assert result["cache"]["intentos"] == 4
        assert result["cache"]["exitos"] == 3
        assert result["cache"]["tasa"] == 0.75

    def test_ignora_entradas_sin_remedio(self):
        libro = [
            {"resultado": "ok", "t": 100.0},
            {"remedio": "ok", "resultado": "ok", "t": 101.0},
        ]
        result = resumir_remedios(libro)
        assert "sin_remedio" not in result
        assert "ok" in result

    def test_ignora_entradas_mal_formadas(self):
        libro = [
            {"remedio": "test", "resultado": "ok", "t": 1.0},
            {"remedio": "test", "resultado": "ok"},
        ]
        result = resumir_remedios(libro)
        assert "test" in result
        assert result["test"]["intentos"] == 1

    def test_ventana_de_dias(self):
        libro = [
            {"remedio": "old", "resultado": "ok", "t": 0.0},
            {"remedio": "new", "resultado": "ok", "t": 86400.0},
        ]
        result = resumir_remedios(libro, ahora=86400.0, ventana_dias=0)
        assert "old" not in result
        assert "new" in result


class TestProponerPausas:
    def test_nada_quiere_pausar_alta_tasa(self):
        resumen = {"test": {"intentos": 6, "exitos": 5, "tasa": 0.83}}
        result = proponer_pausas(resumen)
        assert result == []

    def test_pausa_baja_tasa(self):
        resumen = {"test": {"intentos": 6, "exitos": 1, "tasa": 0.17}}
        result = proponer_pausas(resumen)
        assert len(result) == 1
        assert result[0]["remedio"] == "test"
        assert result[0]["propuesta"] == "pausar"
        assert "1 de 6" in result[0]["motivo"] or "5 de 6" in result[0]["motivo"]

    def test_requiere_minimo_intentos(self):
        resumen = {"test": {"intentos": 4, "exitos": 0, "tasa": 0.0}}
        result = proponer_pausas(resumen)
        assert result == []

    def test_varias_pausas_ordenadas(self):
        resumen = {
            "a": {"intentos": 10, "exitos": 1, "tasa": 0.1},
            "b": {"intentos": 5, "exitos": 0, "tasa": 0.0},
        }
        result = proponer_pausas(resumen)
        assert len(result) == 2
        assert result[0]["remedio"] == "b"

    def test_resumen_vacio(self):
        assert proponer_pausas({}) == []


class TestProponerDestacados:
    def test_nada_destaca_baja_tasa(self):
        resumen = {"test": {"intentos": 6, "exitos": 2, "tasa": 0.33}}
        result = proponer_destacados(resumen)
        assert result == []

    def test_destacado_alta_tasa(self):
        resumen = {"test": {"intentos": 10, "exitos": 9, "tasa": 0.9}}
        result = proponer_destacados(resumen)
        assert len(result) == 1
        assert result[0]["remedio"] == "test"
        assert result[0]["propuesta"] == "destacar"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])