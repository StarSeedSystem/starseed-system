"""CLR1201Q-d1: reutilización de hilos de nube existentes cuando el cupo de 10 nuevos/mes está agotado.
Todo simulado: nunca se ejecuta room-cli de verdad ni se sale a la red."""
import json
import os
import sys
import tempfile
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_lanzar as C  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402

AHORA = 1_800_000_000.0
DIA = 86400

# Catálogo con modelos gratuitos de opencode y codex
OPENCODE = {"id": "opencode", "models": [{"model": "big-pickle"}, {"model": "deepseek-v4.1-flash-free"}]}
CODEX = {"id": "codex", "models": [{"model": "gpt-6-luna"}]}
NUBE = {"authenticated": True, "harnesses": [OPENCODE, CODEX]}

SOLO_GEMINI = {"variables": [{"name": "GEMINI_API_KEY"}]}


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


class TestReutilizarHilos(unittest.TestCase):
    """Cuando el cupo de hilos nuevos está agotado, se reutilizan hilos idle/error existentes."""

    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        parches = [mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
                   mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
                   mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
                   mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
                   mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
                   mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
                   mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
                   mock.patch.object(CM, "PI_MODELOS", "/nonexistent/cloudroom-pi-modelos.json"),
                   mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj"}),
                   mock.patch.object(C.traer_nube, "_colas_por_id", lambda: {
                       "A": ("cola-x.json", {"id": "A", "titulo": "uno", "ola": "1201Q", "prompt": "haz A"}),
                       "B": ("cola-x.json", {"id": "B", "titulo": "dos", "prompt": "haz B"})})]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def campo(self, orden, flag):
        return orden[orden.index(flag) + 1]

    def es(self, orden, *args):
        return orden[1:1 + len(args)] == list(args)

    def correr(self, spawn=None, update=None, tell=None, hilos_list=None):
        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            if self.es(orden, "cloud", "status"):
                return Hecho(out=json.dumps(NUBE))
            if self.es(orden, "cloud", "env", "list"):
                return Hecho(out=json.dumps(SOLO_GEMINI))
            if self.es(orden, "thread", "list"):
                return Hecho(out=json.dumps(hilos_list or {"threads": []}))
            if self.es(orden, "thread", "spawn"):
                if spawn:
                    return spawn(orden)
                return Hecho(rc=1, err="Cloud: You started 10 new cloud threads this month, the Free plan's limit")
            if self.es(orden, "thread", "update"):
                if update:
                    return update(orden)
                return Hecho(out=json.dumps({"ok": True}))
            if self.es(orden, "thread", "tell"):
                if tell:
                    return tell(orden)
                return Hecho(out=json.dumps({"ok": True, "delivery": "sent"}))
            return Hecho()
        return run

    def test_cupo_agotado_reutiliza_hilo_idle(self):
        """Si spawn falla por cupo, busca un hilo idle y hace update+tell."""
        hilos_existentes = {"threads": [
            {"id": "h-idle-1", "status": "idle", "executionTarget": "cloud"},
            {"id": "h-idle-2", "status": "completed", "executionTarget": "cloud"}]}
        correr = self.correr(hilos_list=hilos_existentes)
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        # Debe haber llamado a thread update y thread tell, NO a thread spawn
        cmds = [o[0] for o in self.ordenes]
        self.assertFalse(any(self.es(c, "thread", "spawn") for c in cmds), "No debe hacer spawn cuando cupo agotado")
        self.assertTrue(any(self.es(c, "thread", "update") for c in cmds), "Debe hacer update del hilo")
        self.assertTrue(any(self.es(c, "thread", "tell") for c in cmds), "Debe hacer tell al hilo")
        # El hilo reutilizado debe quedar registrado
        reg = C.leer_registro()
        self.assertEqual(len(reg), 1)
        self.assertEqual(reg[0]["hilo"], "h-idle-1")
        self.assertEqual(reg[0]["reutilizado"], True)

    def test_cupo_agotado_reutiliza_hilo_error(self):
        """Si no hay idle, reutiliza uno en error."""
        hilos_existentes = {"threads": [
            {"id": "h-error-1", "status": "error", "executionTarget": "cloud"}]}
        correr = self.correr(hilos_list=hilos_existentes)
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        cmds = [o[0] for o in self.ordenes]
        self.assertTrue(any(self.es(c, "thread", "update") for c in cmds))
        self.assertTrue(any(self.es(c, "thread", "tell") for c in cmds))

    def test_reutilizacion_respeta_tope_simultaneos(self):
        """No reutiliza más hilos de los que permite el tope simultáneo por proveedor."""
        hilos_existentes = {"threads": [
            {"id": f"h-{i}", "status": "idle", "executionTarget": "cloud"} for i in range(5)]}
        # Tope de 2 simultáneos para nvidia
        with mock.patch.object(C.CM, "simultaneos_declarados", lambda ruta=None: {"nvidia": 2}):
            # Ya hay 2 hilos de nvidia activos en el registro
            json.dump([{"harness": "opencode", "modelo": "nvidia/kimi-k3", "hilo": "h-activo-1"},
                       {"harness": "opencode", "modelo": "nvidia/deepseek-v4-pro", "hilo": "h-activo-2"}],
                      open(C.REGISTRO, "w"))
            correr = self.correr(hilos_list=hilos_existentes)
            r = C.lanzar(["A", "B", "C"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
            # Solo debe lanzar 2 (el tope), el tercero espera
            self.assertEqual(len(r["lanzadas"]), 2)

    def test_hilo_reutilizado_registra_tarea_en_registro(self):
        """El registro de hilos debe guardar qué tarea lleva cada hilo reutilizado."""
        hilos_existentes = {"threads": [{"id": "h-reuse-1", "status": "idle", "executionTarget": "cloud"}]}
        correr = self.correr(hilos_list=hilos_existentes)
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        reg = C.leer_registro()
        self.assertTrue(reg[0].get("reutilizado"))
        self.assertEqual(reg[0]["tarea"], "A")
        # Verificar que se guardó en cloudroom-hilos.json
        with open(C.REGISTRO) as f:
            data = json.load(f)
        self.assertTrue(any(x.get("reutilizado") for x in data))

    def test_si_no_hay_hilos_reutilizables_falla_con_motivo(self):
        """Si no hay hilos idle/error disponibles, devuelve motivo claro."""
        hilos_existentes = {"threads": [
            {"id": "h-busy", "status": "running", "executionTarget": "cloud"}]}
        correr = self.correr(hilos_list=hilos_existentes)
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertEqual(r["lanzadas"], [])
        self.assertIn("sin hilos reutilizables", r["motivo"].lower())

    def test_update_cambia_modelo_y_tell_envía_brief(self):
        """El update debe cambiar provider/modelo y el tell enviar el brief completo."""
        hilos_existentes = {"threads": [{"id": "h-1", "status": "idle", "executionTarget": "cloud"}]}
        update_recibido = []
        tell_recibido = []
        def mi_update(orden):
            update_recibido.append(orden)
            return Hecho(out=json.dumps({"ok": True}))
        def mi_tell(orden):
            tell_recibido.append(orden)
            return Hecho(out=json.dumps({"ok": True}))
        correr = self.correr(hilos_list=hilos_existentes, update=mi_update, tell=mi_tell)
        r = C.lanzar(["A"], medio={"estado": "usable"}, ahora=AHORA, run=correr, cli="room-cli")
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertTrue(update_recibido)
        self.assertTrue(tell_recibido)
        # Verificar que el update incluye --provider y --model
        upd = update_recibido[0]
        self.assertIn("--provider", upd)
        self.assertIn("--model", upd)
        # Verificar que el tell incluye el mensaje
        tell = tell_recibido[0]
        self.assertIn("--prompt", tell) or any("haz A" in str(x) for x in tell)


class TestReutilizarHilosModelos(unittest.TestCase):
    """Pruebas puras de la lógica de selección de hilos para reutilizar."""

    def test_hilos_reutilizables_solo_idle_y_error(self):
        from cloudroom_lanzar import hilos_por_id, estado_hilo
        hilos = {
            "h1": {"status": "idle", "executionTarget": "cloud"},
            "h2": {"status": "completed", "executionTarget": "cloud"},
            "h3": {"status": "error", "executionTarget": "cloud"},
            "h4": {"status": "running", "executionTarget": "cloud"},
            "h5": {"status": "queued", "executionTarget": "cloud"},
        }
        # Solo idle, completed, error son reutilizables (terminados)
        reutilizables = [h for h, datos in hilos.items()
                         if estado_hilo(datos) == "terminado" and datos.get("executionTarget") == "cloud"]
        self.assertEqual(set(reutilizables), {"h1", "h2", "h3"})

    def test_no_reutiliza_hilos_con_tarea_activa(self):
        """Un hilo que ya tiene una tarea asignada en el registro no se reutiliza."""
        from cloudroom_lanzar import abiertos
        registro = [
            {"tarea": "A", "hilo": "h1", "t": AHORA},
            {"tarea": "B", "hilo": "h2", "t": AHORA, "final": "traida"},
        ]
        activos = {x["hilo"] for x in abiertos(registro)}
        self.assertEqual(activos, {"h1"})  # h2 ya terminó


if __name__ == "__main__":
    unittest.main()
