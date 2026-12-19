#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Prueba del manejador de SIGTERM del orquestador (NUB1217B).

Verifica que al recibir SIGTERM, el orquestador escribe un evento
"terminado_por_senal" con el PID y el árbol de procesos (ps -eo pid,ppid,etime,args).
"""

import json
import os
import select
import signal
import subprocess
import sys
import tempfile
import time
from pathlib import Path


def _esperar_manejadores(proc, tope=90):
    """Espera a que el proceso registre sus manejadores de señal leyendo su stdout.

    Usa select.select + os.read para no colgarse si el proceso muere o el tiempo
    pasa. Lanza AssertionError con lo leído si falla.
    """
    inicio = time.monotonic()
    buffer = b""
    while True:
        if select.select([proc.stdout.fileno()], [], [], 0.5) == ([], [], []):
            if time.monotonic() - inicio > tope:
                raise AssertionError(
                    f"Timeout esperando 'Manejadores de señal registrados'. "
                    f"Último buffer: {buffer.decode(errors='replace')}"
                )
            continue
        try:
            chunk = os.read(proc.stdout.fileno(), 4096)
        except OSError:
            break
        if not chunk:
            break
        buffer += chunk
        if b"Manejadores de se\xc3\xb1al registrados" in buffer:
            return
        # Protección contra bucle infinito si el proceso murió pero no hubo señal
        if proc.poll() is not None:
            raise AssertionError(
                f"Proceso terminó antes de registrar manejadores. Último buffer: "
                f"{buffer.decode(errors='replace')}"
            )


def _eventos_path(tmpdir: Path) -> Path:
    """Ruta del archivo de eventos según STARSEED_ROOT."""
    return tmpdir / "starseed_memory_root" / "olas" / "eventos.jsonl"


def _setup_test_repo(tmpdir: Path) -> Path:
    """Crea un repo git limpio con directorio de colas en .gitignore y devuelve la ruta del archivo de cola."""
    # Inicializar repo git
    subprocess.run(["git", "init"], cwd=tmpdir, capture_output=True, check=True)
    subprocess.run(["git", "config", "user.email", "test@test.com"], cwd=tmpdir, capture_output=True, check=True)
    subprocess.run(["git", "config", "user.name", "Test"], cwd=tmpdir, capture_output=True, check=True)
    subprocess.run(["git", "commit", "--allow-empty", "-m", "Initial"], cwd=tmpdir, capture_output=True, check=True)
    
    # Crear directorio de colas y añadir a .gitignore
    colas_dir = tmpdir / "enjambre" / "colas"
    colas_dir.mkdir(parents=True)
    (tmpdir / ".gitignore").write_text("enjambre/colas/\n")
    subprocess.run(["git", "add", ".gitignore"], cwd=tmpdir, capture_output=True, check=True)
    subprocess.run(["git", "commit", "-m", "Add gitignore"], cwd=tmpdir, capture_output=True, check=True)
    
    # Crear archivo de cola
    cola_file = colas_dir / "cola-test.json"
    cola_file.write_text(json.dumps([{
        "id": "TEST123",
        "titulo": "Tarea de prueba",
        "archivos": ["test.ts"],
        "prompt": "Escribe hola mundo"
    }]))
    return cola_file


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

        # Crear repo y archivo de cola en directorio gitignored
        cola_file = _setup_test_repo(tmpdir)

        # Lanzar orquestador en background
        orquestador = Path(__file__).parent / "starseed-enjambre.py"
        proc = subprocess.Popen(
            [sys.executable, "-u", str(orquestador), str(cola_file), "--workers", "1"],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            start_new_session=True,
        )

        try:
            # Esperar a que arranque y registre manejadores
            _esperar_manejadores(proc)

            # Verificar que está vivo
            assert proc.poll() is None, "El orquestador debería estar corriendo"

            # Enviar SIGTERM
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)

            # Esperar a que termine (máximo 60 segundos)
            try:
                stdout, stderr = proc.communicate(timeout=60)
            except subprocess.TimeoutExpired:
                os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
                stdout, stderr = proc.communicate()
                raise AssertionError("El orquestador no terminó tras SIGTERM en 60s")
            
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

            # Verificar campos requeridos (están en datos)
            assert "datos" in evento_terminacion, "Falta datos en el evento"
            assert "pid" in evento_terminacion["datos"], "Falta PID en el evento"
            assert "senal" in evento_terminacion["datos"], "Falta señal en el evento"
            assert evento_terminacion["datos"]["senal"] == "SIGTERM", f"Señal incorrecta: {evento_terminacion['datos']['senal']}"
            assert "arbol_procesos" in evento_terminacion["datos"], "Falta árbol de procesos en el evento"
            assert isinstance(evento_terminacion["datos"]["arbol_procesos"], str), "arbol_procesos debe ser string"
            assert "PID" in evento_terminacion["datos"]["arbol_procesos"], "El árbol debe contener la cabecera PID"
            assert "PPID" in evento_terminacion["datos"]["arbol_procesos"], "El árbol debe contener PPID"
            assert "ELAPSED" in evento_terminacion["datos"]["arbol_procesos"] or "ETIME" in evento_terminacion["datos"]["arbol_procesos"], "El árbol debe contener ELAPSED/ETIME"

            print("✓ Test pasó: evento 'terminado_por_senal' escrito correctamente")
            print(f"  PID: {evento_terminacion['datos']['pid']}")
            print(f"  Señal: {evento_terminacion['datos']['senal']}")
            print(f"  Árbol de procesos (primeras líneas):")
            for l in evento_terminacion["datos"]["arbol_procesos"].splitlines()[:5]:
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

        # Crear repo y archivo de cola en directorio gitignored
        cola_file = _setup_test_repo(tmpdir)
        # Cambiar ID para el segundo test
        cola_file.write_text(json.dumps([{
            "id": "TEST456",
            "titulo": "Tarea de prueba SIGINT",
            "archivos": ["test.ts"],
            "prompt": "Escribe hola mundo"
        }]))

        orquestador = Path(__file__).parent / "starseed-enjambre.py"
        proc = subprocess.Popen(
            [sys.executable, "-u", str(orquestador), str(cola_file), "--workers", "1"],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            start_new_session=True,
        )

        try:
            # Esperar a que arranque y registre manejadores
            _esperar_manejadores(proc)
            assert proc.poll() is None

            # Enviar SIGINT
            os.killpg(os.getpgid(proc.pid), signal.SIGINT)

            try:
                stdout, stderr = proc.communicate(timeout=60)
            except subprocess.TimeoutExpired:
                os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
                stdout, stderr = proc.communicate()
                raise AssertionError("El orquestador no terminó tras SIGINT en 60s")

            assert eventos_file.exists()
            eventos = eventos_file.read_text(encoding="utf-8").strip().splitlines()

            evento_terminacion = None
            for linea in eventos:
                evt = json.loads(linea)
                if evt.get("tipo") == "terminado_por_senal":
                    evento_terminacion = evt
                    break

            assert evento_terminacion is not None, "No se encontró evento 'terminado_por_senal' para SIGINT"
            assert "datos" in evento_terminacion, "Falta datos en el evento"
            assert evento_terminacion["datos"]["senal"] == "SIGINT", f"Señal incorrecta: {evento_terminacion['datos']['senal']}"
            assert "arbol_procesos" in evento_terminacion["datos"], "Falta árbol de procesos en el evento"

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