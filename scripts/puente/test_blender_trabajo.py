# -*- coding: utf-8 -*-
"""Pruebas para blender_trabajo.py"""
import json
import os
import platform
import shutil
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import MagicMock, patch, call, mock_open

import pytest

# Importar el módulo a testear
sys.path.insert(0, os.path.dirname(__file__))
import blender_trabajo as bt


class TestCargarCapacidadesNodos:
    """Pruebas para carga de registro de capacidades."""

    def test_cargar_capacidades_existente(self):
        """Carga JSON válido desde archivo."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registro_path = os.path.join(tmpdir, "capacidades-nodos.json")
            data = {"nodo1": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 16}}
            with open(registro_path, "w") as f:
                json.dump(data, f)

            resultado = bt.cargar_capacidades_nodos(registro_path)

            assert resultado == data

    def test_cargar_capacidades_no_existe(self):
        """Devuelve dict vacío si archivo no existe."""
        resultado = bt.cargar_capacidades_nodos("/no/existe.json")
        assert resultado == {}

    def test_cargar_capacidades_json_invalido(self):
        """Devuelve dict vacío si JSON corrupto."""
        with tempfile.TemporaryDirectory() as tmpdir:
            registro_path = os.path.join(tmpdir, "capacidades-nodos.json")
            with open(registro_path, "w") as f:
                f.write("{ invalid }")

            resultado = bt.cargar_capacidades_nodos(registro_path)
            assert resultado == {}


class TestSeleccionarNodo:
    """Pruebas para selección de nodo por capacidad y carga."""

    def test_seleccionar_nodo_con_blender_y_ram(self):
        """Elige nodo con Blender y RAM suficiente."""
        nodos = {
            "nodo1": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 16, "gpu": "NVIDIA RTX 3080", "so": "linux"},
            "nodo2": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 8, "gpu": "Metal", "so": "darwin"},
            "nodo3": {"ram_libre_gb": 32},  # Sin Blender
        }

        elegido = bt.seleccionar_nodo(nodos, ram_minima_gb=4.0, preferir_gpu=True)

        # nodo1 tiene más RAM y GPU CUDA -> mayor puntuación
        assert elegido == "nodo1"

    def test_seleccionar_nodo_filtra_ram_insuficiente(self):
        """Descarta nodos con RAM por debajo del mínimo."""
        nodos = {
            "nodo1": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 2.0},
            "nodo2": {"blender": {"version": "5.2.3"}, "ram_libre_gb": 8.0},
        }

        elegido = bt.seleccionar_nodo(nodos, ram_minima_gb=4.0)

        assert elegido == "nodo2"

    def test_seleccionar_nodo_sin_blender(self):
        """Descarta nodos sin Blender instalado."""
        nodos = {
            "nodo1": {"ram_libre_gb": 16.0},
            "nodo2": {"ram_libre_gb": 8.0},
        }

        elegido = bt.seleccionar_nodo(nodos, ram_minima_gb=4.0)

        assert elegido is None

    def test_seleccionar_nodo_prefiere_gpu_mac(self):
        """En macOS prefiere nodo con Metal."""
        nodos = {
            "nodo1": {"blender": {}, "ram_libre_gb": 8, "gpu": "Intel", "so": "darwin"},
            "nodo2": {"blender": {}, "ram_libre_gb": 8, "gpu": "Metal", "so": "darwin"},
        }

        elegido = bt.seleccionar_nodo(nodos, ram_minima_gb=4.0, preferir_gpu=True)

        assert elegido == "nodo2"

    def test_seleccionar_nodo_vacio(self):
        """Devuelve None si no hay candidatos."""
        assert bt.seleccionar_nodo({}, ram_minima_gb=4.0) is None


class TestSanitizarRuta:
    """Pruebas para sanitización de rutas - REGRESIÓN: inyección de código."""

    def test_sanitizar_ruta_valida(self):
        """Rutas normales pasan sin cambios."""
        rutas_validas = [
            "/home/user/proyecto/escena.blend",
            "/tmp/render/frame_####.png",
            "~/proyecto/archivo.blend",
            "ruta/relativa/archivo.blend",
            "/path/with spaces/file.blend",
        ]
        for ruta in rutas_validas:
            assert bt._sanitizar_ruta(ruta) == ruta

    def test_sanitizar_ruta_rechaza_comillas(self):
        """Rechaza comillas dobles, simples y backticks."""
        for ruta in ['/path/"injection"', "/path/'injection'", "/path/`injection`"]:
            with pytest.raises(ValueError, match="patrones prohibidos"):
                bt._sanitizar_ruta(ruta)

    def test_sanitizar_ruta_rechaza_punto_y_coma(self):
        """Rechaza punto y coma (separador de comandos)."""
        with pytest.raises(ValueError, match="patrones prohibidos"):
            bt._sanitizar_ruta("/path; rm -rf /")

    def test_sanitizar_ruta_rechaza_saltos_linea(self):
        """Rechaza saltos de línea."""
        with pytest.raises(ValueError, match="patrones prohibidos"):
            bt._sanitizar_ruta("/path\ninjection")

    def test_sanitizar_ruta_rechaza_subshell(self):
        """Rechaza $(), ``, ${}."""
        for ruta in ["/path$(cmd)", "/path`cmd`", "/path${var}"]:
            with pytest.raises(ValueError, match="patrones prohibidos"):
                bt._sanitizar_ruta(ruta)

    def test_sanitizar_ruta_rechaza_palabras_peligrosas(self):
        """Rechaza import, exec, eval, __import__, subprocess, os.system."""
        for ruta in [
            "/path/import os",
            "/path/exec(cmd)",
            "/path/eval(cmd)",
            "/path/__import__",
            "/path/subprocess",
            "/path/os.system",
        ]:
            with pytest.raises(ValueError, match="patrones prohibidos"):
                bt._sanitizar_ruta(ruta)

    def test_sanitizar_ruta_rechaza_caracteres_invalidos(self):
        """Rechaza caracteres fuera del conjunto seguro."""
        with pytest.raises(ValueError, match="caracteres no permitidos"):
            bt._sanitizar_ruta("/path|injection")


class TestGenerarScriptBlender:
    """Pruebas para generación de script Blender seguro."""

    def test_generar_script_usa_repr_para_escapar(self):
        """Usa repr() para escapar rutas en el script generado."""
        script = bt.generar_script_blender(
            escena_blend="/proyecto/escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="/output/frame_####.png",
            motor="CYCLES"
        )

        # Verificar que las rutas aparecen escapadas con repr (comillas y escapes)
        assert '"/proyecto/escena.blend"' in script or "'/proyecto/escena.blend'" in script
        assert '"/output/frame_####.png"' in script or "'/output/frame_####.png'" in script

    def test_generar_script_valida_motor(self):
        """Rechaza motores no válidos."""
        with pytest.raises(ValueError, match="Motor no válido"):
            bt.generar_script_blender("a.blend", 1, 1, "out.png", "INVALIDO")

    def test_generar_script_valida_resolucion(self):
        """Rechaza resoluciones fuera de rango."""
        with pytest.raises(ValueError, match="Resolución fuera de rango"):
            bt.generar_script_blender("a.blend", 1, 1, "out.png", "CYCLES", (32, 32))
        with pytest.raises(ValueError, match="Resolución fuera de rango"):
            bt.generar_script_blender("a.blend", 1, 1, "out.png", "CYCLES", (8000, 1080))

    def test_generar_script_valida_frames(self):
        """Rechaza frames inválidos."""
        with pytest.raises(ValueError, match="Frames inválidos"):
            bt.generar_script_blender("a.blend", 0, 10, "out.png", "CYCLES")
        with pytest.raises(ValueError, match="Frames inválidos"):
            bt.generar_script_blender("a.blend", 10, 5, "out.png", "CYCLES")

    def test_generar_script_incluye_config_cycles(self):
        """Incluye configuración específica de Cycles."""
        script = bt.generar_script_blender(
            "a.blend", 1, 10, "out.png", "CYCLES", samples=128, usar_gpu=True
        )
        assert "cycles.samples = 128" in script
        assert "cycles.use_denoising = True" in script
        assert "compute_device_type = 'CUDA'" in script

    def test_generar_script_incluye_config_eevee(self):
        """Incluye configuración específica de EEVEE."""
        script = bt.generar_script_blender(
            "a.blend", 1, 10, "out.png", "EEVEE", samples=64
        )
        assert "eevee.taa_render_samples = 64" in script
        assert "eevee.use_ssr = True" in script


class TestEjecutarRender:
    """Pruebas para ejecución de render - REGRESIÓN: distribución en malla."""

    @patch("blender_trabajo._ejecutar_render_local")
    def test_ejecutar_render_local_llama_funcion_local(self, mock_local):
        """Si nodo_id == 'local', ejecuta en local."""
        mock_local.return_value = {"estado": "completado", "nodo": "local", "archivos": []}

        resultado = bt.ejecutar_render(
            nodo_id="local",
            escena_blend="escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="out.png"
        )

        mock_local.assert_called_once()
        assert resultado["nodo"] == "local"

    @patch("blender_trabajo._ejecutar_render_ssh")
    def test_ejecutar_render_remoto_ssh(self, mock_ssh):
        """Si nodo_id != 'local' y metodo_remoto='ssh', usa SSH."""
        mock_ssh.return_value = {"estado": "completado", "nodo": "nodo-remoto", "archivos": []}

        resultado = bt.ejecutar_render(
            nodo_id="nodo-remoto",
            escena_blend="escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="out.png",
            metodo_remoto="ssh"
        )

        mock_ssh.assert_called_once()
        assert resultado["nodo"] == "nodo-remoto"

    @patch("blender_trabajo._ejecutar_render_rsync_ssh")
    def test_ejecutar_render_remoto_rsync_ssh(self, mock_rsync):
        """Si metodo_remoto='rsync+ssh', usa rsync+SSH."""
        mock_rsync.return_value = {"estado": "completado", "nodo": "nodo-remoto", "archivos": []}

        resultado = bt.ejecutar_render(
            nodo_id="nodo-remoto",
            escena_blend="escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="out.png",
            metodo_remoto="rsync+ssh"
        )

        mock_rsync.assert_called_once()
        assert resultado["nodo"] == "nodo-remoto"

    def test_ejecutar_render_metodo_no_soportado(self):
        """Devuelve error si método remoto no soportado."""
        resultado = bt.ejecutar_render(
            nodo_id="nodo-remoto",
            escena_blend="escena.blend",
            frame_inicio=1,
            frame_fin=10,
            salida="out.png",
            metodo_remoto="ftp"
        )

        assert resultado["estado"] == "error"
        assert "no soportado" in resultado["error"]


class TestProcesarPaqueteEscenas:
    """Pruebas para procesamiento de paquete de escenas."""

    def test_procesar_paquete_escena_no_encontrada(self):
        """Devuelve error si archivo .blend no existe."""
        with tempfile.TemporaryDirectory() as tmpdir:
            paquete_path = os.path.join(tmpdir, "paquete.json")
            paquete = {
                "proyecto": "test",
                "escenas": [{"id": "escena1", "archivo": "no_existe.blend", "frame_inicio": 1, "frame_fin": 10}]
            }
            with open(paquete_path, "w") as f:
                json.dump(paquete, f)

            resultados = bt.procesar_paquete_escenas(paquete_path, tmpdir)

            assert len(resultados) == 1
            assert resultados[0]["estado"] == "error"
            assert "no encontrado" in resultados[0]["error"]

    @patch("blender_trabajo.seleccionar_nodo", return_value=None)
    @patch("blender_trabajo.ejecutar_render")
    def test_procesar_paquete_sin_nodos_usar_local(self, mock_render, mock_seleccionar):
        """Si no hay nodos, usa local."""
        mock_render.return_value = {"estado": "completado", "nodo": "local", "archivos": []}

        with tempfile.TemporaryDirectory() as tmpdir:
            # Crear archivo .blend dummy
            blend_path = os.path.join(tmpdir, "escena.blend")
            with open(blend_path, "w") as f:
                f.write("dummy")

            paquete_path = os.path.join(tmpdir, "paquete.json")
            paquete = {
                "proyecto": "test",
                "escenas": [{"id": "escena1", "archivo": "escena.blend", "frame_inicio": 1, "frame_fin": 1}]
            }
            with open(paquete_path, "w") as f:
                json.dump(paquete, f)

            resultados = bt.procesar_paquete_escenas(paquete_path, tmpdir)

            assert resultados[0]["estado"] == "completado"
            # Verificar que se llamó con nodo_id="local"
            args, kwargs = mock_render.call_args
            assert kwargs.get("nodo_id") == "local" or args[0] == "local"

    @patch("blender_trabajo.seleccionar_nodo", return_value="nodo-gpu")
    @patch("blender_trabajo.ejecutar_render")
    def test_procesar_paquete_con_nodo_seleccionado(self, mock_render, mock_seleccionar):
        """Usa nodo seleccionado para render remoto."""
        mock_render.return_value = {"estado": "completado", "nodo": "nodo-gpu", "archivos": []}

        with tempfile.TemporaryDirectory() as tmpdir:
            blend_path = os.path.join(tmpdir, "escena.blend")
            with open(blend_path, "w") as f:
                f.write("dummy")

            paquete_path = os.path.join(tmpdir, "paquete.json")
            paquete = {
                "proyecto": "test",
                "escenas": [{"id": "escena1", "archivo": "escena.blend", "frame_inicio": 1, "frame_fin": 1}]
            }
            with open(paquete_path, "w") as f:
                json.dump(paquete, f)

            # Mock capacidades con nodo-gpu
            with patch("blender_trabajo.cargar_capacidades_nodos", return_value={
                "nodo-gpu": {"blender": {}, "ram_libre_gb": 16, "gpu": "NVIDIA", "so": "linux"}
            }):
                resultados = bt.procesar_paquete_escenas(paquete_path, tmpdir)

            assert resultados[0]["nodo"] == "nodo-gpu"
            # Verificar que ejecutar_render recibió el nodo remoto
            args, kwargs = mock_render.call_args
            assert kwargs.get("nodo_id") == "nodo-gpu" or args[0] == "nodo-gpu"


class TestGuardarResultadosBocetos:
    """Pruebas para guardado en 03 Bocetos Blender."""

    def test_guardar_resultados_crea_directorio_y_copia(self):
        """Crea directorio 03 Bocetos Blender y copia archivos."""
        with tempfile.TemporaryDirectory() as tmpdir:
            proyecto_dir = os.path.join(tmpdir, "proyecto")
            os.makedirs(proyecto_dir)

            # Crear archivo de salida dummy
            output_file = os.path.join(tmpdir, "render", "frame_0001.png")
            os.makedirs(os.path.dirname(output_file))
            with open(output_file, "w") as f:
                f.write("fake png")

            resultados = [{
                "escena_id": "escena1",
                "estado": "completado",
                "archivos": [output_file]
            }]

            bt.guardar_resultados_bocetos(resultados, proyecto_dir)

            bocetos_dir = os.path.join(proyecto_dir, "03 Bocetos Blender")
            assert os.path.exists(bocetos_dir)

            # Verificar archivo copiado
            copied = os.path.join(bocetos_dir, "escena1_frame_0001.png")
            assert os.path.exists(copied)

            # Verificar manifiesto
            manifiesto_path = os.path.join(bocetos_dir, "manifiesto.json")
            assert os.path.exists(manifiesto_path)
            with open(manifiesto_path) as f:
                manifiesto = json.load(f)
            assert "resultados" in manifiesto

    def test_guardar_resultados_solo_completados(self):
        """Solo copia resultados con estado 'completado'."""
        with tempfile.TemporaryDirectory() as tmpdir:
            proyecto_dir = os.path.join(tmpdir, "proyecto")
            os.makedirs(proyecto_dir)

            output_file = os.path.join(tmpdir, "frame.png")
            with open(output_file, "w") as f:
                f.write("x")

            resultados = [
                {"escena_id": "ok", "estado": "completado", "archivos": [output_file]},
                {"escena_id": "fail", "estado": "error", "archivos": [output_file], "error": "falló"},
            ]

            bt.guardar_resultados_bocetos(resultados, proyecto_dir)

            bocetos_dir = os.path.join(proyecto_dir, "03 Bocetos Blender")
            # Solo el completado se copió
            assert os.path.exists(os.path.join(bocetos_dir, "ok_frame_0001.png"))
            assert not os.path.exists(os.path.join(bocetos_dir, "fail_frame_0001.png"))


class TestBuscarArchivosSalida:
    """Pruebas para búsqueda de archivos generados."""

    def test_buscar_archivos_patron_frames(self):
        """Encuentra archivos con patrón ####."""
        with tempfile.TemporaryDirectory() as tmpdir:
            # Crear archivos de prueba
            for i in range(1, 4):
                with open(os.path.join(tmpdir, f"frame_{i:04d}.png"), "w") as f:
                    f.write("x")
            # Archivo que no coincide
            with open(os.path.join(tmpdir, "otro.txt"), "w") as f:
                f.write("x")

            patron = os.path.join(tmpdir, "frame_####.png")
            archivos = bt._buscar_archivos_salida(patron)

            assert len(archivos) == 3
            assert all("frame_" in a for a in archivos)

    def test_buscar_archivos_directorio_no_existe(self):
        """Devuelve lista vacía si directorio no existe."""
        archivos = bt._buscar_archivos_salida("/no/existe/frame_####.png")
        assert archivos == []


if __name__ == "__main__":
    pytest.main([__file__, "-v"])