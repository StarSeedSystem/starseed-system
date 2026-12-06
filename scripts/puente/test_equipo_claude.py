"""Pruebas del equipo Claude de producción (EQC1205). Sin red: `claude` nunca se ejecuta."""
import json, os, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import equipo_claude as Q
import director_audiovisual as D
import mesa_previz as M


class _R:
    def __init__(self, d):
        self.stdout, self.stderr, self.returncode = json.dumps(d), "", 0


class _Sin:
    def __init__(self, **k): pass
    def __enter__(self): return self
    def __exit__(self, *a): return False


class Equipo1205(unittest.TestCase):
    def test_equipo_completo_y_modelos_por_nivel(self):
        self.assertGreaterEqual(len(Q.EQUIPO), 14)
        self.assertEqual(len(Q.POR_ID), len(Q.EQUIPO))
        for a in Q.EQUIPO:
            self.assertIn(a["modelo"], ("fable", "opus", "sonnet", "haiku"))
            if a["nivel"] == "direccion":
                self.assertIn(a["modelo"], ("fable", "opus"))
            if a["nivel"] == "produccion":
                self.assertEqual(a["modelo"], "sonnet")
        for e, (dirige, produce) in Q.PARA_ETAPA.items():
            self.assertEqual(Q.POR_ID[dirige]["nivel"], "direccion")
            self.assertIn(produce, Q.POR_ID)

    def test_ficha_lleva_las_reglas(self):
        s = Q.sistema("previz-blender")
        self.assertIn("NUNCA aparece el nombre de una persona", s)
        self.assertIn("verificación visual", s)
        self.assertNotIn("/Users/", s)

    def test_orden_texto_sin_herramientas_y_taller_cerrado(self):
        t = Q.orden("previz-blender", "hola", con_herramientas=False)
        self.assertEqual(t[t.index("--tools") + 1], "")
        self.assertIn("--strict-mcp-config", t)
        c = Q.orden("previz-blender", "hola")
        self.assertIn("--allowedTools", c)
        vetadas = c[c.index("--disallowedTools") + 1:]
        for v in ("WebFetch", "Bash(git:*)", "Bash(rm:*)", "Bash(higgsfield:*)", "Bash(curl:*)", "Bash(%s:*)" % Q.BLENDER):
            self.assertIn(v, vetadas)
        permitidas = c[c.index("--allowedTools") + 1:c.index("--disallowedTools")]
        self.assertFalse([h for h in permitidas if "Blender.app" in h])  # EQC1205b: Blender solo por el guardián
        self.assertTrue([h for h in permitidas if "render_previz.py" in h])
        self.assertNotIn("--allowedTools", Q.orden("direccion-guion", "hola"))  # dirección: solo texto

    def test_presupuesto_diario_corta_y_no_llama(self):
        with tempfile.TemporaryDirectory() as casa:
            json.dump({"tope": {"opus": 1}}, open(os.path.join(casa, "presupuesto.json"), "w"))
            llamadas = []

            def run(cmd, **k):
                llamadas.append(cmd)
                return _R({"result": "{\"ok\": true}", "usage": {"input_tokens": 3, "output_tokens": 4},
                           "modelUsage": {"claude-opus-5-5": {}}})
            r1 = Q.llamar("direccion-guion", "x", run=run, casa=casa, cerrojo=_Sin)
            r2 = Q.llamar("direccion-guion", "x", run=run, casa=casa, cerrojo=_Sin)
        self.assertTrue(r1["ok"]); self.assertEqual(r1["json"], {"ok": True}); self.assertEqual(r1["modelo_real"], "claude-opus-5-5")
        self.assertFalse(r2["ok"]); self.assertTrue(r2.get("presupuesto")); self.assertEqual(len(llamadas), 1)

    def test_entorno_sin_claves_de_api(self):
        os.environ["ANTHROPIC_API_KEY"] = "x"
        try:
            self.assertNotIn("ANTHROPIC_API_KEY", Q._entorno())
        finally:
            os.environ.pop("ANTHROPIC_API_KEY")

    def test_exporta_subagentes(self):
        with tempfile.TemporaryDirectory() as d:
            Q.exportar(d)
            t = open(os.path.join(d, "verificacion-visual.md")).read()
        self.assertTrue(t.startswith("---\nname: verificacion-visual\n"))
        self.assertIn("model: opus", t)

    def test_rutas_del_director_con_equipo(self):
        P = dict(D.PLAN_PAZ1202)
        self.assertEqual(D.ruta_paso(P, 3, "08 Montaje y finales", "FIN")[0], "claude:editor-montaje")
        self.assertEqual(D.ruta_paso(P, 3, "02 Storyboard", "CRI", autor="antigravity/gemini-4-neon-high")[0],
                         "claude:direccion-fotografia-arte")
        # lo que escribió Claude lo critica otra familia
        self.assertNotIn("claude", D.ruta_paso(P, 3, "02 Storyboard", "CRI2", autor="claude/claude-sonnet-5-5")[0])
        self.assertTrue(D.ruta_paso(P, 3, "02 Storyboard", "VAR")[0].startswith("agy:"))  # Gemini sigue creando versiones
        self.assertFalse(D.usa_equipo_claude(D.PLAN_PRD1201))

    def test_trabajo_claude_escribe_la_salida(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, "t.json")
            salida = os.path.join(d, "salida.json")
            trabajo = {"tid": "X-1", "modelo": "guionista", "prompt": "p", "salida": salida}
            json.dump(trabajo, open(ruta, "w"))
            D.trabajo_claude(ruta, trabajo, llamar=lambda *a, **k: {
                "ok": True, "error": None, "modelo_real": "claude-sonnet-5-5",
                "texto": json.dumps({"propuestas": [{"titulo": "T", "cuerpo": "C" * 40}]})})
            doc = json.load(open(salida)); fin = json.load(open(ruta))
        self.assertEqual(doc["motor"], "claude"); self.assertEqual(doc["modelo"], "claude/claude-sonnet-5-5")
        self.assertEqual(fin["estado"], "informe"); self.assertNotIn("prompt", fin)

    def test_guardian_de_render_no_lanza_con_otro_blender_ni_sin_memoria(self):
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "arsenal"))
        import render_previz as RP

        class _P:
            def __init__(self, rc=0, out=""):
                self.returncode, self.stdout = rc, out

        def con_blender(cmd, **k):
            return _P(0) if cmd[0] == "pgrep" else _P(0, "System-wide memory free percentage: 60%")

        def sin_memoria(cmd, **k):
            return _P(1) if cmd[0] == "pgrep" else _P(0, "System-wide memory free percentage: 9%")

        def libre(cmd, **k):
            return _P(1) if cmd[0] == "pgrep" else _P(0, "System-wide memory free percentage: 41%")
        self.assertIn("ocupado", RP.puede(con_blender, lambda: 1.0)[1])
        self.assertIn("memoria", RP.puede(sin_memoria, lambda: 1.0)[1])
        self.assertIn("cargada", RP.puede(libre, lambda: 40.0)[1])
        self.assertEqual(RP.puede(libre, lambda: 2.0), (True, None))

    def test_pedido_del_td_va_por_el_guardian(self):
        t = M.pedido_td("P07", "/tmp/v23", {"intencion": "i"}, [])
        self.assertIn("render_previz.py", t)
        self.assertNotIn("Blender.app", t)
        self.assertIn("NO hagas render completo", t)

    def test_mesa_previz_aprueba_solo_con_veredicto(self):
        with tempfile.TemporaryDirectory() as d:
            etapa = os.path.join(d, "04"); os.makedirs(os.path.join(etapa, "material", "escenas-3d"))
            json.dump({"escena": "P07", "titulo": "t", "fase": "mente", "criterio": "c"},
                      open(os.path.join(etapa, "material", "escenas-3d", "P07_render_spec.json"), "w"))
            motor = os.path.join(d, "motor.py"); open(motor, "w").write("# motor")
            vueltas = []

            def llamar(agente, pedido, **k):
                if agente == "direccion-fotografia-arte":
                    return {"ok": True, "json": {"intencion": "i", "criterios_aceptacion": ["a"]}}
                vueltas.append(pedido)
                png = os.path.join(k["cwd"], "salida", "P07", "P07_16x9_key.png")
                os.makedirs(os.path.dirname(png), exist_ok=True); open(png, "wb").write(b"png")
                return {"ok": True, "json": {"fotograma": "salida/P07/P07_16x9_key.png"}, "segundos": 1}

            def verificar(carpeta, piezas, contexto=""):
                ok = len(vueltas) >= 2
                return {"ok": True, "verificado_por": "claude/opus · verificacion-visual",
                        "piezas": [{"archivo": piezas[0]["archivo"], "aprobado": ok, "nota": 8 if ok else 4, "correcciones": ["más luz"]}]}
            est = M.mesa(etapa, ["P07"], 2, None, llamar=llamar, verificar=verificar, motor_repo=motor)
        self.assertEqual(est["fase"], "en_revision")
        self.assertTrue(est["paneles"]["P07"]["aprobado"]); self.assertEqual(est["paneles"]["P07"]["iteraciones"], 2)
        self.assertIn("más luz", vueltas[1])



