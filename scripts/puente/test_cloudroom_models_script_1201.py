"""Objeción de CLR1201Rs: el script de `orden_actualizar_models` debe llevar saltos de línea
reales (no `\\n` literales) y casar los retirados con prefijo contra los ids sin prefijo."""
import json, os, subprocess, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_modelos as C


class ScriptModelsJson(unittest.TestCase):
    def _correr(self, modelos, retirados, previo):
        orden = C.orden_actualizar_models("h", modelos, retirados)
        script = orden[-1]
        self.assertTrue(script.startswith('python3 -c "') and script.endswith('"'))
        cuerpo = script[len('python3 -c "'):-1].replace('\\"', '"')
        casa = tempfile.mkdtemp()
        os.makedirs(os.path.join(casa, ".pi", "agent"))
        ruta = os.path.join(casa, ".pi", "agent", "models.json")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(previo, f)
        r = subprocess.run([sys.executable, "-c", cuerpo], env={**os.environ, "HOME": casa},
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        with open(ruta, encoding="utf-8") as f:
            return script, json.load(f)

    def test_saltos_reales_y_retirados_con_prefijo(self):
        previo = {"providers": {"nvidia": {"models": [{"id": "z-ai/viejo"}]},
                                "xkiro": {"models": [{"id": "z-ai/viejo"}, {"id": "otro"}]}}}
        script, d = self._correr(
            ["nvidia/minimaxai/minimax-m3.1-flash", "nvidia/z-ai/viejo"],
            {"nvidia/z-ai/viejo": "retirado"}, previo)
        self.assertGreater(script.count("\n"), 5)
        self.assertNotIn("\\n", script)
        self.assertEqual([m["id"] for m in d["providers"]["nvidia"]["models"]],
                         ["minimaxai/minimax-m3.1-flash"])
        self.assertEqual([m["id"] for m in d["providers"]["xkiro"]["models"]], ["otro"])


if __name__ == "__main__":
    unittest.main()
