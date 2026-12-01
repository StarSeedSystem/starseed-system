#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Test de regresión SEG1130G: ninguna prueba construye un Medios() real de un director
sin simular sus métodos de red.

Lista blanca explícita y corta para las que ya lo hacen bien:
- test_autopublicar_ronda_1112.py: subclasea A.Medios y sobreescribe git/ronda_activa (sin red)
- test_director_pruebas_android_1130.py: usa MockMedios que hereda de DP.Medios y mockea gh_json
- test_director_pruebas.py: solo prueba argumentos_lanzar (método puro, sin red)
- test_publicacion_manual_1106.py: parchea publicando_a_mano (método de archivo, sin red)
- test_lider_en_servicios.py: solo llama a lider() (lee arriendo, sin red)
- test_cadenas_en_medios.py: no instancia Medios() en absoluto
- test_comprobar_medidor.py: no instancia Medios() en absoluto

Cualquier otra prueba que instancie X.Medios() debe:
1. Usar una subclase que sobreescriba TODOS los métodos de red (sh, gh_json, gh, log_fallido,
   runs, ci_tauri_estado, run, manifiestos, git_fetch, git_cabeza, git_en_main, version_base,
   lanzar, cancelar_run, reintentar_run, publicar_manifiestos, abrir_app, app_abierta)
