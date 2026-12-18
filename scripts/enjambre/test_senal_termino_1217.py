#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Prueba del manejador de SIGTERM del orquestador (NUB1217B).

Verifica que al recibir SIGTERM, el orquestador escribe un evento
"terminado_por_senal" con el PID y el árbol de procesos (ps -eo pid,ppid,etime,args).
"""

import json
import os
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path


def _eventos_path(tmpdir: Path) -> Path:
    """Ruta del archivo de eventos según STARSEED_ROOT."""
    return tmpdir / "starseed_memory_root" / "olas" / "eventos.jsonl"


def test_sigterm_escribe_evento():
    """El orquestador escribe evento 'terminado_por_senal' al recibir SIGTERM."""
    with tempfile.TemporaryDirectory() as tmpdir:
        tmpdir = Path(tmpdir)
        eventos_file = _eventos_path(tmpdir)

        # Configurar entorno para la prueba
        env = os.environ.copy()
        env["STARSEED_ROOT"] = str(tmpdir)
        env["STARSEED_WT"] = str(tmpdir / "wt")
        env["STARSEED_DONDE"] = "test"
        # Asegurar que los directorios existan
        eventos_file.parent.mkdir(parents=True, exist_ok=True)
        (tmpdir / "starseed_memory_root" / "olas" / "logs").mkdir(parents=True, exist_ok=True)

        # Crear archivo de cola mínimo
        cola_file = tmpdir / "cola-test.json"
        cola_file.write_text(json.dumps([{
            "id": "TEST123",
            "titulo": "Tarea de prueba",
            "archivos": ["test.ts"],
            "prompt": "Escribe hola mundo"
        }]))

        # Lanzar orquestador en background
        orquestador = Path(__file__).parent / "starseed-enjambre.py"
        proc = subprocess.Popen(
            [sys.executable, str(orquestador), str(cola_file), "--workers", "1"],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            start_new_session=True,
        )

        try:
            # Dar tiempo a que arranque
            time.sleep(2)

            # Verificar que está vivo
            assert proc.poll() is None, "El orquestador debería estar corriendo"

            # Enviar SIGTERM
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)

            # Esperar a que termine (máximo 10 segundos)
            try:
                stdout, stderr = proc.communicate(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
                stdout, stderr = proc.communicate()
                raise AssertionError("El orquestador no terminó tras SIGTERM en 10s")
            
            # Debug: imprimir salida si falla
            if stdout:
                print(f"STDOUT:\n{stdout.decode()}")
            if stderr:
                print(f"STDERR:\n{stderr.decode()}")
            print(f"Exit code: {proc.returncode}")
            
            # Verificar que el archivo de eventos existe y tiene el evento esperado
            assert eventos_file.exists(), f"No se creó el archivo de eventos en {eventos_file}"

            eventos = eventos_file.read_text(encoding="utf-8").strip().splitlines()
            assert len(eventos) > 0, "No hay eventos en el archivo"

            # Buscar evento de terminación por señal
            evento_terminacion = None
            for linea in eventos:
                evt = json.loads(linea)
                if evt.get("tipo") == "terminado_por_senal":
                    evento_terminacion = evt
                    break

            assert evento_terminacion is not None, "No se encontró evento 'terminado_por_senal'"

            # Verificar campos requeridos
            assert "pid" in evento_terminacion, "Falta PID en el evento"
            assert "senal" in evento_terminacion, "Falta señal en el evento"
            assert evento_terminacion["senal"] == "SIGTERM", f"Señal incorrecta: {evento_terminacion['senal']}"
            assert "arbol_procesos" in evento_terminacion, "Falta árbol de procesos en el evento"
            assert isinstance(evento_terminacion["arbol_procesos"], str), "arbol_procesos debe ser string"
            assert "PID" in evento_terminacion["arbol_procesos"], "El árbol debe contener la cabecera PID"
            assert "PPID" in evento_terminacion["arbol_procesos"], "El árbol debe contener PPID"
            assert "ELAPSED" in evento_terminacion["arbol_procesos"] or "ETIME" in evento_terminacion["arbol_procesos"], "El árbol debe contener ELAPSED/ETIME"

            print("✓ Test pasó: evento 'terminado_por_senal' escrito correctamente")
            print(f"  PID: {evento_terminacion['pid']}")
            print(f"  Señal: {evento_terminacion['senal']}")
            print(f"  Árbol de procesos (primeras líneas):")
            for l in evento_terminacion["arbol_procesos"].splitlines()[:5]:
                print(f"    {l}")

        finally:
            # Asegurar limpieza
            if proc.poll() is None:
                try:
                    os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
                except Exception:
                    pass


def test_sigint_escribe_evento():
    """El orquestador escribe evento 'terminado_por_senal' al recibir SIGINT."""
    with tempfile.TemporaryDirectory() as tmpdir:
        tmpdir = Path(tmpdir)
        eventos_file = _eventos_path(tmpdir)
        eventos_file.parent.mkdir(parents=True, exist_ok=True)

        env = os.environ.copy()
        env["STARSEED_ROOT"] = str(tmpdir)
        env["STARSEED_WT"] = str(tmpdir / "wt")
        env["STARSEED_DONDE"] = "test"
        (tmpdir / "starseed_memory_root" / "olas" / "logs").mkdir(parents=True, exist_ok=True)

        cola_file = tmpdir / "cola-test.json"
        cola_file.write_text(json.dumps([{
            "id": "TEST456",
            "titulo": "Tarea de prueba SIGINT",
            "archivos": ["test.ts"],
            "prompt": "Escribe hola mundo"
        }]))

        orquestador = Path(__file__).parent / "starseed-enjambre.py"
        proc = subprocess.Popen(
            [sys.executable, str(orquestador), str(cola_file), "--workers", "1"],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            start_new_session=True,
        )

        try:
            time.sleep(2)
            assert proc.poll() is None

            # Enviar SIGINT
            os.killpg(os.getpgid(proc.pid), signal.SIGINT)

            try:
                stdout, stderr = proc.communicate(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
                stdout, stderr = proc.communicate()
                raise AssertionError("El orquestador no terminó tras SIGINT en 10s")

            assert eventos_file.exists()
            eventos = eventos_file.read_text(encoding="utf-8").strip().splitlines()

            evento_terminacion = None
            for linea in eventos:
                evt = json.loads(linea)
                if evt.get("tipo") == "terminado_por_senal":
                    evento_terminacion = evt
                    break

            assert evento_terminacion is not None, "No se encontró evento 'terminado_por_senal' para SIGINT"
            assert evento_terminacion["senal"] == "SIGINT", f"Señal incorrecta: {evento_terminacion['senal']}"
            assert "arbol_procesos" in evento_terminacion, "Falta árbol de procesos en el evento"

            print("✓ Test pasó: evento 'terminado_por_senal' para SIGINT escrito correctamente")

        finally:
            if proc.poll() is None:
                try:
                    os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
                except Exception:
                    pass


if __name__ == "__main__":
    print("Ejecutando pruebas de manejador de señales...")
    test_sigterm_escribe_evento()
    test_sigint_escribe_evento()
    print("\n✓ Todas las pruebas pasaron")
