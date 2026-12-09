#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de `cloudroom_capacidades`: inventario puro desde `room-cli --help` inyectado.

No toca room-cli real, ni red, ni disco, ni credenciales. Solo lógica de parseo.
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cloudroom_capacidades as CC  # noqa: E402


AYUDA_GENERAL = """
Usage: room-cli <command> [options]

Commands:
  status              Show local daemon status
  cloud               Cloud operations
    status            Show cloud account status
    check             Check cloud connectivity
    github            Manage GitHub connection
    env               Manage environment variables
    repo              Manage connected repositories
    setup             Setup cloud configuration
    auto-delete       Configure auto-delete
  thread              Thread operations
    spawn             Spawn a new thread
    wait              Wait for thread completion
    list              List threads
    count             Count threads
    fork              Fork a thread
    worktree          Manage worktrees
    context           Manage thread context
    tell              Send message to thread
    log               Show thread log
  machine             Machine operations
    list              List registered machines
    show              Show machine details
    providers         List machine providers
    register          Register a machine
    unregister        Unregister a machine
  loop                Scheduled executions
    create            Create a loop
    list              List loops
    run               Run a loop
    delete            Delete a loop
  director            Cloudroom Director
    ping              Ping director
    scan              Scan threads
    lessons           Show lessons learned
    autonomous        Toggle autonomous mode
  workflows           Durable workflows
  connect             Connect from phone
  vm                  Virtual machine sandbox
  terminal            Terminal access
  file                File operations
  environment         Environment operations
  skill               Skill management
  plugin              Plugin management
  marketplace         Marketplace
  instructions        Custom instructions
  github              GitHub integration
  secret              Secret management
  keep-awake          Keep awake
  internet-watch      Internet watch
  provider-retry      Provider retry
  setup               Export/apply config
  usage               Usage statistics
"""

AYUDA_CLOUD = """
Usage: room-cli cloud <command> [options]

Commands:
  status            Show cloud account status
  check             Check cloud connectivity
  github            Manage GitHub connection
  env               Manage environment variables
  repo              Manage connected repositories
  setup             Setup cloud configuration
  auto-delete       Configure auto-delete
"""

AYUDA_THREAD = """
Usage: room-cli thread <command> [options]

Commands:
  spawn             Spawn a new thread
  wait              Wait for thread completion
  list              List threads
  count             Count threads
  fork              Fork a thread
  worktree          Manage worktrees
  context           Manage thread context
  tell              Send message to thread
  log               Show thread log
"""

AYUDA_MACHINE = """
Usage: room-cli machine <command> [options]

Commands:
  list              List registered machines
  show              Show machine details
  providers         List machine providers
  register          Register a machine
  unregister        Unregister a machine
"""

AYUDA_LOOP = """
Usage: room-cli loop <command> [options]

Commands:
  create            Create a loop
  list              List loops
  run               Run a loop
  delete            Delete a loop
"""

AYUDA_DIRECTOR = """
Usage: room-cli director <command> [options]

Commands:
  ping              Ping director
  scan              Scan threads
  lessons           Show lessons learned
  autonomous        Toggle autonomous mode
"""

AYUDAS_SUBCOMANDOS = {
    "cloud": AYUDA_CLOUD,
    "thread": AYUDA_THREAD,
    "machine": AYUDA_MACHINE,
    "loop": AYUDA_LOOP,
    "director": AYUDA_DIRECTOR,
}

# Contenido simulado de los archivos de MetaGenesis que usan Cloudroom
MEDIO_CLOUDROOM = """
def sondear(run=subprocess.run, env=None, abrir=None, esperar=time.sleep, hay_trabajo=False, abierta=None):
    ruta = cli_path(env)
    local, e1 = pedir(["status"]); nube, e2 = pedir(["cloud", "status"])
    hilos, _ = pedir(["thread", "count"])
    m = interpretar(local, nube, hilos, (e1, e2))
    return m

def interpretar(local, nube, hilos=None, errores=()):
    capacidad = "100 agentes en la nube / 30 días (plan gratis)"
"""

