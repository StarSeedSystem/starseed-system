"""Pruebas puras de `cloudroom_config`: configuración y validación de Cloudroom.
Nunca ejecuta room-cli ni toca disco/red real."""
import os
import sys
import json
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(__file__))
import cloudroom_config as CC  # noqa: E402


class ConfiguracionCloudroom(unittest.TestCase):
    """Pruebas de las funciones puras de configuración."""

    def test_valida_proyecto_existente(self):
        proyectos = {"projects": [
            {"id": "proj-123", "sources": [{"path": "/home/user/repo"}]},
            {"id": "proj-456", "sources": [{"path": "/other/path"}]}
        ]}
        self.assertEqual(CC.proyecto_del_repo(proyectos, "/home/user/repo"), "proj-123")

    def test_proyecto_no_encontrado_devuelve_vacio(self):
        proyectos = {"projects": [{"id": "proj-123", "sources": [{"path": "/otro"}]}]}
        self.assertEqual(CC.proyecto_del_repo(proyectos, "/home/user/repo"), "")

    def test_proyecto_sin_sources_no_falla(self):
        proyectos = {"projects": [{"id": "proj-123"}]}
        self.assertEqual(CC.proyecto_del_repo(proyectos, "/home/user/repo"), "")

    def test_proyecto_lista_vacia(self):
        self.assertEqual(CC.proyecto_del_repo({"projects": []}, "/home/user/repo"), "")

    def test_proyecto_none(self):
        self.assertEqual(CC.proyecto_del_repo(None, "/home/user/repo"), "")


class ValidacionCredenciales(unittest.TestCase):
    """Pruebas de validación de claves en la nube."""

    def test_nombres_env_desde_json_valido(self):
        data = {"variables": [{"name": "NVIDIA_API_KEY"}, {"name": "GEMINI_API_KEY", "hint": "x"}]}
        self.assertEqual(CC.nombres_env(data), {"NVIDIA_API_KEY", "GEMINI_API_KEY"})

    def test_nombres_env_estructura_invalida_devuelve_none(self):
        self.assertIsNone(CC.nombres_env({"error": "x"}))
        self.assertIsNone(CC.nombres_env(None))
        self.assertIsNone(CC.nombres_env({"variables": "no-lista"}))

    def test_claves_declaradas_filtrasolo_strings(self):
        config = {"claves": {"nvidia": "NVIDIA_API_KEY", "mistral": "", "xkiro": 3, "groq": "GROQ_KEY"}}
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump(config, f)
            ruta = f.name
        try:
            self.assertEqual(CC.claves_declaradas(ruta), {"nvidia": "NVIDIA_API_KEY", "groq": "GROQ_KEY"})
        finally:
            os.unlink(ruta)

    def test_modelo_en_la_nube_propio_harness_sin_prefijo(self):
        self.assertTrue(CC.modelo_en_la_nube("gpt-6-luna", {}, None, "codex"))
        self.assertTrue(CC.modelo_en_la_nube("codex/gpt-6-luna", {}, None, "codex"))

    def test_modelo_en_la_nube_free_no_pide_clave(self):
        self.assertTrue(CC.modelo_en_la_nube("xkiro/qwen3-coder-plus:free", {}, {"OTRA_CLAVE"}, "pi"))
        self.assertTrue(CC.modelo_en_la_nube("deepseek-v4.1-flash-free", {}, {"OTRA_CLAVE"}, "opencode"))

    def test_modelo_en_la_nube_otro_proveedor_pide_clave(self):
        self.assertTrue(CC.modelo_en_la_nube("nvidia/kimi-k3", {"nvidia": "NVIDIA_API_KEY"}, {"NVIDIA_API_KEY"}, "opencode"))
        self.assertFalse(CC.modelo_en_la_nube("nvidia/kimi-k3", {"nvidia": "NVIDIA_API_KEY"}, {"OTRA_CLAVE"}, "opencode"))

    def test_modelo_en_la_nube_sin_leer_lista_no_filtra(self):
        self.assertTrue(CC.modelo_en_la_nube("nvidia/kimi-k3", {"nvidia": "NVIDIA_API_KEY"}, None, "opencode"))


