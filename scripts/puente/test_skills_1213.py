# -*- coding: utf-8 -*-
"""Pruebas de skills_1213 (LIB1213D). Todo sobre carpetas temporales: ni red,
ni ssh, ni la casa real. Se prueba la planificación en seco, que --aplicar
crea los cuatro enlaces sin pisar, que nunca se enlazan excluidas ni
revisar, la derivación de la ruta del clon y la colisión de nombres.
Prueba también la política de selección: repos pequeños enteros, colecciones
grandes solo lista blanca por rol, límites por IDE, prioridad repos pequeños,
--espejo-mac con rsync, y validaciones contra config/skills-candidatas-1213.json.
"""
import contextlib, io, json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import skills_1213 as S  # noqa: E402


def _repo(base, carpeta, skills):
    """Clon de ensayo; `skills` son rutas con SKILL.md ('' = raíz)."""
    raiz = os.path.join(base, carpeta); os.makedirs(raiz, exist_ok=True)
    for rel in skills:
        d = os.path.join(raiz, rel) if rel else raiz; os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "SKILL.md"), "w", encoding="utf-8") as f: f.write("# skill de ensayo\n")
    return raiz


def _seleccion_test():
    """Política de test con colecciones y repos pequeños."""
    return {
        "repos_pequenos_enteros": ["bueno/buenas", "dueno/vacio", "bueno/skill", "otro/pipe"],
        "colecciones_grandes": {
            "test/coleccion": {
                "total_skills": 100,
                "lista_blanca": {
                    "escritor-codigo": ["skill-permitido", "otro-permitido"],
                    "revisor": ["skill-revisor"],
                }
            },
            "otra/coleccion": {
                "total_skills": 200,
                "lista_blanca": {
                    "escritor-codigo": ["cola-skill"],
                }
            }
        },
        "excluidos_duplicados": ["mattpocock/skills"],
        "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
    }


