#!/usr/bin/env python3
"""Pruebas de mcp_director.atender con carpeta temporal vía STARSEED_ROOT."""

import importlib.util
import json
import os
import select
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

_CARPETA = Path(__file__).resolve().parent
sys.path.insert(0, str(_CARPETA))

import director_chat

_espec = importlib.util.spec_from_file_location(
    "mcp_director_bajo_prueba", _CARPETA / "mcp_director.py"
)
mcp_director = importlib.util.module_from_spec(_espec)
_espec.loader.exec_module(mcp_director)


class PruebasAtender(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self._guardada = os.environ.get("STARSEED_ROOT")
        os.environ["STARSEED_ROOT"] = self.tmp.name

    def tearDown(self):
        if self._guardada is None:
            os.environ.pop("STARSEED_ROOT", None)
        else:
            os.environ["STARSEED_ROOT"] = self._guardada
        self.tmp.cleanup()

    def _p(self, metodo, params=None, ident=1):
        peticion = {"jsonrpc": "2.0", "id": ident, "method": metodo}
        if params is not None:
            peticion["params"] = params
        return peticion

    def _call(self, nombre, argumentos):
        r = mcp_director.atender(
            self._p("tools/call", {"name": nombre, "arguments": argumentos})
        )
        assert "error" not in r, r.get("error")
        self.assertNotIn("isError", r["result"], r["result"])
        return r["result"]["content"][0]["text"]

    def test_initialize(self):
        r = mcp_director.atender(self._p("initialize"))
        self.assertEqual(r["jsonrpc"], "2.0")
        self.assertEqual(r["result"]["protocolVersion"], "2025-06-18")
        self.assertEqual(r["result"]["serverInfo"]["name"], "starseed-director")
        self.assertEqual(r["result"]["capabilities"], {"tools": {}})

    def test_initialize_negocia_2024_11_05(self):
        r = mcp_director.atender(
            self._p("initialize", {"protocolVersion": "2024-11-05"})
        )
        self.assertEqual(r["result"]["protocolVersion"], "2024-11-05")
        self.assertEqual(r["result"]["serverInfo"]["version"], "1.0.0")

    def test_initialize_version_desconocida_cae_en_actual(self):
        r = mcp_director.atender(
            self._p("initialize", {"protocolVersion": "1999-01-01"})
        )
        self.assertEqual(r["result"]["protocolVersion"], "2025-06-18")

    def test_notificacion_initialized_sin_respuesta(self):
        r = mcp_director.atender(
            {"jsonrpc": "2.0", "method": "notifications/initialized"}
        )
        self.assertIsNone(r)

    def test_notificacion_cancelled_sin_respuesta(self):
        r = mcp_director.atender(
            {"jsonrpc": "2.0", "method": "notifications/cancelled"}
        )
        self.assertIsNone(r)

    def test_peticion_sin_id_no_recibe_respuesta(self):
        r = mcp_director.atender({"jsonrpc": "2.0", "method": "ping"})
        self.assertIsNone(r)

    def test_ping_devuelve_result_vacio(self):
        r = mcp_director.atender(self._p("ping"))
        self.assertEqual(r, {"jsonrpc": "2.0", "id": 1, "result": {}})

    def test_tools_list_diez_herramientas(self):
        r = mcp_director.atender(self._p("tools/list"))
        nombres = [h["name"] for h in r["result"]["tools"]]
        self.assertEqual(
            nombres,
            [
                "director_leer",
                "director_decir",
                "director_bandeja",
                "director_responder",
                "produccion_estado",
                "produccion_candidatos",
                "produccion_historial",
                "produccion_vetar",
                "produccion_pausar",
                "produccion_reanudar",
                "canal_leer",
                "canal_decir",
                "metagenesis_estado",
                "metagenesis_orden",
                "sqlite_estado",
                "sqlite_tablas",
                "sqlite_esquema",
                "sqlite_consulta",
                "postgres_estado",
                "postgres_probar",
                "postgres_consultar",
                "brave_estado",
                "brave_probar",
                "brave_buscar",
            ],
        )

    def test_tools_list_esquemas_completos(self):
        r = mcp_director.atender(self._p("tools/list"))
        for herr in r["result"]["tools"]:
            esquema = herr["inputSchema"]
            with self.subTest(herramienta=herr["name"]):
                self.assertIn("properties", esquema)
                self.assertIn("required", esquema)
                self.assertEqual(esquema.get("additionalProperties"), False)
                self.assertEqual(esquema["type"], "object")

    def test_bandeja_canal_invalido_es_isError(self):
        r = mcp_director.atender(
            self._p(
                "tools/call",
                {"name": "director_bandeja", "arguments": {"canal": "mando"}},
            )
        )
        self.assertNotIn("error", r)
        self.assertTrue(r["result"]["isError"])
        self.assertIn("canal sin bandeja", r["result"]["content"][0]["text"])

    def test_herramienta_desconocida_es_error_de_parametros(self):
        r = mcp_director.atender(
            self._p("tools/call", {"name": "no_existe", "arguments": {}})
        )
        self.assertEqual(r["error"]["code"], -32602)

    def test_decir_y_leer(self):
        self.assertIn(
            "Publicado como md-",
            self._call("director_decir", {"texto": "Hola desde la prueba"}),
        )
        texto = self._call("director_leer", {"limite": 10})
        self.assertIn("Hola desde la prueba", texto)
        self.assertIn("[agente]", texto)

    def test_decir_rol_director_para_claude(self):
        self._call("director_decir", {"texto": "Informe", "de": "claude-cowork"})
        self.assertIn("[director]", self._call("director_leer", {}))

    def test_responder_marca_entrega(self):
        original = director_chat.publicar(
            "Mensaje para ide",
            de="claude-cowork",
            rol="director",
            tipo="mensaje",
            canal="mando",
            canales=["ide"],
        )
        self.assertIn(
            "Mensaje para ide", self._call("director_bandeja", {"canal": "ide"})
        )
        self.assertIn(
            "Respondido a",
            self._call(
                "director_responder",
                {
                    "id": original["id"],
                    "canal": "ide",
                    "texto": "Recibido",
                    "de": "antigravity",
                },
            ),
        )
        self.assertIn(
            "No hay pendientes", self._call("director_bandeja", {"canal": "ide"})
        )

    def test_metodo_desconocido(self):
        r = mcp_director.atender(self._p("no/existe"))
        self.assertEqual(r["error"]["code"], -32601)


class PruebasProduccion(unittest.TestCase):
    """Herramientas de producción (§9, fila MCP) con rutas temporales."""

    _VARS = (
        "STARSEED_PRODUCCION_ESTADO",
        "STARSEED_PRODUCCION_HISTORIAL",
        "STARSEED_PRODUCCION_VETOS",
        "STARSEED_PRODUCCION_PAUSA",
        "STARSEED_PRODUCCION_RAIZ",
        "STARSEED_PRODUCCION_CANDIDATOS",
    )

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = self.tmp.name
        self.rutas = {
            "STARSEED_PRODUCCION_ESTADO": os.path.join(d, "estado.json"),
            "STARSEED_PRODUCCION_HISTORIAL": os.path.join(d, "historial.jsonl"),
            "STARSEED_PRODUCCION_VETOS": os.path.join(d, "vetos", "vetos.json"),
            "STARSEED_PRODUCCION_PAUSA": os.path.join(d, "pausada.json"),
            "STARSEED_PRODUCCION_RAIZ": os.path.join(d, "repo"),
        }
        os.makedirs(self.rutas["STARSEED_PRODUCCION_RAIZ"])
        self._guardadas = {v: os.environ.get(v) for v in self._VARS}
        for v, r in self.rutas.items():
            os.environ[v] = r

    def tearDown(self):
        for v in self._VARS:
            if self._guardadas[v] is None:
                os.environ.pop(v, None)
            else:
                os.environ[v] = self._guardadas[v]
        self.tmp.cleanup()

    def _p(self, metodo, params=None, ident=1):
        peticion = {"jsonrpc": "2.0", "id": ident, "method": metodo}
        if params is not None:
            peticion["params"] = params
        return peticion

    def _call(self, nombre, argumentos):
        r = mcp_director.atender(
            self._p("tools/call", {"name": nombre, "arguments": argumentos})
        )
        assert "error" not in r, r.get("error")
        return r["result"]

    def _texto(self, nombre, argumentos):
        r = self._call(nombre, argumentos)
        self.assertNotIn("isError", r, r)
        return r["content"][0]["text"]

    def _error(self, nombre, argumentos):
        r = self._call(nombre, argumentos)
        self.assertTrue(r.get("isError"), r)
        return r["content"][0]["text"]

    def test_estado_vacio_sin_archivo(self):
        datos = json.loads(self._texto("produccion_estado", {}))
        self.assertEqual(datos["candidatos"], [])
        self.assertEqual(datos["medios"], {})
        self.assertFalse(datos["pausada"])

    def test_estado_lee_archivo_y_marca_pausa(self):
        with open(self.rutas["STARSEED_PRODUCCION_ESTADO"], "w") as f:
            json.dump({"lote": {"sha": "abc"}, "medios": {"web": "abc"}}, f)
        self._texto(
            "produccion_pausar", {"quien": "alex", "motivo": "despliegue manual"}
        )
        datos = json.loads(self._texto("produccion_estado", {}))
        self.assertEqual(datos["lote"], {"sha": "abc"})
        self.assertTrue(datos["pausada"])

    def test_pausar_escribe_quien_motivo_y_reanudar_borra(self):
        ruta = self.rutas["STARSEED_PRODUCCION_PAUSA"]
        texto = self._texto(
            "produccion_pausar", {"quien": "jev", "motivo": "riesgo alto"}
        )
        self.assertIn("pausada por jev", texto)
        with open(ruta, encoding="utf-8") as f:
            pausa = json.load(f)
        self.assertEqual(pausa["quien"], "jev")
        self.assertEqual(pausa["motivo"], "riesgo alto")
        self.assertIn("desde", pausa)
        self.assertIn(
            "reanudada por alex",
            self._texto(
                "produccion_reanudar", {"quien": "alex", "motivo": "resuelto"}
            ),
        )
        self.assertFalse(os.path.exists(ruta))
        self.assertIn(
            "no estaba pausada",
            self._texto(
                "produccion_reanudar", {"quien": "alex", "motivo": "resuelto"}
            ),
        )

    def test_escritura_exige_quien_y_motivo(self):
        for nombre in ("produccion_vetar", "produccion_pausar", "produccion_reanudar"):
            with self.subTest(herramienta=nombre):
                self.assertIn(
                    "quien y motivo son obligatorios",
                    self._error(nombre, {"clave": "abc", "quien": "", "motivo": "x"}),
                )

    def test_vetar_y_candidatos_lo_reflejan(self):
        candidatas = [
            {
                "sha": "abc123def",
                "asunto": "ola/x · integra xki2: salas",
                "tarea": "xki2",
                "archivos": [],
                "medios": [],
                "salvavidas": [],
                "veredictos": {
                    "revision": {"ok": True, "detalle": "ok"},
                    "verificacion": {"ok": True, "detalle": "ok"},
                    "diseno": {"nota": None, "toca_interfaz": False},
                },
            }
        ]
        ruta_cand = os.path.join(self.tmp.name, "candidatas.json")
        with open(ruta_cand, "w") as f:
            json.dump(candidatas, f)
        os.environ["STARSEED_PRODUCCION_CANDIDATOS"] = ruta_cand
        texto = self._texto("produccion_candidatos", {})
        self.assertIn("xki2 [abc123de] elegible", texto)
        self.assertIn(
            "Vetado abc123def",
            self._texto(
                "produccion_vetar",
                {"clave": "abc123def", "quien": "alex", "motivo": "no va"},
            ),
        )
        with open(self.rutas["STARSEED_PRODUCCION_VETOS"], encoding="utf-8") as f:
            self.assertIn("abc123def", json.load(f))
        texto = self._texto("produccion_candidatos", {})
        self.assertIn("bloqueada", texto)
        self.assertIn("vetada por alex", texto)

    def test_historial_sin_archivo_y_con_lineas(self):
        self.assertIn("Sin historial", self._texto("produccion_historial", {}))
        with open(self.rutas["STARSEED_PRODUCCION_HISTORIAL"], "w") as f:
            f.write(json.dumps({"sha": "111", "resultado": "ok"}) + "\n")
            f.write(json.dumps({"sha": "222", "resultado": "revertido"}) + "\n")
            f.write("linea rota\n")
        texto = self._texto("produccion_historial", {"limite": 2})
        self.assertNotIn("111", texto)
        self.assertIn("222", texto)
        self.assertIn("linea rota", texto)

    def test_candidatos_sin_repo_devuelve_mensaje(self):
        texto = self._texto("produccion_candidatos", {})
        self.assertIn("No hay candidatos", texto)


#: (SUP0311E) Tope para que el proceso real conteste `initialize` (antes 5 s, rojo suelto con la Mac cargada).
PLAZO_PROCESO_REAL_S = 30


class PruebasSqlite(unittest.TestCase):
    """Herramientas sqlite del MCP: base temporal, solo lectura y rutas confinadas."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.base = os.path.join(self.tmp.name, "prueba.sqlite")
        con = sqlite3.connect(self.base)
        con.execute("CREATE TABLE tarea (id INTEGER PRIMARY KEY, titulo TEXT)")
        con.executemany("INSERT INTO tarea (titulo) VALUES (?)", [("una",), ("dos",), ("tres",)])
        con.commit()
        con.close()
        self._guardada = os.environ.get("STARSEED_SQLITE_RUTA")
        os.environ["STARSEED_SQLITE_RUTA"] = self.base

    def tearDown(self):
        if self._guardada is None:
            os.environ.pop("STARSEED_SQLITE_RUTA", None)
        else:
            os.environ["STARSEED_SQLITE_RUTA"] = self._guardada
        self.tmp.cleanup()

    def _p(self, nombre, argumentos, ident=1):
        return {
            "jsonrpc": "2.0", "id": ident, "method": "tools/call",
            "params": {"name": nombre, "arguments": argumentos},
        }

    def _texto(self, nombre, argumentos):
        r = mcp_director.atender(self._p(nombre, argumentos))
        self.assertNotIn("error", r, r.get("error"))
        self.assertNotIn("isError", r["result"], r["result"])
        return r["result"]["content"][0]["text"]

    def _fallo(self, nombre, argumentos):
        r = mcp_director.atender(self._p(nombre, argumentos))
        self.assertNotIn("error", r, r.get("error"))
        self.assertTrue(r["result"]["isError"], r["result"])
        return r["result"]["content"][0]["text"]

    def test_estado_conecta_y_cuenta_tablas(self):
        datos = json.loads(self._texto("sqlite_estado", {}))
        self.assertTrue(datos["configurada"])
        self.assertTrue(datos["conectada"])
        self.assertEqual(datos["tablas"], 1)

    def test_estado_sin_base_lo_dice_sin_romper(self):
        os.environ["STARSEED_SQLITE_RUTA"] = os.path.join(self.tmp.name, "sin-base.sqlite")
        datos = json.loads(self._texto("sqlite_estado", {}))
        self.assertFalse(datos["configurada"])
        self.assertIn("no existe la base", datos["detalle"])

    def test_tablas_y_esquema(self):
        self.assertEqual(json.loads(self._texto("sqlite_tablas", {})), ["tarea"])
        self.assertIn("CREATE TABLE tarea", self._texto("sqlite_esquema", {"tabla": "tarea"}))
        self.assertIn("no existe la tabla", self._fallo("sqlite_esquema", {"tabla": "otra"}))

    def test_consulta_parametrizada_y_tope(self):
        datos = json.loads(self._texto("sqlite_consulta", {
            "sql": "SELECT id, titulo FROM tarea WHERE id > ? ORDER BY id",
            "parametros": [0],
            "limite": 2,
        }))
        self.assertEqual(datos["columnas"], ["id", "titulo"])
        self.assertEqual(len(datos["filas"]), 2)
        self.assertTrue(datos["truncada"])
        self.assertEqual(datos["filas"][0]["titulo"], "una")

    def test_rechaza_escritura_ruta_fuera_y_parametros_no_lista(self):
        self.assertIn(
            "solo se permiten SELECT",
            self._fallo("sqlite_consulta", {"sql": "DELETE FROM tarea"}),
        )
        self.assertIn("fuera de las raíces", self._fallo("sqlite_tablas", {"ruta": "/etc/passwd"}))
        self.assertIn(
            "parametros debe ser una lista",
            self._fallo("sqlite_consulta", {"sql": "SELECT 1", "parametros": "1"}),
        )
        con = sqlite3.connect(self.base)
        self.assertEqual(con.execute("SELECT COUNT(*) FROM tarea").fetchone()[0], 3)
        con.close()

    def test_conexion_por_stdio_del_proceso_real(self):
        entorno = dict(os.environ, STARSEED_SQLITE_RUTA=self.base)
        proc = subprocess.Popen(
            [sys.executable, str(_CARPETA / "mcp_director.py")],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            env=entorno, text=True,
        )
        try:
            proc.stdin.write(json.dumps(self._p("sqlite_tablas", {}, ident=7)) + "\n")
            proc.stdin.flush()
            listo, _, _ = select.select([proc.stdout], [], [], PLAZO_PROCESO_REAL_S)
            self.assertTrue(listo, "el MCP no respondió a sqlite_tablas")
            respuesta = json.loads(proc.stdout.readline())
            self.assertEqual(respuesta["id"], 7)
            self.assertEqual(
                json.loads(respuesta["result"]["content"][0]["text"]), ["tarea"]
            )
        finally:
            for canal in (proc.stdin, proc.stdout, proc.stderr):
                if canal is not None:
                    canal.close()
            proc.kill()
            proc.wait()


class PruebasPostgres(unittest.TestCase):
    """Conexión postgres de solo lectura: ni la URL ni su valor salen del entorno."""

    URL = "postgresql://usuario:secreto@base.invalida:5432/os"
    VARS = mcp_director.VARIABLES_DB

    def setUp(self):
        self._guardadas = {v: os.environ.get(v) for v in self.VARS}
        for v in self.VARS:
            os.environ.pop(v, None)

    def tearDown(self):
        for v in self.VARS:
            if self._guardadas[v] is None:
                os.environ.pop(v, None)
            else:
                os.environ[v] = self._guardadas[v]

    def _peticion(self, nombre, argumentos=None, ident=1):
        return {
            "jsonrpc": "2.0", "id": ident, "method": "tools/call",
            "params": {"name": nombre, "arguments": argumentos or {}},
        }

    def _texto(self, nombre, argumentos=None):
        r = mcp_director.atender(self._peticion(nombre, argumentos))
        self.assertNotIn("error", r, r)
        self.assertNotIn("isError", r["result"], r["result"])
        return r["result"]["content"][0]["text"]

    def _error(self, nombre, argumentos=None):
        r = mcp_director.atender(self._peticion(nombre, argumentos))
        self.assertNotIn("error", r, r)
        self.assertTrue(r["result"].get("isError"), r["result"])
        return r["result"]["content"][0]["text"]

    def test_estado_sin_variable_dice_cual_definir(self):
        datos = json.loads(self._texto("postgres_estado"))
        self.assertFalse(datos["configurado"])
        self.assertIsNone(datos["variable"])
        self.assertEqual(datos["variables_aceptadas"], list(self.VARS))
        self.assertEqual(datos["modo"], "solo-lectura")

    def test_estado_devuelve_nombre_no_valor(self):
        os.environ["STARSEED_SUPABASE_DB_URL"] = self.URL
        datos = json.loads(self._texto("postgres_estado"))
        self.assertTrue(datos["configurado"])
        self.assertEqual(datos["variable"], "STARSEED_SUPABASE_DB_URL")
        self.assertNotIn("secreto", json.dumps(datos))

    def test_variable_db_es_pura_y_respeta_precedencia(self):
        self.assertIsNone(mcp_director._variable_db({}))
        self.assertEqual(mcp_director._variable_db({"DATABASE_URL": self.URL}), "DATABASE_URL")
        dos = {"DATABASE_URL": self.URL, "STARSEED_SUPABASE_DB_URL": self.URL}
        self.assertEqual(mcp_director._variable_db(dos), "STARSEED_SUPABASE_DB_URL")

    def test_validar_sql_rechaza_escrituras_y_multiples(self):
        malas = (
            "", "DELETE FROM os_pages", "WITH x AS (UPDATE os_pages SET name='x' SELECT 1)",
            "SELECT 1; SELECT 2", "SELECT 1 --comment", "SELECT 1 /* comentario */",
            "DROP TABLE os_pages", "COPY os_pages FROM STDIN",
        )
        for sql in malas:
            with self.subTest(sql=sql), self.assertRaises(ValueError):
                mcp_director._validar_sql(sql)

    def test_validar_sql_anade_tope_y_respeta_el_existente(self):
        consulta, tope = mcp_director._validar_sql(
            "SELECT slug FROM os_pages ORDER BY name", 20
        )
        self.assertTrue(consulta.endswith(" LIMIT 20"))
        self.assertEqual(tope, 20)
        # Un LIMIT ya presente (con o sin OFFSET) no se duplica.
        con_offset, _ = mcp_director._validar_sql(
            "SELECT * FROM t LIMIT 10 OFFSET 5", 50
        )
        self.assertEqual(con_offset.count("LIMIT"), 1)
        self.assertTrue(con_offset.endswith("OFFSET 5"))
        with self.assertRaises(ValueError):
            mcp_director._validar_sql("SELECT 1", 500)

    def test_validar_sql_limite_no_numerico_da_error_claro(self):
        with self.assertRaises(ValueError) as ctx:
            mcp_director._validar_sql("SELECT 1", "abc")
        self.assertIn("limite", str(ctx.exception))

    def test_probar_sin_conexion_nombra_la_variable(self):
        texto = self._error("postgres_probar")
        self.assertIn("sin conexión", texto)
        self.assertIn("STARSEED_SUPABASE_DB_URL", texto)

    def test_probar_con_psql_falso_devuelve_ok(self):
        os.environ["STARSEED_SUPABASE_DB_URL"] = self.URL
        with mock.patch.object(mcp_director, "_ejecutar_psql", return_value="1"):
            texto = self._texto("postgres_probar")
        self.assertIn("Conexión OK con STARSEED_SUPABASE_DB_URL", texto)
        self.assertIn("solo lectura", texto)

    def test_consultar_pasa_url_por_entorno_y_no_por_argv(self):
        os.environ["STARSEED_SUPABASE_DB_URL"] = self.URL
        vistos = {}

        def falso(orden, **kwargs):
            vistos["orden"] = orden
            vistos["env"] = kwargs["env"]
            return subprocess.CompletedProcess(orden, 0, " slug \n", "")

        with mock.patch.object(mcp_director.subprocess, "run", side_effect=falso):
            texto = self._texto("postgres_consultar", {"sql": "SELECT slug FROM os_pages"})
        self.assertEqual(texto, "slug")
        self.assertNotIn(self.URL, " ".join(vistos["orden"]))
        self.assertEqual(vistos["env"]["PGHOST"], "base.invalida")
        self.assertEqual(vistos["env"]["PGPORT"], "5432")
        self.assertEqual(vistos["env"]["PGUSER"], "usuario")
        self.assertEqual(vistos["env"]["PGDATABASE"], "os")
        self.assertEqual(vistos["env"]["PGSSLMODE"], "require")
        self.assertIn("default_transaction_read_only=on", vistos["env"]["PGOPTIONS"])
        self.assertIn("SELECT slug FROM os_pages LIMIT 50", vistos["orden"])
        self.assertNotIn("secreto", texto)

    def test_entorno_psql_reparte_url_y_respeta_sslmode(self):
        url = "postgresql://u:p@127.0.0.1:55432/os?sslmode=disable"
        env = mcp_director._entorno_psql(url, {})
        self.assertEqual(env["PGHOST"], "127.0.0.1")
        self.assertEqual(env["PGPORT"], "55432")
        self.assertEqual(env["PGUSER"], "u")
        self.assertEqual(env["PGPASSWORD"], "p")
        self.assertEqual(env["PGDATABASE"], "os")
        self.assertEqual(env["PGSSLMODE"], "disable")
        self.assertEqual(mcp_director._entorno_psql("os", {})["PGDATABASE"], "os")

    def test_entorno_psql_host_ipv6_conserva_corchetes(self):
        env = mcp_director._entorno_psql("postgresql://u:p@[2001:db8::1]:5432/os", {})
        self.assertEqual(env["PGHOST"], "[2001:db8::1]")
        self.assertEqual(env["PGPORT"], "5432")
        self.assertEqual(env["PGSSLMODE"], "require")

    def test_error_de_psql_tacha_la_url(self):
        os.environ["DATABASE_URL"] = self.URL
        salida = subprocess.CompletedProcess([], 1, "", "falló con " + self.URL)

        with mock.patch.object(mcp_director.subprocess, "run", return_value=salida):
            texto = self._error("postgres_consultar", {"sql": "SELECT 1"})
        self.assertIn("falló con", texto)
        self.assertIn("***", texto)
        self.assertNotIn("secreto", texto)

    def test_psql_ausente_da_error_claro_no_trace(self):
        os.environ["DATABASE_URL"] = self.URL

        def ausente(*_args, **_kwargs):
            raise OSError("no hay psql")

        with mock.patch.object(mcp_director.subprocess, "run", side_effect=ausente):
            texto = self._error("postgres_probar")
        self.assertIn("psql no disponible", texto)
        self.assertNotIn("secreto", texto)


class PruebasBrave(unittest.TestCase):
    """brave-search de solo lectura: la clave nunca sale del entorno."""

    CLAVE = "clave-secreta-de-prueba"
    VARS = mcp_director.VARIABLES_BRAVE

    def setUp(self):
        self._guardadas = {v: os.environ.get(v) for v in self.VARS}
        self._url_guardada = os.environ.get("STARSEED_BRAVE_URL")
        for v in self.VARS:
            os.environ.pop(v, None)
        os.environ.pop("STARSEED_BRAVE_URL", None)

    def tearDown(self):
        for v in self.VARS:
            if self._guardadas[v] is None:
                os.environ.pop(v, None)
            else:
                os.environ[v] = self._guardadas[v]
        if self._url_guardada is None:
            os.environ.pop("STARSEED_BRAVE_URL", None)
        else:
            os.environ["STARSEED_BRAVE_URL"] = self._url_guardada

    def _peticion(self, nombre, argumentos=None, ident=1):
        return {
            "jsonrpc": "2.0", "id": ident, "method": "tools/call",
            "params": {"name": nombre, "arguments": argumentos or {}},
        }

    def _texto(self, nombre, argumentos=None):
        r = mcp_director.atender(self._peticion(nombre, argumentos))
        self.assertNotIn("error", r, r)
        self.assertNotIn("isError", r["result"], r["result"])
        return r["result"]["content"][0]["text"]

    def _error(self, nombre, argumentos=None):
        r = mcp_director.atender(self._peticion(nombre, argumentos))
        self.assertNotIn("error", r, r)
        self.assertTrue(r["result"].get("isError"), r["result"])
        return r["result"]["content"][0]["text"]

    def test_estado_sin_variable_dice_cual_definir(self):
        datos = json.loads(self._texto("brave_estado"))
        self.assertFalse(datos["configurada"])
        self.assertIsNone(datos["variable"])
        self.assertEqual(datos["variables_aceptadas"], list(self.VARS))
        self.assertEqual(datos["modo"], "solo-lectura")

    def test_estado_devuelve_nombre_no_valor(self):
        os.environ["BRAVE_API_KEY"] = self.CLAVE
        datos = json.loads(self._texto("brave_estado"))
        self.assertTrue(datos["configurada"])
        self.assertEqual(datos["variable"], "BRAVE_API_KEY")
        self.assertNotIn(self.CLAVE, json.dumps(datos))

    def test_variable_brave_es_pura_y_respeta_precedencia(self):
        self.assertIsNone(mcp_director._variable_brave({}))
        self.assertEqual(
            mcp_director._variable_brave({"BRAVE_SEARCH_API_KEY": self.CLAVE}),
            "BRAVE_SEARCH_API_KEY",
        )
        dos = {"BRAVE_API_KEY": self.CLAVE, "BRAVE_SEARCH_API_KEY": self.CLAVE}
        self.assertEqual(mcp_director._variable_brave(dos), "BRAVE_API_KEY")

    def test_validar_busqueda_rechaza_vacias_y_limites(self):
        for q in ("", "   ", None, "x" * 401):
            with self.subTest(q=q), self.assertRaises(ValueError):
                mcp_director._validar_busqueda(q)
        for limite in (0, 21, "abc"):
            with self.subTest(limite=limite), self.assertRaises(ValueError):
                mcp_director._validar_busqueda("hola", limite)
        with self.assertRaises(ValueError):
            mcp_director._validar_busqueda("hola", 5, "ESP")

    def test_url_brave_escapa_parametros(self):
        url = mcp_director._url_brave("hola mundo", 3, "es", "https://x.invalida/buscar")
        self.assertTrue(url.startswith("https://x.invalida/buscar?"))
        self.assertIn("q=hola+mundo", url)
        self.assertIn("count=3", url)
        self.assertIn("country=ES", url)

    def test_extraer_resultados_limpia_html(self):
        datos = {"web": {"results": [
            {"title": " A ", "url": "https://a", "description": "<b>uno</b> y dos"},
            "no-es-dict",
        ]}}
        salida = mcp_director._extraer_resultados(datos, 5)
        self.assertEqual(salida, [
            {"titulo": "A", "url": "https://a", "descripcion": "uno y dos"},
        ])
        with self.assertRaises(ValueError):
            mcp_director._extraer_resultados([], 5)

    def test_buscar_sin_clave_nombra_la_variable(self):
        texto = self._error("brave_buscar", {"q": "hola"})
        self.assertIn("sin conexión", texto)
        self.assertIn("BRAVE_API_KEY", texto)

    def test_buscar_manda_clave_en_cabecera_y_no_en_la_url(self):
        os.environ["BRAVE_API_KEY"] = self.CLAVE
        visto = {}

        class Respuesta:
            headers = {}

            def read(self):
                return b'{"web":{"results":[{"title":"A","url":"https://a","description":"<b>x</b>"}]}}'

            def __enter__(self):
                return self

            def __exit__(self, *_excinfo):
                return False

        def falso(peticion, timeout=10):
            visto["url"] = peticion.full_url
            visto["cabecera"] = next(
                (v for k, v in peticion.headers.items() if k.lower() == "x-subscription-token"),
                None,
            )
            return Respuesta()

        with mock.patch.object(mcp_director.urllib.request, "urlopen", side_effect=falso):
            texto = self._texto("brave_buscar", {"q": "hola mundo", "limite": 2, "pais": "es"})
        datos = json.loads(texto)
        self.assertEqual(datos[0]["descripcion"], "x")
        self.assertNotIn(self.CLAVE, visto["url"])
        self.assertIn("q=hola+mundo", visto["url"])
        self.assertIn("country=ES", visto["url"])
        self.assertEqual(visto["cabecera"], self.CLAVE)
        self.assertNotIn(self.CLAVE, texto)

    def test_error_http_401_da_mensaje_claro_sin_clave(self):
        os.environ["BRAVE_API_KEY"] = self.CLAVE

        def rechazo(peticion, timeout=10):
            fallo = mcp_director.urllib.error.HTTPError(
                peticion.full_url, 401, "no autorizado", {}, None
            )
            fallo.close()
            raise fallo

        with mock.patch.object(mcp_director.urllib.request, "urlopen", side_effect=rechazo):
            texto = self._error("brave_probar")
        self.assertIn("Brave rechazó la clave", texto)
        self.assertNotIn(self.CLAVE, texto)

    def test_probar_con_brave_falso_devuelve_ok(self):
        os.environ["BRAVE_API_KEY"] = self.CLAVE
        falso = {"web": {"results": [
            {"title": "StarSeed OS", "url": "https://starseed-os.vercel.app", "description": ""},
        ]}}
        with mock.patch.object(mcp_director, "_ejecutar_brave", return_value=falso):
            texto = self._texto("brave_probar")
        self.assertIn("Conexión OK con BRAVE_API_KEY", texto)
        self.assertIn("1 resultado(s)", texto)
        self.assertNotIn(self.CLAVE, texto)


class PruebaProcesoReal(unittest.TestCase):
    def test_plazo_del_proceso_real_aguanta_una_mac_cargada(self):
        # (SUP0311E) El 03-11 a las 16:48 falló con 5 s («el servidor no respondió en 5 segundos»).
        self.assertGreaterEqual(PLAZO_PROCESO_REAL_S, 30)

    def test_initialize_por_stdio_en_proceso_real(self):
        with tempfile.TemporaryDirectory() as tmp:
            entorno = dict(os.environ, STARSEED_ROOT=tmp)
            proc = subprocess.Popen(
                [sys.executable, str(_CARPETA / "mcp_director.py")],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=entorno,
                text=True,
            )
            try:
                peticion = {
                    "jsonrpc": "2.0",
                    "id": 1,
                    "method": "initialize",
                    "params": {"protocolVersion": "2025-03-26"},
                }
                proc.stdin.write(json.dumps(peticion) + "\n")
                proc.stdin.flush()
                # (SUP0311E, 03-11) 5 s no bastaban con la Mac a carga 35-57 mientras la autopublicación
                # corre las 4610 pruebas del puente: a las 16:48 este rojo suelto frenó la publicación.
                # `select` vuelve en cuanto hay respuesta (medido: 0,4-1,1 s), así que el plazo largo
                # solo cuenta cuando la máquina va ahogada; un servidor que no contesta sigue fallando.
                listo, _, _ = select.select([proc.stdout], [], [], PLAZO_PROCESO_REAL_S)
                self.assertTrue(listo, "el servidor no respondió en %d segundos" % PLAZO_PROCESO_REAL_S)
                linea = proc.stdout.readline()
                respuesta = json.loads(linea)
                self.assertEqual(respuesta["id"], 1)
                self.assertEqual(
                    respuesta["result"]["protocolVersion"], "2025-03-26"
                )
                self.assertEqual(
                    respuesta["result"]["serverInfo"]["version"], "1.0.0"
                )
            finally:
                proc.kill()
                proc.wait()

    def test_canal_leer_audiovisual_fuera_de_raiz_repo(self):
        with tempfile.TemporaryDirectory() as tmp:
            entorno = dict(os.environ, STARSEED_ROOT=tmp)
            proc = subprocess.Popen(
                [sys.executable, str(_CARPETA / "mcp_director.py")],
                cwd=tmp,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=entorno,
                text=True,
            )
            try:
                peticiones = [
                    {
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "initialize",
                        "params": {"protocolVersion": "2025-03-26"},
                    },
                    {
                        "jsonrpc": "2.0",
                        "id": 2,
                        "method": "tools/call",
                        "params": {
                            "name": "canal_leer",
                            "arguments": {"canal": "audiovisual", "limite": 5},
                        },
                    },
                ]
                for p in peticiones:
                    proc.stdin.write(json.dumps(p) + "\n")
                proc.stdin.flush()
                listo, _, _ = select.select([proc.stdout], [], [], PLAZO_PROCESO_REAL_S)
                self.assertTrue(listo, "el servidor no respondió a initialize")
                _ = json.loads(proc.stdout.readline())
                listo2, _, _ = select.select([proc.stdout], [], [], PLAZO_PROCESO_REAL_S)
                self.assertTrue(listo2, "el servidor no respondió a canal_leer")
                resp = json.loads(proc.stdout.readline())
                self.assertEqual(resp["id"], 2)
                self.assertFalse(resp["result"].get("isError"))
                self.assertEqual(
                    resp["result"]["content"][0]["text"],
                    "Todavía no hay mensajes.",
                )
            finally:
                proc.kill()
                proc.wait()

    def test_leer_canal_herramienta_existe_y_funciona(self):
        """Prueba que la herramienta leer_canal existe y devuelve mensajes del canal."""
        with tempfile.TemporaryDirectory() as tmp:
            entorno = dict(os.environ, STARSEED_ROOT=tmp)
            proc = subprocess.Popen(
                [sys.executable, str(_CARPETA / "mcp_director.py")],
                cwd=tmp,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=entorno,
                text=True,
            )
            try:
                peticiones = [
                    {
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "initialize",
                        "params": {"protocolVersion": "2025-03-26"},
                    },
                    {
                        "jsonrpc": "2.0",
                        "id": 2,
                        "method": "tools/call",
                        "params": {
                            "name": "leer_canal",
                            "arguments": {"canal": "principal", "limite": 5},
                        },
                    },
                ]
                for p in peticiones:
                    proc.stdin.write(json.dumps(p) + "\n")
                proc.stdin.flush()
                listo, _, _ = select.select([proc.stdout], [], [], PLAZO_PROCESO_REAL_S)
                self.assertTrue(listo, "el servidor no respondió a initialize")
                _ = json.loads(proc.stdout.readline())
                listo2, _, _ = select.select([proc.stdout], [], [], PLAZO_PROCESO_REAL_S)
                self.assertTrue(listo2, "el servidor no respondió a leer_canal")
                resp = json.loads(proc.stdout.readline())
                self.assertEqual(resp["id"], 2)
                self.assertFalse(resp["result"].get("isError"), resp["result"])
                self.assertIn(
                    "Todavía no hay mensajes",
                    resp["result"]["content"][0]["text"],
                )
            finally:
                proc.kill()
                proc.wait()

    def test_leer_canal_canal_invalido_es_error(self):
        """Prueba que leer_canal rechaza canales no válidos."""
        with tempfile.TemporaryDirectory() as tmp:
            entorno = dict(os.environ, STARSEED_ROOT=tmp)
            proc = subprocess.Popen(
                [sys.executable, str(_CARPETA / "mcp_director.py")],
                cwd=tmp,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                env=entorno,
                text=True,
            )
            try:
                peticiones = [
                    {
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "initialize",
                        "params": {"protocolVersion": "2025-03-26"},
                    },
                    {
                        "jsonrpc": "2.0",
                        "id": 2,
                        "method": "tools/call",
                        "params": {
                            "name": "leer_canal",
                            "arguments": {"canal": "inexistente", "limite": 5},
                        },
                    },
                ]
                for p in peticiones:
                    proc.stdin.write(json.dumps(p) + "\n")
                proc.stdin.flush()
                listo, _, _ = select.select([proc.stdout], [], [], PLAZO_PROCESO_REAL_S)
                self.assertTrue(listo, "el servidor no respondió a initialize")
                _ = json.loads(proc.stdout.readline())
                listo2, _, _ = select.select([proc.stdout], [], [], PLAZO_PROCESO_REAL_S)
                self.assertTrue(listo2, "el servidor no respondió a leer_canal")
                resp = json.loads(proc.stdout.readline())
                self.assertEqual(resp["id"], 2)
                self.assertTrue(resp["result"].get("isError"), resp["result"])
                self.assertIn(
                    "canal no válido",
                    resp["result"]["content"][0]["text"].lower(),
                )
            finally:
                proc.kill()
                proc.wait()


if __name__ == "__main__":
    unittest.main()
