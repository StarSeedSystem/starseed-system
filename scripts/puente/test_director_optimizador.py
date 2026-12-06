#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas del director optimizador (EFI1205A)."""

import json
import os
import sys
import tempfile
import time
from unittest import mock

# Añadir el directorio al path para importar los módulos
DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)

import director_optimizador as DO
import optimizador_metricas as OM
import optimizador_reglas as OR
import optimizador_experimentos as OE
import optimizador_panel as OP


# Tiempo base para las pruebas (epoch)
AHORA_EPOCH = time.mktime(time.strptime("2026-12-06 12:00:00", "%Y-%m-%d %H:%M:%S"))

def _evt(t_str, **kwargs):
    """Crea un evento con _t en epoch."""
    t_epoch = time.mktime(time.strptime(t_str, "%Y-%m-%d %H:%M:%S"))
    d = {"t": t_str, "_t": t_epoch}
    d.update(kwargs)
    return d

def _paso(t_str, **kwargs):
    """Crea un paso con _t en epoch."""
    t_epoch = time.mktime(time.strptime(t_str, "%Y-%m-%d %H:%M:%S"))
    d = {"t": t_str, "_t": t_epoch}
    d.update(kwargs)
    return d

FUENTES_EJEMPLO = {
    "progreso": {
        "TG1": {"estado": "commit", "modelo": "test/modelo1"},
        "TG2": {"estado": "sin_cambios", "modelo": "test/modelo2"},
        "TG3": {"estado": "en_curso", "modelo": "test/modelo1"},
    },
    "eventos": [
        _evt("2026-12-06 10:00:00", tipo="commit", tarea="TG1", texto="integrada"),
        _evt("2026-12-06 10:30:00", tipo="inicio", tarea="TG2", texto="empezó"),
        _evt("2026-12-06 11:00:00", tipo="sin_cambios", tarea="TG2", texto="sin cambios"),
        _evt("2026-12-06 11:30:00", tipo="inicio", tarea="TG3", texto="empezó"),
    ],
    "pasos": {
        "TG1": [
            _paso("2026-12-06 10:00:00", paso="escritura", modelo="test/modelo1", segundos=100),
            _paso("2026-12-06 10:10:00", paso="tsc", segundos=30),
            _paso("2026-12-06 10:15:00", paso="tests", segundos=20),
        ],
        "TG2": [
            _paso("2026-12-06 10:30:00", paso="escritura", modelo="test/modelo2", segundos=50),
            _paso("2026-12-06 10:40:00", paso="tsc", segundos_total=30, errores_despues=5),
        ],
        "TG3": [
            _paso("2026-12-06 11:30:00", paso="escritura", modelo="test/modelo1", segundos=200),
        ],
    },
    "latidos": [{
        "tareas": {
            "TG3": {"fase": "escribiendo", "desde": AHORA_EPOCH - 300, "hasta": AHORA_EPOCH + 3600},
        }
    }],
    "gobernador": {"trabajadores": 3, "ram_libre_mb": 2000, "swap_usado_mb": 100, "swap_total_mb": 2048},
    "salud_proveedores": {
        "testprov": {"estado": "escribe", "sin_cupo_hasta": None},
    },
    "pasarelas": {
        "pasarelas": [
            {"clave": "testprov", "estado": "escribe", "modelo": "modelo1", "modelos_extra": ["modelo2"]},
        ]
    },
    "consumo": {"presupuesto": {"pct": 0.1}},
    "jev_uso": {"dias": {"2026-12-06": {"coste_usd": 0.01}}},
    "limites_claude": {"lecturas": [{"semana_pct": 10}]},
    "nube_pausada": None,
    "contenedores": {"contenedores": [{"agentes_libres": 2}]},
}


def _ahora_fijo():
    return AHORA_EPOCH


def test_cargar_fuentes_y_medir():
    """Prueba que cargar_fuentes y medir funcionan con fuentes inyectadas."""
    ahora = _ahora_fijo()
    metricas = OM.medir(FUENTES_EJEMPLO, ahora, ventana_h=6)

    assert metricas["integradas_h"] is not None
    assert metricas["integradas_h"] > 0
    assert "trabajadores" in metricas
    assert metricas["trabajadores"]["vivos"] == 1
    assert "modelos" in metricas
    assert "test/modelo1" in metricas["modelos"]
    assert "test/modelo2" in metricas["modelos"]
    assert metricas["modelos"]["test/modelo1"]["integradas"] == 1
    assert metricas["modelos"]["test/modelo2"]["sin_cambios"] == 1
    print("✓ test_cargar_fuentes_y_medir")