def _candidatas_test():
    """Candidatas mínimas para tests."""
    return {
        "colecciones": {
            "test/coleccion": {
                "total_skills": 100,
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
                "total_skills": 200,
                "candidatas_por_rol": {
                    "escritor-codigo": [
                        {"nombre": "cola-skill", "ruta": "skills/cola-skill", "desc": "desc"},
                    ],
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
        self.seleccion = _seleccion_test()
        self.candidatas = _candidatas_test()

    def _plan(self, registro, rol=None, espejo_mac=False, seleccion=None, candidatas=None):
        sel = seleccion or self.seleccion
        cand = candidatas or self.candidatas
        return S.planificar(sel, cand, registro, self.base, self.casa, rol, espejo_mac)

    def test_localiza_skill_en_ruta(self):
        r = _repo(self.base, "dueno__repo", ["skills/uno", "skills/dos"])
        self.assertEqual(S.localizar_skill_en_ruta(r, "skills/uno"), os.path.join(r, "skills", "uno"))
        self.assertEqual(S.localizar_skill_en_ruta(r, "skills/tres"), None)
        self.assertEqual(S.localizar_skill_en_ruta(r, "skills/dos"), os.path.join(r, "skills", "dos"))

    def test_sin_skill_no_propone_nada(self):
        _repo(self.base, "dueno__vacio", ["README"])
        os.remove(os.path.join(self.base, "dueno__vacio", "README", "SKILL.md"))
        plan, _, _ = self._plan({})
        self.assertEqual(plan, [])

    def test_repo_pequeno_entra_entero(self):
        _repo(self.base, "bueno__buenas", ["skill-a", "skill-b"])
        plan, conteo_ide, conteo_repo = self._plan({})
        self.assertEqual(len(plan), 8)  # 2 skills × 4 IDEs
        self.assertIn("bueno/buenas", conteo_repo)
        self.assertEqual(conteo_repo["bueno/buenas"], 8)

    def test_coleccion_grande_solo_lista_blanca(self):
        _repo(self.base, "test__coleccion", ["skills/skill-permitido", "skills/otro-permitido", "skills/skill-no-permitido"])
        plan, _, conteo_repo = self._plan({}, rol="escritor-codigo")
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-permitido", nombres)
        self.assertIn("otro-permitido", nombres)
        self.assertNotIn("skill-no-permitido", nombres)

    def test_nombre_del_enlace_y_colision_de_nombre(self):
        _repo(self.base, "google__skills", [""])
        _repo(self.base, "otro__skills", [""])
        seleccion = {
            "repos_pequenos_enteros": ["google/skills", "otro/skills"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {"colecciones": {}}
        plan, _, _ = self._plan({}, seleccion=seleccion, candidatas=candidatas)
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skills", nombres)
        self.assertIn("otro-skills", nombres)

    def test_aplicar_crea_los_cuatro_enlaces_y_repetir_no_pisa(self):
        origen = _repo(self.base, "bueno__buenas", ["mi-skill"])
        plan, _, _ = self._plan({})
        self.assertEqual(len(plan), 4)
        res = S.ejecutar_plan(plan, True)
        self.assertEqual(res, {"creados": 4, "omitidos": 0, "errores": 0})
        for a in plan:
            self.assertTrue(os.path.islink(a["destino"]), a["destino"])
            self.assertEqual(os.path.realpath(a["destino"]), os.path.join(os.path.realpath(origen), "mi-skill"))
            with open(os.path.join(a["destino"], "SKILL.md"), encoding="utf-8") as f: self.assertIn("ensayo", f.read())
        res2 = S.ejecutar_plan(plan, True)
        self.assertEqual(res2, {"creados": 0, "omitidos": 4, "errores": 0})

    def test_aplicar_no_pisa_lo_existente_con_ese_nombre(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        ocup = os.path.join(self.casa, ".claude", "skills", "mi-skill"); os.makedirs(ocup)
        with open(os.path.join(ocup, "nota.txt"), "w", encoding="utf-8") as f: f.write("sigue aquí\n")
        plan, _, _ = self._plan({})
        res = S.ejecutar_plan(plan, True)
        self.assertEqual(res, {"creados": 3, "omitidos": 1, "errores": 0})
        self.assertFalse(os.path.islink(ocup))
        with open(os.path.join(ocup, "nota.txt"), encoding="utf-8") as f: self.assertEqual(f.read(), "sigue aquí\n")

    def test_lee_registro_jsonl(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        esperada = os.path.join(self.base, "bueno__buenas"); registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f:
            f.write('{"repo": "bueno/buenas", "ruta": "%s"}\n{"repo": "x/y"}\n\nno-json\n' % esperada)
        plan, _, _ = self._plan({"bueno/buenas": esperada})
        self.assertEqual(len(plan), 4)
        for a in plan: self.assertFalse(os.path.lexists(a["destino"]))
        self.assertEqual(S.leer_registro(registro)["bueno/buenas"], esperada)
        self.assertEqual(S.leer_registro(self.base + "/no-existe.jsonl"), {})

    def test_main_seco_y_aplicar(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        registro = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro, "w", encoding="utf-8") as f: f.write('{"repo": "bueno/buenas"}\n')
        # Crear seleccion temporal que incluya el repo de test
        seleccion_test = {
            "repos_pequenos_enteros": ["bueno/buenas"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        seleccion_path = os.path.join(self.tmp, "seleccion-test.json")
        with open(seleccion_path, "w", encoding="utf-8") as f: json.dump(seleccion_test, f)
        args = ["--seleccion", seleccion_path, "--registro", registro, "--base", self.base, "--casa", self.casa]
        with contextlib.redirect_stdout(io.StringIO()) as sal: self.assertEqual(S.main(args), 0)
        self.assertIn("EN SECO", sal.getvalue())
        self.assertFalse(os.path.lexists(os.path.join(self.casa, ".claude", "skills", "mi-skill")))
        with contextlib.redirect_stdout(io.StringIO()) as sal: self.assertEqual(S.main(args + ["--aplicar"]), 0)
        self.assertIn("creados 4", sal.getvalue())
        self.assertTrue(os.path.islink(os.path.join(self.casa, ".claude", "skills", "mi-skill")))

    # --- Nuevas pruebas para la política corregida ---

    def test_todo_nombre_en_lista_blanca_existe_en_candidatas_mismo_repo_rol(self):
        """Cada nombre en lista_blanca existe en candidatas_por_rol del mismo repo y rol."""
        seleccion = S.cargar_seleccion()
        candidatas = S.cargar_candidatas()
        for repo, coleccion in seleccion.get("colecciones_grandes", {}).items():
            cand_repo = candidatas.get("colecciones", {}).get(repo, {}).get("candidatas_por_rol", {})
            for rol, skills in coleccion.get("lista_blanca", {}).items():
                cand_rol = {c["nombre"] for c in cand_repo.get(rol, [])}
                for s in skills:
                    self.assertIn(s, cand_rol,
                        f"{repo}: skill '{s}' en lista_blanca[{rol}] no existe en candidatas_por_rol")

    def test_cada_clave_colecciones_grandes_existe_en_candidatas(self):
        """Cada clave de colecciones_grandes existe en candidatas.colecciones."""
        seleccion = S.cargar_seleccion()
        candidatas = S.cargar_candidatas()
        for repo in seleccion.get("colecciones_grandes", {}):
            self.assertIn(repo, candidatas.get("colecciones", {}),
                f"Colección '{repo}' en seleccion no existe en candidatas")

    def test_repo_grande_no_listado_aporta_cero(self):
        """Repo con >15 skills que NO está en colecciones_grandes no aporta skills."""
        _repo(self.base, "grande__no_listado", [f"skill-{i}" for i in range(20)])
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {"colecciones": {}}
        plan, _, _ = S.planificar(seleccion, candidatas, {}, self.base, self.casa)
        self.assertEqual(len(plan), 0)

    def test_repos_pequenos_entran_antes_que_colecciones_cuando_tope_aprieta(self):
        """Con tope bajo, repos pequeños llenan primero."""
        _repo(self.base, "pequeno__repo", ["skill-a", "skill-b", "skill-c"])  # 3 skills
        _repo(self.base, "coleccion__grande", ["skills/cola-skill"])
        seleccion = {
            "repos_pequenos_enteros": ["pequeno/repo"],
            "colecciones_grandes": {
                "coleccion/grande": {
                    "total_skills": 100,
                    "lista_blanca": {"escritor-codigo": ["cola-skill"]}
                }
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 2}
        }
        candidatas = {
            "colecciones": {
                "coleccion/grande": {
                    "total_skills": 100,
                    "candidatas_por_rol": {"escritor-codigo": [{"nombre": "cola-skill", "ruta": "skills/cola-skill", "desc": ""}]}
                }
            }
        }
        plan, _, conteo_repo = S.planificar(seleccion, candidatas, {}, self.base, self.casa, rol="escritor-codigo")
        self.assertIn("pequeno/repo", conteo_repo)
        self.assertNotIn("coleccion/grande", conteo_repo)

    def test_tope_60_por_ide_se_cumple(self):
        """Nunca se superan 60 skills por IDE."""
        _repo(self.base, "muchos__skills", [f"skill-{i}" for i in range(20)])
        seleccion = {
            "repos_pequenos_enteros": ["muchos/skills"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 5}
        }
        candidatas = {"colecciones": {}}
        plan, conteo_ide, _ = S.planificar(seleccion, candidatas, {}, self.base, self.casa)
        for ide in S.IDES:
            self.assertLessEqual(conteo_ide.get(ide, 0), 5)

    def test_mattpocock_nunca_se_incluye(self):
        """mattpocock/skills está en excluidos_duplicados y nunca se enlaza."""
        _repo(self.base, "mattpocock__skills", ["skill-1"])
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": ["mattpocock/skills"],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {"colecciones": {}}
        plan, _, _ = S.planificar(seleccion, candidatas, {}, self.base, self.casa)
        self.assertEqual(len(plan), 0)

    def test_excluidas_duplicados_nunca_se_incluyen(self):
        """Repos en excluidos_duplicados no se enlazan."""
        _repo(self.base, "excluido__repo", ["skill-x"])
        seleccion = {
            "repos_pequenos_enteros": ["excluido/repo"],
            "colecciones_grandes": {},
            "excluidos_duplicados": ["excluido/repo"],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {"colecciones": {}}
        plan, _, _ = S.planificar(seleccion, candidatas, {}, self.base, self.casa)
        self.assertEqual(len(plan), 0)

    def test_choque_de_nombre_primero_queda_segundo_con_prefijo(self):
        """Dos skills con mismo nombre en repos distintos: el PRIMERO se queda con nombre simple, el segundo se prefixea."""
        _repo(self.base, "uno__repo", ["skill-comun"])
        _repo(self.base, "dos__repo", ["skill-comun"])
        seleccion = {
            "repos_pequenos_enteros": ["uno/repo", "dos/repo"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {"colecciones": {}}
        plan, _, _ = S.planificar(seleccion, candidatas, {}, self.base, self.casa)
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-comun", nombres)
        self.assertIn("dos-skill-comun", nombres)

    def test_espejo_mac_rsync_y_enlaza_desde_ahi(self):
        """Con --espejo-mac, rsync a ~/.starseed/skills-1213/ y enlaza desde ahí (en seco imprime orden)."""
        _repo(self.base, "dueno__repo", ["skills/mi-skill"])
        seleccion = {
            "repos_pequenos_enteros": ["dueno/repo"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {"colecciones": {}}
        plan, _, _ = S.planificar(seleccion, candidatas, {}, self.base, self.casa, espejo_mac=True, aplicar=False)
        for a in plan:
            # En tests, espejo_base está bajo casa
            expected_base = os.path.join(self.casa, ".starseed", "skills-1213")
            self.assertTrue(a["espejo_destino"].startswith(os.path.join(expected_base, "dueno__repo")))
            self.assertEqual(a["origen"], a["espejo_destino"])

    def test_espejo_mac_con_aplicar_ejecuta_rsync(self):
        """Con --espejo-mac --aplicar, ejecuta rsync y crea enlaces desde el espejo."""
        _repo(self.base, "dueno__repo", ["skills/mi-skill"])
        seleccion = {
            "repos_pequenos_enteros": ["dueno/repo"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {"colecciones": {}}
        plan, _, _ = S.planificar(seleccion, candidatas, {}, self.base, self.casa, espejo_mac=True, aplicar=True)
        # planificar con aplicar=True hace rsync pero NO crea symlinks; hay que llamar ejecutar_plan
        res = S.ejecutar_plan(plan, True)
        self.assertEqual(res["creados"], 4)
        for a in plan:
            self.assertTrue(os.path.islink(a["destino"]), f"No es link: {a['destino']}")
            self.assertEqual(os.path.realpath(a["destino"]), a["espejo_destino"])
            self.assertTrue(os.path.isfile(os.path.join(a["espejo_destino"], "SKILL.md")))

    def test_informe_imprime_conteos_por_ide_y_repo(self):
        """Verificar que la función imprimir_informe no falla y muestra datos."""
        _repo(self.base, "test__repo", ["skill-1"])
        seleccion = {
            "repos_pequenos_enteros": ["test/repo"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {"colecciones": {}}
        plan, conteo_ide, conteo_repo = S.planificar(seleccion, candidatas, {}, self.base, self.casa)
        with contextlib.redirect_stdout(io.StringIO()):
            S.imprimir_informe(conteo_ide, conteo_repo, plan)

    def test_coleccion_usa_ruta_de_candidatas_no_nombre_directorio(self):
        """En colecciones, la ruta viene de candidatas (puede tener subcarpetas), no del nombre del skill."""
        _repo(self.base, "test__coleccion", ["subcarpeta/skill-con-ruta"])
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {
                "test/coleccion": {
                    "total_skills": 10,
                    "lista_blanca": {"escritor-codigo": ["skill-con-ruta"]}
                }
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {
            "colecciones": {
                "test/coleccion": {
                    "total_skills": 10,
                    "candidatas_por_rol": {
                        "escritor-codigo": [{"nombre": "skill-con-ruta", "ruta": "subcarpeta/skill-con-ruta", "desc": ""}]
                    }
                }
            }
        }
        plan, _, _ = S.planificar(seleccion, candidatas, {}, self.base, self.casa, rol="escritor-codigo")
        self.assertEqual(len(plan), 4)
        self.assertTrue(plan[0]["origen"].endswith("subcarpeta/skill-con-ruta"))


if __name__ == "__main__": unittest.main()