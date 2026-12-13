# -*- coding: utf-8 -*-
"""Pruebas de skills_1213 (LIB1213D). Todo sobre carpetas temporales: ni red,
ni ssh, ni la casa real. Se prueba la planificación en seco, que --aplicar
crea los cuatro enlaces sin pisar, que nunca se enlazan excluidas ni
revisar, la derivación de la ruta del clon y la colisión de nombres.
Prueba también la política de selección: repos pequeños enteros, colecciones
grandes solo lista blanca por rol, límites por IDE, prioridad repos pequeños
primero, colecciones por orden de roles, --espejo-mac.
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


def _candidatas_minima():
    """Candidatas mínimas para tests."""
    return {
        "colecciones": {
            "grande/coleccion": {
                "total_skills": 1000,
                "candidatas_por_rol": {
                    "escritor-codigo": [
                        {"nombre": "skill-permitido", "ruta": "skills/skill-permitido", "desc": "desc"},
                        {"nombre": "otro-permitido", "ruta": "skills/otro-permitido", "desc": "desc"},
                        {"nombre": "skill-no-permitido", "ruta": "skills/skill-no-permitido", "desc": "desc"},
                    ],
                    "revisor": [
                        {"nombre": "skill-revisor", "ruta": "skills/skill-revisor", "desc": "desc"},
                    ],
                }
            },
            "otra/coleccion": {
                "total_skills": 500,
                "candidatas_por_rol": {
                    "escritor-codigo": [
                        {"nombre": "skill-a", "ruta": "skills/skill-a", "desc": "desc"},
                        {"nombre": "skill-b", "ruta": "skills/skill-b", "desc": "desc"},
                    ],
                }
            }
        }
    }


def _seleccion_con_repo_pequeno(repo_pequeno: str):
    """Política de prueba con un repo pequeño específico."""
    return {
        "repos_pequenos_enteros": [repo_pequeno],
        "colecciones_grandes": {},
        "excluidos_duplicados": ["mattpocock/skills"],
        "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
    }


def _seleccion_con_coleccion(repo_coleccion: str, lista_blanca: dict):
    """Política de prueba con una colección grande específica."""
    return {
        "repos_pequenos_enteros": [],
        "colecciones_grandes": {
            repo_coleccion: {
                "total_skills": 1000,
                "lista_blanca": lista_blanca
            }
        },
        "excluidos_duplicados": ["mattpocock/skills"],
        "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
    }


def _candidatas_con_coleccion(repo_coleccion: str, candidatas_por_rol: dict):
    """Candidatas con una colección específica."""
    return {
        "colecciones": {
            repo_coleccion: {
                "total_skills": 1000,
                "candidatas_por_rol": candidatas_por_rol
            }
        }
    }


class Skills1213(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory(); self.addCleanup(self.td.cleanup)
        self.tmp = self.td.name; self.casa = os.path.join(self.tmp, "casa")
        self.base = os.path.join(self.tmp, "arsenal", "repos-1213")
        os.makedirs(self.casa); os.makedirs(self.base)
        self.candidatas = _candidatas_minima()

    def _plan(self, paquetes, registro, seleccion, candidatas, excluidas=None, revisar=None, rol=None, espejo_mac=False):
        skills, bloq = S.cargar_fichas(_fichas(self.tmp, paquetes, excluidas, revisar))
        return S.planificar(skills, bloq, registro, self.casa, self.base, seleccion, candidatas, rol, espejo_mac)

    # --- Tests de utilidades ---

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
        seleccion = _seleccion_con_repo_pequeno("dueno/vacio")
        self.assertEqual(self._plan([{"repo": "dueno/vacio", "claude": "skill"}], {}, seleccion, self.candidatas)[0], [])

    def test_solo_claude_skill_y_nunca_excluidas_ni_revisar(self):
        for c in ("bueno__skill", "malo__skill", "dudoso__skill"): _repo(self.base, c, [""])
        seleccion = _seleccion_con_repo_pequeno("bueno/skill")
        plan, _, _ = self._plan([
            {"repo": "bueno/skill", "claude": "skill"}, {"repo": "malo/skill", "claude": "skill"},
            {"repo": "dudoso/skill", "claude": "skill"}, {"repo": "otro/pipe", "claude": "mcp"},
            {"repo": "otro/tool", "claude": "no"},
        ], {}, seleccion, self.candidatas, excluidas={"malo/skill": "malo"}, revisar={"dudoso/skill": "dudoso"})
        self.assertEqual(sorted({a["nombre"] for a in plan}), ["skill"])

    def test_nombre_del_enlace_y_colision_de_nombre(self):
        # dos repos pequeños con el mismo nombre: el segundo se salta (choque de nombre se salta)
        _repo(self.base, "repo1__skills", [""])
        _repo(self.base, "repo2__skills", [""])
        seleccion = {
            "repos_pequenos_enteros": ["repo1/skills", "repo2/skills"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        plan, _, _ = self._plan([
            {"repo": "repo1/skills", "claude": "skill"},
            {"repo": "repo2/skills", "claude": "skill"},
        ], {}, seleccion, self.candidatas)
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skills", nombres)
        # Solo 4 enlaces (un repo × 4 IDEs), no 8
        self.assertEqual(len(plan), 4)

    def test_aplicar_crea_los_cuatro_enlaces_y_repetir_no_pisa(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        seleccion = _seleccion_con_repo_pequeno("bueno/buenas")
        plan, _, _ = self._plan([{"repo": "bueno/buenas", "claude": "skill"}], {}, seleccion, self.candidatas)
        self.assertEqual(len(plan), 4)
        self.assertEqual(S.aplicar(plan), {"creados": 4, "omitidos": 0})
        for a in plan:
            self.assertTrue(os.path.islink(a["destino"]), a["destino"])
            with open(os.path.join(a["destino"], "SKILL.md"), encoding="utf-8") as f: self.assertIn("ensayo", f.read())
        self.assertEqual(S.aplicar(plan), {"creados": 0, "omitidos": 4})

    def test_aplicar_no_pisa_lo_existente_con_ese_nombre(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        seleccion = _seleccion_con_repo_pequeno("bueno/buenas")
        ocup = os.path.join(self.casa, ".claude", "skills", "mi-skill"); os.makedirs(ocup)
        with open(os.path.join(ocup, "nota.txt"), "w", encoding="utf-8") as f: f.write("sigue aquí\n")
        plan, _, _ = self._plan([{"repo": "bueno/buenas", "claude": "skill"}], {}, seleccion, self.candidatas)
        self.assertEqual(S.aplicar(plan), {"creados": 3, "omitidos": 1})
        self.assertFalse(os.path.islink(ocup))
        with open(os.path.join(ocup, "nota.txt"), encoding="utf-8") as f: self.assertEqual(f.read(), "sigue aquí\n")

    def test_seco_no_crea_nada_y_lee_registro_jsonl(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        seleccion = _seleccion_con_repo_pequeno("bueno/buenas")
        esperada = os.path.join(self.base, "bueno__buenas"); registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f:
            f.write('{"repo": "bueno/buenas", "ruta": "%s"}\n{"repo": "x/y"}\n\nno-json\n' % esperada)
        plan, _, _ = self._plan([{"repo": "bueno/buenas", "claude": "skill"}], {"bueno/buenas": esperada}, seleccion, self.candidatas)
        self.assertEqual(len(plan), 4)
        for a in plan: self.assertFalse(os.path.lexists(a["destino"]))
        self.assertEqual(S.leer_registro(registro)["bueno/buenas"], esperada)
        self.assertEqual(S.leer_registro(self.base + "/no-existe.jsonl"), {})

    def test_main_seco_y_aplicar(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        seleccion = _seleccion_con_repo_pequeno("bueno/buenas")
        fichas = _fichas(self.tmp, [{"repo": "bueno/buenas", "claude": "skill"}])
        registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f: f.write('{"repo": "bueno/buenas"}\n')
        args = ["--fichas", fichas, "--registro", registro, "--base", self.base, "--casa", self.casa, "--seleccion", os.path.join(self.tmp, "seleccion.json")]
        # Escribir selección temporal
        with open(os.path.join(self.tmp, "seleccion.json"), "w", encoding="utf-8") as f: json.dump(seleccion, f)
        with contextlib.redirect_stdout(io.StringIO()) as sal: self.assertEqual(S.main(args), 0)
        self.assertIn("EN SECO", sal.getvalue())
        self.assertFalse(os.path.lexists(os.path.join(self.casa, ".claude", "skills", "mi-skill")))
        with contextlib.redirect_stdout(io.StringIO()) as sal: self.assertEqual(S.main(args + ["--aplicar"]), 0)
        self.assertIn("creados 4", sal.getvalue())
        self.assertTrue(os.path.islink(os.path.join(self.casa, ".claude", "skills", "mi-skill")))

    # --- Tests de política de selección ---

    def test_filtrar_repo_pequeno_entra_entero(self):
        """Repo en repos_pequenos_enteros pasa sin filtrar skills (entran todas)."""
        _repo(self.base, "bueno__pequeno", ["skill-1", "skill-2", "skill-3"])
        seleccion = _seleccion_con_repo_pequeno("bueno/pequeno")
        plan, _, conteo_repo = self._plan([{"repo": "bueno/pequeno", "claude": "skill"}], {}, seleccion, self.candidatas)
        # 3 skills × 4 IDEs = 12 enlaces
        self.assertEqual(len(plan), 12)
        self.assertEqual(conteo_repo.get("bueno/pequeno", 0), 12)

    def test_filtrar_excluidos_duplicados_se_saltan(self):
        """mattpocock/skills está en excluidos_duplicados y no se enlaza."""
        _repo(self.base, "mattpocock__skills", ["skill-1"])
        seleccion = _seleccion_con_repo_pequeno("mattpocock/skills")
        plan, _, _ = self._plan([{"repo": "mattpocock/skills", "claude": "skill"}], {}, seleccion, self.candidatas)
        self.assertEqual(len(plan), 0)

    def test_coleccion_grande_solo_lista_blanca(self):
        """Colección grande solo permite skills en lista blanca del rol."""
        _repo(self.base, "grande__coleccion", ["skills/skill-permitido", "skills/otro-permitido", "skills/skill-no-permitido"])
        seleccion = _seleccion_con_coleccion("grande/coleccion", {
            "escritor-codigo": ["skill-permitido", "otro-permitido"],
            "revisor": ["skill-revisor"],
        })
        plan, _, _ = self._plan([{"repo": "grande/coleccion", "claude": "skill"}], {}, seleccion, self.candidatas, rol="escritor-codigo")
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-permitido", nombres)
        self.assertIn("otro-permitido", nombres)
        self.assertNotIn("skill-no-permitido", nombres)

    def test_repo_grande_no_clasificado_aporta_cero(self):
        """Repo con >15 skills que NO está en colecciones_grandes aporta 0."""
        _repo(self.base, "grande__sinclasif", [f"skill-{i}" for i in range(20)])
        # No está en repos_pequenos_enteros ni en colecciones_grandes
        seleccion = {"repos_pequenos_enteros": [], "colecciones_grandes": {}, "excluidos_duplicados": [], "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}}
        plan, _, _ = self._plan([{"repo": "grande/sinclasif", "claude": "skill"}], {}, seleccion, self.candidatas)
        self.assertEqual(len(plan), 0)

    def test_limite_por_ide_60(self):
        """No se superan 60 skills por IDE."""
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 5}
        }
        candidatas = {"colecciones": {}}
        _repo(self.base, "muchos__skills", [f"skill-{i}" for i in range(10)])
        skills = [{"repo": "muchos/skills", "claude": "skill"}]
        plan, conteo_ide, _ = S.planificar(skills, set(), {}, self.casa, self.base, seleccion, candidatas)
        for ide in S.IDES:
            self.assertLessEqual(conteo_ide.get(ide, 0), 5)

    def test_prioridad_repos_pequenos_antes_colecciones(self):
        """Repos pequeños entran antes que colecciones cuando el tope aprieta."""
        seleccion = {
            "repos_pequenos_enteros": ["pequeno/repo"],
            "colecciones_grandes": {
                "grande/coleccion": {
                    "total_skills": 1000,
                    "lista_blanca": {"escritor-codigo": ["skill-c"]}
                }
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 2}
        }
        candidatas = {
            "colecciones": {
                "grande/coleccion": {
                    "total_skills": 1000,
                    "candidatas_por_rol": {
                        "escritor-codigo": [{"nombre": "skill-c", "ruta": "skills/skill-c", "desc": "d"}]
                    }
                }
            }
        }
        _repo(self.base, "pequeno__repo", ["skill-p1", "skill-p2"])
        _repo(self.base, "grande__coleccion", ["skills/skill-c"])
        
        skills = [
            {"repo": "pequeno/repo", "claude": "skill"},
            {"repo": "grande/coleccion", "claude": "skill"},
        ]
        plan, _, _ = S.planificar(skills, set(), {}, self.casa, self.base, seleccion, candidatas, rol="escritor-codigo")
        
        # Con tope 2 por IDE, deben entrar las 2 del repo pequeño (prioridad 0)
        # y 0 de la colección (prioridad 1)
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-p1", nombres)
        self.assertIn("skill-p2", nombres)
        self.assertNotIn("skill-c", nombres)

    def test_orden_colecciones_por_rol(self):
        """Colecciones se llenan por orden de roles."""
        _repo(self.base, "grande__coleccion", ["skills/skill-permitido", "skills/otro-permitido"])
        _repo(self.base, "otra__coleccion", ["skills/skill-a", "skills/skill-b"])
        
        seleccion = _seleccion_con_coleccion("grande/coleccion", {"escritor-codigo": ["skill-permitido", "otro-permitido"]})
        # Añade segunda colección
        seleccion["colecciones_grandes"]["otra/coleccion"] = {"total_skills": 500, "lista_blanca": {"escritor-codigo": ["skill-a", "skill-b"]}}
        candidatas = _candidatas_con_coleccion("grande/coleccion", {"escritor-codigo": [
            {"nombre": "skill-permitido", "ruta": "skills/skill-permitido", "desc": "d"},
            {"nombre": "otro-permitido", "ruta": "skills/otro-permitido", "desc": "d"},
        ]})
        candidatas["colecciones"]["otra/coleccion"] = {"total_skills": 500, "candidatas_por_rol": {"escritor-codigo": [
            {"nombre": "skill-a", "ruta": "skills/skill-a", "desc": "d"},
            {"nombre": "skill-b", "ruta": "skills/skill-b", "desc": "d"},
        ]}}
        
        plan, _, _ = self._plan([
            {"repo": "grande/coleccion", "claude": "skill"},
            {"repo": "otra/coleccion", "claude": "skill"},
        ], {}, seleccion, candidatas, rol="escritor-codigo")
        
        # Verifica que ambas colecciones aparecen (hasta límite 60)
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-permitido", nombres)
        self.assertIn("otro-permitido", nombres)
        self.assertIn("skill-a", nombres)
        self.assertIn("skill-b", nombres)

    def test_choque_nombre_se_salta(self):
        """Choque de nombre entre repos se salta el segundo."""
        _repo(self.base, "repo1__a", ["skill-x"])
        _repo(self.base, "repo2__b", ["skill-x"])
        seleccion = {
            "repos_pequenos_enteros": ["repo1/a", "repo2/b"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        plan, _, _ = self._plan([
            {"repo": "repo1/a", "claude": "skill"},
            {"repo": "repo2/b", "claude": "skill"},
        ], {}, seleccion, self.candidatas)
        # Solo debe aparecer una vez skill-x (4 IDEs × 1 skill)
        count = sum(1 for a in plan if a["nombre"] == "skill-x")
        self.assertEqual(count, 4)

    def test_mattpocock_nunca_incluido(self):
        """mattpocock/skills nunca se incluye aunque esté en fichas."""
        _repo(self.base, "mattpocock__skills", ["skill-1"])
        seleccion = _seleccion_con_repo_pequeno("mattpocock/skills")
        plan, _, _ = self._plan([{"repo": "mattpocock/skills", "claude": "skill"}], {}, seleccion, self.candidatas)
        self.assertEqual(len(plan), 0)

    def test_excluidas_revisar_nunca_incluidas(self):
        """Repos en excluidas o revisar nunca se incluyen."""
        _repo(self.base, "malo__repo", ["skill-1"])
        _repo(self.base, "dudoso__repo", ["skill-2"])
        seleccion = _seleccion_con_repo_pequeno("bueno/repo")  # repo dummy
        plan, _, _ = self._plan([
            {"repo": "malo/repo", "claude": "skill"},
            {"repo": "dudoso/repo", "claude": "skill"},
        ], {}, seleccion, self.candidatas, excluidas={"malo/repo": "malo"}, revisar={"dudoso/repo": "dudoso"})
        self.assertEqual(len(plan), 0)

    def test_todas_lista_blanca_existen_en_candidatas(self):
        """TODO nombre de la lista blanca existe en candidatas_por_rol del mismo repo y rol."""
        # Usa la selección real del proyecto
        raiz = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        with open(os.path.join(raiz, "config", "skills-seleccion-1213.json"), encoding="utf-8") as f:
            seleccion_real = json.load(f)
        with open(os.path.join(raiz, "config", "skills-candidatas-1213.json"), encoding="utf-8") as f:
            candidatas_real = json.load(f)
        
        for repo, coleccion in seleccion_real.get("colecciones_grandes", {}).items():
            self.assertIn(repo, candidatas_real.get("colecciones", {}), f"Colección {repo} no existe en candidatas")
            for rol, skills_blanca in coleccion.get("lista_blanca", {}).items():
                candidatas_rol = [c["nombre"] for c in candidatas_real["colecciones"][repo]["candidatas_por_rol"].get(rol, [])]
                for skill in skills_blanca:
                    self.assertIn(skill, candidatas_rol, f"Skill {skill} de {repo} rol {rol} no existe en candidatas")

    def test_claves_colecciones_grandes_existen_en_candidatas(self):
        """Toda clave de colecciones_grandes existe en candidatas."""
        raiz = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        with open(os.path.join(raiz, "config", "skills-seleccion-1213.json"), encoding="utf-8") as f:
            seleccion_real = json.load(f)
        with open(os.path.join(raiz, "config", "skills-candidatas-1213.json"), encoding="utf-8") as f:
            candidatas_real = json.load(f)
        
        for repo in seleccion_real.get("colecciones_grandes", {}):
            self.assertIn(repo, candidatas_real.get("colecciones", {}), f"Colección {repo} no existe en candidatas")

    def test_espejo_mac_lista_rsync(self):
        """--espejo-mac lista comandos rsync a ~/.starseed/skills-1213/."""
        _repo(self.base, "bueno__pequeno", ["mi-skill"])
        seleccion = _seleccion_con_repo_pequeno("bueno/pequeno")
        plan, _, _ = self._plan([{"repo": "bueno/pequeno", "claude": "skill"}], {}, seleccion, self.candidatas, espejo_mac=True)
        # Verifica que los orígenes apuntan al espejo
        for a in plan:
            self.assertIn(".starseed/skills-1213", a["origen"])
            self.assertIn("bueno__pequeno", a["origen"])

    def test_espejo_mac_rsync_y_enlaza(self):
        """Con --espejo-mac --aplicar ejecuta rsync y enlaza desde el espejo."""
        _repo(self.base, "bueno__pequeno", ["mi-skill"])
        seleccion = _seleccion_con_repo_pequeno("bueno/pequeno")
        registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f: f.write('{"repo": "bueno/pequeno"}\n')
        
        fichas = _fichas(self.tmp, [{"repo": "bueno/pequeno", "claude": "skill"}])
        args = ["--fichas", fichas, "--registro", registro, "--base", self.base, "--casa", self.casa, "--seleccion", os.path.join(self.tmp, "seleccion.json"), "--espejo-mac", "--aplicar"]
        with open(os.path.join(self.tmp, "seleccion.json"), "w", encoding="utf-8") as f: json.dump(seleccion, f)
        
        with contextlib.redirect_stdout(io.StringIO()) as sal:
            self.assertEqual(S.main(args), 0)
        
        salida = sal.getvalue()
        self.assertIn("rsync", salida)
        self.assertIn("creados", salida)
        
        # Verifica que el enlace apunta al espejo
        enlace = os.path.join(self.casa, ".claude", "skills", "mi-skill")
        self.assertTrue(os.path.islink(enlace))
        self.assertIn(".starseed/skills-1213", os.path.realpath(enlace))

    def test_informe_final_contiene_totales(self):
        """El informe final muestra totales por IDE y por repo."""
        _repo(self.base, "bueno__pequeno", ["skill-1", "skill-2"])
        _repo(self.base, "grande__coleccion", ["skills/skill-permitido"])
        
        seleccion = _seleccion_con_repo_pequeno("bueno/pequeno")
        seleccion["colecciones_grandes"]["grande/coleccion"] = {"total_skills": 1000, "lista_blanca": {"escritor-codigo": ["skill-permitido"]}}
        candidatas = _candidatas_con_coleccion("grande/coleccion", {"escritor-codigo": [{"nombre": "skill-permitido", "ruta": "skills/skill-permitido", "desc": "d"}]})
        
        plan, conteo_ide, conteo_repo = self._plan([
            {"repo": "bueno/pequeno", "claude": "skill"},
            {"repo": "grande/coleccion", "claude": "skill"},
        ], {}, seleccion, candidatas, rol="escritor-codigo")
        
        # Verifica estructura del informe
        self.assertIn("bueno/pequeno", conteo_repo)
        self.assertIn("grande/coleccion", conteo_repo)
        for ide in S.IDES:
            self.assertIn(ide, conteo_ide)

    def test_rol_filtrado_funciona(self):
        """Filtrar por rol solo trae skills de ese rol."""
        _repo(self.base, "grande__coleccion", ["skills/skill-permitido", "skills/skill-revisor"])
        seleccion = _seleccion_con_coleccion("grande/coleccion", {
            "escritor-codigo": ["skill-permitido"],
            "revisor": ["skill-revisor"],
        })
        plan, _, _ = self._plan([{"repo": "grande/coleccion", "claude": "skill"}], {}, seleccion, self.candidatas, rol="escritor-codigo")
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-permitido", nombres)
        self.assertNotIn("skill-revisor", nombres)
        
        plan2, _, _ = self._plan([{"repo": "grande/coleccion", "claude": "skill"}], {}, seleccion, self.candidatas, rol="revisor")
        nombres2 = {a["nombre"] for a in plan2}
        self.assertIn("skill-revisor", nombres2)
        self.assertNotIn("skill-permitido", nombres2)

    def test_coleccion_usa_ruta_candidata(self):
        """En colecciones se usa la 'ruta' de candidatas para resolver subcarpetas."""
        # Crea estructura con subcarpetas
        _repo(self.base, "grande__coleccion", ["skills/skill-permitido", "otra/skill-permitido"])
        # Elimina el SKILL.md de la ruta principal para forzar uso de ruta candidata
        os.remove(os.path.join(self.base, "grande__coleccion", "skills", "skill-permitido", "SKILL.md"))
        
        seleccion = _seleccion_con_coleccion("grande/coleccion", {"escritor-codigo": ["skill-permitido"]})
        plan, _, _ = self._plan([{"repo": "grande/coleccion", "claude": "skill"}], {}, seleccion, self.candidatas, rol="escritor-codigo")
        # Debe encontrar el skill en 'otra/skill-permitido' via ruta candidata
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-permitido", nombres)


if __name__ == "__main__": unittest.main()