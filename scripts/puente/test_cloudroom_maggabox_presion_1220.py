"""Pruebas para max_hilos_código: decisión de hilos de código por presión de máquina.
(CLR1220B) Pruebas PURAS con lecturas simuladas, sin room-cli ni red."""
import sys
import os
sys.path.insert(0, os.path.dirname(__file__))
import cloudroom_lanzar as C


def test_mem_disponible_baja_cero_hilos():
    """Con MemAvailable < 1 GB, 0 hilos de códigoaunque RAM y swap estén bien."""
    # Maggabox: 173 MB libre < 1 GB → 0 hilos de código
    r = C.max_hilos_codigo(4000, 173, 500)
    assert r == 0, f"Esperaba 0, got {r}"
    # Los sueños siguen, solo se frenan hilos de código


def test_swap_alto_cero_hilos():
    """Con swap usado > 2 GB, 0 hilos de códigoaunque RAM y MemAvailable estén bien."""
    # Swap 3 GB > 2 GB → 0 hilos de código
    r = C.max_hilos_codigo(8000, 2000, 3000)
    assert r == 0, f"Esperaba 0, got {r}"
    # Los sueños siguen, solo se frenan hilos de código


def test_ram_baja_max_uno():
    """Con RAM total < 6 GB (aunque MemAvailable y swap estén bien), máximo 1 hilo."""
    # RAM 4 GB < 6 GB, MemAvailable 2 GB >= 1 GB, swap 1 GB <= 2 GB → 1 hilo
    r = C.max_hilos_codigo(4000, 2000, 1000)
    assert r == 1, f"Esperaba 1, got {r}"


def test_ram_suficiente_dos_hilos():
    """Con RAM total >= 6 GB y sin presión, 2 hilos de código."""
    # RAM 8 GB >= 6 GB, MemAvailable 2 GB >= 1 GB, swap 1 GB <= 2 GB → 2 hilos
    r = C.max_hilos_codigo(8000, 2000, 1000)
    assert r == 2, f"Esperaba 2, got {r}"


def test_combinacion_todas_las_condiciones():
    """MemAvailable < 1 GB toma precedencia sobre RAM baja (retorna 0aunque RAM < 6 GB)."""
    # RAM 4 GB < 6 GB, MemAvailable 500 MB < 1 GB → 0 por la regla 1
    r = C.max_hilos_codigo(4000, 500, 500)
    assert r == 0, f"Esperaba 0 (regla 1 prevalece), got {r}"


def test_combinacion_swap_y_ram():
    """Swap > 2 GB toma precedencia (retorna 0aunque RAM >= 6 GB)."""
    # RAM 8 GB >= 6 GB, MemAvailable 2 GB >= 1 GB, swap 3 GB > 2 GB → 0
    r = C.max_hilos_codigo(8000, 2000, 3000)
    assert r == 0, f"Esperaba 0 (regla 1 prevalece), got {r}"


if __name__ == "__main__":
    # Ejecutar pruebas directamente
    from unittest import TextTestRunner
    loader = __import__('unittest').TestLoader()
    suite = loader.loadTestsFromModule(sys.modules[__name__])
    runner = TextTestRunner(verbosity=2)
    runner.run(suite)