class Limite1206(unittest.TestCase):
    AVISO = "You've hit your 5-hour limit · resets 2:40am (America/Mexico_City)"

    def test_reconoce_el_aviso_y_calcula_la_hora_de_reinicio(self):
        import time
        fin = Q.fin_de_limite(self.AVISO, time.mktime((2026, 12, 6, 0, 22, 0, 0, 0, -1)))
        self.assertEqual(time.strftime("%d %H:%M", time.localtime(fin)), "06 02:43")
        tarde = Q.fin_de_limite("You've hit your 5-hour limit · resets 1am", time.mktime((2026, 12, 6, 23, 0, 0, 0, 0, -1)))
        self.assertEqual(time.strftime("%d %H:%M", time.localtime(tarde)), "07 01:03")
        self.assertIsNone(Q.fin_de_limite("otro error cualquiera"))

    def test_con_el_plan_agotado_no_se_vuelve_a_llamar_hasta_el_reinicio(self):
        llamadas = []

        class Sal:
            def __init__(self, out):
                self.stdout, self.stderr, self.returncode = out, "", 0

        def run(cmd, **kw):
            llamadas.append(1)
            return Sal(json.dumps({"is_error": True, "result": self.AVISO}))
        with tempfile.TemporaryDirectory() as casa:
            r1 = Q.llamar("direccion-guion", "x", run=run, casa=casa, cerrojo=_Sin)
            r2 = Q.llamar("direccion-guion", "x", run=run, casa=casa, cerrojo=_Sin)
            self.assertTrue(Q.limite_hasta(casa) > 0)
        self.assertTrue(r1.get("limite")); self.assertTrue(r2.get("limite"))
        self.assertEqual(len(llamadas), 1)
        self.assertIn("descansa", r2["error"])


if __name__ == "__main__":
    unittest.main()
