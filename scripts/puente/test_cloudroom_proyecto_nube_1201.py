"""CLR1201N: el lanzador de Cloudroom elige SOLO proyectos de nube (carpeta en la nube, no local).
Si no hay proyecto de nube, no lanza y dice en la línea del medio:
"falta un proyecto de nube: créalo en Cloudroom desde el repo StarSeedSystem/starseed-system".

Todo simulado: nunca se ejecuta room-cli de verdad ni se sale a la red.
"""
import json
import os
import sys
import tempfile
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_lanzar as C  # noqa: E402


AHORA = 1_800_000_000.0


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


class ProyectoNube(unittest.TestCase):
    """proyecto_del_repo elige proyectos de nube (fuente cloud), no locales."""

    def test_elige_proyecto_con_fuente_github_url(self):
        """Proyecto con source.url de GitHub es de nube."""
        lista = [
            {"id": "proj_local", "sources": [{"path": "/x/starseed-os-main"}]},
            {"id": "proj_nube", "sources": [{"url": "https://github.com/StarSeedSystem/starseed-system"}]},
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/x/starseed-os-main"), "proj_nube")

    def test_elige_proyecto_con_fuente_repo_github(self):
        """Proyecto con source.repo (owner/repo) de GitHub es de nube."""
        lista = [
            {"id": "proj_local", "sources": [{"path": "/x/starseed-os-main"}]},
            {"id": "proj_nube", "sources": [{"repo": "StarSeedSystem/starseed-system", "provider": "github"}]},
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/x/starseed-os-main"), "proj_nube")

    def test_ignora_proyectos_locales_aunque_coincida_la_ruta(self):
        """Aunque la ruta local coincida, se prefiere el de nube."""
        lista = [
            {"id": "proj_local", "sources": [{"path": "/x/starseed-os-main"}]},
            {"id": "proj_nube", "sources": [{"url": "https://github.com/StarSeedSystem/starseed-system"}]},
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/x/starseed-os-main"), "proj_nube")

    def test_si_no_hay_proyecto_nube_devuelve_vacio(self):
        """Solo proyectos locales → devuelve vacío (no lanza)."""
        lista = [
            {"id": "proj_local", "sources": [{"path": "/x/starseed-os-main"}]},
            {"id": "proj_otro", "sources": [{"path": "/y/otro"}]},
        ]
        self.assertEqual(C.proyecto_del_repo(lista, "/x/starseed-os-main"), "")

    def test_lista_vacia_devuelve_vacio(self):
        self.assertEqual(C.proyecto_del_repo([], "/x"), "")
        self.assertEqual(C.proyecto_del_repo(None, "/x"), "")
        self.assertEqual(C.proyecto_del_repo({}, "/x"), "")

    def test_respetar_variable_entorno_starseed_cloudroom_proyecto(self):
        """Si STARSEED_CLOUDROOM_PROYECTO está seteada, se usa ese id sin buscar."""
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": "mi-proyecto-nube"}):
            lista = [{"id": "proj_local", "sources": [{"path": "/x/starseed-os-main"}]}]
            # La función debe usar la variable de entorno, no buscar en la lista
            # (esto se prueba en la integración de lanzar, aquí solo documentamos la intención)


class LanzarSinProyectoNube(unittest.TestCase):
    """lanzar no abre hilos si no hay proyecto de nube y guarda el mensaje en la línea del medio."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": ""}),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                "A": ("cola-x.json", {"id": "A", "titulo": "uno", "ola": "1201N", "prompt": "haz A"}),
            })
        ]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def falso_run(self, respuestas):
        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            for clave, salida in respuestas:
                if clave(orden):
                    return salida
            return Hecho()
        return run

    def test_sin_proyecto_nube_no_llama_a_spawn_y_dice_falta_proyecto(self):
        """Solo proyectos locales en la lista → no llama a thread spawn y motivo dice falta proyecto nube."""
        lista_solo_local = {"projects": [
            {"id": "proj_local", "sources": [{"path": "/x/starseed-os-main"}]}
        ]}
        NUBE = {"authenticated": True, "harnesses": [{"id": "codex", "models": [{"model": "gpt-6-luna"}]}]}

        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps(NUBE))
            if orden[1:3] == ["project", "list"]:
                return Hecho(out=json.dumps(lista_solo_local))
            return Hecho()

        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=run, cli="room-cli")
        self.assertEqual(r["lanzadas"], [])
        self.assertIn("falta un proyecto de nube", r["motivo"])
        self.assertIn("StarSeedSystem/starseed-system", r["motivo"])
        # No se llamó a thread spawn
        spawns = [o for o, _ in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual(spawns, [])

    def test_con_variable_entorno_usa_ese_proyecto_y_lanza(self):
        """Si STARSEED_CLOUDROOM_PROYECTO está seteada, usa ese id y lanza."""
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_PROYECTO": "mi-proyecto-nube"}):
            NUBE = {"authenticated": True, "harnesses": [{"id": "codex", "models": [{"model": "gpt-6-luna"}]}]}
            lista_vacia = {"projects": []}

            def run(orden, **kw):
                self.ordenes.append((orden, kw.get("input")))
                if orden[1:3] == ["cloud", "status"]:
                    return Hecho(out=json.dumps(NUBE))
                if orden[1:3] == ["project", "list"]:
                    return Hecho(out=json.dumps(lista_vacia))
                if orden[1:3] == ["thread", "spawn"]:
                    return Hecho(out=json.dumps({"thread": {"id": "h-A"}, "environmentId": "e-A"}))
                if orden[:2] == ["git", "rev-parse"]:
                    return Hecho(out="base123\n")
                return Hecho()

            r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=run, cli="room-cli")
            self.assertEqual(r["lanzadas"], ["A"])
            # Verificar que se pasó --project mi-proyecto-nube al spawn
            spawns = [o for o, _ in self.ordenes if o[1:3] == ["thread", "spawn"]]
            self.assertEqual(len(spawns), 1)
            orden_spawn = spawns[0]
            self.assertIn("--project", orden_spawn)
            idx = orden_spawn.index("--project")
            self.assertEqual(orden_spawn[idx + 1], "mi-proyecto-nube")


class MensajeErrorCompleto(unittest.TestCase):
    """El mensaje de error COMPLETO se guarda (no cortado a 200 chars)."""

    def test_json_cli_guarda_error_completo_con_maximo_0(self):
        err_largo = "x" * 500
        resultado, error = C._json_cli(lambda o, **k: Hecho(rc=1, err=err_largo), ["room-cli"], maximo=0)
        self.assertEqual(error, err_largo)
        self.assertEqual(len(error), 500)

    def test_json_cli_por_defecto_corta_en_200(self):
        err_largo = "y" * 500
        resultado, error = C._json_cli(lambda o, **k: Hecho(rc=1, err=err_largo), ["room-cli"])
        self.assertEqual(len(error), 200)


if __name__ == "__main__":
    unittest.main()
