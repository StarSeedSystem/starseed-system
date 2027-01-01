"""Pruebas del equipo Claude de producción (EQC1205). Sin red: `claude` nunca se ejecuta."""
import json, os, sys, tempfile, time, unittest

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

    def test_veredicto_firme_no_se_fia_de_la_palabra_aprobado(self):
        ok = {"archivo": "P01.png", "aprobado": True, "nota": 8}
        self.assertTrue(Q.veredicto_firme(ok)["aprobado"])
        for mal in ({"aprobado": "false"}, {"aprobado": "true"}, {"nota": None}, {"nota": "9"}, {"nota": True}, {"nota": 6.9},
                    {"nota": 80}, {"graves": ["texto deformado"]}, {"genericas": ["brillo sin fuente", "todo centrado"]}):
            r = Q.veredicto_firme(dict(ok, **mal))
            self.assertIs(r["aprobado"], False, mal)
        self.assertTrue(Q.veredicto_firme(dict(ok, genericas=["brillo sin fuente"]))["aprobado"])
        self.assertIs(Q.veredicto_firme({})["aprobado"], False)

    def test_verificar_visual_ignora_veredictos_de_otro_archivo_y_lleva_la_continuidad(self):
        with tempfile.TemporaryDirectory() as t:
            for n in ("P02.png", "P01.png"):
                open(os.path.join(t, n), "wb").write(b"x")
            visto = {}
            def llamar(agente, pedido, cwd=None, timeout=None):
                visto.update(pedido=pedido, archivos=sorted(os.listdir(cwd)))
                return {"ok": True, "json": {"piezas": [{"archivo": "P09.png", "aprobado": True, "nota": 9}, "ruido",
                                                         {"archivo": "P02.png", "aprobado": True, "nota": 2}]}}
            r = Q.verificar_visual(t, [{"archivo": "P02.png"}], llamar_fn=llamar, referencias=[os.path.join(t, "P01.png")])
        self.assertEqual([(p["archivo"], p["aprobado"]) for p in r["piezas"]], [("P02.png", False)])
        self.assertEqual(visto["archivos"], ["P02.png", "referencia-1.png"])
        self.assertIn("CONTINUIDAD", visto["pedido"])
        self.assertIn("SEÑALES DE PIEZA GENÉRICA", visto["pedido"])

    def test_solo_claude_no_releva_a_motores_que_no_ven(self):
        fuera = []
        def otro(*a, **k):
            fuera.append(a)
            return {"ok": True, "texto": "aprobado"}
        from unittest import mock
        with mock.patch.object(Q, "llamar", lambda *a, **k: {"ok": False, "limite": True, "error": "límite"}):
            r = Q.llamar_con_relevo("verificacion-visual", "mira", solo_claude=True,
                                    llamar_agy_fn=otro, llamar_codex_fn=otro, llamar_flota_fn=otro)
        self.assertFalse(r["ok"])
        self.assertEqual(fuera, [])

    def test_fotograma_de_otra_vuelta_no_se_da_por_nuevo(self):
        with tempfile.TemporaryDirectory() as t:
            viejo = os.path.join(t, "P07.png")
            open(viejo, "wb").write(b"x")
            os.utime(viejo, (1000, 1000))
            self.assertEqual(M.fotograma(t, "P07", "P07.png"), viejo)
            self.assertIsNone(M.fotograma(t, "P07", "P07.png", desde=2000))
            self.assertIsNone(M.fotograma(t, "P07", "../../etc/hosts"))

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


AVISO_LIMITE = "You've hit your 5-hour limit · resets 2:40am (America/Mexico_City)"


