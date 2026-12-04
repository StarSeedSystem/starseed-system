#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas unitarias para el monitor de métricas de recursos."""
from __future__ import annotations

import json
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import patch, mock_open

import pytest

# Añadir el directorio raíz al path para importar scripts.puente
sys.path.insert(0, str(Path(__file__).parent.parent))

# Importamos el módulo a probar
from scripts.puente.metricas_recursos import (
    MetricasRecursos,
    UmbralConfig,
    UmbralRecurso,
    EventoUmbral,
    leer_configuracion_yaml,
    calcular_promedio_movil,
    detectar_umbrales,
    RecursoTipo,
)


class TestLeerConfiguracionYAML:
    """Pruebas para el parsing de configuración YAML."""

    def test_leer_configuracion_valida(self):
        """Debe leer correctamente un archivo YAML con umbrales por recurso."""
        yaml_content = """
cpu:
  warning: 70.0
  critical: 85.0
memoria:
  warning: 75.0
  critical: 90.0
disco:
  warning: 80.0
  critical: 95.0
red:
  warning: 50.0
  critical: 80.0
"""
        with tempfile.NamedTemporaryFile(mode='w', suffix='.yaml', delete=False) as f:
            f.write(yaml_content)
            f.flush()
            config = leer_configuracion_yaml(f.name)
        
        assert config.cpu.warning == 70.0
        assert config.cpu.critical == 85.0
        assert config.memoria.warning == 75.0
        assert config.memoria.critical == 90.0
        assert config.disco.warning == 80.0
        assert config.disco.critical == 95.0
        assert config.red.warning == 50.0
        assert config.red.critical == 80.0

    def test_leer_configuracion_archivo_inexistente(self):
        """Debe lanzar excepción si el archivo no existe."""
        with pytest.raises(FileNotFoundError):
            leer_configuracion_yaml("/ruta/inexistente/umbrales.yaml")

    def test_leer_configuracion_yaml_invalido(self):
        """Debe lanzar excepción si el YAML es inválido."""
        with tempfile.NamedTemporaryFile(mode='w', suffix='.yaml', delete=False) as f:
            f.write("cpu: [unclosed")
            f.flush()
            with pytest.raises(Exception):
                leer_configuracion_yaml(f.name)


class TestCalcularPromedioMovil:
    """Pruebas para el cálculo de promedios móviles."""

    def test_promedio_movil_ventana_5(self):
        """Debe calcular correctamente el promedio móvil de 5 muestras."""
        valores = [10.0, 20.0, 30.0, 40.0, 50.0, 60.0, 70.0]
        # Ventana de 5: primeros 4 no tienen promedio completo
        promedios = calcular_promedio_movil(valores, ventana=5)
        
        assert len(promedios) == len(valores)
        assert promedios[0] is None  # Insuficientes muestras
        assert promedios[1] is None
        assert promedios[2] is None
        assert promedios[3] is None
        assert promedios[4] == 30.0  # (10+20+30+40+50)/5
        assert promedios[5] == 40.0  # (20+30+40+50+60)/5
        assert promedios[6] == 50.0  # (30+40+50+60+70)/5

    def test_promedio_movil_ventana_15(self):
        """Debe calcular correctamente el promedio móvil de 15 muestras."""
        valores = [float(i) for i in range(20)]
        promedios = calcular_promedio_movil(valores, ventana=15)
        
        assert promedios[13] is None
        assert promedios[14] == 7.0  # Promedio de 0 a 14
        assert promedios[15] == 8.0  # Promedio de 1 a 15

    def test_promedio_movil_lista_vacia(self):
        """Debe devolver lista vacía para entrada vacía."""
        assert calcular_promedio_movil([], ventana=5) == []

    def test_promedio_movil_ventana_mayor_que_lista(self):
        """Debe devolver todos None si la ventana es mayor que la lista."""
        valores = [1.0, 2.0, 3.0]
        promedios = calcular_promedio_movil(valores, ventana=5)
        assert all(p is None for p in promedios)


