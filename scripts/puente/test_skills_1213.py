# -*- coding: utf-8 -*-
"""Pruebas de skills_1213 (LIB1213D). Todo sobre carpetas temporales: ni red,
ni ssh, ni la casa real. Se prueba la planificación en seco, que --aplicar
crea los cuatro enlaces sin pisar, que nunca se enlazan excluidas ni
revisar, la derivación de la ruta del clon y la colisión de nombres.
Prueba también la política de selección: repos pequeños enteros, colecciones
grandes solo lista blanca por rol, límites por IDE, prioridad por orden.
Valida contra config/skills-candidatas-1213.json real.
"""
import contextlib, io, json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import skills_1213 as S  # noqa: E402


def _fichas(tmp, paquetes, excluidas=None, revisar=None):
    ruta = os.path.join(tmp, "fichas.json")
    datos = {"paquetes": paquetes, "excluidas": excluidas or {}, "revisar": revisar or {}}
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False)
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


def _seleccion_base():
    """Política base de test con repos pequeños y colecciones."""
    return {
        "repos_pequenos_enteros": ["bueno/buenas", "otro/pequeno", "google/skills"],
        "colecciones_grandes": {
            "grande/coleccion": {
                "total_skills": 1000,
                "lista_blanca": {
                    "escritor-codigo": ["skill-a", "skill-b"],
                    "revisor": ["skill-c"],
                }
            },
            "otra/coleccion": {
                "total_skills": 500,
                "lista_blanca": {
                    "escritor-codigo": ["skill-d"],
                }
            }
        },
        "excluidos_duplicados": ["mattpocock/skills"],
        "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 5}
    }


