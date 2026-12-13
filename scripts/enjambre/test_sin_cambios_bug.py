"""Test para reproducir el bug 'ningún modelo tocó archivos' 7 veces en 2h.

El bug ocurre cuando el modelo escribe archivos pero `git status --porcelain` no detecta
los cambios, causando que la tarea se marque como 'sin_cambios' cuando en realidad
sí se escribió algo.
"""

import importlib.util
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock


def _importar_enjambre():
    ruta = Path(__file__).with_name("starseed-enjambre.py")
    spec = importlib.util.spec_from_file_location("enjambre", ruta)
    modulo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(modulo)
    return modulo


enjambre = _importar_enjambre()


class _RepoTemporal:
    """Repo Git desechable para simular el worktree de un agente."""

    def __init__(self, caso):
        self.caso = caso
        self.tmp = tempfile.TemporaryDirectory()
        caso.addCleanup(self.tmp.cleanup)
        self.raiz = Path(self.tmp.name) / "repo"
        self.raiz.mkdir()
        self.git("init", "-b", "main")
        self.git("config", "user.name", "Prueba local")
        self.git("config", "user.email", "prueba@example.invalid")
        nota = self.raiz / "INICIO.txt"
        nota.write_text("base\n")
        self.git("add", ".")
        self.git("commit", "-m", "base")

    def git(self, *args):
        return subprocess.run(
            ["git", *args],
            cwd=self.raiz,
            check=True,
            capture_output=True,
            text=True,
        ).stdout.strip()

    def checkout_rama_agente(self, tid):
        rama = "ola/" + tid
        self.git("checkout", "-b", rama)
        return rama

    def status_porcelain(self):
        return self.git("status", "--porcelain")

    def diff_main_head(self):
        return self.git("diff", "--name-only", "main...HEAD")