class TestDetectarUmbrales:
    """Pruebas para la detección de umbrales."""

    def test_detectar_umbral_warning_cpu(self):
        """Debe detectar warning cuando CPU supera umbral warning."""
        config = UmbralConfig(cpu=UmbralRecurso(warning=70.0, critical=85.0))
        eventos = detectar_umbrales("cpu", 75.0, config)
        
        assert len(eventos) == 1
        assert eventos[0].recurso == "cpu"
        assert eventos[0].valor == 75.0
        assert eventos[0].nivel == "warning"
        assert eventos[0].umbral == 70.0

    def test_detectar_umbral_critical_memoria(self):
        """Debe detectar critical y warning cuando memoria supera umbral critical."""
        config = UmbralConfig(memoria=UmbralRecurso(warning=75.0, critical=90.0))
        eventos = detectar_umbrales("memoria", 92.0, config)
        
        assert len(eventos) == 2
        assert any(e.nivel == "critical" and e.umbral == 90.0 for e in eventos)
        assert any(e.nivel == "warning" and e.umbral == 75.0 for e in eventos)

    def test_no_detectar_si_debajo_de_warning(self):
        """No debe generar eventos si el valor está por debajo de warning."""
        config = UmbralConfig(disco=UmbralRecurso(warning=80.0, critical=95.0))
        eventos = detectar_umbrales("disco", 60.0, config)
        assert eventos == []

    def test_detectar_ambos_umbrales_si_supera_critical(self):
        """Debe detectar tanto warning como critical si supera critical."""
        config = UmbralConfig(red=UmbralRecurso(warning=50.0, critical=80.0))
        eventos = detectar_umbrales("red", 85.0, config)
        
        assert len(eventos) == 2
        niveles = {e.nivel for e in eventos}
        assert "warning" in niveles
        assert "critical" in niveles


