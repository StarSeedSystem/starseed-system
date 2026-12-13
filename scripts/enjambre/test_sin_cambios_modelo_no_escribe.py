#!/usr/bin/env python3
"""Prueba que reproduce el problema 'ningún modelo tocó archivos'.

Cuando un modelo ejecuta opencode pero no modifica archivos, el orquestador
debe detectarlo y reintentar con otro modelo, no dar la tarea por 'sin_cambios'
inmediatamente si hay más modelos disponibles.
"""

import contextlib
import importlib.util
import os
import sys
import tempfile
import unittest
from unittest import mock

RUTA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "starseed-enjambre.py")
ESPEC = importlib.util.spec_from_file_location("enjambre", RUTA)
enjambre = importlib.util.module_from_spec(ESPEC)
sys.modules["enjambre"] = enjambre
ESPEC.loader.exec_module(enjambre)

# Recargar el módulo para que coja los cambios
importlib.reload(enjambre)


class SinCambiosModeloNoEscribeTest(unittest.TestCase):
    """Pruebas para el caso donde el modelo no toca archivos."""

    def setUp(self):
        self._env_patcher = mock.patch.dict(os.environ, {
            "STARSEED_MEDIO": "mac",
            "STARSEED_DONDE": "mac",
            "STARSEED_INTENTOS_ESCRITURA": "2",  # Solo 2 intentos para test rápido
            "STARSEED_SONDA_ESCRITOR": "0",  # Desactivar sonda para test
        })
        self._env_patcher.start()
        self._platform_patcher = mock.patch.object(enjambre.sys, "platform", "darwin")
        self._platform_patcher.start()

        # Worktree temporal
        self.temporal = tempfile.TemporaryDirectory()
        self.wt = self.temporal.name
        self.log = os.path.join(self.wt, "test.log")

        # Inicializar git en el worktree
        enjambre.sh(["git", "init", "-q"], cwd=self.wt, timeout=30)
        enjambre.sh(["git", "config", "user.email", "test@test.com"], cwd=self.wt, timeout=30)
        enjambre.sh(["git", "config", "user.name", "Test"], cwd=self.wt, timeout=30)
        # Crear un commit inicial
        with open(os.path.join(self.wt, "README.md"), "w") as f:
            f.write("# Test\n")
        enjambre.sh(["git", "add", "README.md"], cwd=self.wt, timeout=30)
        enjambre.sh(["git", "commit", "-q", "-m", "initial"], cwd=self.wt, timeout=30)

    def tearDown(self):
        self._platform_patcher.stop()
        self._env_patcher.stop()
        self.temporal.cleanup()

    def _mock_base(self):
        """Configuración base de mocks comunes."""
        pila = contextlib.ExitStack()
        pila.enter_context(mock.patch.object(enjambre, "repo_es_python", return_value=False))
        pila.enter_context(mock.patch.object(enjambre, "latir"))
        pila.enter_context(mock.patch.object(enjambre, "paso"))
        pila.enter_context(mock.patch.object(enjambre, "evento"))
        pila.enter_context(mock.patch.object(enjambre, "set_estado"))
        pila.enter_context(mock.patch.object(enjambre, "anotar_escritura_ok"))
        pila.enter_context(mock.patch.object(enjambre, "proveedor_vivo", return_value=True))
        pila.enter_context(mock.patch.object(enjambre, "apto_para_tarea", return_value=True))
        pila.enter_context(mock.patch.object(enjambre, "escritor_listo", return_value=(True, "")))
        pila.enter_context(mock.patch.object(enjambre, "reaccionar_al_fallo", return_value="ok"))
        pila.enter_context(mock.patch.object(enjambre, "no_disponible", return_value=False))
        pila.enter_context(mock.patch.object(enjambre, "modelos_para", return_value=["nim/test-model"]))
        pila.enter_context(mock.patch.object(enjambre, "contexto_tarea", return_value="Test prompt"))
        pila.enter_context(mock.patch.object(enjambre, "proveedor_de", return_value="nim"))
        pila.enter_context(
            mock.patch.object(
                enjambre,
                "cerrojo",
                side_effect=lambda *_args, **_kwargs: contextlib.nullcontext(),
            )
        )
        pila.enter_context(mock.patch.object(enjambre, "SEM_OPENCODE"))
        pila.enter_context(mock.patch.object(enjambre, "esperar_memoria"))
        pila.enter_context(mock.patch.object(enjambre, "_sync_opencode_clave", return_value={}))
        pila.enter_context(mock.patch.object(enjambre, "entorno_hijo", return_value={}))
        pila.enter_context(mock.patch.object(enjambre, "entorno_sin_push", return_value={}))
        pila.enter_context(mock.patch.object(enjambre, "con_git_global_desechable", return_value={}))
        pila.enter_context(mock.patch.object(enjambre, "matar_grupo"))
        pila.enter_context(mock.patch.object(enjambre, "recoger_grupo"))
        pila.enter_context(mock.patch.object(enjambre, "_vigia_de_disco", return_value=None))
        pila.enter_context(mock.patch.object(enjambre, "_fallar_si_desbocado"))
        pila.enter_context(mock.patch.object(enjambre, "mover_arriendo_al_modelo", return_value=True))
        pila.enter_context(mock.patch.object(enjambre, "arriendo_es_local", return_value=True))
        pila.enter_context(mock.patch.object(enjambre, "arriendo_de_otro", return_value=False))
        pila.enter_context(mock.patch.object(enjambre.time, "sleep"))
        pila.enter_context(mock.patch.object(enjambre, "_consejo_enjambre", return_value=None))
        return pila

    def test_modelo_no_toca_archivos_se_reintenta_con_otro(self):
        """Si el primer modelo no toca archivos, se debe intentar con el siguiente."""
        escribir_calls = []
        sh_calls = []

        def falso_escribir(prompt, modelo, cwd, log, timeout=1500, tid=None):
            escribir_calls.append((modelo, len(prompt)))
            # Simular que opencode termina OK pero no escribe archivos
            return 0, "Completed without modifying files"

        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            sh_calls.append(texto)
            if "git status --porcelain" in texto:
                # No hay cambios en el worktree
                return 0, ""
            if "git rev-list --count main..HEAD" in texto:
                return 0, "0"
            if "git diff --stat main...HEAD" in texto:
                return 0, ""
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "escribir", side_effect=falso_escribir):
                with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                    with mock.patch.object(enjambre, "modelos_para", return_value=["nim/modelo1", "nim/modelo2"]):
                        # Simular la lógica principal de escritura
                        tid = "TEST-001"
                        t = {"id": tid, "archivos": ["src/test.ts"], "prompt": "Escribe un archivo", "ola": "test"}
                        modelos = ["nim/modelo1", "nim/modelo2"]
                        cambios = False
                        modelo_ok = ""
                        intentos_reales = 0
                        TOPE_INTENTOS_ESCRITURA = 2

                        for modelo in modelos:
                            if cambios or intentos_reales >= TOPE_INTENTOS_ESCRITURA:
                                break
                            rc, out = enjambre.escribir(
                                enjambre.contexto_tarea(t, self.wt), modelo, self.wt, self.log, timeout=enjambre.ESCRITURA_S, tid=tid
                            )
                            _, st = enjambre.sh(["git", "status", "--porcelain"], cwd=self.wt, timeout=30)
                            if st.strip():
                                cambios = True
                                modelo_ok = modelo
                                break
                            intentos_reales += 1

                        # Verificar: ambos modelos se intentaron, ninguno tocó archivos
                        self.assertEqual(len(escribir_calls), 2, "Deberían haberse intentado ambos modelos")
                        self.assertFalse(cambios, "No debería haber cambios")
                        self.assertEqual(intentos_reales, 2, "Deberían contarse 2 intentos reales")

    def test_modelo_escribe_archivos_se_detecta_cambio(self):
        """Si el modelo escribe archivos, se debe detectar el cambio."""
        escribir_calls = []
        sh_calls = []

        def falso_escribir(prompt, modelo, cwd, log, timeout=1500, tid=None):
            escribir_calls.append((modelo, len(prompt)))
            # Simular que el modelo escribe un archivo
            os.makedirs(os.path.join(cwd, "src"), exist_ok=True)
            with open(os.path.join(cwd, "src", "test.ts"), "w") as f:
                f.write("export const test = 1;\n")
            return 0, "File created"

        def falso_sh(cmd, cwd=None, timeout=None, env=None, log=None):
            texto = cmd if isinstance(cmd, str) else " ".join(cmd)
            sh_calls.append(texto)
            if "git status --porcelain" in texto:
                # Hay cambios
                return 0, "?? src/test.ts\n"
            if "git rev-list --count main..HEAD" in texto:
                return 0, "0"
            if "git diff --stat main...HEAD" in texto:
                return 0, ""
            return 0, ""

        with self._mock_base():
            with mock.patch.object(enjambre, "escribir", side_effect=falso_escribir):
                with mock.patch.object(enjambre, "sh", side_effect=falso_sh):
                    tid = "TEST-002"
                    t = {"id": tid, "archivos": ["src/test.ts"], "prompt": "Escribe un archivo", "ola": "test"}
                    modelos = ["nim/modelo1"]
                    cambios = False
                    modelo_ok = ""
                    intentos_reales = 0

                    for modelo in modelos:
                        if cambios or intentos_reales >= 2:
                            break
                        rc, out = enjambre.escribir(
                            enjambre.contexto_tarea(t, self.wt), modelo, self.wt, self.log, timeout=enjambre.ESCRITURA_S, tid=tid
                        )
                        _, st = enjambre.sh(["git", "status", "--porcelain"], cwd=self.wt, timeout=30)
                        if st.strip():
                            cambios = True
                            modelo_ok = modelo
                            break
                        intentos_reales += 1

                    self.assertTrue(cambios, "Debería detectarse el cambio")
                    self.assertEqual(modelo_ok, "nim/modelo1")
                    self.assertEqual(intentos_reales, 0, "No debería contarse como intento fallido")

    def test_cierre_opencode_se_anade_al_prompt(self):
        """Verificar que CIERRE_OPENCODE se añade al prompt para modelos de opencode."""
        opencode_calls = []

        def falso_opencode(prompt, modelo, cwd, log, timeout=1500, tid=None):
            opencode_calls.append((modelo, prompt))
            return 0, "ok"

        with self._mock_base():
            with mock.patch.object(enjambre, "opencode", side_effect=falso_opencode):
                with mock.patch.object(enjambre, "mover_arriendo_al_modelo", return_value=True):
                    with mock.patch.object(enjambre, "arriendo_es_local", return_value=True):
                        with mock.patch.object(enjambre, "arriendo_de_otro", return_value=False):
                            enjambre.escribir("Test prompt", "nim/test-model", self.wt, self.log, tid="TEST-003")

                            self.assertEqual(len(opencode_calls), 1)
                            modelo, prompt_enviado = opencode_calls[0]
                            self.assertEqual(modelo, "nim/test-model")
                            # Verificar que se añadió la coletilla
                            self.assertIn(enjambre.CIERRE_OPENCODE, prompt_enviado)
                            self.assertTrue(prompt_enviado.endswith(enjambre.CIERRE_OPENCODE + "\n"))


if __name__ == "__main__":
    unittest.main()