def test_diagnosticar_reglas():
    """Prueba que diagnosticar produce hallazgos esperados."""
    ahora = _ahora_fijo()
    metricas = OM.medir(FUENTES_EJEMPLO, ahora, ventana_h=6)
    config = DO._cargar_config()
    historial = []
    hallazgos = OR.diagnosticar(metricas, config, historial, int(ahora))

    # Debe haber hallazgos R5 (escritores sin usar) porque hay modelos en sin_usar
    ids = {h["id"] for h in hallazgos}
    assert "R5" in ids or "R9" in ids  # Al menos R9 (nube) debe aparecer
    print(f"✓ test_diagnosticar_reglas: hallazgos={ids}")


def test_pasada_seca():
    """Prueba una pasada completa en modo seco (sin E/S de estado)."""
    ahora = _ahora_fijo()

    # Mockear cargar_fuentes_reales para usar fuentes inyectadas
    with mock.patch.object(DO, "cargar_fuentes_reales", return_value=FUENTES_EJEMPLO):
        # Mockear _cargar_config para no leer de disco
        with mock.patch.object(DO, "_cargar_config", return_value=DO.CONFIG_DEFECTO):
            # Mockear _guardar_estado para no escribir
            with mock.patch.object(DO, "_guardar_estado"):
                # Mockear _guardar_pesos
                with mock.patch.object(DO, "_guardar_pesos"):
                    # Mockear _ultimo_pulso
                    with mock.patch.object(DO, "_ultimo_pulso", return_value=""):
                        resultado = DO.pasada(ahora, seco=True)

    assert resultado["ok"] is True
    assert resultado["seco"] is True
    assert "pulso" in resultado
    assert "metricas" in resultado
    assert "hallazgos" in resultado
    assert isinstance(resultado["tareas_encoladas"], int)
    print(f"✓ test_pasada_seca: pulso={resultado['pulso'][:80]}...")


def test_experimento_confirmar_y_deshacer():
    """Prueba el ciclo de vida de un experimento: abrir, evaluar, cerrar."""
    ahora = _ahora_fijo()
    base_metrica = 10.0

    # Abrir experimento
    exp = OE.abrir(
        accion="subir_trabajadores",
        perilla="trabajadores",
        antes=2,
        despues=3,
        metrica_objetivo="integradas_h",
        base=base_metrica,
        jev_exp="jev-test-123",
        ahora=ahora,
    )
    assert exp["estado"] == "abierto"
    assert exp["metrica_objetivo"] == "integradas_h"
    assert exp["base"] == base_metrica

    # Evaluar dentro de la ventana → esperar
    m_actual = {"integradas_h": 10.5}  # 5% mejora, dentro de ventana
    veredicto = OE.evaluar(exp, m_actual, ahora + 60)
    assert veredicto == "esperar"

    # Evaluar tras ventana con mejora ≥ 10% → confirmar
    m_mejor = {"integradas_h": 11.5}  # 15% mejora
    veredicto = OE.evaluar(exp, m_mejor, ahora + OE.VENTANA_MIN * 60 + 10)
    assert veredicto == "confirmar"

    # Evaluar tras ventana con empeoramiento → deshacer
    exp2 = OE.abrir(
        accion="bajar_trabajadores", perilla="trabajadores", antes=3, despues=2,
        metrica_objetivo="integradas_h", base=11.5, jev_exp="jev-test-456", ahora=ahora,
    )
    m_peor = {"integradas_h": 9.0}  # empeora
    veredicto = OE.evaluar(exp2, m_peor, ahora + OE.VENTANA_MIN * 60 + 10)
    assert veredicto == "deshacer"

    # Evaluar sin empeorar (0-10%) → confirmar (según contrato)
    exp3 = OE.abrir(
        accion="probar_modelo", perilla="rotacion", antes="a", despues="b",
        metrica_objetivo="tasa", base=0.3, jev_exp="jev-test-789", ahora=ahora,
    )
    m_igual = {"tasa": 0.32}  # 6.6% mejora, < 10% pero no empeora
    veredicto = OE.evaluar(exp3, m_igual, ahora + OE.VENTANA_MIN * 60 + 10)
    assert veredicto == "confirmar"

    print("✓ test_experimento_confirmar_y_deshacer")


def test_panel_fusion_y_tareas():
    """Prueba que el panel fusiona propuestas y genera tareas OPZ."""
    propuestas = [
        {"area": "habilidades", "titulo": "Mejorar X", "por_que": "p1", "archivos": ["a.py"], "prompt": "p", "modelos": ["m1"]},
        {"area": "habilidades", "titulo": "Mejorar X", "por_que": "p2", "archivos": ["b.py"], "prompt": "p", "modelos": ["m2"]},
        {"area": "memorias", "titulo": "Otra cosa", "por_que": "p3", "archivos": ["c.py"], "prompt": "p", "modelos": ["m1"]},
    ]
    fusionadas = OP.fusionar(propuestas)
    assert len(fusionadas) == 2
    assert fusionadas[0]["votos"] == 2
    assert set(fusionadas[0]["modelos"]) == {"m1", "m2"}
    assert fusionadas[1]["votos"] == 1

    # a_tareas
    fecha = 20261206
    tareas = OP.a_tareas(fusionadas, fecha, ya_hoy=0, max_tareas_dia=6)
    assert len(tareas) == 2
    assert tareas[0]["id"].startswith("OPZ1206-")
    assert tareas[0]["ola"] == "Optimizador 20261206"
    assert "silencio no es aprobación" in tareas[0]["prompt"]  # REGLAS_CASA content
    print("✓ test_panel_fusion_y_tareas")


