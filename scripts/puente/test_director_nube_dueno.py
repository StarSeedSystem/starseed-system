#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de integración director-nube + dueno_servicio + servicio_usuario_maggabox.

- Simula decidir: corre / no corre / escribe latido
- Verifica que la unidad generada contiene ExecStart, Restart=always y STARSEED_NODO
Sin red, sin SSH, sin credenciales ni carpetas personales reales (HOME temporal, E/S simulada).
"""
import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from io import StringIO
from pathlib import Path

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, DIRECTORIO)
sys.path.insert(0, os.path.dirname(DIRECTORIO))  # para importar dueno_servicio

import dueno_servicio as DS  # noqa: E402
import servicio_usuario_maggabox as SUM  # noqa: E402
import importlib.util

# Importar director-nube.py (tiene guión en el nombre)
_spec_dn = importlib.util.spec_from_file_location("director_nube", os.path.join(DIRECTORIO, "director-nube.py"))
DN = importlib.util.module_from_spec(_spec_dn)
_spec_dn.loader.exec_module(DN)  # noqa: E402


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="test_director_nube_dueno-")
        self.viejos = {}
        self.viejo_home = os.environ.get("HOME")
        self.viejo_starseed_root = os.environ.get("STARSEED_ROOT")
        self.viejo_starseed_nodo = os.environ.get("STARSEED_NODO")
        os.environ["HOME"] = self.dir
        os.environ["STARSEED_ROOT"] = self.dir
        os.environ["STARSEED_NODO"] = "maggabox"

        # Estructura mínima del repo
        self.raiz_repo = Path(self.dir) / "repo"
        self.raiz_repo.mkdir()
        (self.raiz_repo / "scripts" / "puente").mkdir(parents=True)
        (self.raiz_repo / "config").mkdir(parents=True)
        (self.raiz_repo / "starseed_memory_root" / "latidos").mkdir(parents=True)

        # Copiar archivos necesarios al repo temporal
        for nombre in ["director-nube.py", "dueno_servicio.py", "servicio_usuario_maggabox.py"]:
            origen = Path(DIRECTORIO) / nombre
            if origen.exists():
                shutil.copy2(origen, self.raiz_repo / "scripts" / "puente" / nombre)

        # Config de servicios-duenos
        self.config_path = self.raiz_repo / "config" / "servicios-duenos.json"
        self.latidos_dir = self.raiz_repo / "starseed_memory_root" / "latidos"

    def tearDown(self):
        for (obj, attr), valor in self.viejos.items():
            setattr(obj, attr, valor)
        if self.viejo_home is not None:
            os.environ["HOME"] = self.viejo_home
        else:
            os.environ.pop("HOME", None)
        if self.viejo_starseed_root is not None:
            os.environ["STARSEED_ROOT"] = self.viejo_starseed_root
        else:
            os.environ.pop("STARSEED_ROOT", None)
        if self.viejo_starseed_nodo is not None:
            os.environ["STARSEED_NODO"] = self.viejo_starseed_nodo
        else:
            os.environ.pop("STARSEED_NODO", None)
        shutil.rmtree(self.dir, ignore_errors=True)

    def parchear(self, obj, attr, valor):
        self.viejos.setdefault((obj, attr), getattr(obj, attr))
        setattr(obj, attr, valor)

    def _escribir_config(self, contenido):
        with open(self.config_path, "w", encoding="utf-8") as f:
            json.dump(contenido, f, ensure_ascii=False, indent=1)

    def _escribir_latido(self, servicio, nodo, timestamp=None):
        archivo = self.latidos_dir / f"{servicio}__{nodo}.json"
        ts = timestamp or time.time()
        with open(archivo, "w", encoding="utf-8") as f:
            json.dump({"servicio": servicio, "nodo": nodo, "ts": ts}, f)


class TestDecidirSimulado(Base):
    """Pruebas de dueno_servicio.decidir simulado: corre / no corre / escribe latido."""

    def test_dueno_vivo_corre_y_escribe_latido(self):
        """Dueño vivo (maggabox) → corre=True y debe escribir latido."""
        cfg = {
            "director-nube": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True,
            }
        }
        self._escribir_config(cfg)
        ahora = time.time()
        # Latido del dueño hace 2 minutos (vivo)
        self._escribir_latido("director-nube", "maggabox", ahora - 120)

        cfg_leida = DS.leer_config(self.config_path)
        res = DS.decidir("director-nube", "maggabox", ahora, cfg_leida, latidos_dir=self.latidos_dir)

        self.assertTrue(res["corro"])
        self.assertIn("vivo", res["motivo"].lower())

        # Verificar que se puede escribir latido (simula lo que haría director-nube)
        DS.latido("director-nube", "maggabox", self.latidos_dir)
        latido_archivo = self.latidos_dir / "director-nube__maggabox.json"
        self.assertTrue(latido_archivo.exists())
        with open(latido_archivo, encoding="utf-8") as f:
            data = json.load(f)
        self.assertEqual(data["servicio"], "director-nube")
        self.assertEqual(data["nodo"], "maggabox")
        self.assertAlmostEqual(data["ts"], time.time(), delta=5)

    def test_dueno_callado_no_corre(self):
        """Dueño callado (> silencio_min) → corre=False, motivo indica que calló."""
        cfg = {
            "director-nube": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True,
            }
        }
        self._escribir_config(cfg)
        ahora = time.time()
        # Latido del dueño hace 20 minutos (callado)
        self._escribir_latido("director-nube", "maggabox", ahora - 1200)
        # Mac viva
        self._escribir_latido("director-nube", "mac", ahora - 120)

        cfg_leida = DS.leer_config(self.config_path)
        res = DS.decidir("director-nube", "maggabox", ahora, cfg_leida, latidos_dir=self.latidos_dir)

        self.assertFalse(res["corro"])
        self.assertIn("callé", res["motivo"].lower())

    def test_respaldo_vivo_corre_cuando_dueno_callado(self):
        """Respaldo (mac) corre cuando dueño callado y respaldo vivo."""
        cfg = {
            "director-nube": {
                "dueno": "maggabox",
                "respaldo": ["mac"],
                "silencio_min": 10,
                "activo": True,
            }
        }
        self._escribir_config(cfg)
        ahora = time.time()
        # Dueño callado
        self._escribir_latido("director-nube", "maggabox", ahora - 1200)
        # Respaldo vivo
        self._escribir_latido("director-nube", "mac", ahora - 120)

        cfg_leida = DS.leer_config(self.config_path)
        res = DS.decidir("director-nube", "mac", ahora, cfg_leida, latidos_dir=self.latidos_dir)

        self.assertTrue(res["corro"])
        self.assertIn("respaldo", res["motivo"].lower())


class TestUnidadSystemdGenerada(Base):
    """Pruebas de servicio_usuario_maggabox: unidad generada contiene ExecStart, Restart=always, STARSEED_NODO."""

    def test_unidad_contiene_execstart_restart_always_starseed_nodo(self):
        """La unidad generada debe tener ExecStart, Restart=always y Environment=STARSEED_NODO=maggabox."""
        script_path = self.raiz_repo / "scripts" / "puente" / "director-nube.py"
        # Asegurar que existe
        script_path.write_text("#!/usr/bin/env python3\nprint('hola')\n", encoding="utf-8")

        contenido = SUM.generar_unidad(
            servicio="director-nube",
            script=script_path,
            descripcion="Director de la nube",
        )

        # Verificaciones clave
        self.assertIn("ExecStart=", contenido)
        self.assertIn("Restart=always", contenido)
        self.assertIn("Environment=STARSEED_NODO=maggabox", contenido)
        self.assertIn("RestartSec=10", contenido)
        self.assertIn("Type=simple", contenido)
        self.assertIn("WantedBy=default.target", contenido)
        self.assertIn("STARSEED_ROOT", contenido)
        self.assertIn("PYTHONPATH", contenido)

    def test_unidad_con_entorno_adicional(self):
        """La unidad incluye variables de entorno adicionales pasadas por --env."""
        script_path = self.raiz_repo / "scripts" / "puente" / "director-nube.py"
        script_path.write_text("#!/usr/bin/env python3\nprint('hola')\n", encoding="utf-8")

        contenido = SUM.generar_unidad(
            servicio="director-nube",
            script=script_path,
            entorno={"MI_VAR": "mi_valor", "OTRA": "valor"},
        )

        self.assertIn("Environment=MI_VAR=mi_valor", contenido)
        self.assertIn("Environment=OTRA=valor", contenido)

    def test_unidad_con_after_requires(self):
        """La unidad incluye After= y Requires= cuando se pasan."""
        script_path = self.raiz_repo / "scripts" / "puente" / "director-nube.py"
        script_path.write_text("#!/usr/bin/env python3\nprint('hola')\n", encoding="utf-8")

        contenido = SUM.generar_unidad(
            servicio="director-nube",
            script=script_path,
            despues=["network.target"],
            requiere=["otro-servicio.service"],
        )

        self.assertIn("After=network.target", contenido)
        self.assertIn("Requires=otro-servicio.service", contenido)

    def test_sanitizacion_nombre_servicio(self):
        """Nombres de servicio con caracteres inválidos lanzan ValueError."""
        script_path = self.raiz_repo / "scripts" / "puente" / "director-nube.py"
        script_path.write_text("#!/usr/bin/env python3\nprint('hola')\n", encoding="utf-8")

        with self.assertRaises(ValueError):
            SUM.generar_unidad(servicio="servicio/invalido", script=script_path)

        with self.assertRaises(ValueError):
            SUM.generar_unidad(servicio="servicio invalido", script=script_path)

    def test_script_no_existente_lanza_error(self):
        """Script que no existe lanza FileNotFoundError."""
        with self.assertRaises(FileNotFoundError):
            SUM.generar_unidad(
                servicio="director-nube",
                script=self.raiz_repo / "no" / "existe.py",
            )


class TestCLISecoPorDefecto(Base):
    """Pruebas del CLI de servicio_usuario_maggabox: por defecto seco (solo imprime)."""

    def test_cli_seco_imprime_unidad(self):
        """CLI con --seco (por defecto) imprime la unidad a stdout."""
        script_path = self.raiz_repo / "scripts" / "puente" / "director-nube.py"
        script_path.write_text("#!/usr/bin/env python3\nprint('hola')\n", encoding="utf-8")

        salida = StringIO()
        codigo = SUM.main([
            "director-nube",
            "scripts/puente/director-nube.py",
            "--descripcion", "Test",
        ], salida=salida)

        self.assertEqual(codigo, 0)
        valor = salida.getvalue()
        self.assertIn("ExecStart=", valor)
        self.assertIn("Restart=always", valor)
        self.assertIn("STARSEED_NODO=maggabox", valor)

    def test_cli_no_seco_escribe_archivo(self):
        """CLI con --no-seco escribe la unidad en ~/.config/systemd/user/."""
        script_path = self.raiz_repo / "scripts" / "puente" / "director-nube.py"
        script_path.write_text("#!/usr/bin/env python3\nprint('hola')\n", encoding="utf-8")

        # Mock SYSTEMD_USER_DIR in the module
        import servicio_usuario_maggabox as SUM_mod
        original_sysdir = SUM_mod.SYSTEMD_USER_DIR
        try:
            SUM_mod.SYSTEMD_USER_DIR = Path(self.dir) / ".config" / "systemd" / "user"

            salida = StringIO()
            codigo = SUM.main([
                "director-nube",
                "scripts/puente/director-nube.py",
                "--no-seco",
            ], salida=salida)

            self.assertEqual(codigo, 0)
            # Verificar que se escribió en el HOME temporal
            unidad_path = Path(self.dir) / ".config" / "systemd" / "user" / "starseed-director-nube.service"
            self.assertTrue(unidad_path.exists())
            contenido = unidad_path.read_text(encoding="utf-8")
            self.assertIn("ExecStart=", contenido)
            self.assertIn("Restart=always", contenido)
        finally:
            SUM_mod.SYSTEMD_USER_DIR = original_sysdir


class TestIntegracionDirectorNube(Base):
    """Prueba de integración: director-nube al inicio de cada ciclo llama a decidir."""

    def test_main_llama_decidir_al_inicio_del_ciclo(self):
        """Verifica que el bucle principal de director-nube invoca decidir y respeta la decisión."""
        # Reimportar DN con STARSEED_NODO=maggabox ya seteado en setUp
        import importlib
        import importlib.util
        spec = importlib.util.spec_from_file_location("director_nube", os.path.join(DIRECTORIO, "director-nube.py"))
        DN_reloaded = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(DN_reloaded)
        # (SUP1215D) Con corro=True el bucle escribe su latido: en el temporal, no en el starseed_memory_root/latidos
        # del árbol donde corre la prueba (el 15-12 dejó un «maggabox vivo» falso en el main vivo de la Mac).
        self.parchear(DN_reloaded, "LATIDOS_DIR", str(self.latidos_dir))

        # Parchear decidir para capturar llamada y devolver corro=True
        llamadas = []

        def decidir_espia(servicio, nodo_actual, ahora, cfg, latidos_dir=None):
            llamadas.append({
                "servicio": servicio,
                "nodo": nodo_actual,
                "ahora": ahora,
            })
            return {"corro": True, "motivo": "soy el dueño (maggabox) y estoy vivo"}

        self.parchear(DS, "decidir", decidir_espia)

        # Parchear otras funciones para que no fallen ni hagan E/S real
        self.parchear(DN_reloaded, "medir_nube", lambda: (0, 0))
        self.parchear(DN_reloaded, "vigilar_runs", lambda: [])
        self.parchear(DN_reloaded, "reclamar_varadas_de_la_nube", lambda r: ([], {}))
        self.parchear(DN_reloaded, "inventario_de_contenedores", lambda: {"contenedores": [], "resumen": {}})
        self.parchear(DN_reloaded, "elegir_contenedor", lambda c: None)
        self.parchear(DN_reloaded, "atraso", lambda: 0)
        self.parchear(DN_reloaded, "hay_claves", lambda: True)
        self.parchear(DN_reloaded, "_cuenta_hoy", lambda: ("2026-12-14", 0, {}))
        self.parchear(DN_reloaded, "decidir_lanzamiento", lambda *a, **k: (False, "test"))

        # Ejecutar una iteración del bucle (parchear time.sleep para salir)
        def sleep_para_salir(s):
            raise KeyboardInterrupt("salir test")
        self.parchear(time, "sleep", sleep_para_salir)

        try:
            DN_reloaded.main()
        except KeyboardInterrupt:
            pass

        # Verificar que decidir fue llamado
        self.assertTrue(len(llamadas) > 0, "decidir no fue llamado")
        self.assertEqual(llamadas[0]["servicio"], "director-nube")
        self.assertEqual(llamadas[0]["nodo"], "maggabox")  # STARSEED_NODO=maggabox

    def test_main_espera_si_no_es_dueno(self):
        """Verifica que director-nube imprime 'espero' y duerme si no es el dueño."""
        # Parchear decidir para devolver corro=False
        def decidir_no_corro(servicio, nodo_actual, ahora, cfg, latidos_dir=None):
            return {"corro": False, "motivo": "dueño maggabox vivo, espero"}

        self.parchear(DS, "decidir", decidir_no_corro)

        # Capturar salida
        import io
        import sys
        viejo_stdout = sys.stdout
        sys.stdout = io.StringIO()

        # Parchear time.sleep para salir y capturar
        def sleep_para_salir(s):
            raise KeyboardInterrupt("salir test")
        self.parchear(time, "sleep", sleep_para_salir)

        try:
            DN.main()
        except KeyboardInterrupt:
            pass

        salida = sys.stdout.getvalue()
        sys.stdout = viejo_stdout

        # Verificar que se imprimió el mensaje de espera
        self.assertIn("espero:", salida.lower())
        self.assertIn("dueño maggabox vivo", salida)


if __name__ == "__main__":
    unittest.main()
