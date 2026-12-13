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


def _candidatas_minima():
    """Candidatas mínimas para tests de colecciones."""
    return {
        "colecciones": {
            "grande/coleccion": {
                "candidatas_por_rol": {
                    "escritor-codigo": [
                        {"nombre": "skill-permitido", "ruta": "skills/skill-permitido"},
                        {"nombre": "otro-permitido", "ruta": "skills/otro-permitido"},
                    ]
                }
            }
        }
    }


class Skills1213(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory(); self.addCleanup(self.td.cleanup)
        self.tmp = self.td.name; self.casa = os.path.join(self.tmp, "casa")
        self.base = os.path.join(self.tmp, "arsenal", "repos-1213")
        os.makedirs(self.casa); os.makedirs(self.base)
        self.seleccion = _seleccion_minima()

    def _plan(self, paquetes, registro, excluidas=None, revisar=None, seleccion=None, rol=None, candidatas=None):
        skills, bloq = S.cargar_fichas(_fichas(self.tmp, paquetes, excluidas, revisar))
        skills_filtrados = S.filtrar_por_politica(skills, seleccion or self.seleccion)
        return S.planificar(skills_filtrados, bloq, registro, self.casa, self.base, seleccion or self.seleccion, rol, candidatas)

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
        seleccion_test = os.path.join(self.tmp, "seleccion_test.json")
        with open(seleccion_test, "w", encoding="utf-8") as f:
            json.dump(self.seleccion, f, ensure_ascii=False)
        args = ["--fichas", fichas, "--registro", registro, "--base", self.base, "--casa", self.casa, "--seleccion", seleccion_test]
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

    def test_filtrar_por_politica_repo_grande_no_listado_aporta_cero(self):
        """Repo grande no listado en colecciones_grandes aporta 0 skills."""
        seleccion = {**self.seleccion, "repos_pequenos_enteros": [], "colecciones_grandes": {}}
        skills = [{"repo": "grande/sin-lista", "claude": "skill"}]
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
        candidatas = _candidatas_minima()
        plan = S.planificar(skills_filtrados, set(), {}, self.casa, self.base, seleccion, rol="escritor-codigo", candidatas=candidatas)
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

    def test_repos_pequenos_antes_que_colecciones_cuando_tope_aprieta(self):
        """Repos pequeños entran antes que colecciones cuando el tope aprieta."""
        seleccion = {
            "repos_pequenos_enteros": ["pequeno/repo"],
            "colecciones_grandes": {
                "grande/coleccion": {
                    "total_skills": 1000,
                    "lista_blanca": {
                        "escritor-codigo": [f"skill-{i}" for i in range(20)]
                    }
                }
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 12, "max_skills_nuevas_por_ide": 8}
        }
        # Repo pequeño con 5 skills
        _repo(self.base, "pequeno__repo", [f"skill-{i}" for i in range(5)])
        # Colección con 20 skills permitidos
        _repo(self.base, "grande__coleccion", [f"skill-{i}" for i in range(20)])
        skills = [
            {"repo": "pequeno/repo", "claude": "skill"},
            {"repo": "grande/coleccion", "claude": "skill"}
        ]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion)
        candidatas = {
            "colecciones": {
                "grande/coleccion": {
                    "candidatas_por_rol": {
                        "escritor-codigo": [{"nombre": f"skill-{i}", "ruta": f"skills/skill-{i}"} for i in range(20)]
                    }
                }
            }
        }
        plan = S.planificar(skills_filtrados, set(), {}, self.casa, self.base, seleccion, rol="escritor-codigo", candidatas=candidatas)
        # Tope 8 por IDE, 4 IDEs = 32 total. Repo pequeño (5 skills × 4 IDEs = 20) entra primero.
        # Quedan 12 huecos para la colección (3 skills × 4 IDEs = 12).
        por_ide = {}
        for a in plan:
            por_ide[a["ide"]] = por_ide.get(a["ide"], 0) + 1
        for ide in S.IDES:
            self.assertLessEqual(por_ide.get(ide, 0), 8)
        # Verificar que los 5 skills del repo pequeño están presentes
        nombres_pequenos = {a["nombre"] for a in plan if a["repo"] == "pequeno/repo"}
        self.assertEqual(len(nombres_pequenos), 5)

    def test_mattpocock_nunca_se_enumera(self):
        """mattpocock/skills nunca aparece en la lista blanca ni se enlaza."""
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {
                "mattpocock/skills": {
                    "total_skills": 100,
                    "lista_blanca": {"escritor-codigo": ["alguna-skill"]}
                }
            },
            "excluidos_duplicados": ["mattpocock/skills"],
            "limites": {"max_skills_por_coleccion_grande": 12, "max_skills_nuevas_por_ide": 60}
        }
        _repo(self.base, "mattpocock__skills", ["alguna-skill"])
        skills = [{"repo": "mattpocock/skills", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion)
        self.assertEqual(len(skills_filtrados), 0)

    def test_excluidas_y_revisar_nunca_se_enlazan(self):
        """Repos en excluidas o revisar nunca se enlazan."""
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 12, "max_skills_nuevas_por_ide": 60}
        }
        _repo(self.base, "excluido__repo", ["skill-1"])
        _repo(self.base, "revisar__repo", ["skill-2"])
        skills = [
            {"repo": "excluido/repo", "claude": "skill"},
            {"repo": "revisar/repo", "claude": "skill"}
        ]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion)
        # filtrar_por_politica no filtra excluidas/revisar, eso lo hace cargar_fichas
        # Verificar en cargar_fichas
        cruda = {"paquetes": skills, "excluidas": {"excluido/repo": "malo"}, "revisar": {"revisar/repo": "dudoso"}}
        fichas, bloq = S.cargar_fichas(_fichas(self.tmp, skills, {"excluido/repo": "malo"}, {"revisar/repo": "dudoso"}))
        self.assertEqual(len(fichas), 0)

    def test_choque_de_nombre_se_salta(self):
        """Dos skills con mismo nombre en repos distintos: el segundo se renombra con dueño."""
        _repo(self.base, "repo1__skills", ["mi-skill"])
        _repo(self.base, "repo2__skills", ["mi-skill"])
        seleccion = {
            "repos_pequenos_enteros": ["repo1/skills", "repo2/skills"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 12, "max_skills_nuevas_por_ide": 60}
        }
        skills = [
            {"repo": "repo1/skills", "claude": "skill"},
            {"repo": "repo2/skills", "claude": "skill"}
        ]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion)
        plan = S.planificar(skills_filtrados, set(), {}, self.casa, self.base, seleccion)
        nombres = {a["nombre"] for a in plan}
        self.assertIn("mi-skill", nombres)
        self.assertIn("repo2-mi-skill", nombres)

    def test_espejo_mac_imprime_ordenes_rsync(self):
        """--espejo-mac imprime órdenes rsync sin ejecutar; con --aplicar las ejecuta."""
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        seleccion = {
            "repos_pequenos_enteros": ["bueno/buenas"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 12, "max_skills_nuevas_por_ide": 60}
        }
        skills = [{"repo": "bueno/buenas", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion)
        plan = S.planificar(skills_filtrados, set(), {}, self.casa, self.base, seleccion)
        ordenes = S.espejo_mac(plan, aplicar=False)
        self.assertEqual(len(ordenes), 4)
        for cmd in ordenes:
            self.assertIn("rsync -a --delete", cmd)
            self.assertIn("bueno__buenas/mi-skill", cmd)

    def test_lista_blanca_valida_nombres_existen_en_candidatas(self):
        """TODO nombre en lista_blanca existe en candidatas_por_rol del mismo repo y rol."""
        # Leer selección real y candidatas reales
        with open(os.path.join(RAIZ, "config", "skills-seleccion-1213.json"), encoding="utf-8") as f:
            seleccion_real = json.load(f)
        with open(os.path.join(RAIZ, "config", "skills-candidatas-1213.json"), encoding="utf-8") as f:
            candidatas_real = json.load(f)

        for repo_key, coleccion in seleccion_real.get("colecciones_grandes", {}).items():
            if repo_key not in candidatas_real.get("colecciones", {}):
                self.fail(f"Colección {repo_key} en selección no existe en candidatas")
            cand_roles = candidatas_real["colecciones"][repo_key].get("candidatas_por_rol", {})
            for rol, skills_lista in coleccion.get("lista_blanca", {}).items():
                if rol not in cand_roles:
                    self.fail(f"Rol {rol} en lista_blanca de {repo_key} no existe en candidatas")
                cand_nombres = {c["nombre"] for c in cand_roles[rol]}
                for skill_name in skills_lista:
                    self.assertIn(skill_name, cand_nombres,
                        f"Skill '{skill_name}' en lista_blanca de {repo_key}/{rol} no existe en candidatas")

    def test_claves_colecciones_grandes_existen_en_candidatas(self):
        """Toda clave de colecciones_grandes existe en candidatas."""
        with open(os.path.join(RAIZ, "config", "skills-seleccion-1213.json"), encoding="utf-8") as f:
            seleccion_real = json.load(f)
        with open(os.path.join(RAIZ, "config", "skills-candidatas-1213.json"), encoding="utf-8") as f:
            candidatas_real = json.load(f)

        for repo_key in seleccion_real.get("colecciones_grandes", {}):
            self.assertIn(repo_key, candidatas_real.get("colecciones", {}),
                f"Clave {repo_key} en colecciones_grandes no existe en candidatas")

    def test_tope_60_por_ide_se_cumple(self):
        """El tope de 60 skills por IDE se cumple con selección real."""
        with open(os.path.join(RAIZ, "config", "skills-seleccion-1213.json"), encoding="utf-8") as f:
            seleccion_real = json.load(f)
        with open(os.path.join(RAIZ, "config", "skills-candidatas-1213.json"), encoding="utf-8") as f:
            candidatas_real = json.load(f)

        # Simular que todos los skills existen
        for repo_key, coleccion in seleccion_real.get("colecciones_grandes", {}).items():
            p = repo_key.split("/")
            carpeta = p[0] + "__" + p[1] if len(p) >= 2 else repo_key
            raiz = os.path.join(self.base, carpeta)
            os.makedirs(raiz, exist_ok=True)
            for rol, skills_lista in coleccion.get("lista_blanca", {}).items():
                if repo_key in candidatas_real.get("colecciones", {}) and rol in candidatas_real["colecciones"][repo_key].get("candidatas_por_rol", {}):
                    for c in candidatas_real["colecciones"][repo_key]["candidatas_por_rol"][rol]:
                        d = os.path.join(raiz, c["ruta"])
                        os.makedirs(d, exist_ok=True)
                        with open(os.path.join(d, "SKILL.md"), "w", encoding="utf-8") as f: f.write("# test\n")

        for repo_key in seleccion_real.get("repos_pequenos_enteros", []):
            p = repo_key.split("/")
            carpeta = p[0] + "__" + p[1] if len(p) >= 2 else repo_key
            raiz = os.path.join(self.base, carpeta)
            os.makedirs(raiz, exist_ok=True)
            # Crear 1 skill genérica
            d = os.path.join(raiz, "skill-generica")
            os.makedirs(d, exist_ok=True)
            with open(os.path.join(d, "SKILL.md"), "w", encoding="utf-8") as f: f.write("# test\n")

        skills = [{"repo": r, "claude": "skill"} for r in seleccion_real.get("repos_pequenos_enteros", [])]
        for repo_key in seleccion_real.get("colecciones_grandes", {}):
            skills.append({"repo": repo_key, "claude": "skill"})

        skills_filtrados = S.filtrar_por_politica(skills, seleccion_real)
        plan = S.planificar(skills_filtrados, set(), {}, self.casa, self.base, seleccion_real, candidatas=candidatas_real)

        por_ide = {}
        for a in plan:
            por_ide[a["ide"]] = por_ide.get(a["ide"], 0) + 1
        for ide in S.IDES:
            self.assertLessEqual(por_ide.get(ide, 0), 60,
                f"IDE {ide} supera el tope de 60: tiene {por_ide.get(ide, 0)}")


RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

if __name__ == "__main__": unittest.main()