def test_panel_fallo_no_tumba_pasada():
    """Prueba que un fallo en el panel no rompe la pasada."""
    ahora = _ahora_fijo()

    # Mockear _ejecutar_panel para que lance excepción
    def _panel_que_falla(*args, **kwargs):
        raise RuntimeError("panel caído")

    with mock.patch.object(DO, "cargar_fuentes_reales", return_value=FUENTES_EJEMPLO):
        with mock.patch.object(DO, "_cargar_config", return_value=DO.CONFIG_DEFECTO):
            with mock.patch.object(DO, "_guardar_estado"):
                with mock.patch.object(DO, "_ejecutar_panel", side_effect=_panel_que_falla):
                    with mock.patch.object(DO, "_ultimo_pulso", return_value=""):
                        resultado = DO.pasada(ahora, seco=True)

    # La pasada debe terminar OK aunque el panel falle
    assert resultado["ok"] is True
    assert "metricas" in resultado
    assert "hallazgos" in resultado
    print("✓ test_panel_fallo_no_tumba_pasada")


def test_pulso_formato():
    """Prueba que el pulso tiene el formato esperado."""
    estado = {"tareas_encoladas_hoy": 3}
    metricas = {
        "integradas_h": 2.5,
        "fracción_escribiendo": 0.4,
        "trabajadores": {"tope_gobernador": 3, "vivos": 2, "escribiendo": 1},
        "modelos": {"m1": {"tasa": 0.8}, "m2": {"tasa": 0.3}, "m3": {"tasa": 0.1}},
    }
    hallazgos = [{"gravedad": "rojo"}, {"gravedad": "aviso"}, {"gravedad": "info"}]

    pulso = DO._pulso(estado, metricas, hallazgos, 3)
    assert "2.5/h integradas" in pulso
    assert "40% escribiendo" in pulso
    assert "trabajadores 2/3" in pulso
    assert "1🔴 1🟡" in pulso
    assert "tareas OPZ hoy: 3" in pulso
    print(f"✓ test_pulso_formato: {pulso}")


def test_agenda_lanza_optimizador():
    """Prueba que la agenda puede lanzar el optimizador en fondo."""
    # Mockear director_chat.en_pruebas para que devuelva False
    with mock.patch("director_chat.en_pruebas", return_value=False):
        with mock.patch("subprocess.Popen") as mock_popen:
            ok = DO._pasada_en_fondo()
            assert ok is True
            mock_popen.assert_called_once()
            args = mock_popen.call_args[0][0]
            # args[0] = python, args[1] = script path, args[2] = --una-vez
            assert any("director_optimizador.py" in a for a in args)
            assert "--una-vez" in args
    print("✓ test_agenda_lanza_optimizador")


def test_cerrojo_evita_doble_pasada():
    """Prueba que el cerrojo evita dos pasadas simultáneas."""
    ahora = _ahora_fijo()

    # Primera pasada: toma el cerrojo y duerme un poco
    import fcntl
    os.makedirs(os.path.dirname(DO.CERROJO_RUTA), exist_ok=True)
    f = open(DO.CERROJO_RUTA, "a+")
    fcntl.flock(f, fcntl.LOCK_EX)

    try:
        with mock.patch.object(DO, "cargar_fuentes_reales", return_value=FUENTES_EJEMPLO):
            with mock.patch.object(DO, "_cargar_config", return_value=DO.CONFIG_DEFECTO):
                with mock.patch.object(DO, "_guardar_estado"):
                    with mock.patch.object(DO, "_ultimo_pulso", return_value=""):
                        resultado = DO.pasada(ahora, seco=True)
        assert resultado["ok"] is False
        assert "otra pasada en marcha" in resultado.get("motivo", "")
        print("✓ test_cerrojo_evita_doble_pasada")
    finally:
        fcntl.flock(f, fcntl.LOCK_UN)
        f.close()


if __name__ == "__main__":
    test_cargar_fuentes_y_medir()
    test_diagnosticar_reglas()
    test_pasada_seca()
    test_experimento_confirmar_y_deshacer()
    test_panel_fusion_y_tareas()
    test_panel_fallo_no_tumba_pasada()
    test_pulso_formato()
    test_agenda_lanza_optimizador()
    test_cerrojo_evita_doble_pasada()
    print("\n✅ Todas las pruebas pasaron")