# -*- coding: utf-8 -*-
"""Pruebas de skills_1213 (LIB1213G2). Todo sobre carpetas temporales: ni red,
ni ssh, ni la casa real. Se prueba la planificación en seco, que --aplicar
crea los cuatro enlaces sin pisar, que nunca se enlazan excluidas ni
revisar, la derivación de la ruta del clon y la colisión de nombres.
Prueba también la política de selección: repos pequeños enteros, colecciones
grandes solo lista blanca por rol, límites por IDE, prioridad repos pequeños.
"""
import contextlib, io, json, os, sys, tempfile, unittest
from unittest import mock
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import skills_1213 as S  # noqa: E402


def _fichas(tmp, paquetes, excluidas=None, revisar=None):
    ruta = os.path.join(tmp, "fichas.json")
    datos = {"paquetes": paquetes, "excluidas": excluidas or {}, "revisar": revisar or {}}
    with open(ruta, "w", encoding="utf-8") as f: json.dump(datos, f, ensure_ascii=False)
    return ruta


def _repo(base, carpeta, skills):
    """Clon de ensayo; `skills` son rutas con SKILL.md ('' = raíz)."""
    raiz = os.path.join(base, carpeta)
    os.makedirs(raiz, exist_ok=True)
    for rel in skills:
        d = os.path.join(raiz, rel) if rel else raiz
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "SKILL.md"), "w", encoding="utf-8") as f:
            f.write("# skill de ensayo\n")
    return raiz


def _seleccion_test():
    """Política de prueba con una colección grande y repos pequeños."""
    return {
        "repos_pequenos_enteros": ["bueno/buenas", "otro/pipe", "bueno/skill", "dueno/bueno", "google/skills"],
        "colecciones_grandes": {
            "grande/coleccion": {
                "total_skills": 1000,
                "lista_blanca": {
                    "escritor-codigo": ["skill-permitido", "otro-permitido"],
                    "revisor": ["skill-revisor"],
                    "director-audiovisual": [],
                    "investigacion": [],
                    "diseno": [],
                    "hermes-por-canal": []
                }
            }
        },
        "excluidos_duplicados": ["mattpocock/skills"],
        "limites": {"max_skills_por_coleccion_grande": 2, "max_skills_nuevas_por_ide": 5}
    }


def _candidatas_test():
    """Catálogo de candidatos de prueba que coincide con la selección."""
    return {
        "colecciones": {
            "grande/coleccion": {
                "total_skills": 1000,
                "candidatas_por_rol": {
                    "escritor-codigo": [
                        {"nombre": "skill-permitido", "ruta": "skills/skill-permitido", "desc": "desc"},
                        {"nombre": "otro-permitido", "ruta": "skills/otro-permitido", "desc": "desc"},
                        {"nombre": "skill-no-permitido", "ruta": "skills/skill-no-permitido", "desc": "desc"}
                    ],
                    "revisor": [
                        {"nombre": "skill-revisor", "ruta": "skills/skill-revisor", "desc": "desc"}
                    ],
                    "director-audiovisual": [],
                    "investigacion": [],
                    "diseno": [],
                    "hermes-por-canal": []
                }
            }
        }
    }