class ConfiguracionCompleta(unittest.TestCase):
    """Pruebas de la configuración completa (integración de piezas)."""

    def test_genera_config_pi_valida(self):
        config = {
            "modelos": ["nvidia/z-ai/glm-5.3", "xkiro/qwen3-coder-plus:free"],
            "simultaneos": {"nvidia": 2, "xkiro": 1},
            "claves": {"nvidia": "NVIDIA_API_KEY"}
        }
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump(config, f)
            ruta = f.name
        try:
            self.assertEqual(CC.pi_declarados(ruta), ["nvidia/z-ai/glm-5.3", "xkiro/qwen3-coder-plus:free"])
            self.assertEqual(CC.simultaneos_declarados(ruta), {"nvidia": 2, "xkiro": 1})
            self.assertEqual(CC.claves_declaradas(ruta), {"nvidia": "NVIDIA_API_KEY"})
        finally:
            os.unlink(ruta)

    def test_config_pi_tolera_campos_faltantes(self):
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump({}, f)
            ruta = f.name
        try:
            self.assertEqual(CC.pi_declarados(ruta), [])
            self.assertEqual(CC.simultaneos_declarados(ruta), {})
            self.assertEqual(CC.claves_declaradas(ruta), {})
        finally:
            os.unlink(ruta)

    def test_config_pi_archivo_inexistente(self):
        self.assertEqual(CC.pi_declarados("/no/existe.json"), [])
        self.assertEqual(CC.simultaneos_declarados("/no/existe.json"), {})
        self.assertEqual(CC.claves_declaradas("/no/existe.json"), {})


class UtilidadesCLI(unittest.TestCase):
    """Pruebas de utilidades de línea de comandos."""

    def test_id_peticion_valido_sin_limpiar(self):
        self.assertEqual(CC.id_peticion("TG1", 1), "starseed-TG1-1")
        # k=2 -> sufijo -3 (k+1 en la implementación original)
        self.assertEqual(CC.id_peticion("TG1", 1, 2), "starseed-TG1-1-3")

    def test_id_peticion_limpia_caracteres_invalidos(self):
        # Caracteres inválidos -> limpieza + hash (comportamiento de cloudroom_lanzar)
        r = CC.id_peticion("tarea@#$", 1)
        self.assertTrue(r.startswith("starseed-tarea-"))
        self.assertTrue(r.endswith("-1"))
        self.assertTrue(len(CC.id_peticion("a" * 100, 1)) <= 64)

    def test_rama_pedida_formato_correcto(self):
        self.assertEqual(CC.rama_pedida("TG1", "20260115"), "nube/cr-20260115/ola/TG1")

    def test_sin_ola_quita_prefijo(self):
        self.assertEqual(CC.sin_ola("Ola 1019A · ADN"), "1019A · ADN")
        self.assertEqual(CC.sin_ola("ola 1020B · test"), "1020B · test")
        self.assertEqual(CC.sin_ola("1020C · sin prefijo"), "1020C · sin prefijo")

    def test_brief_contiene_elementos_esperados(self):
        tarea = {"id": "TG1", "titulo": "Test tarea", "ola": "1019A", "archivos": ["a.ts"], "prompt": "Haz algo"}
        brief = CC.brief(tarea, "20260115")
        self.assertIn("TG1", brief)
        self.assertIn("Test tarea", brief)
        self.assertIn("1019A", brief)
        self.assertIn("Haz algo", brief)
        self.assertIn("nube/cr-20260115/ola/TG1", brief)


class OrdenSpawn(unittest.TestCase):
    """Pruebas de la generación de órdenes room-cli."""

    def test_orden_spawn_basica(self):
        orden = CC.orden_spawn("room-cli", {"id": "TG1", "titulo": "Test"}, "prompt", "codex", "gpt-6-luna", "req-1")
        self.assertEqual(orden[:6], ["room-cli", "thread", "spawn", "--machine", "cloud", "--base-branch"])
        self.assertIn("--provider", orden)
        self.assertIn("codex", orden)
        self.assertIn("--model", orden)
        self.assertIn("gpt-6-luna", orden)
        self.assertIn("--request-id", orden)
        self.assertIn("req-1", orden)
        self.assertIn("--prompt", orden)

    def test_orden_spawn_con_proyecto(self):
        orden = CC.orden_spawn("room-cli", {"id": "TG1"}, "p", "codex", "m", "req", "proj-123")
        self.assertIn("--project", orden)
        self.assertIn("proj-123", orden)

    def test_orden_spawn_pi_añade_reasoning_none(self):
        with patch("cloudroom_config.pi_declarados", return_value=["nvidia/kimi-k3"]):
            orden = CC.orden_spawn("room-cli", {"id": "TG1"}, "p", "pi", "nvidia/kimi-k3", "req")
            self.assertIn("--reasoning-level", orden)
            self.assertIn("none", orden)


if __name__ == "__main__":
    unittest.main()