class TestMetricasRecursos:
    """Pruebas para la clase principal MetricasRecursos."""

    def test_inicializacion_con_config(self):
        """Debe inicializarse con configuración de umbrales."""
        config = UmbralConfig(
            cpu=UmbralRecurso(warning=70.0, critical=85.0),
            memoria=UmbralRecurso(warning=75.0, critical=90.0),
            disco=UmbralRecurso(warning=80.0, critical=95.0),
            red=UmbralRecurso(warning=50.0, critical=80.0),
        )
        monitor = MetricasRecursos(config)
        assert monitor.config == config
        assert monitor.historial_cpu == []
        assert monitor.historial_memoria == []
        assert monitor.historial_disco == []
        assert monitor.historial_red == []

    def test_recopilar_metricas_cpu(self):
        """Debe recopilar métricas de CPU (mock del sistema)."""
        config = UmbralConfig(cpu=UmbralRecurso(warning=70.0, critical=85.0))
        monitor = MetricasRecursos(config)
        
        with patch('scripts.puente.metricas_recursos._leer_cpu') as mock_cpu:
            mock_cpu.return_value = 45.5
            metrica = monitor.recopilar_cpu()
            
            assert metrica.recurso == RecursoTipo.CPU
            assert metrica.valor == 45.5
            assert metrica.timestamp is not None
            assert len(monitor.historial_cpu) == 1

    def test_recopilar_metricas_memoria(self):
        """Debe recopilar métricas de memoria RAM."""
        config = UmbralConfig(memoria=UmbralRecurso(warning=75.0, critical=90.0))
        monitor = MetricasRecursos(config)
        
        with patch('scripts.puente.metricas_recursos._leer_memoria') as mock_mem:
            mock_mem.return_value = 60.0
            metrica = monitor.recopilar_memoria()
            
            assert metrica.recurso == RecursoTipo.MEMORIA
            assert metrica.valor == 60.0

    def test_recopilar_metricas_disco(self):
        """Debe recopilar métricas de disco."""
        config = UmbralConfig(disco=UmbralRecurso(warning=80.0, critical=95.0))
        monitor = MetricasRecursos(config)
        
        with patch('scripts.puente.metricas_recursos._leer_disco') as mock_disk:
            mock_disk.return_value = 70.0
            metrica = monitor.recopilar_disco()
            
            assert metrica.recurso == RecursoTipo.DISCO
            assert metrica.valor == 70.0

    def test_recopilar_metricas_red(self):
        """Debe recopilar métricas de red (bytes/s)."""
        config = UmbralConfig(red=UmbralRecurso(warning=50.0, critical=80.0))
        monitor = MetricasRecursos(config)
        
        with patch('scripts.puente.metricas_recursos._leer_red') as mock_net:
            mock_net.return_value = 1024.0  # KB/s
            metrica = monitor.recopilar_red()
            
            assert metrica.recurso == RecursoTipo.RED
            assert metrica.valor == 1024.0

    def test_calcular_promedios_moviles_cpu(self):
        """Debe calcular promedios móviles de 5 y 15 min para CPU."""
        config = UmbralConfig(cpu=UmbralRecurso(warning=70.0, critical=85.0))
        monitor = MetricasRecursos(config)
        
        # Simular 20 muestras
        for i in range(20):
            monitor.historial_cpu.append((time.time() - (19-i)*60, float(i * 5)))
        
        prom_5, prom_15 = monitor.calcular_promedios("cpu")
        
        # Promedio 5 min: últimas 5 muestras (15,16,17,18,19) * 5 = 75,80,85,90,95 -> 85
        assert prom_5 == 85.0
        # Promedio 15 min: últimas 15 muestras (5-19) * 5 -> promedio de 5 a 19 = 12 * 5 = 60
        assert prom_15 == 60.0

    def test_verificar_umbrales_genera_eventos(self):
        """Debe generar eventos cuando se superan umbrales."""
        config = UmbralConfig(cpu=UmbralRecurso(warning=70.0, critical=85.0))
        monitor = MetricasRecursos(config)
        
        # Añadir muestra que supera critical
        monitor.historial_cpu.append((time.time(), 90.0))
        
        eventos = monitor.verificar_umbrales("cpu")
        
        assert len(eventos) == 2  # warning + critical
        assert any(e.nivel == "warning" for e in eventos)
        assert any(e.nivel == "critical" for e in eventos)

    def test_obtener_estado_actual(self):
        """Debe devolver estado actual con métricas y promedios."""
        config = UmbralConfig(
            cpu=UmbralRecurso(warning=70.0, critical=85.0),
            memoria=UmbralRecurso(warning=75.0, critical=90.0),
        )
        monitor = MetricasRecursos(config)
        
        monitor.historial_cpu.append((time.time(), 50.0))
        monitor.historial_memoria.append((time.time(), 60.0))
        
        estado = monitor.obtener_estado_actual()
        
        assert "cpu" in estado
        assert "memoria" in estado
        assert estado["cpu"]["actual"] == 50.0
        assert estado["memoria"]["actual"] == 60.0
        assert "promedio_5min" in estado["cpu"]
        assert "promedio_15min" in estado["cpu"]


class TestEventoUmbral:
    """Pruebas para la estructura de evento de umbral."""

    def test_evento_umbral_serializacion(self):
        """Debe serializarse correctamente a JSON."""
        evento = EventoUmbral(
            recurso="cpu",
            valor=90.0,
            nivel="critical",
            umbral=85.0,
            timestamp="2026-01-15T10:30:00Z"
        )
        
        data = evento.a_dict()
        assert data["recurso"] == "cpu"
        assert data["valor"] == 90.0
        assert data["nivel"] == "critical"
        assert data["umbral"] == 85.0
        assert data["timestamp"] == "2026-01-15T10:30:00Z"


if __name__ == "__main__":
    pytest.main([__file__, "-v"])