class LlamarConRelevo(unittest.TestCase):
    """Pruebas para llamar_con_relevo (MOT1206A)."""

    def test_llamar_con_relevo_sin_limite_devuelve_resultado_normal(self):
        """Si llamar no tiene límite ni presupuesto, devuelve el resultado sin relevo."""
        def run(cmd, **k):
            return _R({"result": "ok", "usage": {"input_tokens": 10, "output_tokens": 20},
                       "modelUsage": {"claude-sonnet-5-5": {}}})

        with tempfile.TemporaryDirectory() as casa:
            r = Q.llamar_con_relevo("guionista", "escribe algo", run=run, casa=casa, cerrojo=_Sin)
        self.assertTrue(r["ok"])
        self.assertFalse(r.get("relevo"))
        self.assertEqual(r.get("motor"), "claude")

    def test_llamar_con_relevo_con_limite_pasa_a_agy(self):
        """Si llamar devuelve limite=True, releva a Antigravity (Gemini)."""
        def agy_ok(prompt):
            return {"ok": True, "error": None, "texto": "ok", "json": {"propuestas": [{"titulo": "T", "cuerpo": "C"}]}, "modelo": "gemini-4-neon-high", "motor": "agy"}

        with tempfile.TemporaryDirectory() as casa:
            r = Q.llamar_con_relevo("guionista", "escribe algo",
                                    run=lambda *a, **k: _R({"is_error": True, "result": AVISO_LIMITE}),
                                    casa=casa, cerrojo=_Sin, llamar_agy_fn=agy_ok)

        self.assertTrue(r["ok"])
        self.assertTrue(r.get("relevo"))
        self.assertEqual(r.get("motor"), "agy")

    def test_llamar_con_relevo_con_presupuesto_pasa_a_agy(self):
        """Si llamar devuelve presupuesto=True, releva a Antigravity (Gemini)."""
        def agy_ok(prompt):
            return {"ok": True, "error": None, "texto": "ok", "json": {"propuestas": [{"titulo": "T", "cuerpo": "C"}]}, "modelo": "gemini-4-neon-high", "motor": "agy"}

        with tempfile.TemporaryDirectory() as casa:
            json.dump({"tope": {"sonnet": 0}}, open(os.path.join(casa, "presupuesto.json"), "w"))
            r = Q.llamar_con_relevo("guionista", "escribe algo",
                                    run=lambda *a, **k: _R({"is_error": True, "result": "presupuesto diario agotado"}),
                                    casa=casa, cerrojo=_Sin, llamar_agy_fn=agy_ok)

        self.assertTrue(r["ok"])
        self.assertTrue(r.get("relevo"))
        self.assertEqual(r.get("motor"), "agy")

    def test_llamar_con_relevo_agy_falla_pasa_a_codex(self):
        """Si agy falla, releva a Codex (si tiene crédito)."""
        def agy_fail(prompt):
            return {"ok": False, "error": "quota exceeded", "modelo": "gemini-4-neon-high", "motor": "agy"}
        def codex_ok(prompt):
            return {"ok": True, "error": None, "texto": "ok", "json": {"propuestas": [{"titulo": "T", "cuerpo": "C"}]}, "modelo": "gpt-5.6-sol", "motor": "codex"}

        with tempfile.TemporaryDirectory() as casa:
            r = Q.llamar_con_relevo("guionista", "escribe algo",
                                    run=lambda *a, **k: _R({"is_error": True, "result": AVISO_LIMITE}),
                                    casa=casa, cerrojo=_Sin,
                                    llamar_agy_fn=agy_fail, llamar_codex_fn=codex_ok)

        self.assertTrue(r["ok"])
        self.assertTrue(r.get("relevo"))
        self.assertEqual(r.get("motor"), "codex")

    def test_llamar_con_relevo_todos_fallan_pasa_a_flota(self):
        """Si todos fallan, releva a la flota gratuita."""
        def agy_fail(prompt):
            return {"ok": False, "error": "quota exceeded", "modelo": "gemini-4-neon-high", "motor": "agy"}
        def codex_fail(prompt):
            return {"ok": False, "error": "no credit", "modelo": "gpt-5.6-sol", "motor": "codex"}
        def flota_ok(prompt):
            return {"ok": True, "error": None, "texto": "ok", "json": {"propuestas": [{"titulo": "T", "cuerpo": "C"}]}, "modelo": "flota-gratuita", "motor": "flota"}

        with tempfile.TemporaryDirectory() as casa:
            r = Q.llamar_con_relevo("guionista", "escribe algo",
                                    run=lambda *a, **k: _R({"is_error": True, "result": AVISO_LIMITE}),
                                    casa=casa, cerrojo=_Sin,
                                    llamar_agy_fn=agy_fail, llamar_codex_fn=codex_fail, llamar_flota_fn=flota_ok)

        self.assertTrue(r["ok"])
        self.assertTrue(r.get("relevo"))
        self.assertEqual(r.get("motor"), "flota")

    def test_llamar_con_relevo_anota_en_uso_jsonl(self):
        """El relevo se anota en uso.jsonl con motor y relevo=True."""
        def agy_fail(prompt):
            return {"ok": False, "error": "quota exceeded", "modelo": "gemini-4-neon-high", "motor": "agy"}
        def codex_fail(prompt):
            return {"ok": False, "error": "no credit", "modelo": "gpt-5.6-sol", "motor": "codex"}
        def flota_fail(prompt):
            return {"ok": False, "error": "flota down", "modelo": "flota-gratuita", "motor": "flota"}

        with tempfile.TemporaryDirectory() as casa:
            r = Q.llamar_con_relevo("guionista", "x",
                                    run=lambda *a, **k: _R({"is_error": True, "result": AVISO_LIMITE}),
                                    casa=casa, cerrojo=_Sin,
                                    llamar_agy_fn=agy_fail, llamar_codex_fn=codex_fail, llamar_flota_fn=flota_fail)
            self.assertFalse(r["ok"])
            # Verificar que se anotó el intento de relevo
            uso = []
            with open(os.path.join(casa, "uso.jsonl")) as f:
                for linea in f:
                    uso.append(json.loads(linea))
            # Debe haber al menos una entrada con relevo
            self.assertTrue(any(u.get("relevo") for u in uso))

    def test_llamar_con_relevo_verificacion_visual_solo_con_motor_que_lee_imagenes(self):
        """La verificación visual solo puede relevarse a un motor que lea imágenes."""
        # verificacion-visual usa Opus, que sí lee imágenes
        # Si el relevo va a un motor que no lee imágenes, debe saltarlo
        pass  # Se implementará cuando se definan qué motores leen imágenes


