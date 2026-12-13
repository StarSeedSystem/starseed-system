# -*- coding: utf-8 -*-
"""Pruebas de skills_1213 (LIB1213D). Todo sobre carpetas temporales: ni red,
ni ssh, ni la casa real. Se prueba la planificación en seco, que --aplicar
crea los cuatro enlaces sin pisar, que nunca se enlazan excluidas ni
revisar, la derivación de la ruta del clon y la colisión de nombres.
Prueba también la política de selección: repos pequeños enteros, colecciones
grandes solo lista blanca por rol, límites por IDE.
"""
import contextlib, io, json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import skills_1213 as S  # noqa: E402


def _fichas(tmp, paquetes, excluidas=None, revisar=None):
    ruta = os.path.join(tmp, "fichas.json")
    datos = {"paquetes": paquetes, "excluidas": excluidas or {}, "revisar": revisar or {}}
    with open(ruta, "w", encoding="utf-8") as f: json.dump(datos, f, ensure_ascii=False)
    return ruta


def _repo(base, carpeta, skills):
    """Clon de ensayo; `skills` son rutas con SKILL.md ('' = raíz)."""
    raiz = os.path.join(base, carpeta); os.makedirs(raiz, exist_ok=True)
    for rel in skills:
        d = os.path.join(raiz, rel) if rel else raiz; os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "SKILL.md"), "w", encoding="utf-8") as f: f.write("# skill de ensayo\n")
    return raiz


def _seleccion_minima():
    """Política mínima para tests: repo pequeño entra entero, sin colecciones grandes."""
    return {
        "repos_pequenos_enteros": ["bueno/buenas", "dueno/vacio", "bueno/skill", "otro/pipe", "otro/tool", "google/skills", "mattpocock/skills"],
        "colecciones_grandes": {},
        "excluidos_duplicados": [],
        "limites": {"max_skills_por_coleccion_grande": 12, "max_skills_nuevas_por_ide": 60}
    }