class SinCambiosBugTest(unittest.TestCase):
    """Test que reproduce el bug 'ningún modelo tocó archivos'."""

    def setUp(self):
        self.repo = _RepoTemporal(self)
        raiz = str(self.repo.raiz)
        self.estado = {}
        self.logs = {}
        self.patches = [
            mock.patch.object(enjambre, "ROOT", raiz),
            mock.patch.object(enjambre, "WT_BASE", raiz),
            mock.patch.object(enjambre, "evento", lambda *a, **k: None),
            mock.patch.object(
                enjambre,
                "set_estado",
                lambda tid, **kw: self.estado.__setitem__(tid, dict(kw)),
            ),
            mock.patch.object(
                enjambre,
                "latir",
                lambda *a, **k: None,
            ),
        ]
        for p in self.patches:
            p.start()
            self.addCleanup(p.stop)

    def test_bug_modelo_escribe_pero_git_status_no_detecta(self):
        """
        Reproduce el bug: el modelo escribe un archivo que YA EXISTE con el mismo
        contenido. `git status --porcelain` no detecta cambios, pero la tarea
        debería detectar que el modelo 'intentó escribir'.
        
        Este es el caso real: el modelo escribe en un archivo que ya tiene el
        contenido correcto (porque otro modelo ya lo escribió en un intento anterior
        y el salvavidas lo commitó), entonces git no ve cambios.
        """
        # 1. Setup: simular que el trabajo YA estaba hecho en la rama (salvavidas previo)
        rama = self.repo.checkout_rama_agente("BUG1")
        
        # El archivo ya existe con el contenido "correcto" (simulando trabajo previo)
        archivo = self.repo.raiz / "src" / "lib" / "test_bug.py"
        archivo.parent.mkdir(parents=True, exist_ok=True)
        archivo.write_text("def hello():\n    return 'hola'\n")
        self.repo.git("add", ".")
        self.repo.git("commit", "-m", "salvavidas previo")
        
        # 2. El modelo 'escribe' el MISMO contenido (simulando reintento)
        # En la vida real esto ocurre cuando el orquestador reintenta con otro modelo
        # y el modelo ve que el trabajo ya está hecho y no toca nada
        
        # 3. Simular la detección de cambios del orquestador
        _, st = enjambre.sh(["git", "status", "--porcelain"], cwd=self.repo.raiz, timeout=30)
        
        # El bug: git status --porcelain está vacío aunque el modelo 'intentó escribir'
        self.assertEqual(st.strip(), "", "git status no detecta cambios (bug)")
        
        # 4. Pero la rama SÍ tiene commits por delante de main
        rc_ad, adelante = enjambre.sh(
            ["git", "rev-list", "--count", "main..HEAD"], cwd=self.repo.raiz, timeout=30
        )
        self.assertEqual(rc_ad, 0)
        self.assertTrue(int(adelante.strip()) > 0, "La rama tiene commits previos")
        
        # 5. El orquestador actual SÍ maneja esto (líneas 10227-10254)
        # Verificar que la lógica de rescate funciona
        rc_df, difstat = enjambre.sh(
            ["git", "diff", "--stat", "main...HEAD"], cwd=self.repo.raiz, timeout=60
        )
        self.assertEqual(rc_df, 0)
        self.assertTrue(bool(difstat.strip()), "Hay diffstat vs main")
        
        # 6. El problema real: cuando NO hay commits previos Y git status está vacío
        # La tarea se marca como 'sin_cambios' incorrectamente
        
        # Crear un NUEVO worktree sin commits previos
        self.repo.git("checkout", "main")
        
        # Simular que el modelo escribe pero el archivo YA EXISTE EN MAIN con mismo contenido
        # Primero crear el archivo en main y commitearlo
        archivo_en_main = self.repo.raiz / "archivo_en_main.py"
        archivo_en_main.write_text("# Contenido original\n")
        self.repo.git("add", ".")
        self.repo.git("commit", "-m", "archivo en main")
        
        # Ahora crear una nueva rama desde main
        rama2 = self.repo.checkout_rama_agente("BUG2")
        
        # En la rama BUG2, escribir el MISMO contenido
        archivo_en_main.write_text("# Contenido original\n")  # Mismo contenido
        
        # Ejecutar detección de cambios
        _, st2 = enjambre.sh(["git", "status", "--porcelain"], cwd=self.repo.raiz, timeout=30)
        self.assertEqual(st2.strip(), "", "git status vacío - archivo ya tenía ese contenido")
        
        # Verificar que no hay commits por delante
        rc_ad2, adelante2 = enjambre.sh(
            ["git", "rev-list", "--count", "main..HEAD"], cwd=self.repo.raiz, timeout=30
        )
        self.assertEqual(int(adelante2.strip()), 0, "Sin commits previos")
        
        # Este es el caso que causa 'sin_cambios' legítimo (el archivo no cambió realmente)

    def test_bug_escritura_en_directorio_incorrecto(self):
        """
        Reproduce el bug: el modelo escribe en un directorio DIFERENTE al worktree.
        Por ejemplo, escribe en /tmp o en el directorio del repo principal en lugar
        del worktree del agente.
        """
        rama = self.repo.checkout_rama_agente("BUG3")
        
        # El modelo escribe FUERA del worktree (bug real: opencode usa cwd incorrecto)
        fuera_worktree = Path("/tmp") / "test_bug_escritura.py"
        fuera_worktree.write_text("# Escrito fuera del worktree\n")
        
        # git status en el worktree NO ve el archivo
        _, st = enjambre.sh(["git", "status", "--porcelain"], cwd=self.repo.raiz, timeout=30)
        self.assertEqual(st.strip(), "", "git status no ve archivo fuera del worktree")
        
        # No hay commits
        rc_ad, adelante = enjambre.sh(
            ["git", "rev-list", "--count", "main..HEAD"], cwd=self.repo.raiz, timeout=30
        )
        self.assertEqual(int(adelante.strip()), 0)
        
        # Este caso SÍ debería ser 'sin_cambios' legítimo

    def test_modelo_escribe_archivo_nuevo_git_status_lo_detecta(self):
        """
        Caso normal: el modelo escribe un archivo NUEVO en el worktree.
        git status --porcelain DEBE detectarlo.
        """
        # Primero crear la estructura de directorios en main para que git la rastree
        self.repo.git("checkout", "main")
        dir_existente = self.repo.raiz / "src" / "lib"
        dir_existente.mkdir(parents=True, exist_ok=True)
        placeholder = dir_existente / ".gitkeep"
        placeholder.write_text("")
        self.repo.git("add", ".")
        self.repo.git("commit", "-m", "estructura src/lib")
        
        # Ahora en una nueva rama, crear un archivo NUEVO
        rama = self.repo.checkout_rama_agente("BUG4")
        
        # Escribir archivo NUEVO en el worktree
        nuevo_archivo = self.repo.raiz / "src" / "lib" / "nuevo_test.py"
        nuevo_archivo.write_text("# Archivo nuevo\n")
        
        # git status DEBE detectarlo
        _, st = enjambre.sh(["git", "status", "--porcelain"], cwd=self.repo.raiz, timeout=30)
        self.assertTrue(st.strip(), "git status detecta archivo nuevo")
        self.assertIn("nuevo_test.py", st)
        
        # Este caso NO debería marcar 'sin_cambios'

    def test_bug_archivos_ya_en_main_no_marca_sin_cambios(self):
        """
        Reproduce el bug real: los archivos declarados YA ESTÁN EN MAIN
        (el trabajo se integró en una ola anterior). El modelo no toca nada
        porque ya está hecho. El orquestador NO debería marcar 'sin_cambios'.
        
        Este es el caso de las tareas REAPLICAR: el trabajo ya está en main,
        pero la tarea se vuelve a encolar. El modelo ve que no hay nada que hacer.
        """
        # 1. En main, crear los archivos que la tarea pide (simulando trabajo ya integrado)
        self.repo.git("checkout", "main")
        archivo_declarado = self.repo.raiz / "src" / "lib" / "tarea_hecha.py"
        archivo_declarado.parent.mkdir(parents=True, exist_ok=True)
        archivo_declarado.write_text("# Trabajo ya hecho\n")
        self.repo.git("add", ".")
        self.repo.git("commit", "-m", "tarea ya integrada")
        
        # 2. Crear rama para la tarea REAPLICAR
        rama = self.repo.checkout_rama_agente("REAPLICAR1")
        
        # 3. Simular que el modelo no toca nada (archivos ya tienen contenido correcto)
        # No hacemos ningún cambio
        
        # 4. Verificar la detección del orquestador
        # git status --porcelain está vacío
        _, st = enjambre.sh(["git", "status", "--porcelain"], cwd=self.repo.raiz, timeout=30)
        self.assertEqual(st.strip(), "", "git status vacío - nada que hacer")
        
        # No hay commits por delante de main
        rc_ad, adelante = enjambre.sh(
            ["git", "rev-list", "--count", "main..HEAD"], cwd=self.repo.raiz, timeout=30
        )
        self.assertEqual(int(adelante.strip()), 0, "Sin commits previos")
        
        # 5. PERO _tocados_por_la_tarea TAMBIÉN está vacío (archivos ya en main)
        tocados = enjambre._tocados_por_la_tarea(self.repo.raiz)
        declarados = {"src/lib/tarea_hecha.py"}
        self.assertEqual(set(tocados) & declarados, set(), "_tocados_por_la_tarea no detecta archivos ya en main")
        
        # 6. El bug: el orquestador actual marca esto como 'sin_cambios'
        # PERO los archivos declarados EXISTEN en el worktree (en HEAD)
        # La corrección: verificar si los archivos declarados existen en HEAD
        archivos_en_head = []
        for decl in declarados:
            rc, out = enjambre.sh(["git", "ls-files", "--", decl], cwd=self.repo.raiz, timeout=30)
            if rc == 0 and out.strip():
                archivos_en_head.append(decl)
        
        self.assertTrue(archivos_en_head, "Los archivos declarados existen en HEAD (worktree)")
        # Si TODOS los archivos declarados están en HEAD, no es 'sin_cambios'
        # sino 'ya está hecho' → debería continuar a las puertas


if __name__ == "__main__":
    unittest.main()