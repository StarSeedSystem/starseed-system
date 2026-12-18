"""Pruebas del parche de Cloudroom: diff-files → diff-patch → fallback SSH (sin red, todo simulado)."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
import cloudroom_lanzar as C  # noqa: E402


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


class DiffFiles(unittest.TestCase):
    """_diff_files: room-cli environment diff-files <entorno> --target all --merge-base-branch main --json"""

    def test_diff_files_lista_paths_json(self):
        cli = "room-cli"
        entorno = "e123"
        salida = json.dumps({"files": [{"path": "a.py", "status": "modified"}, {"path": "b.ts", "status": "added"}]})

        def run(orden, **kw):
            self.assertEqual(orden[:4], [cli, "environment", "diff-files", entorno])
            self.assertIn("--target", orden)
            self.assertIn("all", orden)
            self.assertIn("--merge-base-branch", orden)
            self.assertIn("main", orden)
            self.assertIn("--json", orden)
            return Hecho(out=salida)

        paths, err = C._diff_files(cli, entorno, run)
        self.assertEqual(paths, ["a.py", "b.ts"])
        self.assertEqual(err, "")

    def test_diff_files_vacio(self):
        cli = "room-cli"
        entorno = "e123"

        def run(orden, **kw):
            return Hecho(out=json.dumps({"files": []}))

        paths, err = C._diff_files(cli, entorno, run)
        self.assertEqual(paths, [])
        self.assertEqual(err, "")

    def test_diff_files_error_cli(self):
        cli = "room-cli"
        entorno = "e123"

        def run(orden, **kw):
            return Hecho(rc=1, err="fatal: not a git repository")

        paths, err = C._diff_files(cli, entorno, run)
        self.assertEqual(paths, [])
        self.assertIn("diff-files:", err)

    def test_diff_files_json_invalido(self):
        cli = "room-cli"
        entorno = "e123"

        def run(orden, **kw):
            return Hecho(out="no es json")

        paths, err = C._diff_files(cli, entorno, run)
        self.assertEqual(paths, [])
        self.assertIn("diff-files:", err)


class DiffPatch(unittest.TestCase):
    """_diff_patch: room-cli environment diff-patch <entorno> --target all --path <path>..."""

    def test_diff_patch_texto(self):
        cli = "room-cli"
        entorno = "e123"
        paths = ["a.py", "b.ts"]
        parche = "diff --git a/a.py b/a.py\n--- a/a.py\n+++ b/a.py\n@@ -1 +1 @@\n-a\n+b\n"

        def run(orden, **kw):
            self.assertEqual(orden[:4], [cli, "environment", "diff-patch", entorno])
            self.assertIn("--target", orden)
            self.assertIn("all", orden)
            self.assertIn("--path", orden)
            self.assertIn("a.py", orden)
            self.assertIn("--path", orden[orden.index("a.py"):])
            self.assertIn("b.ts", orden)
            return Hecho(out=parche)

        p, err, unavail = C._diff_patch(cli, entorno, paths, run)
        self.assertEqual(p, parche)
        self.assertEqual(err, "")
        self.assertIsNone(unavail)

    def test_diff_patch_unavailable_con_workspacePath(self):
        cli = "room-cli"
        entorno = "e123"
        paths = ["a.py"]
        respuesta = json.dumps({
            "outcome": "unavailable",
            "failure": {"workspacePath": "/home/user/.cloudroom/workspaces/abc", "message": "no Git reader for linux-arm64"}
        })

        def run(orden, **kw):
            return Hecho(out=respuesta)

        p, err, unavail = C._diff_patch(cli, entorno, paths, run)
        self.assertEqual(p, "")
        self.assertEqual(err, "unavailable")
        self.assertIsNotNone(unavail)
        self.assertEqual(unavail["workspacePath"], "/home/user/.cloudroom/workspaces/abc")

    def test_diff_patch_unavailable_sin_workspacePath(self):
        cli = "room-cli"
        entorno = "e123"
        paths = ["a.py"]
        respuesta = json.dumps({"outcome": "unavailable", "failure": {"message": "otro error"}})

        def run(orden, **kw):
            return Hecho(out=respuesta)

        p, err, unavail = C._diff_patch(cli, entorno, paths, run)
        self.assertEqual(p, "")
        self.assertEqual(err, "")  # Sin workspacePath, no hay error "unavailable", cae a parche vacío
        self.assertIsNone(unavail)  # Sin workspacePath, unavail es None

    def test_diff_patch_error_cli(self):
        cli = "room-cli"
        entorno = "e123"
        paths = ["a.py"]

        def run(orden, **kw):
            return Hecho(rc=1, err="environment not found")

        p, err, unavail = C._diff_patch(cli, entorno, paths, run)
        self.assertEqual(p, "")
        self.assertIn("diff-patch:", err)
        self.assertIsNone(unavail)


class ParcheSSHFallback(unittest.TestCase):
    """_parche_ssh_fallback: git -C <workspacePath> diff main...HEAD + git diff HEAD"""

    def test_ssh_fallback_combina_dos_diffs(self):
        ws = "/home/user/.cloudroom/workspaces/abc"
        diff1 = "diff --git a/a.py b/a.py\n--- a/a.py\n+++ b/a.py\n@@ -1 +1 @@\n-a\n+b\n"
        diff2 = "diff --git a/b.py b/b.py\n--- a/b.py\n+++ b/b.py\n@@ -1 +1 @@\n-c\n+d\n"
        # diff1 ya termina en \n, diff2 ya termina en \n → la implementación no añade \n extra al final
        combinado = diff1 + diff2

        def run(orden, **kw):
            if orden[:5] == ["git", "-C", ws, "diff", "main...HEAD"]:
                return Hecho(out=diff1)
            if orden[:5] == ["git", "-C", ws, "diff", "HEAD"]:
                return Hecho(out=diff2)
            return Hecho()

        p, err = C._parche_ssh_fallback(ws, run)
        self.assertEqual(p, combinado)
        self.assertEqual(err, "")

    def test_ssh_fallback_solo_main_head(self):
        ws = "/home/user/.cloudroom/workspaces/abc"
        diff1 = "diff --git a/a.py b/a.py\n--- a/a.py\n+++ b/a.py\n@@ -1 +1 @@\n-a\n+b\n"

        def run(orden, **kw):
            if orden[:5] == ["git", "-C", ws, "diff", "main...HEAD"]:
                return Hecho(out=diff1)
            if orden[:5] == ["git", "-C", ws, "diff", "HEAD"]:
                return Hecho(out="")
            return Hecho()

        p, err = C._parche_ssh_fallback(ws, run)
        # diff1 ya termina en \n, así que no se añade otro
        self.assertEqual(p, diff1)
        self.assertEqual(err, "")

    def test_ssh_fallback_error_main_head(self):
        ws = "/home/user/.cloudroom/workspaces/abc"

        def run(orden, **kw):
            return Hecho(rc=1, err="fatal: bad revision")

        p, err = C._parche_ssh_fallback(ws, run)
        self.assertEqual(p, "")
        self.assertIn("git diff main...HEAD:", err)


class ParcheIntegracion(unittest.TestCase):
    """_parche: flujo completo diff-files → diff-patch → fallback SSH"""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.ordenes = []
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", os.path.join(self.dir, "progreso.json")),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: mock.MagicMock(__enter__=lambda s: None, __exit__=lambda *a: None)),
        ]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def falso(self, respuestas):
        def correr(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            for clave, salida in respuestas:
                if clave(orden):
                    return salida
            return Hecho()
        return correr

    def test_parche_normal_diff_files_then_diff_patch(self):
        """Ruta normal: diff-files devuelve paths, diff-patch devuelve parche, se sube."""
        fila = {"tarea": "A", "hilo": "h1", "entorno": "e1", "rama_pedida": "nube/cr-1/ola/A",
                "base": "base123", "titulo": "test", "ola": "20261217", "t": 1_800_000_000.0}
        hilo = {"environmentId": "e1"}

        diff_files_out = json.dumps({"files": [{"path": "x.py"}]})
        diff_patch_out = "diff --git a/x.py b/x.py\n--- a/x.py\n+++ b/x.py\n@@ -1 +1 @@\n-a\n+b\n"

        def run(orden, **kw):
            self.ordenes.append((orden, kw))
            if orden[1:4] == ["environment", "diff-files", "e1"]:
                return Hecho(out=diff_files_out)
            if orden[1:4] == ["environment", "diff-patch", "e1"]:
                return Hecho(out=diff_patch_out)
            if orden[:2] == ["git", "read-tree"]:
                return Hecho(out="tree123\n")
            if orden[:2] == ["git", "apply"]:
                return Hecho(out="")
            if orden[:2] == ["git", "write-tree"]:
                return Hecho(out="tree456\n")
            if orden[:2] == ["git", "commit-tree"]:
                return Hecho(out="sha789\n")
            if orden[:4] == ["git", "push", "-q", "origin"]:
                return Hecho(out="")
            return Hecho()

        resultado, dato = C._parche(fila, hilo, "room-cli", run)
        self.assertEqual(resultado, "subido")
        self.assertTrue(dato.startswith("sha"))

        # Verificar órdenes
        diff_files_calls = [o for o, _ in self.ordenes if o[1:4] == ["environment", "diff-files", "e1"]]
        self.assertEqual(len(diff_files_calls), 1)
        diff_patch_calls = [o for o, _ in self.ordenes if o[1:4] == ["environment", "diff-patch", "e1"]]
        self.assertEqual(len(diff_patch_calls), 1)
        self.assertIn("--target", diff_patch_calls[0])
        self.assertIn("all", diff_patch_calls[0])
        self.assertIn("--path", diff_patch_calls[0])
        self.assertIn("x.py", diff_patch_calls[0])

    def test_parche_unavailable_fallback_ssh(self):
        """Ruta fallback: diff-patch devuelve unavailable con workspacePath → SSH git diff."""
        fila = {"tarea": "A", "hilo": "h1", "entorno": "e1", "rama_pedida": "nube/cr-1/ola/A",
                "base": "base123", "titulo": "test", "ola": "20261217", "t": 1_800_000_000.0}
        hilo = {"environmentId": "e1"}

        diff_files_out = json.dumps({"files": [{"path": "x.py"}]})
        unavailable = json.dumps({
            "outcome": "unavailable",
            "failure": {"workspacePath": "/home/user/.cloudroom/workspaces/abc", "message": "no Git reader for linux-arm64"}
        })
        ssh_diff1 = "diff --git a/x.py b/x.py\n--- a/x.py\n+++ b/x.py\n@@ -1 +1 @@\n-a\n+b\n"
        ssh_diff2 = ""

        def run(orden, **kw):
            self.ordenes.append((orden, kw))
            if orden[1:4] == ["environment", "diff-files", "e1"]:
                return Hecho(out=diff_files_out)
            if orden[1:4] == ["environment", "diff-patch", "e1"]:
                return Hecho(out=unavailable)
            # SSH fallback commands (git -C <path> diff ...)
            if len(orden) >= 5 and orden[0] == "git" and orden[1] == "-C" and "/home/user/.cloudroom/workspaces/abc" in orden[2] and orden[3] == "diff":
                if "main...HEAD" in orden:
                    return Hecho(out=ssh_diff1)
                if "HEAD" in orden and "main...HEAD" not in orden:
                    return Hecho(out=ssh_diff2)
            if orden[:2] == ["git", "read-tree"]:
                return Hecho(out="tree123\n")
            if orden[:2] == ["git", "apply"]:
                return Hecho(out="")
            if orden[:2] == ["git", "write-tree"]:
                return Hecho(out="tree456\n")
            if orden[:2] == ["git", "commit-tree"]:
                return Hecho(out="sha789\n")
            if orden[:4] == ["git", "push", "-q", "origin"]:
                return Hecho(out="")
            return Hecho()

        resultado, dato = C._parche(fila, hilo, "room-cli", run)
        self.assertEqual(resultado, "subido")
        self.assertTrue(dato.startswith("sha"))

        # Verificar que se llamó diff-patch y luego SSH
        diff_patch_calls = [o for o, _ in self.ordenes if o[1:4] == ["environment", "diff-patch", "e1"]]
        self.assertEqual(len(diff_patch_calls), 1)
        ssh_calls = [o for o, _ in self.ordenes if len(o) >= 5 and o[0] == "git" and o[1] == "-C" and "/home/user/.cloudroom/workspaces/abc" in o[2] and o[3] == "diff"]
        self.assertEqual(len(ssh_calls), 2)

    def test_parche_unavailable_sin_workspacePath_vacio(self):
        """Ruta: diff-patch unavailable SIN workspacePath → parche vacío (no error, cae a vacio)."""
        fila = {"tarea": "A", "hilo": "h1", "entorno": "e1", "rama_pedida": "nube/cr-1/ola/A",
                "base": "base123", "titulo": "test", "ola": "20261217", "t": 1_800_000_000.0}
        hilo = {"environmentId": "e1"}

        diff_files_out = json.dumps({"files": [{"path": "x.py"}]})
        unavailable = json.dumps({"outcome": "unavailable", "failure": {"message": "otro error"}})

        def run(orden, **kw):
            self.ordenes.append((orden, kw))
            if orden[1:4] == ["environment", "diff-files", "e1"]:
                return Hecho(out=diff_files_out)
            if orden[1:4] == ["environment", "diff-patch", "e1"]:
                return Hecho(out=unavailable)
            return Hecho()

        resultado, dato = C._parche(fila, hilo, "room-cli", run)
        self.assertEqual(resultado, "vacio")
        self.assertEqual(dato, "")

    def test_parche_sin_cambios_vacio(self):
        """diff-files devuelve lista vacía → 'vacio'."""
        fila = {"tarea": "A", "hilo": "h1", "entorno": "e1", "rama_pedida": "nube/cr-1/ola/A",
                "base": "base123", "titulo": "test", "ola": "20261217", "t": 1_800_000_000.0}
        hilo = {"environmentId": "e1"}

        diff_files_out = json.dumps({"files": []})

        def run(orden, **kw):
            self.ordenes.append((orden, kw))
            if orden[1:4] == ["environment", "diff-files", "e1"]:
                return Hecho(out=diff_files_out)
            return Hecho()

        resultado, dato = C._parche(fila, hilo, "room-cli", run)
        self.assertEqual(resultado, "vacio")
        self.assertEqual(dato, "")

    def test_parche_error_diff_files(self):
        """diff-files falla → error."""
        fila = {"tarea": "A", "hilo": "h1", "entorno": "e1", "rama_pedida": "nube/cr-1/ola/A",
                "base": "base123", "titulo": "test", "ola": "20261217", "t": 1_800_000_000.0}
        hilo = {"environmentId": "e1"}

        def run(orden, **kw):
            self.ordenes.append((orden, kw))
            if orden[1:4] == ["environment", "diff-files", "e1"]:
                return Hecho(rc=1, err="environment not found")
            return Hecho()

        resultado, dato = C._parche(fila, hilo, "room-cli", run)
        self.assertEqual(resultado, "error")
        self.assertIn("diff-files:", dato)


if __name__ == "__main__":
    unittest.main()