2. O bien usar unittest.mock.patch para parchear cada método de red
"""
import ast
import os
import subprocess
import sys
import tempfile
import unittest

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
RAIZ_PUENTE = DIRECTORIO
# Según se lance (`python -m unittest scripts.puente.test_…` desde la raíz o `discover -s
# scripts/puente`, que es como corre en la puerta) la carpeta no está en sys.path: sin esto,
# `import sin_red_en_pruebas` falla en la mitad de las formas de correrlo.
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)


class VisitanteMedios(ast.NodeVisitor):
    """AST visitor que busca instanciaciones de Medios() de directores."""

    def __init__(self, ruta_archivo: str):
        self.ruta_archivo = ruta_archivo
        self.instancias = []  # [(linea, col, clase_base, es_subclase, metodos_sobreescritos)]
        self.clase_actual = None
        self.metodos_actuales = set()
        self.clases_definidas = set()  # clases locales (para distinguir `Medios()` local de un import)

    def visit_ClassDef(self, node: ast.ClassDef):
        """Detecta subclases de X.Medios."""
        self.clases_definidas.add(node.name)
        bases = []
        for base in node.bases:
            if isinstance(base, ast.Attribute):
                # ej: DP.Medios, A.Medios, P.Medios
                if isinstance(base.value, ast.Name):
                    bases.append(f"{base.value.id}.{base.attr}")
            elif isinstance(base, ast.Name):
                bases.append(base.id)

        es_subclase_medios = any(
            b.endswith(".Medios") or b == "Medios" for b in bases
        )

        anterior_clase = self.clase_actual
        anterior_metodos = self.metodos_actuales
        if es_subclase_medios:
            self.clase_actual = node.name
            self.metodos_actuales = set()
            for item in node.body:
                if isinstance(item, ast.FunctionDef):
                    self.metodos_actuales.add(item.name)

        self.generic_visit(node)

        if es_subclase_medios:
            # Registrar la subclase
            self.instancias.append({
                "tipo": "subclase",
                "linea": node.lineno,
                "clase": node.name,
                "bases": bases,
                "metodos_sobreescritos": set(self.metodos_actuales),
            })
            self.clase_actual = anterior_clase
            self.metodos_actuales = anterior_metodos

    def visit_Call(self, node: ast.Call):
        """Detecta instanciaciones directas: X.Medios(...)."""
        if isinstance(node.func, ast.Attribute):
            if isinstance(node.func.value, ast.Name):
                nombre = f"{node.func.value.id}.{node.func.attr}"
                if nombre.endswith(".Medios"):
                    # Verificar si está en un contexto de test (dentro de un método de test)
                    self.instancias.append({
                        "tipo": "instancia_directa",
                        "linea": node.lineno,
                        "clase": nombre,
                        "en_metodo_test": self._en_metodo_test(),
                    })
        elif isinstance(node.func, ast.Name):
            if node.func.id == "Medios" and "Medios" not in self.clases_definidas:
                # `from director_x import Medios; Medios(...)`: un import directo también es una
                # instancia real. Si el archivo define su propia clase `Medios`, es una subclase
                # local (con sus métodos de red sobreescritos) y la trata `visit_ClassDef`.
                self.instancias.append({
                    "tipo": "instancia_directa",
                    "linea": node.lineno,
                    "clase": "Medios",
                    "en_metodo_test": False,
                })
        self.generic_visit(node)

    def _en_metodo_test(self) -> bool:
        """Heurística: ¿estamos dentro de un método que parece test_*?"""
        # Simplificación: no podemos saber fácilmente el contexto sin más estado
        return False


METODOS_RED = {
    "sh", "gh_json", "gh", "log_fallido", "runs", "ci_tauri_estado", "run",
    "manifiestos", "git_fetch", "git_cabeza", "git_en_main", "version_base",
    "lanzar", "cancelar_run", "reintentar_run", "publicar_manifiestos",
    "abrir_app", "app_abierta", "chat", "comprobaciones", "guardar_comprobaciones",
    "banco_actual", "pasada_banco", "argumentos_lanzar", "publicando_a_mano",
    "lider", "unir_origen", "reloj", "ronda_activa", "pasada_ronda",
    "lanzar_serie_banco", "cancelar_serie_banco",
}

# Lista blanca: tests que ya lo hacen bien
# Formato: "archivo.py" -> {"clase_o_patron": {"metodos_ok": set, "razon": "..."}}
LISTA_BLANCA = {
    "test_autopublicar_ronda_1112.py": {
        "Medios": {
            "metodos_ok": {"git", "ronda_activa"},
            "razon": "Subclasea A.Medios y sobreescribe git/ronda_activa; no usa métodos de red",
        }
    },
    "test_director_pruebas_android_1130.py": {
        "MockMedios": {
            "metodos_ok": {"gh_json", "ci_tauri_estado", "git_fetch", "git_cabeza", "git_en_main",
                           "lanzar", "cancelar_run", "reintentar_run", "publicar_manifiestos",
                           "argumentos_lanzar", "version_base", "sh"},
            "razon": "MockMedios hereda de DP.Medios y mockea gh_json y sh; no llama a otros métodos de red",
        },
        "DP.Medios": {
            "metodos_ok": {"git", "sh"},
            "razon": "Solo se usa para test_sh_de_red_bloqueado_en_pruebas y test_sh_local_sigue_funcionando",
        }
    },
    "test_director_pruebas.py": {
        "Falso": {
            "metodos_ok": {"sh", "runs", "run", "manifiestos", "git_fetch", "git_cabeza",
                           "git_en_main", "version_base", "gh_json", "ahora", "lanzar",
                           "cancelar_run", "reintentar_run", "publicar_manifiestos",
                           "argumentos_lanzar", "abrir_app", "app_abierta", "chat",
                           "comprobaciones", "guardar_comprobaciones", "banco_actual",
                           "pasada_banco", "lider", "unir_origen", "reloj", "ronda_activa",
                           "pasada_ronda", "lanzar_serie_banco", "cancelar_serie_banco",
                           "ci_tauri_estado", "log_fallido"},
            "razon": "Falso subclasea DP.Medios y sobreescribe TODOS los métodos de red con mocks; no sale a la red",
        },
        "DP.Medios": {
            "metodos_ok": {"argumentos_lanzar"},
            "razon": "Solo prueba argumentos_lanzar (método puro sin red)",
        }
    },
    "test_publicacion_manual_1106.py": {
        "A.Medios": {
            "metodos_ok": {"publicando_a_mano"},
            "razon": "Parchea publicando_a_mano con mock; no llama a métodos de red",
        }
    },
    "test_lider_en_servicios.py": {
        "P.Medios": {
            "metodos_ok": {"lider"},
            "razon": "Solo llama a lider() (lee arriendo local, sin red)",
        }
    },
    "test_cadenas_en_medios.py": {
        # No instancia Medios() en absoluto
        "razon": "No instancia Medios() - solo prueba funciones puras",
    },
    "test_comprobar_medidor.py": {
        # No instancia Medios() en absoluto
        "razon": "No instancia Medios() - solo prueba funciones puras",
    },
    "test_banco_pruebas.py": {
        "M": {
            "metodos_ok": {"plist", "app_abierta"},
            "razon": "Subclasea BP.Medios y solo sobreescribe plist/app_abierta; tests solo llaman a esos métodos, no a red",
        }
    },
}


def encontrar_archivos_test() -> list[str]:
    """Devuelve la lista de archivos test_*.py en scripts/puente/."""
    archivos = []
    for nombre in os.listdir(RAIZ_PUENTE):
        if nombre.startswith("test_") and nombre.endswith(".py"):
            archivos.append(nombre)
    return sorted(archivos)


def analizar_archivo(ruta: str) -> list[dict]:
    """Analiza un archivo de test y devuelve las instancias de Medios() encontradas."""
    with open(ruta, encoding="utf-8") as f:
        codigo = f.read()
    try:
        arbol = ast.parse(codigo, filename=ruta)
    except SyntaxError as e:
        return [{"error": f"Error de sintaxis: {e}"}]

    visitante = VisitanteMedios(ruta)
    visitante.visit(arbol)
    return visitante.instancias


def verificar_instancia(instancia: dict, archivo: str, lista_blanca: dict) -> list[str]:
    """Verifica una instancia de Medios() contra la lista blanca. Devuelve lista de errores."""
    errores = []
    nombre_archivo = os.path.basename(archivo)

    if nombre_archivo in lista_blanca:
        config = lista_blanca[nombre_archivo]
        if "razon" in config and not isinstance(config.get("razon"), dict):
            # Archivo completamente en lista blanca (no instancia Medios)
            return []

        clave = None
        if instancia["tipo"] == "subclase":
            clave = instancia["clase"]
        elif instancia["tipo"] == "instancia_directa":
            clave = instancia["clase"]

        if clave in config:
            # En lista blanca: confiamos en que es correcta, no verificamos métodos
            return []

    # No está en lista blanca
    if instancia["tipo"] == "subclase":
        metodos_faltantes = METODOS_RED - instancia["metodos_sobreescritos"]
        if metodos_faltantes:
            errores.append(
                f"{archivo}:{instancia['linea']}: subclase {instancia['clase']} "
                f"no sobreescribe métodos de red: {sorted(metodos_faltantes)}. "
                f"Añádela a LISTA_BLANCA en test_sin_red_en_pruebas_1130.py si es correcta."
            )
    elif instancia["tipo"] == "instancia_directa":
        errores.append(
            f"{archivo}:{instancia['linea']}: instancia directa de {instancia['clase']} "
            f"sin mock de métodos de red. Usa una subclase o unittest.mock.patch. "
            f"Añádela a LISTA_BLANCA en test_sin_red_en_pruebas_1130.py si es correcta."
        )

    return errores


class TestSinRedEnPruebas(unittest.TestCase):
    """Test que verifica que ninguna prueba usa Medios() real sin mockear red."""

    def test_ningun_medios_real_sin_mock(self):
        """Escanea todos los test_*.py y falla si encuentra Medios() real sin mock."""
        todos_errores = []

        for archivo in encontrar_archivos_test():
            ruta = os.path.join(RAIZ_PUENTE, archivo)
            instancias = analizar_archivo(ruta)

            for inst in instancias:
                if "error" in inst:
                    todos_errores.append(f"{archivo}: {inst['error']}")
                    continue

                errores = verificar_instancia(inst, ruta, LISTA_BLANCA)
                todos_errores.extend(errores)

        if todos_errores:
            self.fail(
                "Se encontraron instancias de Medios() sin mockear métodos de red:\n"
                + "\n".join(todos_errores)
                + "\n\nSi alguna es legítima, añádela a LISTA_BLANCA en este archivo."
            )


class TestGhBloqueadoEnPruebas(unittest.TestCase):
    """Test de regresión: con el entorno de pruebas puesto, `gh --version` falla
    con la frase de bloqueo."""

    def test_gh_version_falla_con_frase_bloqueo(self):
        """Verifica que gh está bloqueado en el entorno de pruebas."""
        import sin_red_en_pruebas as SIN_RED

        env = SIN_RED.entorno_sin_red()
        try:
            # Ejecutar gh --version con el entorno de pruebas
            r = subprocess.run(
                ["gh", "--version"],
                env=env,
                capture_output=True,
                text=True,
                timeout=10,
            )
            # Debe fallar (rc != 0)
            self.assertNotEqual(r.returncode, 0,
                "gh --version debería fallar en entorno de pruebas")
            # La salida de error debe contener la frase de bloqueo
            salida = (r.stdout or "") + (r.stderr or "")
            self.assertIn(SIN_RED.FRASE_BLOQUEO, salida,
                f"La salida debe contener '{SIN_RED.FRASE_BLOQUEO}': {salida}")
        finally:
            SIN_RED.limpiar_entorno_sin_red(env)

    def test_gh_workflow_run_tambien_bloqueado(self):
        """Verifica que gh workflow run también está bloqueado."""
        import sin_red_en_pruebas as SIN_RED

        env = SIN_RED.entorno_sin_red()
        try:
            r = subprocess.run(
                ["gh", "workflow", "run", "native-build.yml"],
                env=env,
                capture_output=True,
                text=True,
                timeout=10,
            )
            self.assertNotEqual(r.returncode, 0,
                "gh workflow run debería fallar en entorno de pruebas")
            salida = (r.stdout or "") + (r.stderr or "")
            self.assertIn(SIN_RED.FRASE_BLOQUEO, salida,
                f"La salida debe contener '{SIN_RED.FRASE_BLOQUEO}': {salida}")
        finally:
            SIN_RED.limpiar_entorno_sin_red(env)

    def test_git_push_tambien_bloqueado(self):
        """Verifica que git push también está bloqueado."""
        import sin_red_en_pruebas as SIN_RED

        env = SIN_RED.entorno_sin_red()
        try:
            # Crear un repo temporal para probar git push
            with tempfile.TemporaryDirectory() as tmpdir:
                # Inicializar repo
                subprocess.run(["git", "init"], cwd=tmpdir, capture_output=True)
                subprocess.run(["git", "config", "user.email", "test@test.com"], cwd=tmpdir, capture_output=True)
                subprocess.run(["git", "config", "user.name", "Test"], cwd=tmpdir, capture_output=True)
                # Crear un commit
                test_file = os.path.join(tmpdir, "test.txt")
                with open(test_file, "w") as f:
                    f.write("test")
                subprocess.run(["git", "add", "test.txt"], cwd=tmpdir, capture_output=True)
                subprocess.run(["git", "commit", "-m", "test"], cwd=tmpdir, capture_output=True)
                # Intentar push (debe fallar)
                r = subprocess.run(
                    ["git", "push", "origin", "main"],
                    env=env,
                    cwd=tmpdir,
                    capture_output=True,
                    text=True,
                    timeout=10,
                )
                self.assertNotEqual(r.returncode, 0,
                    "git push debería fallar en entorno de pruebas")
                salida = (r.stdout or "") + (r.stderr or "")
                self.assertIn(SIN_RED.FRASE_GIT_PUSH, salida,
                    f"La salida debe contener '{SIN_RED.FRASE_GIT_PUSH}': {salida}")
        finally:
            SIN_RED.limpiar_entorno_sin_red(env)

    def test_git_comandos_locales_siguen_funcionando(self):
        """Verifica que git comandos locales (no push) siguen funcionando."""
        import sin_red_en_pruebas as SIN_RED

        env = SIN_RED.entorno_sin_red()
        try:
            with tempfile.TemporaryDirectory() as tmpdir:
                subprocess.run(["git", "init"], cwd=tmpdir, capture_output=True)
                subprocess.run(["git", "config", "user.email", "test@test.com"], cwd=tmpdir, capture_output=True)
                subprocess.run(["git", "config", "user.name", "Test"], cwd=tmpdir, capture_output=True)
                test_file = os.path.join(tmpdir, "test.txt")
                with open(test_file, "w") as f:
                    f.write("test")
                subprocess.run(["git", "add", "test.txt"], cwd=tmpdir, capture_output=True)
                r = subprocess.run(
                    ["git", "commit", "-m", "test"],
                    env=env,
                    cwd=tmpdir,
                    capture_output=True,
                    text=True,
                    timeout=10,
                )
                self.assertEqual(r.returncode, 0,
                    "git commit debería funcionar en entorno de pruebas")
                r = subprocess.run(
                    ["git", "rev-parse", "--is-inside-work-tree"],
                    env=env,
                    cwd=tmpdir,
                    capture_output=True,
                    text=True,
                    timeout=10,
                )
                self.assertEqual(r.returncode, 0)
                self.assertEqual(r.stdout.strip(), "true")
        finally:
            SIN_RED.limpiar_entorno_sin_red(env)

    def test_entorno_anidado_no_se_llama_a_si_mismo(self):
        """Dos `entorno_sin_red()` seguidos (una prueba dentro de otra envuelta) no encadenan
        el `git` falso consigo mismo: el de dentro tiene que encontrar el git DE VERDAD."""
        import sin_red_en_pruebas as SIN_RED

        exterior = SIN_RED.entorno_sin_red()
        anterior = os.environ.get("PATH", "")
        try:
            os.environ["PATH"] = exterior["PATH"]
            interior = SIN_RED.entorno_sin_red()
            try:
                r = subprocess.run(["git", "--version"], env=interior,
                                   capture_output=True, text=True, timeout=10)
                self.assertEqual(r.returncode, 0, r.stderr)
                self.assertIn("git version", r.stdout + r.stderr)
            finally:
                SIN_RED.limpiar_entorno_sin_red(interior)
        finally:
            os.environ["PATH"] = anterior
            SIN_RED.limpiar_entorno_sin_red(exterior)


class TestOrquestadorUsaElEntornoSinRed(unittest.TestCase):
    """(SEG1130G) La puerta del orquestador corre las pruebas con el entorno sin red de verdad:
    `sh()` deja el `gh` falso DELANTE de RUTAS_BIN (que en la Mac trae un gh auténtico)."""

    @classmethod
    def setUpClass(cls):
        import importlib
        enjambre_dir = os.path.join(os.path.dirname(DIRECTORIO), "enjambre")
        if enjambre_dir not in sys.path:
            sys.path.insert(0, enjambre_dir)
        try:
            cls.enj = importlib.import_module("starseed-enjambre")
        except Exception as e:  # noqa: BLE001
            raise unittest.SkipTest("no pude importar el orquestador: %r" % (e,))

    def test_sh_bloquea_gh_con_el_entorno_de_pruebas(self):
        import sin_red_en_pruebas as SIN_RED

        env, modulo = self.enj._entorno_pruebas_sin_red(self.enj.entorno_hijo())
        try:
            rc, salida = self.enj.sh(["gh", "workflow", "run", "native-build.yml"],
                                     env=env, timeout=10)
            self.assertNotEqual(rc, 0)
            self.assertIn(SIN_RED.FRASE_BLOQUEO, salida)
        finally:
            self.enj._limpiar_entorno_pruebas_sin_red(env, modulo)


if __name__ == "__main__":
    unittest.main()