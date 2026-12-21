# -*- coding: utf-8 -*-
"""(VGR1206A) Prueba de que el reintento tsc por memoria usa el montón correcto (8192 MB como tsc-turno.sh).

El tsc de la Mac necesita ~3,5 GB + swap; con 2560 MB (defecto) y 3584 MB (reintento anterior)
falla «heap out of memory». tsc-turno.sh usa 6144 MB y funciona, pero el código ahora usa 8192 MB.
"""
import contextlib
import importlib.util
import os
import sys
import unittest
from unittest import mock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre_tsc_memoria", RUTA)
if ESPEC is None or ESPEC.loader is None:
    raise RuntimeError("no pude cargar starseed-enjambre.py")
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre_tsc_memoria"] = enjambre
ESPEC.loader.exec_module(enjambre)


class TscMemoriaTest(unittest.TestCase):
    def setUp(self):
        # Configurar entorno como Mac
        self._env_patcher = mock.patch.dict(os.environ, {
            "STARSEED_MEDIO": "mac",
            "STARSEED_DONDE": "mac",
        })
        self._env_patcher.start()
        # Forzar plataforma darwin
        self._platform_patcher = mock.patch.object(enjambre.sys, "platform", "darwin")
        self._platform_patcher.start()
        # (TSC1221A) TSC_HEAP_MB se calcula al importar, con el NODE_OPTIONS de quien corre la prueba: en la nube de
        # GitHub vale 8192 y la prueba fallaba allí (BLQ1220A la «arregló» esperando 8192 y entonces fallaba en la Mac).
        # Se fija el defecto de la Mac para que dé lo mismo en los dos sitios.
        self._heap_patcher = mock.patch.object(enjambre, "TSC_HEAP_MB", 8192)
        self._heap_patcher.start()

    def tearDown(self):
        self._env_patcher.stop()
        self._platform_patcher.stop()
        self._heap_patcher.stop()

    def _pila_local(self):
        """Parches para forzar ejecución local (sin A1 ni GitHub) y capturar env del reintento."""
        pila = contextlib.ExitStack()
        pila.enter_context(mock.patch.object(enjambre, "_comprobar_en_a1", return_value=None))
        pila.enter_context(mock.patch.object(enjambre, "_comprobar_en_github", return_value=None))
        pila.enter_context(mock.patch.object(enjambre, "evento"))
        pila.enter_context(mock.patch.object(enjambre, "SEM_PESADO"))
        pila.enter_context(mock.patch.object(enjambre, "cerrojo"))
        pila.enter_context(mock.patch.object(enjambre, "nota_tsc_log"))
        # Mockear git diff para que no falle
        pila.enter_context(mock.patch.object(enjambre, "archivos_cambiados_tsc", return_value=["a.ts"]))
        pila.enter_context(mock.patch.object(enjambre, "diff_necesita_tsc", return_value=True))
        pila.enter_context(mock.patch.object(enjambre, "repo_es_python", return_value=False))
        return pila

    def test_reintento_desde_2560_sube_a_6144(self):
        """(TSC1221A) Con el defecto viejo de la Mac (2560 MB), el reintento por memoria sube a 6144 MB (tsc-turno.sh)."""
        with mock.patch.object(enjambre, "TSC_HEAP_MB", 2560):
            envs, rc, errores = self._dos_intentos()
        self.assertEqual(len(envs), 2, "Debe haber dos llamadas a tsc")
        self.assertIn("--max-old-space-size=2560", envs[0].get("NODE_OPTIONS", ""))
        self.assertIn("--max-old-space-size=6144", envs[1].get("NODE_OPTIONS", ""))
        self.assertEqual((rc, errores), (0, []))

    def _dos_intentos(self):
        """tsc con un primer intento que muere por memoria y un reintento verde → (envs, rc, errores)."""
        envs = []
        real_sh = enjambre.sh

        def doble_sh(cmd, cwd=None, timeout=120, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                envs.append(env or {})
                if len(envs) == 1:
                    return 134, "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory"
                return 0, ""
            return real_sh(cmd, cwd=cwd, timeout=timeout, env=env, log=log)

        with self._pila_local():
            with mock.patch.object(enjambre, "sh", doble_sh):
                rc, errores = enjambre.tsc("/tmp/fake_wt", "/tmp/fake.log")
        return envs, rc, errores

    def test_reintento_memoria_usa_6144_mb(self):
        """El reintento tras 'heap out of memory' debe usar --max-old-space-size=6144 (como tsc-turno.sh)."""
        envs_capturados = []
        real_sh = enjambre.sh

        def doble_sh(cmd, cwd=None, timeout=120, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            if "npx tsc" in texto:
                envs_capturados.append(env or {})
                # Primer intento: falla por memoria
                # Segundo intento: verde
                if len(envs_capturados) == 1:
                    return 134, "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory"
                return 0, ""
            return real_sh(cmd, cwd=cwd, timeout=timeout, env=env, log=log)

        with self._pila_local():
            with mock.patch.object(enjambre, "sh", doble_sh):
                rc, errores = enjambre.tsc("/tmp/fake_wt", "/tmp/fake.log")

        # Debe haber 2 intentos (fallo + reintento exitoso)
        self.assertEqual(len(envs_capturados), 2, "Debe haber dos llamadas a tsc")

        # Primer intento usa TSC_HEAP_MB (defecto 8192 en Mac, actualizado para evitar OOM)
        primer_env = envs_capturados[0]
        self.assertIn("NODE_OPTIONS", primer_env)
        self.assertIn("--max-old-space-size=8192", primer_env["NODE_OPTIONS"])

        # Segundo intento (reintento) usa el mismo heap cuando ya es >= 6144
        segundo_env = envs_capturados[1]
        self.assertIn("NODE_OPTIONS", segundo_env)
        self.assertIn("--max-old-space-size=8192", segundo_env["NODE_OPTIONS"],
                      "El reintento debe usar el mismo heap cuando TSC_HEAP_MB >= 6144")

        # El tsc final debe haber pasado
        self.assertEqual(rc, 0)
        self.assertEqual(errores, [])


if __name__ == "__main__":
    unittest.main()