class Skills1213(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory(); self.addCleanup(self.td.cleanup)
        self.tmp = self.td.name; self.casa = os.path.join(self.tmp, "casa")
        self.base = os.path.join(self.tmp, "arsenal", "repos-1213")
        os.makedirs(self.casa); os.makedirs(self.base)
        self.seleccion = _seleccion_minima()

    def _plan(self, paquetes, registro, excluidas=None, revisar=None):
        skills, bloq = S.cargar_fichas(_fichas(self.tmp, paquetes, excluidas, revisar))
        skills_filtrados = S.filtrar_por_politica(skills, self.seleccion)
        return S.planificar(skills_filtrados, bloq, registro, self.casa, self.base, self.seleccion)

    def test_localiza_raiz_y_subcarpetas(self):
        r = _repo(self.base, "dueno__bueno", ["skills/uno", "skills/dos", "skills/sin-skill"])
        os.remove(os.path.join(r, "skills", "sin-skill", "SKILL.md"))
        self.assertEqual([n for n, _ in S.localizar_skills(r, "bueno")], ["dos", "uno"])
        self.assertEqual(S.localizar_skills(_repo(self.base, "x__y", [".git/o", "node_modules/z"]), "y"), [])
        raiz = _repo(self.base, "google__skills", [""])
        self.assertEqual(S.localizar_skills(raiz, "skills"), [("skills", os.path.abspath(raiz))])

    def test_sin_skill_no_propone_nada(self):
        _repo(self.base, "dueno__vacio", ["README"])
        os.remove(os.path.join(self.base, "dueno__vacio", "README", "SKILL.md"))
        self.assertEqual(self._plan([{"repo": "dueno/vacio", "claude": "skill"}], {}), [])

    def test_solo_claude_skill_y_nunca_excluidas_ni_revisar(self):
        for c in ("bueno__skill", "malo__skill", "dudoso__skill"): _repo(self.base, c, [""])
        plan = self._plan([
            {"repo": "bueno/skill", "claude": "skill"}, {"repo": "malo/skill", "claude": "skill"},
            {"repo": "dudoso/skill", "claude": "skill"}, {"repo": "otro/pipe", "claude": "mcp"},
            {"repo": "otro/tool", "claude": "no"},
        ], {}, excluidas={"malo/skill": "malo"}, revisar={"dudoso/skill": "dudoso"})
        self.assertEqual([(a["nombre"], a["ide"]) for a in plan],
                         [("skill", c) for c in ("agents", "claude", "codex", "hermes")])

    def test_nombre_del_enlace_y_colision_de_nombre(self):
        # dos repos con el mismo nombre (google/skills y mattpocock/skills):
        # el segundo se desambigua con el dueño.
        _repo(self.base, "google__skills", [""]); _repo(self.base, "mattpocock__skills", [""])
        plan = self._plan([{"repo": "google/skills", "claude": "skill"},
                           {"repo": "mattpocock/skills", "claude": "skill"}], {})
        self.assertEqual(sorted({a["nombre"] for a in plan}), ["mattpocock-skills", "skills"])

    def test_aplicar_crea_los_cuatro_enlaces_y_repetir_no_pisa(self):
        origen = _repo(self.base, "bueno__buenas", ["mi-skill"])
        plan = self._plan([{"repo": "bueno/buenas", "claude": "skill"}], {})
        self.assertEqual(len(plan), 4); self.assertEqual(S.aplicar(plan), {"creados": 4, "omitidos": 0})
        for a in plan:
            self.assertTrue(os.path.islink(a["destino"]), a["destino"])
            self.assertEqual(os.path.realpath(a["destino"]), os.path.join(os.path.realpath(origen), "mi-skill"))
            with open(os.path.join(a["destino"], "SKILL.md"), encoding="utf-8") as f: self.assertIn("ensayo", f.read())
        self.assertEqual(S.aplicar(plan), {"creados": 0, "omitidos": 4})

    def test_aplicar_no_pisa_lo_existente_con_ese_nombre(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        ocup = os.path.join(self.casa, ".claude", "skills", "mi-skill"); os.makedirs(ocup)
        with open(os.path.join(ocup, "nota.txt"), "w", encoding="utf-8") as f: f.write("sigue aquí\n")
        plan = self._plan([{"repo": "bueno/buenas", "claude": "skill"}], {})
        self.assertEqual(S.aplicar(plan), {"creados": 3, "omitidos": 1})
        self.assertFalse(os.path.islink(ocup))
        with open(os.path.join(ocup, "nota.txt"), encoding="utf-8") as f: self.assertEqual(f.read(), "sigue aquí\n")

    def test_seco_no_crea_nada_y_lee_registro_jsonl(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        esperada = os.path.join(self.base, "bueno__buenas"); registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f:
            f.write('{"repo": "bueno/buenas", "ruta": "%s"}\n{"repo": "x/y"}\n\nno-json\n' % esperada)
        plan = self._plan([{"repo": "bueno/buenas", "claude": "skill"}], {"bueno/buenas": esperada})
        self.assertEqual(len(plan), 4)
        for a in plan: self.assertFalse(os.path.lexists(a["destino"]))
        self.assertEqual(S.leer_registro(registro)["bueno/buenas"], esperada)
        self.assertEqual(S.leer_registro(self.base + "/no-existe.jsonl"), {})

    def test_main_seco_y_aplicar(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        fichas = _fichas(self.tmp, [{"repo": "bueno/buenas", "claude": "skill"}])
        registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f: f.write('{"repo": "bueno/buenas"}\n')
        args = ["--fichas", fichas, "--registro", registro, "--base", self.base, "--casa", self.casa]
        with contextlib.redirect_stdout(io.StringIO()) as sal: self.assertEqual(S.main(args), 0)
        self.assertIn("EN SECO", sal.getvalue())
        self.assertFalse(os.path.lexists(os.path.join(self.casa, ".claude", "skills", "mi-skill")))
        with contextlib.redirect_stdout(io.StringIO()) as sal: self.assertEqual(S.main(args + ["--aplicar"]), 0)
        self.assertIn("creados 4", sal.getvalue())
        self.assertTrue(os.path.islink(os.path.join(self.casa, ".claude", "skills", "mi-skill")))

    def test_filtrar_por_politica_repo_pequeno_entra_entero(self):
        """Repo en repos_pequenos_enteros pasa sin filtrar skills."""
        skills = [{"repo": "bueno/buenas", "claude": "skill"}]
        filtrados = S.filtrar_por_politica(skills, self.seleccion)
        self.assertEqual(len(filtrados), 1)
        self.assertEqual(filtrados[0]["repo"], "bueno/buenas")

    def test_filtrar_por_politica_excluidos_duplicados_se_saltan(self):
        """mattpocock/skills está en excluidos_duplicados y no se enlaza."""
        seleccion = {**self.seleccion, "excluidos_duplicados": ["mattpocock/skills"]}
        skills = [{"repo": "mattpocock/skills", "claude": "skill"}]
        filtrados = S.filtrar_por_politica(skills, seleccion)
        self.assertEqual(len(filtrados), 0)

    def test_planificar_coleccion_grande_solo_lista_blanca(self):
        """Colección grande solo permite skills en lista blanca del rol."""
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {
                "grande/coleccion": {
                    "total_skills": 1000,
                    "lista_blanca": {
                        "escritor-codigo": ["skill-permitido", "otro-permitido"],
                        "revisor": ["skill-revisor"]
                    }
                }
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 12, "max_skills_nuevas_por_ide": 60}
        }
        _repo(self.base, "grande__coleccion", ["skill-permitido", "otro-permitido", "skill-no-permitido"])
        skills = [{"repo": "grande/coleccion", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion)
        plan = S.planificar(skills_filtrados, set(), {}, self.casa, self.base, seleccion, rol="escritor-codigo")
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-permitido", nombres)
        self.assertIn("otro-permitido", nombres)
        self.assertNotIn("skill-no-permitido", nombres)

    def test_planificar_limite_por_ide(self):
        """No se superan 60 skills por IDE."""
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 12, "max_skills_nuevas_por_ide": 5}
        }
        # 10 skills en un repo pequeño
        _repo(self.base, "muchos__skills", [f"skill-{i}" for i in range(10)])
        skills = [{"repo": "muchos/skills", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion)
        plan = S.planificar(skills_filtrados, set(), {}, self.casa, self.base, seleccion)
        # 4 IDEs × 5 max = 20 enlaces totales, 5 por IDE
        por_ide = {}
        for a in plan:
            por_ide[a["ide"]] = por_ide.get(a["ide"], 0) + 1
        for ide in S.IDES:
            self.assertLessEqual(por_ide.get(ide, 0), 5)


if __name__ == "__main__": unittest.main()