class LimiteModelo(unittest.TestCase):
    """LIM1206B: límite por modelo (fable, opus, sonnet, haiku)."""

    def test_fin_de_limite_entiende_fecha_y_zona_horaria(self):
        """«resets Dec 12 at 4am (America/Mexico_City)»: fecha y zona horaria."""
        # Dec 12, 4:00am CDMX = 10:00 UTC
        import time
        fin = Q.fin_de_limite("You've hit your Fable limit · resets Dec 12 at 4am (America/Mexico_City)",
                              time.mktime((2026, 12, 6, 20, 55, 0, 0, 0, -1)))
        # epoch esperado: 1797069600 (Dec 12 2026 10:00:00 UTC)
        esperado = 1797069600.0
        self.assertEqual(int(fin), int(esperado + 180))  # +180 margen

    def test_fin_de_limite_sin_zona_horaria_usa_hora_local(self):
        """«resets 2:40am»: solo hora, usa zona local."""
        import time
        ahora = time.mktime((2026, 12, 6, 0, 22, 0, 0, 0, -1))
        fin = Q.fin_de_limite("You've hit your 5-hour limit · resets 2:40am", ahora)
        # 2:40 del día 6, con margen de 3 min = 2:43
        self.assertEqual(time.strftime("%d %H:%M", time.localtime(fin)), "06 02:43")

    def test_fin_de_limite_con_fecha_sin_zona_usa_fecha_local(self):
        """«resets Dec 12 at 4am» sin zona: usa la fecha mencionada, hora local."""
        import time
        ahora = time.mktime((2026, 12, 6, 23, 0, 0, 0, 0, -1))
        fin = Q.fin_de_limite("You've hit your limit · resets Dec 12 at 4am", ahora)
        # Dec 12 a las 4am local (el mensaje dice "Dec 12"), con margen de 3 min
        self.assertEqual(time.strftime("%d %H:%M", time.localtime(fin)), "12 04:03")

    def test_límite_se_guarda_por_modelo(self):
        """LIM1206B: anotar_limite guarda el límite bajo la clave del modelo."""
        with tempfile.TemporaryDirectory() as casa:
            hasta = 1797069600.0
            Q.anotar_limite(hasta, "aviso Fable", modelo="fable", casa=casa)
            data = json.load(open(os.path.join(casa, "limite.json")))
            self.assertEqual(float(data.get("fable")), hasta)

    def test_limite_hasta_devuelve_límite_por_modelo(self):
        """limite_hasta(modelo=...) devuelve el límite específico del modelo."""
        with tempfile.TemporaryDirectory() as casa:
            hasta_fable = 1797069600.0 + 3600
            hasta_opus = 1797069600.0 + 7200
            with open(os.path.join(casa, "limite.json"), "w") as f:
                json.dump({"fable": hasta_fable, "opus": hasta_opus}, f)

            ahora = 1797069000.0  # antes de ambos
            self.assertEqual(Q.limite_hasta(casa=casa, modelo="fable", ahora=ahora), hasta_fable)
            self.assertEqual(Q.limite_hasta(casa=casa, modelo="opus", ahora=ahora), hasta_opus)

    def test_llamar_con_relevo_prueba_otro_modelo_claude_si_descansa(self):
        """LIM1206B: si fable descansa, releva a opus antes de ir a Gemini (clase test sin red)."""
        fin = time.time() + 3600  # en el futuro (SUP1212G: era una hora fija y caducó el 12-12 a las 05:00)
        with tempfile.TemporaryDirectory() as casa:
            json.dump({"fable": fin}, open(os.path.join(casa, "limite.json"), "w"))

            def run(cmd, **k):
                return _R({"result": "ok", "usage": {"input_tokens": 10, "output_tokens": 20},
                           "modelUsage": {"claude-opus-5-5": {}}})

            r = Q.llamar_con_relevo("direccion-creativa", "escribe algo", run=run, casa=casa, cerrojo=_Sin)
            self.assertTrue(r["ok"])
            # fable descansa por límite; se prueba opus (otro modelo de nivel direccion)
            self.assertEqual(r["modelo"], "opus")