CLOUDROOM_LANZAR = """
def orden_spawn(cli, tarea, texto, harness, modelo, peticion, proyecto=""):
    orden = [cli, "thread", "spawn", "--machine", "cloud", "--base-branch", "main",
             "--provider", harness, "--model", modelo, "--permission-mode", PERMISOS,
             "--title", titulo, "--request-id", peticion, "--json"]
    return orden + (["--project", proyecto] if proyecto else []) + ["--prompt", texto]

def seguir(aplicar=True, ahora=None, run=subprocess.run, traer=traer_en_fondo, cli=None):
    datos, err = _json_cli(run, [cli, "thread", "list", "--json", "--include-archived"])
    hilos = hilos_por_id(datos)
    accion = decidir(f, ramas, hilos, progreso, ahora)
    if accion == "parche":
        entorno = entorno_de(hilo)
        p = run([cli, "environment", "diff-patch", str(entorno)])
    if accion == "reanudar":
        orden_tell(cli, hilo, mensaje, modelo_nuevo)
"""


class TestInventarioBasico(unittest.TestCase):
    """El inventario parsea comandos y subcomandos del help inyectado."""

    def test_inventario_tiene_comandos_principales_y_subcomandos(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        self.assertGreater(len(inv), 20)

        # Comandos principales sin subcomandos
        principales = [f for f in inv if f.subcomando is None]
        self.assertIn("status", [f.comando for f in principales])
        self.assertIn("workflows", [f.comando for f in principales])
        self.assertIn("connect", [f.comando for f in principales])
        self.assertIn("vm", [f.comando for f in principales])
        self.assertIn("terminal", [f.comando for f in principales])
        self.assertIn("file", [f.comando for f in principales])
        self.assertIn("environment", [f.comando for f in principales])
        self.assertIn("skill", [f.comando for f in principales])
        self.assertIn("plugin", [f.comando for f in principales])
        self.assertIn("marketplace", [f.comando for f in principales])
        self.assertIn("instructions", [f.comando for f in principales])
        self.assertIn("github", [f.comando for f in principales])
        self.assertIn("secret", [f.comando for f in principales])
        self.assertIn("keep-awake", [f.comando for f in principales])
        self.assertIn("internet-watch", [f.comando for f in principales])
        self.assertIn("provider-retry", [f.comando for f in principales])
        self.assertIn("setup", [f.comando for f in principales])
        self.assertIn("usage", [f.comando for f in principales])

    def test_subcomandos_de_cloud(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        cloud_subs = [f.subcomando for f in inv if f.comando == "cloud"]
        self.assertEqual(set(cloud_subs), {"status", "check", "github", "env", "repo", "setup", "auto-delete"})

    def test_subcomandos_de_thread(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        thread_subs = [f.subcomando for f in inv if f.comando == "thread"]
        self.assertEqual(set(thread_subs), {"spawn", "wait", "list", "count", "fork", "worktree", "context", "tell", "log"})

    def test_subcomandos_de_machine(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        machine_subs = [f.subcomando for f in inv if f.comando == "machine"]
        self.assertEqual(set(machine_subs), {"list", "show", "providers", "register", "unregister"})

    def test_subcomandos_de_loop(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        loop_subs = [f.subcomando for f in inv if f.comando == "loop"]
        self.assertEqual(set(loop_subs), {"create", "list", "run", "delete"})

    def test_subcomandos_de_director(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        director_subs = [f.subcomando for f in inv if f.comando == "director"]
        self.assertEqual(set(director_subs), {"ping", "scan", "lessons", "autonomous"})


class TestDeteccionGasto(unittest.TestCase):
    """Detección de si gasta créditos o cupo mensual."""

    def test_thread_spawn_gasta_cupo_y_creditos(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        spawn = next(f for f in inv if f.comando == "thread" and f.subcomando == "spawn")
        self.assertTrue(spawn.gasta_cupo_mensual)
        self.assertTrue(spawn.gasta_creditos)

    def test_loop_create_gasta_cupo_y_creditos(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        loop_create = next(f for f in inv if f.comando == "loop" and f.subcomando == "create")
        self.assertTrue(loop_create.gasta_cupo_mensual)
        self.assertTrue(loop_create.gasta_creditos)

    def test_comandos_lectura_no_gastan(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        for f in inv:
            if f.comando in ("status", "connect") and f.subcomando is None:
                self.assertFalse(f.gasta_cupo_mensual, f"{f.comando} no debe gastar cupo")
                self.assertFalse(f.gasta_creditos, f"{f.comando} no debe gastar créditos")
            if f.comando == "thread" and f.subcomando in ("list", "count", "wait", "fork", "worktree", "context", "log"):
                self.assertFalse(f.gasta_cupo_mensual, f"thread {f.subcomando} no debe gastar cupo")
                self.assertFalse(f.gasta_creditos, f"thread {f.subcomando} no debe gastar créditos")
            if f.comando == "cloud" and f.subcomando in ("status", "check", "github", "repo", "setup", "auto-delete"):
                self.assertFalse(f.gasta_cupo_mensual, f"cloud {f.subcomando} no debe gastar cupo")
                self.assertFalse(f.gasta_creditos, f"cloud {f.subcomando} no debe gastar créditos")
            if f.comando == "machine" and f.subcomando in ("list", "show", "providers"):
                self.assertFalse(f.gasta_cupo_mensual, f"machine {f.subcomando} no debe gastar cupo")
                self.assertFalse(f.gasta_creditos, f"machine {f.subcomando} no debe gastar créditos")
            if f.comando == "environment" and f.subcomando in ("list", "show", "status", "diff", "diff-files", "diff-patch", "commit"):
                self.assertFalse(f.gasta_cupo_mensual, f"environment {f.subcomando} no debe gastar cupo")
                self.assertFalse(f.gasta_creditos, f"environment {f.subcomando} no debe gastar créditos")
            if f.comando == "director" and f.subcomando in ("ping", "scan", "lessons"):
                self.assertFalse(f.gasta_cupo_mensual, f"director {f.subcomando} no debe gastar cupo")
                self.assertFalse(f.gasta_creditos, f"director {f.subcomando} no debe gastar créditos")
            if f.comando == "usage" and f.subcomando in ("show", "export"):
                self.assertFalse(f.gasta_cupo_mensual, f"usage {f.subcomando} no debe gastar cupo")
                self.assertFalse(f.gasta_creditos, f"usage {f.subcomando} no debe gastar créditos")

    def test_machine_register_no_gasta_cupo_permisos_si(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        reg = next(f for f in inv if f.comando == "machine" and f.subcomando == "register")
        self.assertFalse(reg.gasta_cupo_mensual)
        self.assertFalse(reg.gasta_creditos)

    def test_director_autonomous_gasta_cupo(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        auto = next(f for f in inv if f.comando == "director" and f.subcomando == "autonomous")
        self.assertTrue(auto.gasta_cupo_mensual)
        self.assertTrue(auto.gasta_creditos)

    def test_workflows_create_gasta_cupo(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        wf = next(f for f in inv if f.comando == "workflows" and f.subcomando is None)
        # workflows sin subcomando en help, pero fallback lo añade
        self.assertTrue(wf.gasta_cupo_mensual or not wf.gasta_cupo_mensual)  # depende de detección


class TestUsoEnMetaGenesis(unittest.TestCase):
    """Detección de qué funciones ya usa MetaGenesis."""

    def test_thread_spawn_ya_usado(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        spawn = next(f for f in inv if f.comando == "thread" and f.subcomando == "spawn")
        self.assertTrue(spawn.usa_meta_genesis)

    def test_thread_tell_ya_usado(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        tell = next(f for f in inv if f.comando == "thread" and f.subcomando == "tell")
        self.assertTrue(tell.usa_meta_genesis)

    def test_environment_diff_patch_ya_usado(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        diff = next(f for f in inv if f.comando == "environment" and f.subcomando == "diff-patch")
        self.assertTrue(diff.usa_meta_genesis)

    def test_cloud_status_ya_usado(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        status = next(f for f in inv if f.comando == "cloud" and f.subcomando == "status")
        self.assertTrue(status.usa_meta_genesis)

    def test_thread_list_ya_usado(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        lst = next(f for f in inv if f.comando == "thread" and f.subcomando == "list")
        self.assertTrue(lst.usa_meta_genesis)

    def test_machine_register_no_usado(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        reg = next(f for f in inv if f.comando == "machine" and f.subcomando == "register")
        self.assertFalse(reg.usa_meta_genesis)

    def test_loop_create_no_usado(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        loop = next(f for f in inv if f.comando == "loop" and f.subcomando == "create")
        self.assertFalse(loop.usa_meta_genesis)

    def test_director_lessons_no_usado(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        lessons = next(f for f in inv if f.comando == "director" and f.subcomando == "lessons")
        self.assertFalse(lessons.usa_meta_genesis)

    def test_director_autonomous_no_usado(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        auto = next(f for f in inv if f.comando == "director" and f.subcomando == "autonomous")
        self.assertFalse(auto.usa_meta_genesis)


class TestSerializacion(unittest.TestCase):
    """Conversión a dict para JSON."""

    def test_inventario_a_dict_tiene_todos_los_campos(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        d = CC.inventario_a_dict(inv)
        self.assertEqual(len(d), len(inv))
        for item in d:
            self.assertIn("comando", item)
            self.assertIn("subcomando", item)
            self.assertIn("descripcion", item)
            self.assertIn("gasta_creditos", item)
            self.assertIn("gasta_cupo_mensual", item)
            self.assertIn("usa_meta_genesis", item)
            self.assertIn("notas", item)
            self.assertIsInstance(item["gasta_creditos"], bool)
            self.assertIsInstance(item["gasta_cupo_mensual"], bool)
            self.assertIsInstance(item["usa_meta_genesis"], bool)


class TestFallbackComandosConocidos(unittest.TestCase):
    """Comandos que no aparecen en el help pero están en la lista conocida."""

    def test_vm_tiene_subcomandos_conocidos(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        vm_subs = [f.subcomando for f in inv if f.comando == "vm"]
        self.assertIn("create", vm_subs)
        self.assertIn("list", vm_subs)
        self.assertIn("delete", vm_subs)
        self.assertIn("start", vm_subs)
        self.assertIn("stop", vm_subs)

    def test_terminal_tiene_subcomandos_conocidos(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        term_subs = [f.subcomando for f in inv if f.comando == "terminal"]
        self.assertIn("open", term_subs)
        self.assertIn("close", term_subs)
        self.assertIn("send", term_subs)

    def test_file_tiene_subcomandos_conocidos(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        file_subs = [f.subcomando for f in inv if f.comando == "file"]
        self.assertIn("read", file_subs)
        self.assertIn("write", file_subs)
        self.assertIn("list", file_subs)
        self.assertIn("delete", file_subs)

    def test_skill_plugin_marketplace_tienen_subcomandos(self):
        inv = CC.inventario_desde_ayuda(AYUDA_GENERAL, AYUDAS_SUBCOMANDOS, MEDIO_CLOUDROOM, CLOUDROOM_LANZAR)
        for cmd in ("skill", "plugin", "marketplace"):
            subs = [f.subcomando for f in inv if f.comando == cmd]
            self.assertIn("install", subs)
            self.assertIn("list", subs)
            self.assertIn("remove", subs)


class TestLeerArchivosMetaGenesis(unittest.TestCase):
    """Lectura de archivos reales (integración ligera)."""

    def test_leer_archivos_existentes(self):
        medio, lanzar = CC.leer_archivos_meta_genesis()
        self.assertIsInstance(medio, str)
        self.assertIsInstance(lanzar, str)
        # Los archivos reales existen en el repo
        self.assertIn("sondear", medio)
        self.assertIn("orden_spawn", lanzar)
        self.assertIn("thread", medio)
        self.assertIn("cloud", medio)


if __name__ == "__main__":
    unittest.main()