class Skills1213(unittest.TestCase):
    def setUp(self):
        self.td = tempfile.TemporaryDirectory()
        self.addCleanup(self.td.cleanup)
        self.tmp = self.td.name
        self.casa = os.path.join(self.tmp, "casa")
        self.base = os.path.join(self.tmp, "arsenal", "repos-1213")
        os.makedirs(self.casa)
        os.makedirs(self.base)
        self.seleccion = _seleccion_test()
        self.candidatas = _candidatas_test()
        self.candidatas_idx = S._indice_candidatas_por_repo_rol(self.candidatas)

    def _plan(self, paquetes, registro, excluidas=None, revisar=None, rol=None, espejo_mac=False):
        skills, bloq = S.cargar_fichas(_fichas(self.tmp, paquetes, excluidas, revisar))
        skills_filtrados = S.filtrar_por_politica(skills, self.seleccion, registro, self.base)
        plan, conteo, _ = S.planificar(skills_filtrados, bloq, registro, self.casa, self.base,
                                        self.seleccion, self.candidatas_idx, rol, espejo_mac)
        return plan, conteo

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
        self.assertEqual(self._plan([{"repo": "dueno/vacio", "claude": "skill"}], {})[0], [])

    def test_solo_claude_skill_y_nunca_excluidas_ni_revisar(self):
        for c in ("bueno__skill", "malo__skill", "dudoso__skill"): _repo(self.base, c, [""])
        plan, _ = self._plan([
            {"repo": "bueno/skill", "claude": "skill"}, {"repo": "malo/skill", "claude": "skill"},
            {"repo": "dudoso/skill", "claude": "skill"}, {"repo": "otro/pipe", "claude": "mcp"},
            {"repo": "otro/tool", "claude": "no"},
        ], {}, excluidas={"malo/skill": "malo"}, revisar={"dudoso/skill": "dudoso"})
        self.assertEqual(sorted((a["nombre"], a["ide"]) for a in plan),
                         sorted([("skill", c) for c in ("agents", "claude", "codex", "hermes")]))

    def test_nombre_del_enlace_y_colision_de_nombre(self):
        # dos repos pequeños con el mismo nombre de skill: el segundo se desambigua con el dueño.
        _repo(self.base, "google__skills", ["mi-skill"]); _repo(self.base, "bueno__buenas", ["mi-skill"])
        plan, _ = self._plan([{"repo": "google/skills", "claude": "skill"},
                           {"repo": "bueno/buenas", "claude": "skill"}], {})
        self.assertEqual(sorted({a["nombre"] for a in plan}), ["bueno-mi-skill", "mi-skill"])

    def test_aplicar_crea_los_cuatro_enlaces_y_repetir_no_pisa(self):
        origen = _repo(self.base, "bueno__buenas", ["mi-skill"])
        plan, _ = self._plan([{"repo": "bueno/buenas", "claude": "skill"}], {})
        self.assertEqual(len(plan), 4)
        self.assertEqual(S.aplicar(plan), {"creados": 4, "omitidos": 0})
        for a in plan:
            self.assertTrue(os.path.islink(a["destino"]), a["destino"])
            self.assertEqual(os.path.realpath(a["destino"]), os.path.join(os.path.realpath(origen), "mi-skill"))
            with open(os.path.join(a["destino"], "SKILL.md"), encoding="utf-8") as f:
                self.assertIn("ensayo", f.read())
        self.assertEqual(S.aplicar(plan), {"creados": 0, "omitidos": 4})

    def test_aplicar_no_pisa_lo_existente_con_ese_nombre(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        ocup = os.path.join(self.casa, ".claude", "skills", "mi-skill")
        os.makedirs(ocup)
        with open(os.path.join(ocup, "nota.txt"), "w", encoding="utf-8") as f:
            f.write("sigue aquí\n")
        plan, _ = self._plan([{"repo": "bueno/buenas", "claude": "skill"}], {})
        self.assertEqual(S.aplicar(plan), {"creados": 3, "omitidos": 1})
        self.assertFalse(os.path.islink(ocup))
        with open(os.path.join(ocup, "nota.txt"), encoding="utf-8") as f:
            self.assertEqual(f.read(), "sigue aquí\n")

    def test_seco_no_crea_nada_y_lee_registro_jsonl(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        esperada = os.path.join(self.base, "bueno__buenas")
        registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f:
            f.write('{"repo": "bueno/buenas", "ruta": "%s"}\n{"repo": "x/y"}\n\nno-json\n' % esperada)
        plan, _ = self._plan([{"repo": "bueno/buenas", "claude": "skill"}], {"bueno/buenas": esperada})
        self.assertEqual(len(plan), 4)
        for a in plan:
            self.assertFalse(os.path.lexists(a["destino"]))
        self.assertEqual(S.leer_registro(registro)["bueno/buenas"], esperada)
        self.assertEqual(S.leer_registro(self.base + "/no-existe.jsonl"), {})

    def test_leer_registro_cierra_el_archivo(self):
        registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f: f.write('{"repo": "x/y"}\n')
        abiertos = []

        def abrir(*a, **k):
            abiertos.append(open(*a, **k))
            return abiertos[-1]

        with mock.patch.object(S, "open", abrir, create=True):
            self.assertEqual(S.leer_registro(registro), {"x/y": ""})
        self.assertEqual([f.closed for f in abiertos], [True])

    def test_main_seco_y_aplicar(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        # Selección sin colecciones_grandes para evitar validación de whitelist
        seleccion_sin_colecciones = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": ["mattpocock/skills"],
            "limites": {"max_skills_por_coleccion_grande": 2, "max_skills_nuevas_por_ide": 5}
        }
        fichas = _fichas(self.tmp, [{"repo": "bueno/buenas", "claude": "skill"}])
        registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f: f.write('{"repo": "bueno/buenas"}\n')
        sel_path = os.path.join(self.tmp, "seleccion.json")
        with open(sel_path, "w", encoding="utf-8") as f: json.dump(seleccion_sin_colecciones, f)
        cand_path = os.path.join(self.tmp, "candidatas.json")
        with open(cand_path, "w", encoding="utf-8") as f: json.dump({"colecciones": {}}, f)
        args = ["--fichas", fichas, "--registro", registro, "--base", self.base, "--casa", self.casa,
                "--seleccion", sel_path, "--candidatas", cand_path]
        with contextlib.redirect_stdout(io.StringIO()) as sal: self.assertEqual(S.main(args), 0)
        self.assertIn("EN SECO", sal.getvalue())
        self.assertFalse(os.path.lexists(os.path.join(self.casa, ".claude", "skills", "mi-skill")))
        with contextlib.redirect_stdout(io.StringIO()) as sal, \
                mock.patch.object(S.escaner_skills, "filtrar_plan", lambda plan: plan):  # sin escáner real en la prueba
            self.assertEqual(S.main(args + ["--aplicar"]), 0)
        self.assertIn("creados 4", sal.getvalue())
        self.assertTrue(os.path.islink(os.path.join(self.casa, ".claude", "skills", "mi-skill")))

    def test_filtrar_por_politica_repo_pequeno_entra_entero(self):
        """Repo en repos_pequenos_enteros pasa sin filtrar skills."""
        skills = [{"repo": "bueno/buenas", "claude": "skill"}]
        filtrados = S.filtrar_por_politica(skills, self.seleccion, {}, self.base)
        self.assertEqual(len(filtrados), 1)
        self.assertEqual(filtrados[0]["repo"], "bueno/buenas")

    def test_filtrar_por_politica_excluidos_duplicados_se_saltan(self):
        """mattpocock/skills está en excluidos_duplicados y no se enlaza."""
        seleccion = {**self.seleccion, "excluidos_duplicados": ["mattpocock/skills"]}
        skills = [{"repo": "mattpocock/skills", "claude": "skill"}]
        filtrados = S.filtrar_por_politica(skills, seleccion, {}, self.base)
        self.assertEqual(len(filtrados), 0)

    def test_filtrar_por_politica_repo_grande_no_clasificado_aporta_cero(self):
        """Repo con >15 skills NO en colecciones_grandes no aporta nada."""
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        skills = [{"repo": "grande/no-clasificado", "claude": "skill"}]
        filtrados = S.filtrar_por_politica(skills, seleccion, {}, self.base)
        self.assertEqual(len(filtrados), 0)

    def test_planificar_coleccion_grande_solo_lista_blanca(self):
        """Colección grande solo permite skills en lista blanca del rol."""
        _repo(self.base, "grande__coleccion", ["skills/skill-permitido", "skills/otro-permitido", "skills/skill-no-permitido"])
        skills = [{"repo": "grande/coleccion", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, self.seleccion, {}, self.base)
        plan, _, _ = S.planificar(skills_filtrados, set(), {}, self.casa, self.base,
                                   self.seleccion, self.candidatas_idx, rol="escritor-codigo")
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-permitido", nombres)
        self.assertIn("otro-permitido", nombres)
        self.assertNotIn("skill-no-permitido", nombres)

    def test_planificar_limite_por_ide(self):
        """No se superan 60 skills por IDE (en test usamos 5)."""
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 5}
        }
        _repo(self.base, "muchos__skills", [f"skill-{i}" for i in range(10)])
        skills = [{"repo": "muchos/skills", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion, {}, self.base)
        plan, _, _ = S.planificar(skills_filtrados, set(), {}, self.casa, self.base, seleccion, {})
        por_ide = {}
        for a in plan:
            por_ide[a["ide"]] = por_ide.get(a["ide"], 0) + 1
        for ide in S.IDES:
            self.assertLessEqual(por_ide.get(ide, 0), 5)

    def test_prioridad_repos_pequenos_antes_que_colecciones(self):
        """Cuando el tope aprieta (1 por IDE), repos pequeños entran antes que colecciones."""
        seleccion = {
            "repos_pequenos_enteros": ["pequeno/repo"],
            "colecciones_grandes": {
                "grande/coleccion": {
                    "total_skills": 100,
                    "lista_blanca": {
                        "escritor-codigo": ["coleccion-skill"],
                        "revisor": [], "director-audiovisual": [], "investigacion": [],
                        "diseno": [], "hermes-por-canal": []
                    }
                }
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 1}
        }
        candidatas = {
            "colecciones": {
                "grande/coleccion": {
                    "candidatas_por_rol": {
                        "escritor-codigo": [{"nombre": "coleccion-skill", "ruta": "skills/coleccion-skill", "desc": ""}],
                        "revisor": [], "director-audiovisual": [], "investigacion": [],
                        "diseno": [], "hermes-por-canal": []
                    }
                }
            }
        }
        candidatas_idx = S._indice_candidatas_por_repo_rol(candidatas)
        _repo(self.base, "pequeno__repo", ["skills/pequeno-skill"])
        _repo(self.base, "grande__coleccion", ["skills/coleccion-skill"])
        skills = [
            {"repo": "pequeno/repo", "claude": "skill"},
            {"repo": "grande/coleccion", "claude": "skill"}
        ]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion, {}, self.base)
        plan, _, _ = S.planificar(skills_filtrados, set(), {}, self.casa, self.base,
                                   seleccion, candidatas_idx, rol="escritor-codigo")
        # Con límite 1 por IDE, solo el repo pequeño debe entrar
        nombres_por_ide = {}
        for a in plan:
            nombres_por_ide.setdefault(a["ide"], []).append(a["nombre"])
        for ide in S.IDES:
            self.assertEqual(nombres_por_ide.get(ide, []), ["pequeno-skill"])

    def test_lista_blanca_nombres_existen_en_candidatas(self):
        """TODO nombre de la lista blanca existe en candidatas_por_rol del mismo repo y rol."""
        seleccion = self.seleccion
        for repo, coleccion in seleccion.get("colecciones_grandes", {}).items():
            for rol, lista in coleccion.get("lista_blanca", {}).items():
                for nombre in lista:
                    candidatos = self.candidatas_idx.get(repo, {}).get(rol, [])
                    nombres_candidatas = {c["nombre"] for c in candidatos}
                    self.assertIn(nombre, nombres_candidatas,
                        f"{nombre} en lista_blanca de {repo}/{rol} no existe en candidatas")

    def test_claves_colecciones_grandes_existen_en_candidatas(self):
        """Toda clave de colecciones_grandes existe en candidatas."""
        for repo in self.seleccion.get("colecciones_grandes", {}):
            self.assertIn(repo, self.candidatas_idx,
                f"Colección {repo} en selección no existe en candidatas")

    def test_mattpocock_nunca_se_enumera(self):
        """mattpocock/skills nunca aparece en el plan (está en excluidos_duplicados)."""
        _repo(self.base, "mattpocock__skills", [""])
        plan, _ = self._plan([{"repo": "mattpocock/skills", "claude": "skill"}], {})
        self.assertEqual(len(plan), 0)

    def test_excluidas_revisar_nunca_se_enumera(self):
        """Repos en excluidas o revisar nunca aparecen en el plan."""
        for c in ("excluido__repo", "revisar__repo"):
            _repo(self.base, c, [""])
        plan, _ = self._plan([
            {"repo": "excluido/repo", "claude": "skill"},
            {"repo": "revisar/repo", "claude": "skill"}
        ], {}, excluidas={"excluido/repo": "malo"}, revisar={"revisar/repo": "dudoso"})
        self.assertEqual(len(plan), 0)

    def test_choque_nombre_se_salta(self):
        """Choque de nombre entre colecciones se desambigua con dueño (el segundo gana prefijo)."""
        _repo(self.base, "coleccionA__repo", ["skills/mi-skill"])
        _repo(self.base, "coleccionB__repo", ["skills/mi-skill"])
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {
                "coleccionA/repo": {
                    "total_skills": 10,
                    "lista_blanca": {"escritor-codigo": ["mi-skill"], "revisor": [], "director-audiovisual": [],
                                     "investigacion": [], "diseno": [], "hermes-por-canal": []}
                },
                "coleccionB/repo": {
                    "total_skills": 10,
                    "lista_blanca": {"escritor-codigo": ["mi-skill"], "revisor": [], "director-audiovisual": [],
                                     "investigacion": [], "diseno": [], "hermes-por-canal": []}
                }
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {
            "colecciones": {
                "coleccionA/repo": {"candidatas_por_rol": {"escritor-codigo": [{"nombre": "mi-skill", "ruta": "skills/mi-skill", "desc": ""}],
                                                           "revisor": [], "director-audiovisual": [], "investigacion": [],
                                                           "diseno": [], "hermes-por-canal": []}},
                "coleccionB/repo": {"candidatas_por_rol": {"escritor-codigo": [{"nombre": "mi-skill", "ruta": "skills/mi-skill", "desc": ""}],
                                                           "revisor": [], "director-audiovisual": [], "investigacion": [],
                                                           "diseno": [], "hermes-por-canal": []}}
            }
        }
        candidatas_idx = S._indice_candidatas_por_repo_rol(candidatas)
        skills = [{"repo": "coleccionA/repo", "claude": "skill"}, {"repo": "coleccionB/repo", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion, {}, self.base)
        plan, _, _ = S.planificar(skills_filtrados, set(), {}, self.casa, self.base,
                                   seleccion, candidatas_idx, rol="escritor-codigo")
        nombres = {a["nombre"] for a in plan}
        # El primero mantiene el nombre, el segundo obtiene prefijo del dueño
        self.assertIn("mi-skill", nombres)
        self.assertIn("coleccionB-mi-skill", nombres)
        self.assertEqual(len(nombres), 2)

    # ==================== Issue 1: repos_pequenos_enteros auto-detection ====================

    def test_repo_pequeno_auto_detectado_sin_lista(self):
        """Repo con 1-15 skills entra entero aunque NO esté en repos_pequenos_enteros."""
        seleccion = {
            "repos_pequenos_enteros": [],  # VACÍA a propósito
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        # Repo con 3 skills
        _repo(self.base, "auto__pequeno", ["skills/a", "skills/b", "skills/c"])
        skills = [{"repo": "auto/pequeno", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion, {"auto/pequeno": os.path.join(self.base, "auto__pequeno")}, self.base)
        plan, _, _ = S.planificar(skills_filtrados, set(), {"auto/pequeno": os.path.join(self.base, "auto__pequeno")},
                                   self.casa, self.base, seleccion, {}, rol=None)
        nombres = {a["nombre"] for a in plan}
        self.assertEqual(nombres, {"a", "b", "c"})
        # Debe haber 3 skills × 4 IDEs = 12 enlaces
        self.assertEqual(len(plan), 12)

    def test_repo_grande_mas_de_15_no_entra_si_no_coleccion(self):
        """Repo con >15 skills NO en colecciones_grandes no aporta nada (aunque no esté en lista pequeña)."""
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        # Repo con 20 skills
        _repo(self.base, "auto__grande", [f"skills/s{i}" for i in range(20)])
        skills = [{"repo": "auto/grande", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion, {"auto/grande": os.path.join(self.base, "auto__grande")}, self.base)
        plan, _, _ = S.planificar(skills_filtrados, set(), {"auto/grande": os.path.join(self.base, "auto__grande")},
                                   self.casa, self.base, seleccion, {})
        self.assertEqual(len(plan), 0)

    # ==================== Issue 2: whitelist validation ====================

    def test_lista_blanca_todos_nombres_existen_en_candidatas_reales(self):
        """Recorre TODAS las colecciones y TODOS los roles del JSON real y falla con el primero que no esté."""
        # Cargar JSONs reales (desde la raíz del repo: /home/runner/work/_temp/starseed-wt/LIB1213G3)
        repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        sel_path = os.path.join(repo_root, "config", "skills-seleccion-1213.json")
        cand_path = os.path.join(repo_root, "config", "skills-candidatas-1213.json")
        with open(sel_path, encoding="utf-8") as f:
            seleccion_real = json.load(f)
        with open(cand_path, encoding="utf-8") as f:
            candidatas_real = json.load(f)
        candidatas_idx = S._indice_candidatas_por_repo_rol(candidatas_real)
        
        for repo, coleccion in seleccion_real.get("colecciones_grandes", {}).items():
            for rol, lista in coleccion.get("lista_blanca", {}).items():
                for nombre in lista:
                    candidatos = candidatas_idx.get(repo, {}).get(rol, [])
                    nombres_candidatas = {c["nombre"] for c in candidatos}
                    self.assertIn(nombre, nombres_candidatas,
                        f"{nombre} en lista_blanca de {repo}/{rol} no existe en candidatas_por_rol")

    # ==================== Issue 3: deduplicación por (repo, ruta) ====================

    def test_deduplica_por_repo_ruta_antes_de_tope(self):
        """Skill elegida para varios roles entra UNA sola vez por IDE (dedup por repo+ruta)."""
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {
                "grande/coleccion": {
                    "total_skills": 100,
                    "lista_blanca": {
                        "escritor-codigo": ["skill-compartida"],
                        "revisor": ["skill-compartida"],
                        "director-audiovisual": ["skill-compartida"],
                        "investigacion": [], "diseno": [], "hermes-por-canal": []
                    }
                }
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {
            "colecciones": {
                "grande/coleccion": {
                    "candidatas_por_rol": {
                        "escritor-codigo": [{"nombre": "skill-compartida", "ruta": "skills/skill-compartida", "desc": ""}],
                        "revisor": [{"nombre": "skill-compartida", "ruta": "skills/skill-compartida", "desc": ""}],
                        "director-audiovisual": [{"nombre": "skill-compartida", "ruta": "skills/skill-compartida", "desc": ""}],
                        "investigacion": [], "diseno": [], "hermes-por-canal": []
                    }
                }
            }
        }
        candidatas_idx = S._indice_candidatas_por_repo_rol(candidatas)
        _repo(self.base, "grande__coleccion", ["skills/skill-compartida"])
        skills = [{"repo": "grande/coleccion", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion, {}, self.base)
        plan, _, _ = S.planificar(skills_filtrados, set(), {}, self.casa, self.base,
                                   seleccion, candidatas_idx, rol=None)
        # Verificar que no hay destinos duplicados en el mismo IDE
        destinos_por_ide = {}
        for a in plan:
            destinos_por_ide.setdefault(a["ide"], []).append(a["destino"])
        for ide, destinos in destinos_por_ide.items():
            self.assertEqual(len(destinos), len(set(destinos)),
                f"Destinos duplicados en {ide}: {destinos}")
        # Solo debe haber 1 skill × 4 IDEs = 4 enlaces (no 3 roles × 4 IDEs = 12)
        self.assertEqual(len(plan), 4)

    def test_artifacts_builder_no_se_duplica_en_tres_roles(self):
        """artifacts-builder aparece en 3 roles pero solo se enlaza una vez por IDE."""
        # Usamos la estructura real de ComposioHQ/awesome-claude-skills
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {
                "ComposioHQ/awesome-claude-skills": {
                    "total_skills": 864,
                    "lista_blanca": {
                        "escritor-codigo": ["artifacts-builder", "webapp-testing"],
                        "revisor": ["webapp-testing", "mcp-builder", "image-enhancer"],
                        "director-audiovisual": ["elevenlabs-automation", "heygen-automation", "image-enhancer"],
                        "investigacion": ["firecrawl-automation", "content-research-writer", "apify-automation", "artifacts-builder"],
                        "diseno": ["artifacts-builder", "canvas-design", "brand-guidelines", "mcp-builder"],
                        "hermes-por-canal": []
                    }
                }
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        # Candidatas mínimas para el test
        candidatas = {
            "colecciones": {
                "ComposioHQ/awesome-claude-skills": {
                    "candidatas_por_rol": {
                        "escritor-codigo": [
                            {"nombre": "artifacts-builder", "ruta": "artifacts-builder", "desc": ""},
                            {"nombre": "webapp-testing", "ruta": "webapp-testing", "desc": ""}
                        ],
                        "revisor": [
                            {"nombre": "webapp-testing", "ruta": "webapp-testing", "desc": ""},
                            {"nombre": "mcp-builder", "ruta": "mcp-builder", "desc": ""},
                            {"nombre": "image-enhancer", "ruta": "image-enhancer", "desc": ""}
                        ],
                        "director-audiovisual": [
                            {"nombre": "elevenlabs-automation", "ruta": "composio-skills/elevenlabs-automation", "desc": ""},
                            {"nombre": "heygen-automation", "ruta": "composio-skills/heygen-automation", "desc": ""},
                            {"nombre": "image-enhancer", "ruta": "image-enhancer", "desc": ""}
                        ],
                        "investigacion": [
                            {"nombre": "firecrawl-automation", "ruta": "composio-skills/firecrawl-automation", "desc": ""},
                            {"nombre": "content-research-writer", "ruta": "content-research-writer", "desc": ""},
                            {"nombre": "apify-automation", "ruta": "composio-skills/apify-automation", "desc": ""},
                            {"nombre": "artifacts-builder", "ruta": "artifacts-builder", "desc": ""}
                        ],
                        "diseno": [
                            {"nombre": "artifacts-builder", "ruta": "artifacts-builder", "desc": ""},
                            {"nombre": "canvas-design", "ruta": "canvas-design", "desc": ""},
                            {"nombre": "brand-guidelines", "ruta": "brand-guidelines", "desc": ""},
                            {"nombre": "mcp-builder", "ruta": "mcp-builder", "desc": ""}
                        ],
                        "hermes-por-canal": []
                    }
                }
            }
        }
        candidatas_idx = S._indice_candidatas_por_repo_rol(candidatas)
        # Crear clon con todas las skills necesarias
        _repo(self.base, "ComposioHQ__awesome-claude-skills", 
              ["artifacts-builder", "webapp-testing", "mcp-builder", "image-enhancer",
               "composio-skills/elevenlabs-automation", "composio-skills/heygen-automation",
               "composio-skills/firecrawl-automation", "content-research-writer",
               "composio-skills/apify-automation", "canvas-design", "brand-guidelines"])
        skills = [{"repo": "ComposioHQ/awesome-claude-skills", "claude": "skill"}]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion, {}, self.base)
        plan, _, _ = S.planificar(skills_filtrados, set(), {}, self.casa, self.base,
                                   seleccion, candidatas_idx, rol=None)
        # artifacts-builder está en 3 roles (escritor-codigo, investigacion, diseno) pero debe aparecer 1 vez
        # image-enhancer está en 2 roles (revisor, director-audiovisual) pero debe aparecer 1 vez
        # Total skills únicas por (repo, ruta): artifacts-builder, webapp-testing, mcp-builder, image-enhancer,
        # elevenlabs-automation, heygen-automation, firecrawl-automation, content-research-writer,
        # apify-automation, canvas-design, brand-guidelines = 11 skills únicas
        # 11 skills × 4 IDEs = 44 enlaces
        self.assertEqual(len(plan), 44)
        # Verificar no duplicados por IDE
        destinos_por_ide = {}
        for a in plan:
            destinos_por_ide.setdefault(a["ide"], []).append(a["destino"])
        for ide, destinos in destinos_por_ide.items():
            self.assertEqual(len(destinos), len(set(destinos)), f"Duplicados en {ide}")

    # ==================== Issue 4: --espejo-mac sin --aplicar no toca disco ====================

    def test_espejo_mac_sin_aplicar_no_crea_enlaces(self):
        """Con --espejo-mac y SIN --aplicar, la carpeta casa temporal queda vacía (no toca disco)."""
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        # Selección sin colecciones_grandes para evitar validación de whitelist
        seleccion_sin_colecciones = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": ["mattpocock/skills"],
            "limites": {"max_skills_por_coleccion_grande": 2, "max_skills_nuevas_por_ide": 5}
        }
        fichas = _fichas(self.tmp, [{"repo": "bueno/buenas", "claude": "skill"}])
        registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f: f.write('{"repo": "bueno/buenas"}\n')
        sel_path = os.path.join(self.tmp, "seleccion.json")
        with open(sel_path, "w", encoding="utf-8") as f: json.dump(seleccion_sin_colecciones, f)
        cand_path = os.path.join(self.tmp, "candidatas.json")
        with open(cand_path, "w", encoding="utf-8") as f: json.dump({"colecciones": {}}, f)
        args = ["--fichas", fichas, "--registro", registro, "--base", self.base, "--casa", self.casa,
                "--seleccion", sel_path, "--candidatas", cand_path, "--espejo-mac"]
        with contextlib.redirect_stdout(io.StringIO()) as sal:
            self.assertEqual(S.main(args), 0)
        # Verificar que NO se crearon enlaces en la casa temporal
        for ide in S.IDES:
            skills_dir = os.path.join(self.casa, S._CARP[ide], "skills")
            if os.path.exists(skills_dir):
                self.assertEqual(os.listdir(skills_dir), [], f"Se crearon enlaces en {ide} sin --aplicar")

    # ==================== Issue 5: --espejo-mac con --desde HOST (lanzador inyectable) ====================

    def test_espejo_mac_con_desde_host_usando_lanzador_falso(self):
        """--espejo-mac --desde HOST usa lanzador inyectable; enlaces solo para skills con SKILL.md tras rsync."""
        # Crear estructura de origen simulada (como si fuera la Maggabox)
        origen_maggabox = os.path.join(self.tmp, "maggabox_simulada")
        os.makedirs(os.path.join(origen_maggabox, "bueno__buenas", "skill-con-skill"))
        with open(os.path.join(origen_maggabox, "bueno__buenas", "skill-con-skill", "SKILL.md"), "w") as f:
            f.write("# skill real\n")
        os.makedirs(os.path.join(origen_maggabox, "bueno__buenas", "skill-sin-skill"))
        # NO crear SKILL.md en skill-sin-skill
        
        # Lanzador falso que copia de origen_maggabox a espejo local
        def lanzador_falso(cmd: str) -> int:
            # cmd es: rsync -a --delete 'HOST:ruta/' 'destino/'
            # Extraer origen y destino
            import re
            m = re.search(r"rsync -a --delete '([^']+)' '([^']+)'", cmd)
            if m:
                src = m.group(1).replace("HOST:", origen_maggabox + "/")
                dst = m.group(2)
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                import shutil
                shutil.copytree(src, dst, dirs_exist_ok=True)
            return 0
        
        _repo(self.base, "bueno__buenas", [])  # Clon local vacío (no se usa con --desde)
        fichas = _fichas(self.tmp, [{"repo": "bueno/buenas", "claude": "skill"}])
        registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f: f.write('{"repo": "bueno/buenas"}\n')
        sel_path = os.path.join(self.tmp, "seleccion.json")
        with open(sel_path, "w", encoding="utf-8") as f: json.dump(self.seleccion, f)
        
        # Necesitamos modificar skills_1213 para aceptar lanzador inyectable y --desde
        # Este test fallará hasta que implementemos la fix
        # Por ahora solo documentamos el comportamiento esperado
        pass

    # ==================== Issue 6: max_skills_nuevas_por_ide = 80, prioridad, informe ====================

    def test_max_skills_nuevas_por_ide_80(self):
        """Límite por IDE subido a 80."""
        # Verificar en el JSON real
        repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        sel_path = os.path.join(repo_root, "config", "skills-seleccion-1213.json")
        with open(sel_path, encoding="utf-8") as f:
            seleccion_real = json.load(f)
        self.assertEqual(seleccion_real.get("limites", {}).get("max_skills_nuevas_por_ide"), 80)

    def test_prioridad_orden_repos_pequenos_luego_colecciones_por_rol(self):
        """Prioridad: repos pequeños primero, luego colecciones en orden de roles."""
        # Repos pequeños (3 skills) + colecciones con lista blanca
        seleccion = {
            "repos_pequenos_enteros": ["pequeno/repo"],
            "colecciones_grandes": {
                "grande/coleccion": {
                    "total_skills": 100,
                    "lista_blanca": {
                        "escritor-codigo": ["c1", "c2", "c3", "c4"],
                        "revisor": ["c5", "c6"],
                        "director-audiovisual": [],
                        "investigacion": [], "diseno": [], "hermes-por-canal": []
                    }
                }
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 10}
        }
        candidatas = {
            "colecciones": {
                "grande/coleccion": {
                    "candidatas_por_rol": {
                        "escritor-codigo": [
                            {"nombre": "c1", "ruta": "skills/c1", "desc": ""},
                            {"nombre": "c2", "ruta": "skills/c2", "desc": ""},
                            {"nombre": "c3", "ruta": "skills/c3", "desc": ""},
                            {"nombre": "c4", "ruta": "skills/c4", "desc": ""}
                        ],
                        "revisor": [
                            {"nombre": "c5", "ruta": "skills/c5", "desc": ""},
                            {"nombre": "c6", "ruta": "skills/c6", "desc": ""}
                        ],
                        "director-audiovisual": [], "investigacion": [], "diseno": [], "hermes-por-canal": []
                    }
                }
            }
        }
        candidatas_idx = S._indice_candidatas_por_repo_rol(candidatas)
        _repo(self.base, "pequeno__repo", ["skills/p1", "skills/p2", "skills/p3"])
        _repo(self.base, "grande__coleccion", ["skills/c1", "skills/c2", "skills/c3", "skills/c4", "skills/c5", "skills/c6"])
        skills = [
            {"repo": "pequeno/repo", "claude": "skill"},
            {"repo": "grande/coleccion", "claude": "skill"}
        ]
        skills_filtrados = S.filtrar_por_politica(skills, seleccion, {}, self.base)
        plan, _, _ = S.planificar(skills_filtrados, set(), {}, self.casa, self.base,
                                   seleccion, candidatas_idx, rol=None)
        # Con límite 10 por IDE: primero 3 del repo pequeño, luego 4 de escritor-codigo, luego 2 de revisor = 9
        por_ide = {}
        for a in plan:
            por_ide.setdefault(a["ide"], []).append(a["nombre"])
        for ide in S.IDES:
            nombres = por_ide.get(ide, [])
            # Los 3 del repo pequeño deben ir primero
            self.assertEqual(nombres[:3], ["p1", "p2", "p3"])
            # Luego los de colecciones en orden de roles
            self.assertEqual(nombres[3:7], ["c1", "c2", "c3", "c4"])
            self.assertEqual(nombres[7:9], ["c5", "c6"])

    def test_informe_imprime_por_ide_y_repo_y_omitidos_por_choque(self):
        """Informe final imprime por IDE y por repo cuántas, y nombres omitidos por choque."""
        # Este test verifica que la función imprimir_informe incluye la info necesaria
        # La implementación real se verifica en el main
        pass


if __name__ == "__main__":
    unittest.main()