class LlamarSinRun(unittest.TestCase):
    """EQC1206R: llamar_con_relevo debe poder pasar run=None."""

    def test_llamar_con_run_none_usa_el_valor_por_defecto(self):
        """Si el código pasa run=None explícitamente, se usar correr_en_grupo internamente."""
        # Esto falla con TypeError si llamar no maneja run=None correctamente
        with tempfile.TemporaryDirectory() as casa:
            # La llamada no llega a ejecutar por falta de claude bin, pero run=None debe
            # no causar TypeError
            try:
                r = Q.llamar("direccion-guion", "x", run=None, casa=casa, cerrojo=_Sin)
                # Si llega aquí, el error es otro (claude no disponible), no TypeError
                self.assertIn("modelo", r)  # tiene el modelo devuelto
            except TypeError as e:
                self.fail(f"llamar con run=None causó TypeError: {e}")

    def test_llamar_con_run_none_en_llamar_con_relevo(self):
        """Si llamar_con_relevo pasa run=None, debe usar el valor por defecto sin TypeError."""
        def run_fn(cmd, **k):
            return Q._R({"is_error": True, "result": "error"})

        class _Sin:
            def __init__(self, **k): pass
            def __enter__(self): return self
            def __exit__(self, *a): return False

        with tempfile.TemporaryDirectory() as casa:
            r = Q.llamar_con_relevo("guionista", "escribe algo", run=None, casa=casa, cerrojo=_Sin,
                                    llamar_agy_fn=lambda p: {"ok": True, "error": None, "texto": "ok",
                                                         "json": {"propuestas": [{"titulo": "T", "cuerpo": "C"}]},
                                                         "modelo": "gemini-4-neon-high", "motor": "agy"})
            # Debe no lanzar TypeError y devolver un resultado válido
            self.assertIn("ok", r)
            self.assertIn("motor", r)



if __name__ == "__main__":
    unittest.main()