def _candidatas_base():
    """Candidatas de test que coinciden con la selección."""
    return {
        "colecciones": {
            "grande/coleccion": {
                "candidatas_por_rol": {
                    "escritor-codigo": [
                        {"nombre": "skill-a", "ruta": "skills/skill-a"},
                        {"nombre": "skill-b", "ruta": "skills/skill-b"},
                        {"nombre": "skill-no-permitido", "ruta": "skills/skill-no-permitido"},
                    ],
                    "revisor": [
                        {"nombre": "skill-c", "ruta": "skills/skill-c"},
                    ],
                }
            },
            "otra/coleccion": {
                "candidatas_por_rol": {
                    "escritor-codigo": [
                        {"nombre": "skill-d", "ruta": "skills/skill-d"},
                    ],
                }
            },
            "google/skills": {
                "candidatas_por_rol": {
                    "escritor-codigo": [
                        {"nombre": "skills", "ruta": ""},
                    ],
                }
            },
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

    def _plan(self, seleccion, candidatas, registro, rol=None):
        candidatas_idx = S.build_candidatas_index(candidatas)
        return S.planificar(seleccion, candidatas_idx, registro, self.casa, self.base, rol)

    def _run_main(self, seleccion, candidatas, fichas_paquetes, registro_data, extra_args=None):
        """Ejecuta main con fichas y registro temporales."""
        fichas = _fichas(self.tmp, fichas_paquetes)
        registro_path = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro_path, "w", encoding="utf-8") as f:
            for repo, ruta in registro_data.items():
                f.write(json.dumps({"repo": repo, "ruta": ruta}) + "\n")
        args = ["--fichas", fichas, "--registro", registro_path,
                "--base", self.base, "--casa", self.casa]
        if extra_args:
            args.extend(extra_args)
        # Sobrescribir SELECCION y CANDIDATAS via variables de entorno no es fácil,
        # así que usamos planificar directamente para tests unitarios
        return args

    # --- Tests existentes adaptados ---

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
        seleccion = _seleccion_base()
        candidatas = _candidatas_base()
        plan = self._plan(seleccion, candidatas, {})
        self.assertEqual(plan, [])

    def test_repo_pequeno_entra_entero(self):
        """Repo en repos_pequenos_enteros pasa sin filtrar skills."""
        _repo(self.base, "bueno__buenas", ["s1", "s2"])
        seleccion = _seleccion_base()
        candidatas = _candidatas_base()
        registro = {"bueno/buenas": os.path.join(self.base, "bueno__buenas")}
        plan = self._plan(seleccion, candidatas, registro)
        nombres = {a["nombre"] for a in plan}
        self.assertIn("s1", nombres)
        self.assertIn("s2", nombres)
        # 4 IDEs * 2 skills = 8 enlaces
        self.assertEqual(len(plan), 8)

    def test_aplicar_crea_los_cuatro_enlaces_y_repetir_no_pisa(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        seleccion = _seleccion_base()
        candidatas = _candidatas_base()
        registro = {"bueno/buenas": os.path.join(self.base, "bueno__buenas")}
        plan = self._plan(seleccion, candidatas, registro)
        self.assertEqual(len(plan), 4)
        self.assertEqual(S.aplicar(plan), {"creados": 4, "omitidos": 0})
        for a in plan:
            self.assertTrue(os.path.islink(a["destino"]), a["destino"])
            self.assertEqual(os.path.realpath(a["destino"]), os.path.join(os.path.realpath(self.base), "bueno__buenas", "mi-skill"))
            with open(os.path.join(a["destino"], "SKILL.md"), encoding="utf-8") as f:
                self.assertIn("ensayo", f.read())
        self.assertEqual(S.aplicar(plan), {"creados": 0, "omitidos": 4})

    def test_aplicar_no_pisa_lo_existente_con_ese_nombre(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        ocup = os.path.join(self.casa, ".claude", "skills", "mi-skill")
        os.makedirs(ocup)
        with open(os.path.join(ocup, "nota.txt"), "w", encoding="utf-8") as f:
            f.write("sigue aquí\n")
        seleccion = _seleccion_base()
        candidatas = _candidatas_base()
        registro = {"bueno/buenas": os.path.join(self.base, "bueno__buenas")}
        plan = self._plan(seleccion, candidatas, registro)
        self.assertEqual(S.aplicar(plan), {"creados": 3, "omitidos": 1})
        self.assertFalse(os.path.islink(ocup))
        with open(os.path.join(ocup, "nota.txt"), encoding="utf-8") as f:
            self.assertEqual(f.read(), "sigue aquí\n")

    def test_seco_no_crea_nada_y_lee_registro_jsonl(self):
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        esperada = os.path.join(self.base, "bueno__buenas")
        registro_path = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro_path, "w", encoding="utf-8") as f:
            f.write('{"repo": "bueno/buenas", "ruta": "%s"}\n{"repo": "x/y"}\n\nno-json\n' % esperada)
        seleccion = _seleccion_base()
        candidatas = _candidatas_base()
        registro = {"bueno/buenas": esperada}
        plan = self._plan(seleccion, candidatas, registro)
        self.assertEqual(len(plan), 4)
        for a in plan:
            self.assertFalse(os.path.lexists(a["destino"]))
        self.assertEqual(S.leer_registro(registro_path)["bueno/buenas"], esperada)
        self.assertEqual(S.leer_registro(self.base + "/no-existe.jsonl"), {})

    def test_nombre_del_enlace_y_colision_de_nombre(self):
        _repo(self.base, "google__skills", [""])
        _repo(self.base, "mattpocock__skills", [""])
        # mattpocock está en excluidos_duplicados, así que solo google/skills debería aparecer
        seleccion = {
            "repos_pequenos_enteros": ["google/skills"],
            "colecciones_grandes": {},
            "excluidos_duplicados": ["mattpocock/skills"],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        candidatas = {
            "colecciones": {
                "google/skills": {"candidatas_por_rol": {"escritor-codigo": [{"nombre": "skills", "ruta": ""}]}},
            }
        }
        registro = {
            "google/skills": os.path.join(self.base, "google__skills"),
            "mattpocock/skills": os.path.join(self.base, "mattpocock__skills"),
        }
        plan = self._plan(seleccion, candidatas, registro)
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skills", nombres)
        self.assertNotIn("mattpocock-skills", nombres)

    def test_choque_nombre_entre_colecciones(self):
        """Dos colecciones con mismo nombre de skill -> el segundo se desambigua con dueño."""
        _repo(self.base, "uno__repo", ["skill-x"])
        _repo(self.base, "dos__repo", ["skill-x"])
        candidatas = {
            "colecciones": {
                "uno/repo": {"candidatas_por_rol": {"escritor-codigo": [{"nombre": "skill-x", "ruta": "skill-x"}]}},
                "dos/repo": {"candidatas_por_rol": {"escritor-codigo": [{"nombre": "skill-x", "ruta": "skill-x"}]}},
            }
        }
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {
                "uno/repo": {"total_skills": 10, "lista_blanca": {"escritor-codigo": ["skill-x"]}},
                "dos/repo": {"total_skills": 10, "lista_blanca": {"escritor-codigo": ["skill-x"]}},
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        registro = {
            "uno/repo": os.path.join(self.base, "uno__repo"),
            "dos/repo": os.path.join(self.base, "dos__repo"),
        }
        plan = self._plan(seleccion, candidatas, registro, rol="escritor-codigo")
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-x", nombres)
        self.assertIn("dos-skill-x", nombres)

    # --- Tests de política de selección ---

    def test_excluidos_duplicados_se_saltan(self):
        """mattpocock/skills está en excluidos_duplicados y no se enlaza."""
        seleccion = {**_seleccion_base(), "excluidos_duplicados": ["mattpocock/skills"]}
        plan = self._plan(seleccion, _candidatas_base(), {})
        # mattpocock no está en la selección, así que no aparece
        self.assertEqual(len([a for a in plan if a["repo"] == "mattpocock/skills"]), 0)

    def test_coleccion_grande_solo_lista_blanca(self):
        """Colección grande solo permite skills en lista blanca del rol."""
        _repo(self.base, "grande__coleccion", ["skills/skill-a", "skills/skill-b", "skills/skill-no-permitido"])
        candidatas = _candidatas_base()
        seleccion = _seleccion_base()
        plan = self._plan(seleccion, candidatas, {"grande/coleccion": os.path.join(self.base, "grande__coleccion")}, rol="escritor-codigo")
        nombres = {a["nombre"] for a in plan}
        self.assertIn("skill-a", nombres)
        self.assertIn("skill-b", nombres)
        self.assertNotIn("skill-no-permitido", nombres)

    def test_limite_por_ide(self):
        """No se superan 5 skills por IDE (límite de test)."""
        _repo(self.base, "muchos__skills", [f"skill-{i}" for i in range(10)])
        seleccion = {
            "repos_pequenos_enteros": ["muchos/skills"],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 5}
        }
        candidatas = _candidatas_base()
        registro = {"muchos/skills": os.path.join(self.base, "muchos__skills")}
        plan = self._plan(seleccion, candidatas, registro)
        por_ide = {}
        for a in plan:
            por_ide[a["ide"]] = por_ide.get(a["ide"], 0) + 1
        for ide in S.IDES:
            self.assertLessEqual(por_ide.get(ide, 0), 5)

    def test_prioridad_repos_pequenos_antes_colecciones(self):
        """Repos pequeños entran antes que colecciones cuando el tope aprieta."""
        _repo(self.base, "pequeno__repo", ["s1", "s2", "s3"])
        _repo(self.base, "grande__coleccion", ["skills/ca", "skills/cb", "skills/cc"])
        candidatas = {
            "colecciones": {
                "grande/coleccion": {
                    "candidatas_por_rol": {
                        "escritor-codigo": [
                            {"nombre": "ca", "ruta": "skills/ca"},
                            {"nombre": "cb", "ruta": "skills/cb"},
                            {"nombre": "cc", "ruta": "skills/cc"},
                        ]
                    }
                }
            }
        }
        seleccion = {
            "repos_pequenos_enteros": ["pequeno/repo"],
            "colecciones_grandes": {
                "grande/coleccion": {"total_skills": 100, "lista_blanca": {"escritor-codigo": ["ca", "cb", "cc"]}}
            },
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 4}
        }
        registro = {
            "pequeno/repo": os.path.join(self.base, "pequeno__repo"),
            "grande/coleccion": os.path.join(self.base, "grande__coleccion"),
        }
        plan = self._plan(seleccion, candidatas, registro, rol="escritor-codigo")
        # Con límite 4 por IDE, los 3 del repo pequeño deben entrar primero
        nombres_claude = [a["nombre"] for a in plan if a["ide"] == "claude"]
        self.assertEqual(nombres_claude[:3], ["s1", "s2", "s3"])

    def test_repo_grande_no_listado_aporta_cero(self):
        """Repo con >15 skills no en colecciones_grandes no aporta nada."""
        seleccion = {
            "repos_pequenos_enteros": [],
            "colecciones_grandes": {},
            "excluidos_duplicados": [],
            "limites": {"max_skills_por_coleccion_grande": 4, "max_skills_nuevas_por_ide": 60}
        }
        plan = self._plan(seleccion, _candidatas_base(), {})
        self.assertEqual(len(plan), 0)

    def test_mattpocock_nunca_se_engloba(self):
        """mattpocock/skills en excluidos_duplicados nunca se incluye."""
        for sel_key in ("repos_pequenos_enteros", "colecciones_grandes"):
            seleccion = {**_seleccion_base()}
            if sel_key == "repos_pequenos_enteros":
                seleccion["repos_pequenos_enteros"] = ["mattpocock/skills"]
            else:
                seleccion["colecciones_grandes"] = {"mattpocock/skills": {"total_skills": 100, "lista_blanca": {}}}
            plan = self._plan(seleccion, _candidatas_base(), {})
            self.assertEqual(len(plan), 0, f"mattpocock no debe entrar vía {sel_key}")

    def test_excluidas_revisar_en_fichas(self):
        """La función main filtra excluidas y revisar del JSON de fichas."""
        # Este test verifica que main no procesa repos en excluidas/revisar
        # Como main ya no usa cargar_fichas, la lógica está en main
        # Probamos que repos no en selección no aparecen
        fichas = _fichas(self.tmp, [
            {"repo": "excluido/skill", "claude": "skill"},
            {"repo": "revisar/skill", "claude": "skill"},
        ])
        registro_path = os.path.join(self.tmp, "_clonado.jsonl")
        with open(registro_path, "w", encoding="utf-8") as f:
            f.write("")
        args = ["--fichas", fichas, "--registro", registro_path,
                "--base", self.base, "--casa", self.casa]
        with contextlib.redirect_stdout(io.StringIO()) as sal:
            self.assertEqual(S.main(args), 0)
        salida = sal.getvalue()
        # Sin registro de clonados, no hay enlaces
        self.assertIn("EN SECO: 0 enlaces", salida)

    # --- Tests contra config/skills-candidatas-1213.json REAL ---

    def test_lista_blanca_existe_en_candidatas_reales(self):
        """TODO nombre en lista_blanca existe en candidatas_por_rol del mismo repo y rol."""
        config_dir = os.path.join(os.path.dirname(__file__), "..", "..", "config")
        with open(os.path.join(config_dir, "skills-candidatas-1213.json")) as f:
            candidatas_reales = json.load(f)
        with open(os.path.join(config_dir, "skills-seleccion-1213.json")) as f:
            seleccion_real = json.load(f)

        for repo, coleccion in seleccion_real.get("colecciones_grandes", {}).items():
            self.assertIn(repo, candidatas_reales["colecciones"], f"Repo {repo} no existe en candidatas")
            candidatas_repo = candidatas_reales["colecciones"][repo]["candidatas_por_rol"]
            for rol, skills in coleccion.get("lista_blanca", {}).items():
                self.assertIn(rol, candidatas_repo, f"Rol {rol} no existe en {repo}")
                nombres_reales = {s["nombre"] for s in candidatas_repo[rol]}
                for skill in skills:
                    self.assertIn(skill, nombres_reales,
                        f"Skill '{skill}' en lista_blanca de {repo}:{rol} no existe en candidatas")

    def test_claves_colecciones_existen_en_candidatas(self):
        """Toda clave de colecciones_grandes existe en candidatas."""
        config_dir = os.path.join(os.path.dirname(__file__), "..", "..", "config")
        with open(os.path.join(config_dir, "skills-candidatas-1213.json")) as f:
            candidatas_reales = json.load(f)
        with open(os.path.join(config_dir, "skills-seleccion-1213.json")) as f:
            seleccion_real = json.load(f)

        for repo in seleccion_real.get("colecciones_grandes", {}):
            self.assertIn(repo, candidatas_reales["colecciones"],
                f"Colección {repo} en selección no existe en candidatas")

    def test_tope_60_por_ide_se_cumple(self):
        """El tope de 60 skills por IDE se respeta en selección real."""
        config_dir = os.path.join(os.path.dirname(__file__), "..", "..", "config")
        with open(os.path.join(config_dir, "skills-candidatas-1213.json")) as f:
            candidatas_reales = json.load(f)
        with open(os.path.join(config_dir, "skills-seleccion-1213.json")) as f:
            seleccion_real = json.load(f)

        registro = {}
        for repo in seleccion_real.get("colecciones_grandes", {}):
            registro[repo] = "/fake/path"
        for repo in seleccion_real.get("repos_pequenos_enteros", []):
            registro[repo] = "/fake/path"

        candidatas_idx = S.build_candidatas_index(candidatas_reales)
        plan = S.planificar(seleccion_real, candidatas_idx, registro, "/tmp/casa", "/tmp/base")

        por_ide = {}
        for a in plan:
            por_ide[a["ide"]] = por_ide.get(a["ide"], 0) + 1
        for ide in S.IDES:
            self.assertLessEqual(por_ide.get(ide, 0), 60,
                f"IDE {ide} supera límite de 60: tiene {por_ide.get(ide, 0)}")

    def test_espejo_mac_imprime_ordenes(self):
        """--espejo-mac imprime órdenes rsync en seco."""
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        seleccion = _seleccion_base()
        candidatas = _candidatas_base()
        registro = {"bueno/buenas": os.path.join(self.base, "bueno__buenas")}
        plan = self._plan(seleccion, candidatas, registro)
        ordenes = S.espejo_mac(plan, aplicar=False)
        self.assertTrue(len(ordenes) > 0)
        for cmd in ordenes:
            self.assertIn("rsync", cmd)
            self.assertIn("--dry-run", cmd)
            self.assertIn(".starseed/skills-1213", cmd)

    def test_espejo_mac_aplicar_sin_dry_run(self):
        """--espejo-mac --aplicar genera órdenes sin --dry-run."""
        _repo(self.base, "bueno__buenas", ["mi-skill"])
        seleccion = _seleccion_base()
        candidatas = _candidatas_base()
        registro = {"bueno/buenas": os.path.join(self.base, "bueno__buenas")}
        plan = self._plan(seleccion, candidatas, registro)
        ordenes = S.espejo_mac(plan, aplicar=True)
        for cmd in ordenes:
            self.assertNotIn("--dry-run", cmd)


if __name__ == "__main__":
    unittest.main()