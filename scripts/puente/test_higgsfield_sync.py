#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tests para higgsfield_sync.py — sin red, CLI falso, control de cambios solo.

Flujo:
- Simula el CLI Higgsfield con una clase falsa que provee project list, get,
  create y update (sin red, sin gastar créditos).
- Simula el índice de vídeos de Drive (cuenta alex-docs) con un JSON simulado.
- Simula encargos del bot del A1 (~/.starseed/peticiones/encargos.json) y
  propuestas de Higgsfield aprobadas en el mapeo local.
- Verifica que las producciones oficiales se crean/actualizan vía CLI.
- Verifica que proyectos sin CLI se marcan como "por crear".
- Verifica las referencias de marca se suben al proyecto de marca (clave 'sistema-diseno').
- Valida notificación del canal del Mando.
"""
import json
import os
import sys
import tempfile
from pathlib import Path
from unittest.mock import MagicMock, Mock, patch

sys.path.insert(0, os.path.dirname(__file__))

# ---------------------------------------------------------------------------
# Mocks
# ---------------------------------------------------------------------------


class FakeHiggsfieldCLI:
    """CLI falso que no gasta créditos ni hace llamadas a red.

    Se simulan:
    - project list → devuelve mapeo existente
    - get → devuelve un proyecto
    - create → devuelve un project_id
    - update → actualiza una propiedad
    """

    def __init__(self, mapeo_proyectos: dict):
        self._mapeo = mapeo_proyectos.copy()

    def list(self) -> dict:
        return self._mapeo

    def get(self, project_id: str) -> dict:
        for nombre, info in self._mapeo.items():
            if info["project_id"] == project_id:
                return info
        return {}

    def create(self, nombre: str, descripcion: str) -> str:
        nuevo_id = f"cli-fake-{__import__('uuid').uuid4().hex[:8]}"
        self._mapeo[nombre] = {
            "project_id": nuevo_id,
            "folder_name": nombre,
            "color": "slate",
            "emoji": "📁",
            "descripcion": descripcion,
            "carpetas": ["01 Referencias", "02 Pruebas", "03 Aprobados", "04 Finales"],
            "creado": str(Path.now()),
            "estado": "creado",
        }
        return nuevo_id

    def update(self, project_id: str, descripcion: str) -> None:
        for nombre, info in self._mapeo.items():
            if info["project_id"] == project_id:
                info["descripcion"] = descripcion
                info["estado"] = "actualizado"
                break


class FakeDriveIndex:
    """Simula el índice de vídeos de Drive (cuenta alex-docs)."""

    def __init__(self, contenido: dict):
        self._contenido = contenido

    def buscar(self, query: str) -> dict:
        return self._contenido


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


def test_cargando_mapeo():
    """cargar_mapeo lee archivos .json y devuelve estructura correcta."""
    import higgsfield_sync as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        mapeo = {"proyecto_1": {"id": 1}}
        mapeo_path = Path(tmpdir) / "proyectos.json"
        mapeo_path.write_text(json.dumps(mapeo))

        with patch.object(mod, "MAPA_PROYECTOS", str(mapeo_path)):
            resultado = mod.leer_json(str(mapeo_path), {})
            assert resultado == mapeo


def test_constantes_mapeo():
    """MAPA_PROYECTOS y CUENTA_HIGGSFIELD están definidos correctamente."""
    import higgsfield_sync as mod
    assert "MAPA_PROYECTOS" in mod.__dict__
    assert isinstance(mod.MAPA_PROYECTOS, Path)
    assert "CUENTA_HIGGSFIELD" in mod.__dict__
    assert isinstance(mod.CUENTA_HIGGSFIELD, Path)
    assert "CLAVE_PROYECTO_MARCA" in mod.__dict__
    assert mod.CLAVE_PROYECTO_MARCA == "sistema-diseno"


def test_normalizar_color():
    """normalizar_color devuelve un color válido."""
    import higgsfield_sync as mod
    assert mod.normalizar_color("cyan") == "cyan"
    assert mod.normalizar_color("unknown") == "slate"
    assert mod.normalizar_color("CYAN") == "cyan"


def test_normalizar_emoji():
    """normalizar_emoji devuelve un emoji válido."""
    import higgsfield_sync as mod
    assert mod.normalizar_emoji("🎨") == "🎨"
    assert mod.normalizar_emoji("unknown") == "📁"


def test_extraer_drive_id():
    """extraer_drive_id extrae el id de una URL de Drive."""
    import higgsfield_sync as mod
    assert mod.extraer_drive_id("https://drive.google.com/file/d/abc123/view") == "abc123"
    assert mod.extraer_drive_id("https://drive.google.com/uc?id=def456") == "def456"
    assert mod.extraer_drive_id("invalid-url") is None


def test_obtener_cuenta_higgsfield():
    """obtener_cuenta_higgsfield lee cuenta.json correctamente."""
    import higgsfield_sync as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        cuenta_path = Path(tmpdir) / "cuenta.json"
        cuenta_data = {
            "workspace": "fdbc7ecf-...",
            "plan": "Plus",
            "creditos_mes": 1000,
            "email": "maggasukha@star.seed",
        }
        cuenta_path.write_text(json.dumps(cuenta_data))

        with patch.object(mod, "CUENTA_HIGGSFIELD", cuenta_path):
            cuenta = mod.obtener_cuenta_higgsfield()
            assert cuenta["plan"] == "Plus"
            assert cuenta["creditos_mes"] == 1000
            assert cuenta["email"] == "maggasukha@star.seed"


def test_obtener_cuenta_higgsfield_no_existe():
    """obtener_cuenta_higgsfield devuelve dict vacío si no existe el archivo."""
    import higgsfield_sync as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        cuenta_path = Path(tmpdir) / "cuenta_no_existe.json"

        with patch.object(mod, "CUENTA_HIGGSFIELD", cuenta_path):
            cuenta = mod.obtener_cuenta_higgsfield()
            assert cuenta == {}


def test_obtener_proyecto_marca_id():
    """obtener_proyecto_marca_id extrae el ID desde la clave 'sistema-diseno'."""
    import higgsfield_sync as mod

    mapeo = {
        "sistema-diseno": {
            "project_id": "nuevo-id-marca-123",
            "folder_name": "sistema-diseno",
            "color": "slate",
            "emoji": "📁",
            "descripcion": "Proyecto de marca",
        },
        "otro-proyecto": {"project_id": "otro-id"},
    }

    project_id = mod.obtener_proyecto_marca_id(mapeo)
    assert project_id == "nuevo-id-marca-123"


def test_obtener_proyecto_marca_id_no_existe():
    """obtener_proyecto_marca_id devuelve None si no existe la clave."""
    import higgsfield_sync as mod

    mapeo = {"otro-proyecto": {"project_id": "otro-id"}}
    project_id = mod.obtener_proyecto_marca_id(mapeo)
    assert project_id is None


def test_crear_proyecto_higgsfield_cli_exitoso():
    """crear_proyecto_higgsfield_cli devuelve project_id cuando CLI funciona."""
    import higgsfield_sync as mod

    with patch("higgsfield_sync.subprocess.run") as mock_run:
        mock_result = Mock()
        mock_result.returncode = 0
        mock_result.stdout = json.dumps({"project_id": "cli-created-123"})
        mock_result.stderr = ""
        mock_run.return_value = mock_result

        project_id = mod.crear_proyecto_higgsfield_cli(
            nombre="Test Proyecto",
            descripcion="Descripción de prueba",
            color="cyan",
            emoji="🎨",
        )

        assert project_id == "cli-created-123"
        mock_run.assert_called_once()
        args = mock_run.call_args[0][0]
        assert args[0] == "higgsfield"
        assert args[1] == "project"
        assert args[2] == "create"
        assert "--name" in args
        assert "--json" in args


def test_crear_proyecto_higgsfield_cli_fallido():
    """crear_proyecto_higgsfield_cli devuelve None cuando CLI falla."""
    import higgsfield_sync as mod

    with patch("higgsfield_sync.subprocess.run") as mock_run:
        mock_result = Mock()
        mock_result.returncode = 1
        mock_result.stdout = ""
        mock_result.stderr = "Error: proyecto ya existe"
        mock_run.return_value = mock_result

        project_id = mod.crear_proyecto_higgsfield_cli(
            nombre="Test Proyecto",
            descripcion="Descripción de prueba",
            color="cyan",
            emoji="🎨",
        )

        assert project_id is None


def test_crear_proyecto_higgsfield_cli_timeout():
    """crear_proyecto_higgsfield_cli devuelve None cuando CLI hace timeout."""
    import higgsfield_sync as mod
    import subprocess

    with patch("higgsfield_sync.subprocess.run", side_effect=subprocess.TimeoutExpired("cmd", 30)):
        project_id = mod.crear_proyecto_higgsfield_cli(
            nombre="Test Proyecto",
            descripcion="Descripción de prueba",
            color="cyan",
            emoji="🎨",
        )

        assert project_id is None


def test_cargar_producciones_starseed_sin_red():
    """cargar_producciones_starseed simula todas las fuentes sin red.

    Se mockean:
    - leer_env → token de Drive
    - peticiones_telegram → encargos A1
    - mapeo temporal → propuestas Higgsfield
    """
    import higgsfield_sync as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        # Configurar entorno falso
        env_path = Path(tmpdir) / "env"
        env_path.write_text('DRIVE_TOKEN_ALEX_DOCS="fake-token-123"')
        HOME = Path.home()
        mod.HOME = HOME

        with patch.object(mod, "HOME", Path(tmpdir)):
            with patch("higgsfield_sync.Path.home", return_value=Path(tmpdir)):
                with patch.object(mod, "ENCARGOS_A1", Path(tmpdir) / "encargos.json"):
                    encargos_path = Path(tmpdir) / "encargos.json"
                    encargos_path.write_text(
                        json.dumps(
                            {
                                "prod1": {
                                    "estado": "producción oficial",
                                    "folder_name": "video_01",
                                    "color": "cyan",
                                    "emoji": "🎬",
                                    "carpeta_drive": "https://drive.google.com/file/d/xyz789/view",
                                    "fase_matriz": "Semilla",
                                    "reglas_marca": "Sí",
                                    "creado": "2026-11-13T00:00:00Z",
                                }
                            }
                        )
                    )

                    with patch("higgsfield_sync.leer_env", return_value={"DRIVE_TOKEN_ALEX_DOCS": "fake-token"}):
                        with patch("higgsfield_sync.Path", side_effect=lambda p: Path(tmpdir) / p if "/.starseed/" in str(p) else Path(p)):
                            # Mockear requests para evitar necesidad de instalación
                            import sys
                            from unittest.mock import MagicMock
                            mock_requests = MagicMock()
                            mock_response = MagicMock()
                            mock_response.status_code = 200
                            mock_response.json.return_value = {
                                "files": [{"name": "index.json", "id": "index123"}]
                            }
                            mock_requests.get.return_value = mock_response

                            with patch.dict(sys.modules, {"requests": mock_requests}):
                                with patch.object(mod, "PRODUCCIONES_HIGGSFIELD", Path(tmpdir) / "propuestas.json"):
                                    propuestas_path = Path(tmpdir) / "propuestas.json"
                                    propuestas_path.write_text(json.dumps({"propuestaA": {"aprobada": True}}))

                                    producciones = mod.cargar_producciones_starseed()

                                    assert "drive_videos" in producciones
                                    assert "encargos_a1" in producciones
                                    assert "propuestas_higgsfield" in producciones
                                    assert "prod1" in producciones["encargos_a1"]


def test_ejecutar_sincronizacion_crea_nuevo_proyecto_via_cli():
    """ejecutar_sincronizacion crea nuevo proyecto usando CLI (no uuid4)."""
    import higgsfield_sync as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        mod.HOME = Path(tmpdir)

        mapeo_path = Path(tmpdir) / "proyectos.json"
        mapeo_path.write_text("{}")

        cuenta_path = Path(tmpdir) / "cuenta.json"
        cuenta_path.write_text(json.dumps({"plan": "Plus", "creditos_mes": 1000}))

        with patch.object(mod, "HOME", Path(tmpdir)):
            with patch.object(mod, "MAPA_PROYECTOS", mapeo_path):
                with patch.object(mod, "CUENTA_HIGGSFIELD", cuenta_path):
                    with patch.object(mod, "ENCARGOS_A1", Path(tmpdir) / "encargos.json"):
                        encargos_path = Path(tmpdir) / "encargos.json"
                        encargos_path.write_text(
                            json.dumps(
                                {
                                    "nueva_prod": {
                                        "estado": "producción oficial",
                                        "folder_name": "video_nuevo",
                                        "color": "cyan",
                                        "emoji": "🎬",
                                        "carpeta_drive": "https://drive.google.com/file/d/new123/view",
                                        "fase_matriz": "Fruto",
                                        "reglas_marca": "Sí",
                                        "creado": "2026-11-13T00:00:00Z",
                                    }
                                }
                            )
                        )

                        with patch("higgsfield_sync.obtener_referencias_marca_aprobadas") as mock_ref:
                            mock_ref.return_value = []

                            with patch("higgsfield_sync.crear_proyecto_higgsfield_cli") as mock_crear:
                                mock_crear.return_value = "cli-created-abc123"

                                with patch.object(mod, "notificar_canal_mando") as mock_notificar:
                                    mod.ejecutar_sincronizacion()

                                    mapeo = mod.leer_json(str(mapeo_path), {})
                                    assert len(mapeo) == 1
                                    assert any("video_nuevo" in info.get("folder_name", "") for info in mapeo.values())
                                    # Verificar que se usó el project_id del CLI, no uuid4
                                    proyecto = list(mapeo.values())[0]
                                    assert proyecto["project_id"] == "cli-created-abc123"
                                    assert "uuid" not in proyecto["project_id"]

                                    mock_crear.assert_called_once()
                                    mock_notificar.assert_called_once()
                                    args = mock_notificar.call_args[0][0]
                                    assert "proyectos en mapa" in args


def test_ejecutar_sincronizacion_marca_por_crear_si_cli_falla():
    """ejecutar_sincronizacion marca proyecto como 'por crear' si CLI falla."""
    import higgsfield_sync as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        mod.HOME = Path(tmpdir)

        mapeo_path = Path(tmpdir) / "proyectos.json"
        mapeo_path.write_text("{}")

        cuenta_path = Path(tmpdir) / "cuenta.json"
        cuenta_path.write_text(json.dumps({"plan": "Plus", "creditos_mes": 1000}))

        with patch.object(mod, "HOME", Path(tmpdir)):
            with patch.object(mod, "MAPA_PROYECTOS", mapeo_path):
                with patch.object(mod, "CUENTA_HIGGSFIELD", cuenta_path):
                    with patch.object(mod, "ENCARGOS_A1", Path(tmpdir) / "encargos.json"):
                        encargos_path = Path(tmpdir) / "encargos.json"
                        encargos_path.write_text(
                            json.dumps(
                                {
                                    "prod_fallida": {
                                        "estado": "producción oficial",
                                        "folder_name": "video_fallido",
                                        "color": "cyan",
                                        "emoji": "🎬",
                                        "carpeta_drive": "https://drive.google.com/file/d/fail123/view",
                                        "fase_matriz": "Semilla",
                                        "reglas_marca": "Sí",
                                        "creado": "2026-11-13T00:00:00Z",
                                    }
                                }
                            )
                        )

                        with patch("higgsfield_sync.obtener_referencias_marca_aprobadas") as mock_ref:
                            mock_ref.return_value = []

                            with patch("higgsfield_sync.crear_proyecto_higgsfield_cli") as mock_crear:
                                mock_crear.return_value = None  # CLI falla

                                with patch.object(mod, "notificar_canal_mando") as mock_notificar:
                                    mod.ejecutar_sincronizacion()

                                    mapeo = mod.leer_json(str(mapeo_path), {})
                                    # Debe haber entrada en "por_crear"
                                    assert "por_crear" in mapeo
                                    assert len(mapeo["por_crear"]) == 1
                                    por_crear = list(mapeo["por_crear"].values())[0]
                                    assert por_crear["nombre"] == "video_fallido"
                                    assert "motivo" in por_crear
                                    assert "CLI" in por_crear["motivo"]

                                    mock_notificar.assert_called_once()
                                    args = mock_notificar.call_args[0][0]
                                    assert "por crear" in args.lower()


def test_ejecutar_sincronizacion_actualiza_existente():
    """ejecutar_sincronizacion actualiza descripción de proyecto existente."""
    import higgsfield_sync as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        mod.HOME = Path(tmpdir)

        proyecto_id = "cli-fake-12345678"
        mapeo = {
            "proyecto_existente": {
                "project_id": proyecto_id,
                "folder_name": "video_existente",
                "color": "slate",
                "emoji": "📁",
                "descripcion": "original",
                "carpetas": ["01 Referencias"],
                "creado": "2026-11-13T00:00:00Z",
                "estado": "activo",
            }
        }
        mapeo_path = Path(tmpdir) / "proyectos.json"
        mapeo_path.write_text(json.dumps(mapeo))

        cuenta_path = Path(tmpdir) / "cuenta.json"
        cuenta_path.write_text(json.dumps({"plan": "Plus", "creditos_mes": 1000}))

        with patch.object(mod, "HOME", Path(tmpdir)):
            with patch.object(mod, "MAPA_PROYECTOS", mapeo_path):
                with patch.object(mod, "CUENTA_HIGGSFIELD", cuenta_path):
                    with patch.object(mod, "ENCARGOS_A1", Path(tmpdir) / "encargos.json"):
                        encargos_path = Path(tmpdir) / "encargos.json"
                        encargos_path.write_text(
                            json.dumps(
                                {
                                    "video_existente": {
                                        "estado": "producción oficial",
                                        "folder_name": "video_existente",
                                        "color": "cyan",
                                        "emoji": "🎬",
                                        "carpeta_drive": "https://drive.google.com/file/d/existing456/view",
                                        "fase_matriz": "Cosecha",
                                        "reglas_marca": "Sí",
                                        "creado": "2026-11-13T00:00:00Z",
                                    }
                                }
                            )
                        )

                        with patch("higgsfield_sync.obtener_referencias_marca_aprobadas") as mock_ref:
                            mock_ref.return_value = []

                            with patch.object(mod, "notificar_canal_mando") as mock_notificar:
                                mod.ejecutar_sincronizacion()

                                mapeo = mod.leer_json(str(mapeo_path), {})
                                info = mapeo["proyecto_existente"]
                                assert "Fase Cosecha" in info["descripcion"]
                                assert "Estado actual: producción oficial" in info["descripcion"]
                                assert info["estado"] == "activo"

                                mock_notificar.assert_called_once()


def test_referencias_marca_subidas_a_proyecto_correcto():
    """referencias de marca se suben al proyecto 'sistema-diseno' (clave del mapa)."""
    import higgsfield_sync as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        mod.HOME = Path(tmpdir)

        mapeo = {
            "sistema-diseno": {
                "project_id": "nuevo-id-marca-456",
                "folder_name": "sistema-diseno",
                "color": "slate",
                "emoji": "📁",
                "descripcion": "original",
                "carpetas": ["01 Referencias", "02 Pruebas", "03 Aprobados", "04 Finales"],
                "creado": "2026-11-13T00:00:00Z",
                "estado": "activo",
            }
        }
        mapeo_path = Path(tmpdir) / "proyectos.json"
        mapeo_path.write_text(json.dumps(mapeo))

        cuenta_path = Path(tmpdir) / "cuenta.json"
        cuenta_path.write_text(json.dumps({"plan": "Plus", "creditos_mes": 1000}))

        with patch.object(mod, "HOME", Path(tmpdir)):
            with patch.object(mod, "MAPA_PROYECTOS", mapeo_path):
                with patch.object(mod, "CUENTA_HIGGSFIELD", cuenta_path):
                    with patch.object(mod, "ENCARGOS_A1", Path(tmpdir) / "encargos.json"):
                        encargos_path = Path(tmpdir) / "encargos.json"
                        encargos_path.write_text("{}")

                        with patch.object(mod, "notificar_canal_mando") as mock_notificar:
                            with patch("higgsfield_sync.obtener_referencias_marca_aprobadas") as mock_ref:
                                mock_ref.return_value = [{"nombre": "test.png", "tipo": "poster"}]
                                mod.ejecutar_sincronizacion()

                                # Verificar que mock_ref fue llamado
                                mock_ref.assert_called_once()

                                # Verificar notificación contiene referencia subida
                                args = mock_notificar.call_args[0][0]
                                assert "referencias de marca" in args
                                assert "subidas 1 referencias" in args


def test_ejecutar_sincronizacion_sin_cambios():
    """ejecutar_sincronizacion notifica cuando no hay nada que sincronizar."""
    import higgsfield_sync as mod

    with tempfile.TemporaryDirectory() as tmpdir:
        mod.HOME = Path(tmpdir)

        mapeo_path = Path(tmpdir) / "proyectos.json"
        mapeo_path.write_text("{}")

        cuenta_path = Path(tmpdir) / "cuenta.json"
        cuenta_path.write_text(json.dumps({"plan": "Plus", "creditos_mes": 1000}))

        with patch.object(mod, "HOME", Path(tmpdir)):
            with patch.object(mod, "MAPA_PROYECTOS", mapeo_path):
                with patch.object(mod, "CUENTA_HIGGSFIELD", cuenta_path):
                    with patch.object(mod, "ENCARGOS_A1", Path(tmpdir) / "encargos.json"):
                        encargos_path = Path(tmpdir) / "encargos.json"
                        encargos_path.write_text("{}")

                        with patch("higgsfield_sync.obtener_referencias_marca_aprobadas") as mock_ref:
                            mock_ref.return_value = []

                            with patch.object(mod, "notificar_canal_mando") as mock_notificar:
                                mod.ejecutar_sincronizacion()

                                # Debe notificar que no hay nada que sincronizar
                                args = mock_notificar.call_args[0][0]
                                assert "Nada que sincronizar" in args or "completada" in args


# ---------------------------------------------------------------------------
# Ejecutar tests si se corre directamente
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])