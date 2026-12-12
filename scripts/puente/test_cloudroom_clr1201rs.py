"""Pruebas de CLR1201Rs: las correcciones medidas el 01-12 para CLR1201Q, en los dos módulos
de la tarea (`cloudroom_modelos` y `medio_cloudroom`).

- Las claves que REALMENTE están en la nube son NVIDIA_API_KEY, XKIRO_API_KEY y
  DEEPAPI_API_KEY (solo nombres): GEMINI, GROQ, AIHUBMIX y TOKENROUTER no están, y sin su
  clave la nube contesta HTTP 400 o Pi dice «No API key found for gemini».
- Ruta gratuita que funciona hoy: NVIDIA NIM `minimaxai/minimax-m3.1-flash`, primero según
  la config (`config/cloudroom-pi-modelos.json`).
- Los modelos retirados de la config (`_retirados`) no deben ser nunca candidatos.
- Un `thread update` con HTTP 500 es transitorio: se reintenta una vez a los 5 s.
- Antes de usar un hilo reutilizado hay que reescribir su `~/.pi/agent/models.json` viejo
  (snippet para `vm run`, sin imprimir claves).

Sin room-cli, sin red y sin claves: dobles inyectados y un HOME temporal.
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_modelos as CM  # noqa: E402
import medio_cloudroom as MC  # noqa: E402

# (2026-12-01) Las pruebas no leen la config real de modelos de Pi salvo donde se pide.
CM.PI_MODELOS = "/nonexistent/cloudroom-pi-modelos.json"

AHORA = 1_800_000_000.0
#: Las tres claves medidas el 01-12 en la nube de Cloudroom (solo nombres).
CLAVES_REALES = {"NVIDIA_API_KEY", "XKIRO_API_KEY", "DEEPAPI_API_KEY"}

#: Los declarados de Pi en el orden de la config, con los que NO tienen clave en la nube.
DECLARADOS = [
    "nvidia/minimaxai/minimax-m3.1-flash",
    "nvidia/z-ai/glm-5.3-flash",
    "nvidia/moonshotai/kimi-k3.1-pro",
    "xkiro/qwen/qwen3-coder-plus:free",
    "xkiro/qwen/qwen3.8-max:free",
    "gemini/gemini-3.6-flash",
    "mistral/devstral-medium-latest",
    "groq/gpt-oss-120b",
    "aihubmix/coding-glm-5.3-free",
    "deepapi/deepseek-v4.1-flash-free",
    "tokenrouter/z-ai/glm-5.3-free",
]


def estado_pi(modelos):
    return {"harnesses": [{"id": "pi", "models": [{"model": m} for m in modelos]}]}


def pares(cands):
    return [(h, m) for h, m, _ in cands]


class Retirados(unittest.TestCase):
    def test_los_retirados_no_son_candidatos_aunque_estenen_el_catalogo(self):
        estado = estado_pi(["nvidia/z-ai/glm-5.3", "xkiro/minimax/minimax-m3:free",
                            "nvidia/minimaxai/minimax-m3.1-flash"])
        # Inyectado: en producción sale de la config (`_retirados`), que aquí está parcheada.
        r = CM.evaluar_modelos(estado, {}, {}, {}, AHORA,
                               declarados=["nvidia/minimaxai/minimax-m3.1-flash"],
                               retirados={"nvidia/z-ai/glm-5.3": "NIM 410", "xkiro/minimax/minimax-m3:free": "404"})
        self.assertEqual(pares(r["candidatos"]), [("pi", "nvidia/minimaxai/minimax-m3.1-flash")])
        self.assertIn("retirado", CM.texto_descartes(r["descartes"], maximo=9))

    def test_pi_declarados_excluye_los_retirados_de_esa_config(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "pi.json")
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump({
                    "modelos": ["nvidia/z-ai/glm-5.3", "nvidia/minimaxai/minimax-m3.1-flash"],
                    "_retirados": {"nvidia/z-ai/glm-5.3": "NIM 410 fin de vida"},
                }, f)
            self.assertEqual(CM.pi_declarados(ruta), ["nvidia/minimaxai/minimax-m3.1-flash"])
            self.assertEqual(CM.retirados_declarados(ruta),
                             {"nvidia/z-ai/glm-5.3": "NIM 410 fin de vida"})

    def test_glm_flash_no_es_el_glm_retirado(self):
        self.assertTrue(CM.es_retirado("nvidia/z-ai/glm-5.3", CM.MODELOS_RETIRADOS))
        self.assertFalse(CM.es_retirado("nvidia/z-ai/glm-5.3-flash", CM.MODELOS_RETIRADOS))


class ClavesReales(unittest.TestCase):
    def test_solo_entran_los_modelos_con_su_clave_en_la_nube(self):
        estado = estado_pi(DECLARADOS)
        c = CM.candidatos_modelo(estado, {}, {}, {}, AHORA, declarados=DECLARADOS,
                                 nombres=set(CLAVES_REALES), claves=CM.claves_declaradas())
        modelos = [m for _h, m in pares(c)]
        # La rueda intercala por proveedor (CRM1024J) y pone los «:free» primero: lo que
        # manda aquí es el CONJUNTO (solo con clave real en la nube), no el orden exacto.
        self.assertEqual(sorted(modelos), sorted([
            "nvidia/minimaxai/minimax-m3.1-flash",
            "nvidia/z-ai/glm-5.3-flash",
            "nvidia/moonshotai/kimi-k3.1-pro",
            "xkiro/qwen/qwen3-coder-plus:free",
            "xkiro/qwen/qwen3.8-max:free",
            "deepapi/deepseek-v4.1-flash-free",
        ]))
        # Sin la clave de Gemini en la nube, Pi diría «No API key found for gemini».
        self.assertNotIn("gemini/gemini-3.6-flash", modelos)
        texto = CM.texto_descartes(CM.evaluar_modelos(
            estado, {}, {}, {}, AHORA, declarados=DECLARADOS,
            nombres=set(CLAVES_REALES), claves=CM.claves_declaradas())["descartes"], maximo=99)
        self.assertIn("GEMINI_API_KEY", texto)

    def test_nim_minimax_primero_segun_la_config(self):
        estado = estado_pi(DECLARADOS)
        c = CM.candidatos_modelo(estado, {}, {}, {}, AHORA, declarados=DECLARADOS,
                                 nombres=set(CLAVES_REALES), claves=CM.claves_declaradas())
        # Dentro de NVIDIA (el primer proveedor de la config), el primero es la ruta medida:
        # minimax-m3.1-flash. (La rueda intercala proveedores; no se afirma el puesto global.)
        nvidia = [m for _h, m in pares(c) if m.startswith("nvidia/")]
        self.assertEqual(nvidia[0], "nvidia/minimaxai/minimax-m3.1-flash")


class SnippetActualizacion(unittest.TestCase):
    def test_el_snippet_reescribe_solo_el_proveedor_y_quita_los_retirados(self):
        orden = CM.orden_actualizar_models("thr_x", ["nvidia/minimaxai/minimax-m3.1-flash"],
                                           retirados={"nvidia/z-ai/glm-5.3"})
        self.assertEqual(orden[:4], ["room-cli", "vm", "run", "--thread"])
        self.assertEqual(orden[4], "thr_x")
        # Nuevo formato: python3, -c, código como argumentos separados
        self.assertEqual(orden[5], "python3")
        self.assertEqual(orden[6], "-c")
        code = orden[7]
        self.assertIn("models.json", code)
        self.assertIn("minimaxai/minimax-m3.1-flash", code)
        self.assertIn("z-ai/glm-5.3", code)  # lo retira al ejecutar, no lo lista como vivo
        # Nunca imprime claves: el script no lleva ninguna clave en claro.
        self.assertNotIn("NVIDIA_API_KEY=", code.replace("$NVIDIA_API_KEY", ""))

    def test_el_codigo_generado_ejecuta_sin_error_de_sintaxis(self):
        """El código Python generado debe ser sintácticamente válido."""
        orden = CM.orden_actualizar_models("thr_x", ["nvidia/minimaxai/minimax-m3.1-flash"],
                                           retirados={"nvidia/z-ai/glm-5.3"})
        self.assertEqual(orden[5], "python3")
        self.assertEqual(orden[6], "-c")
        code = orden[7]
        # Verificar que el código compila sin error de sintaxis
        try:
            compile(code, "<string>", "exec")
        except SyntaxError as e:
            self.fail(f"Código generado tiene error de sintaxis: {e}\nCódigo:\n{code}")

    def test_el_codigo_ejecuta_y_actualiza_models_json(self):
        """El código generado ejecuta correctamente y actualiza models.json (simulado)."""
        import tempfile
        import json
        import os

        orden = CM.orden_actualizar_models("thr_x", ["nvidia/minimaxai/minimax-m3.1-flash"],
                                           retirados={"nvidia/z-ai/glm-5.3", "xkiro/minimax/minimax-m3:free"})
        self.assertEqual(orden[5], "python3")
        self.assertEqual(orden[6], "-c")
        code = orden[7]

        # Crear un models.json temporal simulado
        with tempfile.TemporaryDirectory() as tmpdir:
            models_path = os.path.join(tmpdir, "models.json")
            os.makedirs(os.path.dirname(models_path), exist_ok=True)
            # Simular models.json existente con modelos nvidia y xkiro
            initial = {
                "providers": {
                    "nvidia": {"models": [{"id": "z-ai/glm-5.3"}, {"id": "old-model"}]},
                    "xkiro": {"models": [{"id": "minimax/minimax-m3:free"}, {"id": "qwen/qwen3-coder-plus:free"}]}
                }
            }
            with open(models_path, "w", encoding="utf-8") as f:
                json.dump(initial, f)

            # Modificar el código para usar la ruta temporal
            test_code = code.replace(
                "os.path.expanduser('~/.pi/agent/models.json')",
                f"'{models_path}'"
            )

            # Ejecutar el código
            exec_globals = {}
            exec(test_code, exec_globals)

            # Verificar resultado
            with open(models_path, encoding="utf-8") as f:
                result = json.load(f)

            # nvidia: solo debe quedar el modelo nuevo (minimaxai/minimax-m3.1-flash)
            nvidia_models = [m["id"] for m in result["providers"]["nvidia"]["models"]]
            self.assertEqual(nvidia_models, ["minimaxai/minimax-m3.1-flash"])

            # xkiro: debe haberse quitado minimax/minimax-m3:free (retirado)
            xkiro_models = [m["id"] for m in result["providers"]["xkiro"]["models"]]
            self.assertNotIn("minimax/minimax-m3:free", xkiro_models)
            self.assertIn("qwen/qwen3-coder-plus:free", xkiro_models)


class Reintento500(unittest.TestCase):
    def test_http500_se_clasifica_como_transitorio_reintentable(self):
        for error in ("HTTP 500 Internal Server Error", "thread update: 500", "502 Bad Gateway",
                      "503 Service Unavailable"):
            self.assertEqual(CM.clasificar_error(error)["tipo"], "transitorio", error)
            self.assertTrue(CM.clasificar_error(error)["reintentar"], error)

    def test_medio_reintenta_el_update_una_vez_a_los_5s(self):
        llamadas = []

        def run(orden, **kw):
            llamadas.append((orden, kw.get("timeout")))
            if len(llamadas) == 1:
                return type("P", (), {"returncode": 1, "stdout": "", "stderr": "HTTP 500"})()
            return type("P", (), {"returncode": 0, "stdout": '{"id":"thr_x"}', "stderr": ""})()

        esperas = []
        r = MC.actualizar_hilo(run=run, cli="room-cli", hilo="thr_x", harness="pi",
                               modelo="nvidia/minimaxai/minimax-m3.1-flash",
                               esperar=lambda s: esperas.append(s))
        self.assertTrue(r["ok"], r)
        self.assertEqual(len(llamadas), 2)
        self.assertEqual(esperas, [5])
        self.assertEqual(llamadas[0][0][:3], ["room-cli", "thread", "update"])
        self.assertIn("--model", llamadas[0][0])

    def test_medio_no_reintenta_dos_veces(self):
        llamadas = []
        def run(orden, **kw):
            llamadas.append(orden)
            return type("P", (), {"returncode": 1, "stdout": "", "stderr": "HTTP 500"})()
        r = MC.actualizar_hilo(run=run, cli="room-cli", hilo="thr_x", harness="pi",
                               modelo="nvidia/minimaxai/minimax-m3.1-flash",
                               esperar=lambda s: None)
        self.assertFalse(r["ok"], r)
        self.assertEqual(len(llamadas), 2)

    def test_sonda_nombra_las_claves_reales_que_faltan(self):
        # `claves_nube` lee SOLO nombres (`cloud env list`); con las tres reales medidas
        # el 01-12, GEMINI_API_KEY no está: sin ella Pi dice «No API key found for gemini».
        def run(orden, **kw):
            self.assertEqual(orden[1:4], ["cloud", "env", "list"])
            return type("P", (), {"returncode": 0,
                                  "stdout": json.dumps({"variables": [
                                      {"name": n} for n in CLAVES_REALES]}),
                                  "stderr": ""})()

        nombres = MC.claves_nube(run=run, cli="room-cli")
        self.assertEqual(set(nombres or []), CLAVES_REALES)
        self.assertNotIn("GEMINI_API_KEY", nombres or [])
        self.assertEqual([n for n in nombres if n in MC.CLAVES_REALES_NUBE],
                         sorted(CLAVES_REALES))


if __name__ == "__main__":
    unittest.main()
