# -*- coding: utf-8 -*-
"""Pruebas del agente de síntesis (SDP1111D): tres fases, zona CDMX, cola con
prefijo `cola-suenos-`, puntuación con Jev, entrega a Telegram, escritura
atómica, una entrega al día, cerrojo. Puras: sin red, sin orquestador."""
import http.client
import io
import json
import os
import socket
import sys
import tempfile
import unittest
import urllib.request
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

# SIN1114: también al correr este archivo con unittest fuera de pytest, las pruebas nunca
# habilitan los envíos ni las subidas reales.
os.environ["STARSEED_PRUEBAS"] = "1"

import agente_sintesis as A
import sintesis_fuentes as SF
import sintesis_tareas as ST
import huerfanas_criticas as HC
import contexto_sintesis as CS


AHORA_CDMX_00 = datetime(2026, 11, 19, 7, 0, tzinfo=timezone.utc)  # 01:00 CDMX
AHORA_CDMX_06 = datetime(2026, 11, 19, 12, 30, tzinfo=timezone.utc)  # 06:30 CDMX
AHORA_CDMX_07 = datetime(2026, 11, 19, 13, 54, tzinfo=timezone.utc)  # 07:54 CDMX
FECHA = "2026-11-19"


def ctx_base():
    return {"fecha": FECHA, "sintesis_previas": [], "mananas": [],
            "rotacion": {"videos": ["Vídeo 4", "Vídeo 5"], "contactos": ["Cole Hastings"],
                         "categorias": ["solarpunk"]},
            "imaginacion": [], "informes": [], "resumen_actividad": None}


class TestFaseActual(unittest.TestCase):
    def test_fase_recolectar_antes_de_0030(self):
        # 00:00 CDMX = 06:00 UTC
        ahora = datetime(2026, 11, 11, 6, 0, tzinfo=timezone.utc)
        self.assertEqual(A._fase_actual(ahora), "recolectar")

    def test_fase_redactar_entre_0030_y_0630(self):
        self.assertEqual(A._fase_actual(AHORA_CDMX_00), "redactar")
        self.assertEqual(A._fase_actual(AHORA_CDMX_06), "redactar")

    def test_fase_entregar_despues_de_0630(self):
        self.assertEqual(A._fase_actual(AHORA_CDMX_07), "entregar")


class TestFechaCDMX(unittest.TestCase):
    def test_fecha_cdmx_correcta(self):
        self.assertEqual(A._fecha_cdmx(AHORA_CDMX_00), FECHA)
        self.assertEqual(A._fecha_cdmx(AHORA_CDMX_06), FECHA)
        self.assertEqual(A._fecha_cdmx(AHORA_CDMX_07), FECHA)


class TestGenerarTareasAnalisis(unittest.TestCase):
    def test_siete_ramas_con_ids_sin_formato(self):
        ctx = ctx_base()
        tareas = ST.generar_tareas_analisis(ctx, "/tmp", ahora=A._iso(AHORA_CDMX_00))
        self.assertEqual(len(tareas), 7)
        ramas = [t["rama"] for t in tareas]
        self.assertEqual(ramas, ["contactos", "noticias", "referencias", "actividad", "ideas", "guiones", "youtube"])
        for t in tareas:
            self.assertTrue(t["id"].startswith("SIN"))
            self.assertEqual(t["tipo"], "analisis")
            self.assertEqual(t["modo"], "libre")
            self.assertEqual(t["capacidad"], "alta")
            self.assertEqual(t["agente"], "sintesis-produccion")
            self.assertEqual(t["salida"], f"starseed_memory_root/imaginacion/agentes/sintesis-{FECHA}-{t['rama']}.json")
            self.assertTrue(t["privado"] == (t["rama"] == "actividad"))


class TestCiclo(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        os.makedirs(self.raiz)
        self.home = os.path.join(self.tmp, "home")

    def tearDown(self):
        self._tmp.cleanup()

    def test_cola_con_prefijo_de_suenos(self):
        self.assertTrue(A.NOMBRE_COLA.startswith("cola-suenos-"))

    def test_ciclo_recolectar_encola_tareas(self):
        # Usa 00:00 CDMX para fase recolectar
        ahora_recolectar = datetime(2026, 11, 11, 6, 0, tzinfo=timezone.utc)
        r = A.ciclo(self.raiz, ahora_recolectar, encargar=False, jev=False, home=self.home, seco=True)
        self.assertTrue(r["toca"])
        self.assertEqual(r["fase"], "recolectar")
        self.assertEqual(r["resultado"]["accion"], "seco")
        self.assertEqual(len(r["resultado"]["tareas"]), 0)

    def test_ciclo_redactar_espera_salidas(self):
        r = A.ciclo(self.raiz, AHORA_CDMX_06, encargar=False, jev=False, home=self.home, seco=True)
        self.assertEqual(r["fase"], "redactar")
        self.assertEqual(r["resultado"]["accion"], "esperando_salidas")

    def test_ciclo_entregar_sin_sintesis_en_seco_no_escribe(self):
        r = A.ciclo(self.raiz, AHORA_CDMX_07, encargar=False, jev=False, home=self.home, seco=True)
        self.assertEqual(r["fase"], "entregar")
        self.assertEqual(r["resultado"]["accion"], "seco")
        self.assertFalse(os.path.exists(os.path.join(self.raiz, A.REL_SINTESIS)))

    def test_entregar_con_sintesis_envia_resumen_y_completa(self):
        # Crea síntesis en disco
        os.makedirs(os.path.join(self.raiz, A.REL_SINTESIS), exist_ok=True)
        texto = "Síntesis completa con fuentes y fechas. " * 100
        ruta = os.path.join(self.raiz, A.REL_SINTESIS, f"{FECHA}.md")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(texto)
        enviados = []

        def enviar_falso(texto, **kw):
            enviados.append(texto)
            return {"ok": True, "trozos": 1}

        # Sustituye urllib.request.urlopen y socket.create_connection por funciones que lanzan ErrorRedEnPruebas
        original_urlopen = urllib.request.urlopen
        original_socket_create = socket.create_connection
        urllib.request.urlopen = lambda *args, **kwargs: (_ for _ in ()).throw(self.G.ErrorRedEnPruebas("urlopen bloqueado en pruebas"))
        socket.create_connection = lambda *args, **kwargs: (_ for _ in ()).throw(self.G.ErrorRedEnPruebas("socket bloqueado en pruebas"))

        try:
            r = A.ciclo(self.raiz, AHORA_CDMX_07, encargar=False, jev=False,
                            enviar=enviar_falso, home=self.home, seco=False,
                            subir_drive=lambda f, t: "doc-falso")
        finally:
            # Restaura los métodos originales
            urllib.request.urlopen = original_urlopen
            socket.create_connection = original_socket_create

        self.assertTrue(r["ok"])
        self.assertEqual(r["resultado"]["accion"], "entregada")
        self.assertEqual(len(enviados), 2)
        self.assertTrue(len(enviados[0]) >= A.RESUMEN_MIN and len(enviados[0]) <= A.RESUMEN_MAX)
        # El texto completo ahora incluye la línea de NotebookLM al final
        self.assertTrue(enviados[1].endswith("Pídeme en este chat infografía, audio, vídeo o presentación de esta síntesis"))
        self.assertTrue(enviados[1].startswith(texto))
        estado = A.cargar_estado(self.raiz)
        self.assertTrue(estado["entregada"])
        self.assertEqual(estado["sintesis_path"], ruta)

    def test_solo_una_entrega_al_dia(self):
        os.makedirs(os.path.join(self.raiz, A.REL_SINTESIS), exist_ok=True)
        ruta = os.path.join(self.raiz, A.REL_SINTESIS, f"{FECHA}.md")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("Síntesis de prueba.")
        def enviar_falso(texto, **kw):
            return {"ok": True, "trozos": 1}

        # Sustituye urllib.request.urlopen y socket.create_connection por funciones que lanzan ErrorRedEnPruebas
        original_urlopen = urllib.request.urlopen
        original_socket_create = socket.create_connection
        urllib.request.urlopen = lambda *args, **kwargs: (_ for _ in ()).throw(self.G.ErrorRedEnPruebas("urlopen bloqueado en pruebas"))
        socket.create_connection = lambda *args, **kwargs: (_ for _ in ()).throw(self.G.ErrorRedEnPruebas("socket bloqueado en pruebas"))

        try:
            # Primera entrega
            r1 = A.ciclo(self.raiz, AHORA_CDMX_07, encargar=False, jev=False,
                            enviar=enviar_falso, home=self.home, seco=False,
                            subir_drive=lambda f, t: "doc-falso")
            self.assertTrue(r1["ok"])
            # Segunda entrega en mismo día (forzar para saltar la puerta de 15 min)
            r2 = A.ciclo(self.raiz, AHORA_CDMX_07, encargar=False, jev=False,
                            enviar=enviar_falso, home=self.home, seco=False, forzar=True,
                            subir_drive=lambda f, t: "doc-falso")
            self.assertEqual(r2["resultado"]["accion"], "ya_entregada")
        finally:
            # Restaura los métodos originales
            urllib.request.urlopen = original_urlopen
            socket.create_connection = original_socket_create

    def test_puerta_cada_15_min(self):
        r1 = A.ciclo(self.raiz, AHORA_CDMX_00, encargar=False, jev=False, home=self.home, seco=False)
        self.assertTrue(r1["toca"])
        # Simula que pasó menos de 15 min
        estado = A.cargar_estado(self.raiz)
        estado["ultimo_ciclo"] = A._iso(AHORA_CDMX_00 - timedelta(minutes=10))
        A.guardar_estado(self.raiz, estado)
        r2 = A.ciclo(self.raiz, AHORA_CDMX_00, encargar=False, jev=False, home=self.home, seco=True)
        self.assertFalse(r2["toca"])
        self.assertIn("0.25 h", r2["motivo"])

    def test_forzar_ignora_puerta(self):
        estado = A.cargar_estado(self.raiz)
        estado["ultimo_ciclo"] = A._iso(AHORA_CDMX_00 - timedelta(minutes=10))
        A.guardar_estado(self.raiz, estado)
        r = A.ciclo(self.raiz, AHORA_CDMX_00, encargar=False, jev=False,
                    home=self.home, seco=True, forzar=True)
        self.assertTrue(r["toca"])

    def test_entregar_con_sintesis_no_toca_la_red(self):
        """SIN1114: con `subir_drive` inyectado, la entrega no abre urlopen ni sockets."""
        os.makedirs(os.path.join(self.raiz, A.REL_SINTESIS), exist_ok=True)
        ruta = os.path.join(self.raiz, A.REL_SINTESIS, f"{FECHA}.md")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("Síntesis completa con fuentes y fechas. " * 100)
        llamadas = []

        def red_falsa(*args, **kwargs):
            llamadas.append(args)
            raise AssertionError("la entrega no debe salir a la red")

        import urllib.request
        import socket
        original_urlopen = urllib.request.urlopen
        original_socket_create = socket.create_connection
        urllib.request.urlopen = red_falsa
        socket.create_connection = red_falsa

        try:
            r = A.ciclo(self.raiz, AHORA_CDMX_07, encargar=False, jev=False,
                        enviar=lambda t, **kw: {"ok": True, "trozos": 1},
                        home=self.home, seco=False, subir_drive=lambda f, t: "doc-falso")
        finally:
            urllib.request.urlopen = original_urlopen
            socket.create_connection = original_socket_create

        self.assertTrue(r["ok"])
        self.assertEqual(r["resultado"]["accion"], "entregada")
        self.assertEqual(llamadas, [])


class TestPlan(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        self.home = os.path.join(self.tmp, "home")
        os.makedirs(self.raiz)

    def tearDown(self):
        self._tmp.cleanup()

    def test_plan_devuelve_siete_tareas(self):
        d = A._plan(self.raiz, AHORA_CDMX_00, self.home)
        self.assertTrue(d["ok"])
        self.assertEqual(d["fase"], "redactar")
        self.assertEqual(d["tareas"], 7)
        self.assertEqual(len(d["detalle"]), 7)


class TestEstado(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        os.makedirs(self.raiz)

    def tearDown(self):
        self._tmp.cleanup()

    def test_estado_vacio_inicial(self):
        d = A._estado(self.raiz)
        self.assertTrue(d["ok"])
        self.assertIsNone(d["fecha"])
        self.assertEqual(d["fase"], "recolectar")
        self.assertFalse(d["entregada"])


class TestEscrituraAtomica(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        self.home = os.path.join(self.tmp, "home")
        os.makedirs(self.raiz)

    def tearDown(self):
        self._tmp.cleanup()

    def test_estado_json_atomico(self):
        A.ciclo(self.raiz, AHORA_CDMX_00, encargar=False, jev=False, home=self.home, seco=False)
        ruta = os.path.join(self.raiz, A.REL_ESTADO)
        self.assertTrue(os.path.exists(ruta))
        with open(ruta, encoding="utf-8") as f:
            json.load(f)  # no debe fallar

    def test_sintesis_md_atomico(self):
        os.makedirs(os.path.join(self.raiz, A.REL_SINTESIS), exist_ok=True)
        ruta = os.path.join(self.raiz, A.REL_SINTESIS, f"{FECHA}.md")
        A._escribir_texto(ruta, "Contenido de prueba")
        self.assertTrue(os.path.exists(ruta))
        with open(ruta, encoding="utf-8") as f:
            self.assertEqual(f.read(), "Contenido de prueba")


class TestTopesDePrompt(unittest.TestCase):
    """PET1112D: el 2026-11-12 la cola pesó 821 KB (~117 KB por prompt), por encima del tope
    de la flota (16000 del analista libre). El contexto se encoge y ningún prompt sale a tope."""

    def test_encoger_contexto_capa_los_textos(self):
        ctx = ctx_base()
        ctx["sintesis_previas"] = [{"fecha": FECHA, "ruta": "x.md", "texto": "a" * 40000}]
        ctx["informes"] = [{"ruta": "i.md", "texto": "b" * 9000}]
        ctx["imaginacion"] = [{"agente": "g", "ruta": "r.json", "datos": {"propuestas": ["x" * 5000]}}]
        fuera = A._encoger_contexto(ctx)
        self.assertLessEqual(len(fuera["sintesis_previas"][0]["texto"]), A.TOPE_PREVIA)
        self.assertLessEqual(len(fuera["informes"][0]["texto"]), A.TOPE_INFORME)
        self.assertEqual(fuera["imaginacion"][0].get("datos"), None)
        self.assertEqual(ctx["sintesis_previas"][0]["texto"], "a" * 40000)  # no muta el original

    def test_a_topes_recorta_el_prompt_largo(self):
        tareas = [{"id": "SIN00000", "prompt": "p" * 20000}]
        fuera = A._a_topes(tareas)
        self.assertLessEqual(len(fuera[0]["prompt"]), A.TOPE_PROMPT)
        self.assertIn("fuente, fecha", fuera[0]["prompt"])

    def test_generar_con_contexto_encogido_cabe_en_topes(self):
        ctx = ctx_base()
        ctx["sintesis_previas"] = [{"fecha": FECHA, "ruta": "x.md", "texto": "a" * 40000}]
        ctx["informes"] = [{"ruta": "i.md", "texto": "b" * 9000}] * 20
        tareas = ST.generar_tareas_analisis(A._encoger_contexto(ctx), "/tmp", ahora=A._iso(AHORA_CDMX_00))
        for t in A._a_topes(tareas):
            self.assertLessEqual(len(t["prompt"]), A.TOPE_PROMPT)


class TestEncargarPorFlota(unittest.TestCase):
    """PET1112D: la cola `cola-suenos-sintesis.json` no la escaneaba NADIE (`tareas_esperadas`
    solo lee `cola-suenos-reimaginar-*` y `cola-suenos-entregables-*`). El encargo va por la vía
    que SÍ funciona: fundir en la cola y, con un orquestador vivo apto, a su cola viva."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        os.makedirs(os.path.join(self.raiz, "starseed_memory_root", "olas"))

    def tearDown(self):
        self._tmp.cleanup()

    def _tarea(self, n=1):
        # Fecha fija dentro del rango de poda (1 día antes de AHORA_CDMX_00 = 2026-11-19).
        return {"id": "SIN1112%d" % n, "agente": "sintesis-produccion", "creada": "2026-11-18T06:24:00Z",
                "tipo": "analisis", "modo": "libre", "prompt": "x", "salida": "y.json"}

    def test_sin_orquestador_deja_la_cola_lista(self):
        d = A.encargar_por_flota(self.raiz, [self._tarea()], vivos=[], apto=(True, 100.0), libre=(True, 100.0), ahora=AHORA_CDMX_00)
        self.assertEqual(d["accion"], "cola_lista")
        ruta = os.path.join(self.raiz, "starseed_memory_root", "olas", A.NOMBRE_COLA)
        with open(ruta, encoding="utf-8") as f:
            cola = json.load(f)
        self.assertEqual([t["id"] for t in cola], ["SIN11121"])

    def test_tarea_recien_encargada_no_se_poda_aunque_su_fecha_sea_vieja(self):
        # Regresión (publicación 60cd237df): la poda es solo de lo que YA estaba en la cola.
        # Una tarea recién encargada con `creada` vieja no se descarta; antes la cola
        # quedaba vacía y no se publicaba nada.
        ahora = datetime(2026, 11, 20, 12, 0, tzinfo=timezone.utc)
        vieja = dict(self._tarea(1), creada="2026-11-12T06:24:00Z")
        d = A.encargar_por_flota(self.raiz, [vieja], ahora=ahora, vivos=[],
                                 apto=(True, 100.0), libre=(True, 100.0))
        self.assertEqual(d["accion"], "cola_lista")
        ruta = os.path.join(self.raiz, "starseed_memory_root", "olas", A.NOMBRE_COLA)
        with open(ruta, encoding="utf-8") as f:
            cola = json.load(f)
        self.assertEqual([t["id"] for t in cola], ["SIN11121"])

    def test_tanda_viva_metelas_tareas_en_la_cola_del_orquestador(self):
        viva = os.path.join(self.raiz, "starseed_memory_root", "olas", "cola-codigo.json")
        with open(viva, "w", encoding="utf-8") as f:
            json.dump([{"id": "COD1"}], f)
        vivo = {"pid": 123, "cola": "cola-codigo.json", "segundos": 3600, "solo": False}
        d = A.encargar_por_flota(self.raiz, [self._tarea()], vivos=[vivo], apto=(True, 100.0), libre=(True, 100.0))
        self.assertEqual(d["accion"], "tanda_viva")
        with open(viva, encoding="utf-8") as f:
            viva_t = json.load(f)
        self.assertEqual([t["id"] for t in viva_t], ["COD1", "SIN11121"])

    def test_poda_lo_propio_viejo(self):
        vieja = dict(self._tarea(1), creada="2026-10-01T00:00:00Z")
        A.encargar_por_flota(self.raiz, [vieja, self._tarea(2)], vivos=[], apto=(True, 100.0), libre=(True, 100.0), ahora=AHORA_CDMX_00)
        ruta = os.path.join(self.raiz, "starseed_memory_root", "olas", A.NOMBRE_COLA)
        vieja = dict(self._tarea(1), creada="2026-10-01T00:00:00Z")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump([vieja], f)  # ya estaba en la cola: esto es lo que se poda
        A.encargar_por_flota(self.raiz, [self._tarea(2)], vivos=[], apto=(True, 100.0), libre=(True, 100.0))
        with open(ruta, encoding="utf-8") as f:
            cola = json.load(f)
        self.assertEqual([t["id"] for t in cola], ["SIN11122"])


class TestRespaldo(unittest.TestCase):
    """PET1112D: a la hora de entregar (07:54) sin texto, la flota gratuita redacta la síntesis
    en UN paso (la prueba del 2026-11-11), se guarda, se sube a Drive y se envía. Sin red."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        os.makedirs(self.raiz)
        self.home = os.path.join(self.tmp, "home")
        self._cuentas_dir = os.path.join(self.tmp, "cuentas")
        os.makedirs(self._cuentas_dir, exist_ok=True)
        self._patch_dir = __import__("cuentas_google_env")
        self._orig_dir = self._patch_dir.DIR_CUENTAS
        self._patch_dir.DIR_CUENTAS = self._cuentas_dir
        import cuentas_google as CG
        self._orig_cg_dir = CG.DIR_CUENTAS
        CG.DIR_CUENTAS = self._cuentas_dir

    def tearDown(self):
        self._patch_dir.DIR_CUENTAS = self._orig_dir
        import cuentas_google as CG
        CG.DIR_CUENTAS = self._orig_cg_dir
        self._tmp.cleanup()

    def test_prompt_respaldo_lleva_regla_secciones_y_salidas(self):
        ctx = A._encoger_contexto(SF.contexto(self.raiz, hoy=FECHA, ahora=AHORA_CDMX_07.timestamp(), casa=self.home))
        prompt = A._prompt_respaldo(ctx, FECHA, salidas=[{"agente": "s", "datos": "{}"}])
        self.assertIn(ST.REGLA, prompt)
        self.assertIn("Secciones:", prompt)
        self.assertIn("Salidas de análisis del día:", prompt)
        self.assertLessEqual(len(prompt), A.TOPE_PROMPT)

    def test_respaldo_redacta_guarda_y_sube(self):
        subido = []
        estado = A.estado_vacio()

        def redactar(prompt):
            return "```markdown\n" + "Síntesis de respaldo con fuentes y fechas. " * 80 + "\n```"

        def subir_drive(fecha, texto):
            subido.append((fecha, texto))
            return "doc-123"

        r = A._respaldo(self.raiz, estado, AHORA_CDMX_07, redactar=redactar, subir_drive=subir_drive)
        self.assertTrue(r["ok"])
        self.assertEqual(r["accion"], "respaldo")
        self.assertTrue(r["drive"])
        ruta = os.path.join(self.raiz, A.REL_SINTESIS, "%s.md" % FECHA)
        self.assertTrue(os.path.exists(ruta))
        with open(ruta, encoding="utf-8") as f:
            texto = f.read()
        self.assertNotIn("```", texto)
        self.assertEqual(subido[0][1], texto)
        self.assertTrue(estado["respaldo"])

    def test_respaldo_sin_texto_de_la_flota_falla_sin_escribir(self):
        estado = A.estado_vacio()
        r = A._respaldo(self.raiz, estado, AHORA_CDMX_07, redactar=lambda p: None)
        self.assertFalse(r["ok"])
        self.assertEqual(r["accion"], "sin_sintesis")
        self.assertFalse(os.path.exists(os.path.join(self.raiz, A.REL_SINTESIS)))

    def test_respaldo_drive_que_falla_no_bloquea(self):
        estado = A.estado_vacio()
        r = A._respaldo(self.raiz, estado, AHORA_CDMX_07, redactar=lambda p: "T" * 3500,
                        subir_drive=lambda f, t: (_ for _ in ()).throw(OSError("sin red")))
        self.assertTrue(r["ok"])
        self.assertFalse(r["drive"])

    def test_respaldo_seco_no_redacta_nada(self):
        estado = A.estado_vacio()
        r = A._respaldo(self.raiz, estado, AHORA_CDMX_07, redactar=lambda p: (_ for _ in ()).throw(AssertionError("no")), seco=True)
        self.assertEqual(r["accion"], "seco")

    def test_entregar_sin_sintesis_lleva_al_respaldo_y_entrega(self):
        enviados = []
        os.makedirs(self.home, exist_ok=True)

        def enviar_falso(texto, **kw):
            enviados.append(texto)
            return {"ok": True, "trozos": 1}

        r = A.ciclo(self.raiz, AHORA_CDMX_07, encargar=False, jev=False, enviar=enviar_falso,
                    home=self.home, redactar=lambda p: "Síntesis de respaldo completa con fuentes y fechas. " * 80,
                    subir_drive=lambda f, t: None)
        self.assertTrue(r["ok"])
        self.assertEqual(r["resultado"]["accion"], "entregada")
        self.assertEqual(len(enviados), 2)
        self.assertIn("Pídeme en este chat", enviados[1])
        estado = A.cargar_estado(self.raiz)
        self.assertTrue(estado["entregada"])
        self.assertTrue(estado["respaldo"])

    def test_antes_de_0754_sin_sintesis_espera(self):
        ahora = datetime(2026, 11, 19, 13, 0, tzinfo=timezone.utc)  # 07:00 CDMX
        r = A.ciclo(self.raiz, ahora, encargar=False, jev=False, home=self.home, seco=True)
        self.assertEqual(r["resultado"]["accion"], "esperando_redaccion")

    def test_redactar_flota_sin_clave_no_llama_a_nada(self):
        self.assertIsNone(A._redactar_flota("p", clave=None))

    def test_subir_doc_sin_token_devuelve_none(self):
        import cuentas_google as CG
        with patch.object(CG, 'token', return_value=None):
            self.assertIsNone(A._subir_doc(FECHA, "texto", pedir=lambda u, c: None))

    def test_subir_doc_no_sube_a_drive_en_pruebas(self):
        import cuentas_google as CG
        with patch.dict(os.environ, {"STARSEED_PRUEBAS": "1"}):
            with patch.object(CG, "token", return_value="token-de-prueba"):
                with patch.object(urllib.request, "urlopen", return_value=io.BytesIO(b'{"id":"doc-real"}')):
                    self.assertIsNone(A._subir_doc(FECHA, "texto", pedir=lambda u, c: None))


class TestPuntuacionJev(unittest.TestCase):
    def test_jev_callado_manda_regla(self):
        res = A._puntuar({"texto": "x"}, jev=False)
        self.assertEqual(res["respuesta"], "medio")
        self.assertEqual(res["medio"], "regla")


class TestNotebookLMSource(unittest.TestCase):
    """PET1112F: tras entregar la síntesis, añadirla como fuente al cuaderno de NotebookLM
    y añadir línea al mensaje de Telegram."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        os.makedirs(self.raiz)
        self.home = os.path.join(self.tmp, "home")
        os.makedirs(self.home, exist_ok=True)

    def tearDown(self):
        self._tmp.cleanup()

    def test_entregar_añade_fuente_notebooklm_y_linea_telegram(self):
        """Tras entregar, se llama a asegurar_fuente y se añade la línea al texto completo."""
        os.makedirs(os.path.join(self.raiz, A.REL_SINTESIS), exist_ok=True)
        ruta = os.path.join(self.raiz, A.REL_SINTESIS, f"{FECHA}.md")
        texto = "Síntesis completa con fuentes y fechas. " * 100
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(texto)

        enviados = []
        nb_calls = []

        def enviar_falso(texto, **kw):
            enviados.append(texto)
            return {"ok": True, "trozos": 1}

        def asegurar_fuente_falso(fid, titulo):
            nb_calls.append(("asegurar_fuente", fid, titulo))
            return "source-123"

        r = A.ciclo(self.raiz, AHORA_CDMX_07, encargar=False, jev=False,
                    enviar=enviar_falso, home=self.home, seco=False,
                    asegurar_fuente=asegurar_fuente_falso,
                    drive_doc_id="doc-abc-123")
        self.assertTrue(r["ok"])
        self.assertEqual(r["resultado"]["accion"], "entregada")
        self.assertEqual(len(enviados), 2)
        # El resumen no lleva la línea extra
        self.assertNotIn("Pídeme en este chat", enviados[0])
        # El texto completo sí la lleva al final
        self.assertTrue(enviados[1].endswith("Pídeme en este chat infografía, audio, vídeo o presentación de esta síntesis"))
        # Se llamó a asegurar_fuente con el doc_id
        self.assertEqual(len(nb_calls), 1)
        self.assertEqual(nb_calls[0][1], "doc-abc-123")

    def test_entregar_fallo_notebooklm_no_bloquea(self):
        """Si falla añadir la fuente, la entrega sigue adelante."""
        os.makedirs(os.path.join(self.raiz, A.REL_SINTESIS), exist_ok=True)
        ruta = os.path.join(self.raiz, A.REL_SINTESIS, f"{FECHA}.md")
        with open(ruta, "w", encoding="utf-8") as f:
            f.write("Síntesis de prueba.")

        def enviar_falso(texto, **kw):
            return {"ok": True, "trozos": 1}

        def asegurar_fuente_falso(fid, titulo):
            raise RuntimeError("NotebookLM caído")

        r = A.ciclo(self.raiz, AHORA_CDMX_07, encargar=False, jev=False,
                    enviar=enviar_falso, home=self.home, seco=False,
                    asegurar_fuente=asegurar_fuente_falso,
                    drive_doc_id="doc-xyz")
        self.assertTrue(r["ok"])
        self.assertEqual(r["resultado"]["accion"], "entregada")

    def test_entregar_sube_drive_y_luego_asegura_fuente(self):
        """PET1112F: si no hay drive_doc_id, sube a Drive primero y usa el id para NotebookLM."""
        os.makedirs(os.path.join(self.raiz, A.REL_SINTESIS), exist_ok=True)
        ruta = os.path.join(self.raiz, A.REL_SINTESIS, f"{FECHA}.md")
        texto = "Síntesis con fuentes. " * 50
        with open(ruta, "w", encoding="utf-8") as f:
            f.write(texto)

        enviados = []
        subidos = []
        nb_calls = []

        def enviar_falso(texto, **kw):
            enviados.append(texto)
            return {"ok": True, "trozos": 1}

        def subir_drive_falso(fecha, texto):
            subidos.append((fecha, texto[:50]))
            return "drive-doc-789"

        def asegurar_fuente_falso(fid, titulo):
            nb_calls.append(("asegurar_fuente", fid, titulo))
            return "source-456"

        r = A.ciclo(self.raiz, AHORA_CDMX_07, encargar=False, jev=False,
                    enviar=enviar_falso, home=self.home, seco=False,
                    asegurar_fuente=asegurar_fuente_falso,
                    subir_drive=subir_drive_falso)
        self.assertTrue(r["ok"])
        self.assertEqual(r["resultado"]["accion"], "entregada")
        self.assertEqual(len(enviados), 2)
        self.assertEqual(len(subidos), 1)
        self.assertEqual(subidos[0][0], FECHA)
        self.assertEqual(len(nb_calls), 1)
        self.assertEqual(nb_calls[0][1], "drive-doc-789")


<<<<<<< HEAD
class TestHiggsfieldPropuestas(unittest.TestCase):
    """HGF1113C: la síntesis diaria incluye sección «Producción con Higgsfield» con
    hasta 2 propuestas al día para proyectos oficiales, registradas como pendientes,
    marcadas REQUIERE APROBACIÓN y con comando /higgsfield aprobar <id>."""

    # Usar fecha fija como el resto de tests: 2026-11-19 en UTC = 2026-11-18/19 en CDMX según hora
    # AHORA_CDMX_07 = 2026-11-19 13:54 UTC = 07:54 CDMX (fecha CDMX = 2026-11-19)
    FECHA_TEST = "2026-11-19"
    AHORA_TEST = datetime(2026, 11, 19, 13, 54, tzinfo=timezone.utc)  # 07:54 CDMX

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        self.home = os.path.join(self.tmp, "home")
        os.makedirs(self.raiz)
        os.makedirs(self.home, exist_ok=True)

    def tearDown(self):
        self._tmp.cleanup()

    def test_generar_propuestas_higgsfield_max_dos_por_dia(self):
        """Genera como mucho 2 propuestas para proyectos oficiales."""
        import higgsfield_aprobado as ha

        propuestas = A._generar_propuestas_higgsfield(self.raiz, self.FECHA_TEST, ahora=self.AHORA_TEST)
        self.assertLessEqual(len(propuestas), 2)
        for p in propuestas:
            self.assertIn("id", p)
            self.assertIn("proyecto", p)
            self.assertIn("pieza", p)
            self.assertIn("modelo", p)
            self.assertIn("comando", p)
            self.assertIn("tomas", p)
            self.assertIn("creditos_estimados", p)
            self.assertIn("motivo", p)
            self.assertEqual(p.get("estado"), "pendiente")

    def test_propuestas_registradas_en_higgsfield_aprobado(self):
        """Las propuestas se guardan en propuestas.json para higgsfield_aprobado."""
        propuestas = A._generar_propuestas_higgsfield(self.raiz, self.FECHA_TEST, ahora=self.AHORA_TEST)
        ruta_propuestas = os.path.join(self.raiz, "starseed_memory_root", "produccion", "higgsfield", "propuestas.json")
        self.assertTrue(os.path.exists(ruta_propuestas))
        with open(ruta_propuestas, encoding="utf-8") as f:
            datos = json.load(f)
        guardadas = datos if isinstance(datos, list) else datos.get("propuestas", [])
        ids_guardados = {str(p["id"]) for p in guardadas}
        for p in propuestas:
            self.assertIn(str(p["id"]), ids_guardados)

    def test_seccion_sintesis_incluye_propuestas_higgsfield(self):
        """La síntesis markdown incluye la sección con propuestas y comando de aprobación."""
        propuestas = A._generar_propuestas_higgsfield(self.raiz, self.FECHA_TEST, ahora=self.AHORA_TEST)
        seccion = A._seccion_higgsfield(propuestas)
        self.assertIn("Producción con Higgsfield", seccion)
        self.assertIn("REQUIERE APROBACIÓN", seccion)
        for p in propuestas:
            self.assertIn(p["id"], seccion)
            self.assertIn("/higgsfield aprobar %s" % p["id"], seccion)
            self.assertIn(p["proyecto"], seccion)
            self.assertIn(p["pieza"], seccion)
            self.assertIn(str(p["creditos_estimados"]), seccion)

    def test_sin_propuestas_no_añade_seccion(self):
        """Si no hay propuestas, no se añade la sección."""
        seccion = A._seccion_higgsfield([])
        self.assertEqual(seccion, "")

    def test_proyectos_oficiales_validos(self):
        """Las propuestas usan solo proyectos oficiales de la lista."""
        import higgsfield_aprobado as ha
        propuestas = A._generar_propuestas_higgsfield(self.raiz, self.FECHA_TEST, ahora=self.AHORA_TEST)
        oficiales = {
            "sistema-diseno", "recorrido-os", "paz", "manifiesto",
            "fase-semilla", "videos-4-5", "personajes", "redes"
        }
        for p in propuestas:
            self.assertIn(p["proyecto"], oficiales)

    def test_fecha_distinta_no_genera_propuestas(self):
        """Si la fecha no es hoy, no genera propuestas."""
        # Usar fecha diferente a FECHA_TEST (que es 2026-11-11 en CDMX)
        fecha_otra = "2026-11-10"
        propuestas = A._generar_propuestas_higgsfield(self.raiz, fecha_otra, ahora=self.AHORA_TEST)
        self.assertEqual(propuestas, [])


class TestSeccionesAlcance1113(unittest.TestCase):
    """ALC1113G: las tres secciones nuevas de la síntesis diaria («GitHub y comunidad
    técnica», «Alcance: contactos y mensajes para aprobar» y «Promoción y canales»).
    Puras y sin red: solo leen starseed_memory_root/alcance/ del worktree; nada se publica."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        self.raiz = self._tmp.name

    @staticmethod
    def _ficha(nombre="acme/proyecto", area="red-descentralizada", obj_id=None):
        return {"obj_id": obj_id or "gh-" + nombre, "nombre_publico": nombre, "fuente": "github",
=======
class TestSeccionesAlcance1113(unittest.TestCase):
    """ALC1113G: tres secciones nuevas en la síntesis diaria — «GitHub y comunidad técnica»,
    «Alcance: contactos y mensajes para aprobar» y «Promoción y canales». Puro y sin red:
    nada se publica y todo espera la aprobación de una persona."""

    def setUp(self):
        self.fichas = [self._ficha("org%d/proyecto%d" % (i, i)) for i in range(1, 8)]

    @staticmethod
    def _ficha(nombre="acme/proyecto", area="red-descentralizada"):
        return {"obj_id": "gh-" + nombre, "nombre_publico": nombre, "fuente": "github",
>>>>>>> d22a6d82c (salvavidas · ALC1113Gs: trabajo del agente antes de las puertas (tsc / vitest))
                "que_hacen": "Sincroniza datos locales sin servidor.",
                "area_starseed": area, "licencia": "MIT",
                "fuentes": [{"url": "https://github.com/%s" % nombre}]}

    @staticmethod
<<<<<<< HEAD
    def _rec(obj_id="gh-acme/proyecto", **extra):
        rec = {"_ficha_obj_id": obj_id, "que_adoptar": "Su patrón de sincronización sin servidor",
               "por_que": "Encaja con local-first", "esfuerzo": "M", "riesgo": "bajo",
               "licencia_compatible": True, "area_sistema": "local-first"}
        rec.update(extra)
        return rec
=======
    def _rec(nombre="acme/proyecto"):
        return {"_ficha_nombre": nombre, "area_sistema": "local-first",
                "que_adoptar": "Su patrón de sincronización sin servidor"}
>>>>>>> d22a6d82c (salvavidas · ALC1113Gs: trabajo del agente antes de las puertas (tsc / vitest))

    @staticmethod
    def _borrador(n=1, estado="esperando-aprobacion"):
        return {"id": "algh-20261111-%02d" % n, "estado": estado,
<<<<<<< HEAD
                "destinatario": "org%d/proyecto%d" % (n, n),
                "canal": {"medio": "github_discussion"},
                "motivo": "Afinidad en red-descentralizada: sincroniza datos locales"}

    def _escribir(self, relativo, datos):
        ruta = os.path.join(self.raiz, relativo)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f)

    def test_carga_fichas_github_lista_y_dict(self):
        rel = "starseed_memory_root/alcance/github/%s.json" % FECHA
        self._escribir(rel, [self._ficha()])
        self.assertEqual([f["nombre_publico"] for f in A._cargar_fichas_github_dia(self.raiz, FECHA)],
                         ["acme/proyecto"])
        self._escribir(rel, {"fichas": [self._ficha("b/proyecto")]})
        self.assertEqual([f["nombre_publico"] for f in A._cargar_fichas_github_dia(self.raiz, FECHA)],
                         ["b/proyecto"])

    def test_carga_borradores_solo_pendientes(self):
        self._escribir("starseed_memory_root/alcance/borradores/borradores-%s.json" % FECHA,
                       [self._borrador(1), self._borrador(2, estado="aprobado")])
        pendientes = A._cargar_borradores_alcance(self.raiz, FECHA)
        self.assertEqual([b["id"] for b in pendientes], ["algh-20261111-01"])

    def test_carga_recomendaciones_paquetes(self):
        self._escribir("starseed_memory_root/alcance/propuestas/propuesta-%s.json" % FECHA,
                       {"paquetes": [self._rec()]})
        recs = A._cargar_recomendaciones_dia(self.raiz, FECHA)
        self.assertEqual(recs[0]["area_sistema"], "local-first")

    def test_carga_vacia_sin_archivos(self):
        self.assertEqual(A._cargar_fichas_github_dia(self.raiz, FECHA), [])
        self.assertEqual(A._cargar_borradores_alcance(self.raiz, FECHA), [])
        self.assertEqual(A._cargar_recomendaciones_dia(self.raiz, FECHA), [])

    def test_seccion_github_con_enlace_que_hacen_y_que_adoptar(self):
        self._escribir("starseed_memory_root/alcance/github/%s.json" % FECHA,
                       [self._ficha("org3/proyecto3")])
        self._escribir("starseed_memory_root/alcance/propuestas/propuesta-%s.json" % FECHA,
                       {"paquetes": [self._rec("gh-org3/proyecto3")]})
        texto = A._seccion_github_comunidad_tecnica(self.raiz, FECHA)
        self.assertIn("## GitHub y comunidad técnica", texto)
        self.assertIn("### org3/proyecto3", texto)
        self.assertIn("https://github.com/org3/proyecto3", texto)
        self.assertIn("**Qué hacen:** Sincroniza datos locales sin servidor.", texto)
        self.assertIn("**Qué adoptar/implementar:** Su patrón de sincronización sin servidor", texto)
        self.assertIn("**Área StarSeed:** red-descentralizada", texto)

    def test_seccion_github_a_tope_diez(self):
        self._escribir("starseed_memory_root/alcance/github/%s.json" % FECHA,
                       [self._ficha("o%d/p%d" % (i, i)) for i in range(12)])
        texto = A._seccion_github_comunidad_tecnica(self.raiz, FECHA)
        self.assertEqual(texto.count("- **Enlace:**"), 10)
        self.assertIn("o9/p9", texto)
        self.assertNotIn("o10/p10", texto)

    def test_seccion_github_sin_fichas_lo_dice(self):
        texto = A._seccion_github_comunidad_tecnica(self.raiz, FECHA)
        self.assertIn("Sin proyectos analizados hoy", texto)

    def test_seccion_github_propuestas_para_la_libreria(self):
        self._escribir("starseed_memory_root/alcance/github/%s.json" % FECHA, [self._ficha()])
        self._escribir("starseed_memory_root/alcance/propuestas/propuesta-%s.json" % FECHA,
                       {"paquetes": [self._rec()]})
        texto = A._seccion_github_comunidad_tecnica(self.raiz, FECHA)
        self.assertIn("Propuestas para la Librería", texto)
        self.assertIn("Su patrón de sincronización sin servidor", texto)
        self.assertIn("esperando-aprobación", texto)

    def test_seccion_alcance_pendientes_con_destinatario_canal_y_motivo(self):
        self._escribir("starseed_memory_root/alcance/borradores/borradores-%s.json" % FECHA,
                       [self._borrador(1), self._borrador(2)])
        texto = A._seccion_alcance_contactos(self.raiz, FECHA)
        self.assertIn("## Alcance: contactos y mensajes para aprobar", texto)
        self.assertIn("algh-20261111-01", texto)
        self.assertIn("org1/proyecto1", texto)
        self.assertIn("github_discussion", texto)
        self.assertIn("Afinidad en red-descentralizada", texto)
        self.assertIn("/alcance", texto)
        self.assertIn("/aprobar <id>", texto)
        self.assertIn("Acciones de Maggasukha", texto)

    def test_seccion_alcance_solo_pendientes(self):
        self._escribir("starseed_memory_root/alcance/borradores/borradores-%s.json" % FECHA,
                       [self._borrador(1, estado="aprobado")])
        texto = A._seccion_alcance_contactos(self.raiz, FECHA)
        self.assertIn("Sin borradores pendientes", texto)
        self.assertNotIn("algh-20261111-01", texto)

    def test_seccion_alcance_con_canal_de_texto(self):
        borrador = self._borrador(1)
        borrador["canal"] = "correo"
        self._escribir("starseed_memory_root/alcance/borradores/borradores-%s.json" % FECHA,
                       [borrador])
        texto = A._seccion_alcance_contactos(self.raiz, FECHA)
        self.assertIn("| correo |", texto)

    def test_seccion_promocion_repo_canales_y_sitios(self):
        texto = A._seccion_promocion_canales(self.raiz, FECHA)
        self.assertIn("## Promoción y canales", texto)
        minusculas = texto.lower()
        for palabra in ("readme", "contributing", "good first issues", "discussions", "topics",
                        "roadmap", "vista previa social", "youtube", "instagram", "telegram",
                        "show hn", "dev.to", "product hunt", "academia", "ecoaldeas"):
            self.assertIn(palabra, minusculas)
        self.assertIn("Público general", texto)
        self.assertIn("Público especializado", texto)
        self.assertIn("Todos los formatos", texto)

    def test_seccion_promocion_rota_por_dia(self):
        hoy = A._seccion_promocion_canales(self.raiz, "2026-11-18")  # día 322 % 7 = 0 -> fediverso
        manana = A._seccion_promocion_canales(self.raiz, "2026-11-19")  # día 323 % 7 = 1 -> nostr
        self.assertIn("Rotación diaria: **fediverso**", hoy)
        self.assertIn("Rotación diaria: **nostr**", manana)
        self.assertNotEqual(hoy, manana)

    def test_prompt_respaldo_pide_las_tres_secciones_y_la_aprobacion(self):
        prompt = A._prompt_respaldo(ctx_base(), FECHA)
        for seccion in ("GitHub y comunidad técnica",
                        "Alcance: contactos y mensajes para aprobar",
                        "Promoción y canales"):
            self.assertIn(seccion, prompt)
        self.assertIn("/alcance", prompt)
        self.assertIn("nada se publica", prompt)
        self.assertLessEqual(len(prompt), A.TOPE_PROMPT)


class TestGuardiaDeRed(unittest.TestCase):
    """SIN1114: la guardia corta urlopen, HTTPS y sockets externos, respeta localhost y no
    apaga la variable STARSEED_PRUEBAS que fijó la sesión de pytest."""

    def setUp(self):
        import guardia_pruebas as G
        self.G = G
        self._previas = (urllib.request.urlopen, http.client.HTTPSConnection.connect,
                         socket.create_connection)
        G.activar()

    def tearDown(self):
        self.G.desactivar()
        (urllib.request.urlopen, http.client.HTTPSConnection.connect,
         socket.create_connection) = self._previas

    def test_urlopen_externo_falla(self):
        with self.assertRaises(self.G.ErrorRedEnPruebas):
            urllib.request.urlopen("https://example.com/sin1114")

    def test_https_connect_externo_falla(self):
        conexion = http.client.HTTPSConnection("example.com")
        with self.assertRaises(self.G.ErrorRedEnPruebas):
            conexion.connect()

    def test_socket_create_externo_falla(self):
        with self.assertRaises(self.G.ErrorRedEnPruebas):
            socket.create_connection(("example.com", 443))

    def test_localhost_y_file_no_los_bloquea(self):
        self.assertTrue(self.G._es_local("127.0.0.1"))
        self.assertTrue(self.G._es_local("localhost"))
        self.assertFalse(self.G._es_local("example.com"))
        self.assertTrue(self.G._url_permitida("file:///tmp/sin1114"))
        self.assertFalse(self.G._url_permitida("https://example.com/sin1114"))

    def test_desactivar_conserva_la_variable_de_sesion(self):
        self.G.desactivar()
        self.assertEqual(os.environ.get("STARSEED_PRUEBAS"), "1")

    def test_activar_desactivar_restaura_el_entorno_previo(self):
        self.G.desactivar()
        with patch.dict(os.environ, {}, clear=False):
            os.environ.pop("STARSEED_PRUEBAS", None)
            self.G.activar()
            self.assertEqual(os.environ.get("STARSEED_PRUEBAS"), "1")
            self.G.desactivar()
            self.assertNotIn("STARSEED_PRUEBAS", os.environ)
        self.assertEqual(os.environ.get("STARSEED_PRUEBAS"), "1")


class TestContextoSintesisNucleo(unittest.TestCase):
    """Pruebas del núcleo puro contexto_sintesis.py: E/S inyectable, sin red."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        os.makedirs(self.raiz)

    def tearDown(self):
        self._tmp.cleanup()

    def _escribir(self, relativo, contenido):
        ruta = os.path.join(self.raiz, relativo)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            if isinstance(contenido, (dict, list)):
                json.dump(contenido, f, ensure_ascii=False)
            else:
                f.write(str(contenido))

    def test_contexto_vivo_devuelve_seis_fuentes(self):
        """El contexto vivo incluye las 6 fuentes descritas en §3.4."""
        hoy = FECHA
        self._escribir("starseed_memory_root/produccion-audiovisual/sintesis/2026-11-18.md",
                       "# Síntesis 2026-11-18\n## Mañana\n- Vídeos: Vídeo 1\n- Contactos: Cole Hastings\n")
        self._escribir("starseed_memory_root/alcance/github/2026-11-19.json", [{"nombre_publico": "org/proj", "que_hacen": "algo"}])
        self._escribir("starseed_memory_root/alcance/borradores/borradores-2026-11-19.json", [{"id": "b1", "estado": "esperando-aprobacion"}])
        self._escribir("starseed_memory_root/produccion/higgsfield/propuestas.json", [{"id": "h1", "proyecto": "sistema-diseno"}])
        self._escribir("architecture/test.md", "# Test Architecture\nPrimer párrafo.")
        self._escribir("memory/workflow-actual.md", "Workflow content")
        self._escribir("metagenesis.md", "Claude content")
        self._escribir("AGENTS.md", "Agents content")
        self._escribir("config/repos-libreria-test.json", {"repos": [{"nombre": "repo1", "url": "http://x", "descripcion": "desc", "kind": "app"}]})

        ctx = CS.contexto_vivo(self.raiz, hoy)

        # 6 fuentes principales
        self.assertIn("fecha", ctx)
        self.assertIn("sintesis_previas", ctx)  # 1. Lo ya integrado
        self.assertIn("produccion_higgsfield", ctx)  # 2. Producción audiovisual
        self.assertIn("alcance_github", ctx)  # 3. Alcance
        self.assertIn("alcance_borradores", ctx)
        self.assertIn("sintesis_7_dias", ctx)  # 4. Investigaciones
        self.assertIn("recuerdos", ctx)  # 5. Recuerdos
        self.assertIn("recomendaciones", ctx)  # 6. Libro de recomendaciones
        # Además: arquitectura, memoria, librería, rutas, rotación, imaginación, informes
        self.assertIn("arquitectura_titulos", ctx)
        self.assertIn("memoria_archivos", ctx)
        self.assertIn("libreria", ctx)
        self.assertIn("rutas_apps", ctx)
        self.assertIn("rotacion", ctx)
        self.assertIn("imaginacion", ctx)
        self.assertIn("informes", ctx)

    def test_contexto_vivo_sin_archivos_no_falla(self):
        """Si no hay archivos, devuelve estructura vacía pero completa."""
        ctx = CS.contexto_vivo(self.raiz, FECHA)
        self.assertEqual(ctx["fecha"], FECHA)
        self.assertEqual(ctx["sintesis_previas"], [])
        self.assertEqual(ctx["alcance_github"], [])
        self.assertEqual(ctx["produccion_higgsfield"], [])
        self.assertEqual(ctx["sintesis_7_dias"], [])
        self.assertEqual(ctx["recuerdos"], {"investigador_diseno": [], "investigador_alcance": [], "analista": [], "libreta_jla1116": []})

    def test_encoger_contexto_recorta_textos_largos(self):
        """_encoger_contexto limita cada campo a su tope sin mutar el original."""
        ctx = {
            "sintesis_previas": [{"fecha": "2026-11-10", "texto": "x" * 10000}],
            "informes": [{"ruta": "a.md", "texto": "y" * 5000}] * 20,
            "imaginacion": [{"agente": f"a{i}", "ruta": "r.json", "datos": {}} for i in range(15)],
            "resumen_actividad": {"grande": "z" * 10000},
        }
        original_previas = ctx["sintesis_previas"][0]["texto"]
        fuera = CS._encoger_contexto(ctx)

        self.assertLessEqual(len(fuera["sintesis_previas"][0]["texto"]), CS.TOPE_PREVIA)
        self.assertLessEqual(len(fuera["informes"][0]["texto"]), CS.TOPE_INFORME)
        self.assertLessEqual(len(fuera["informes"]), 12)
        self.assertLessEqual(len(fuera["imaginacion"]), 8)
        # resumen_actividad ya es un string JSON truncado a TOPE_RESUMEN
        self.assertLessEqual(len(str(fuera["resumen_actividad"])), CS.TOPE_RESUMEN)
        # No muta el original
        self.assertEqual(ctx["sintesis_previas"][0]["texto"], original_previas)

    def test_encoger_contexto_también_recorta_campos_nuevos(self):
        """_encoger_contexto también recorta los campos nuevos (alcance, producción, etc.)."""
        ctx = {
            "alcance_github": [{"nombre_publico": "org/proj", "data": "x" * 2000} for _ in range(30)],
            "produccion_higgsfield": [{"id": f"h{i}", "motivo": "m" * 2000} for i in range(10)],
        }
        fuera = CS._encoger_contexto(ctx)
        self.assertLessEqual(len(fuera["alcance_github"]), 20)
        # Los valores se convierten a strings JSON truncados
        self.assertLessEqual(len(fuera["alcance_github"][0]), 1000)
        self.assertLessEqual(len(fuera["produccion_higgsfield"]), 20)


class TestPaquetesPorAgente(unittest.TestCase):
    """Pruebas de los 7 paquetes por agente (contactos, noticias, referencias, actividad, ideas, guiones, youtube)."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        os.makedirs(self.raiz)

    def tearDown(self):
        self._tmp.cleanup()

    def _ctx_base(self):
        return {
            "fecha": FECHA,
            "sintesis_previas": [{"fecha": "2026-11-10", "texto": "# Síntesis\n## Mañana\n- Contactos: Sunseed"}],
            "rotacion": {"videos": ["Vídeo 4", "Vídeo 5"], "contactos": ["Cole Hastings"], "categorias": ["solarpunk"]},
            "imaginacion": [],
            "informes": [],
            "resumen_actividad": None,
            "alcance_github": [{"nombre_publico": "org/proj", "que_hacen": "algo"}],
            "alcance_borradores": [{"id": "b1", "destinatario": "x", "canal": {"medio": "github"}}],
            "alcance_propuestas": [{"que_adoptar": "patrón X", "area_sistema": "local-first"}],
            "produccion_higgsfield": [{"id": "h1", "proyecto": "sistema-diseno", "pieza": "ref marca"}],
            "produccion_encargos": {"videos": [{"titulo": "Vídeo 4"}], "formatos_hechos": ["infografía"]},
            "arquitectura_titulos": [{"titulo": "Arch 1", "resumen": "Resumen 1"}],
            "libreria": [{"nombre": "repo1", "descripcion": "desc"}],
            "memoria_archivos": {"workflow_actual": "wf"},
            "recuerdos": {"investigador_diseno": [], "investigador_alcance": [], "analista": [], "libreta_jla1116": []},
            "recomendaciones": [],
        }

    def test_siete_paquetes_con_tipos_correctos(self):
        """paquetes_por_agente devuelve 7 paquetes con sus tipos."""
        ctx = self._ctx_base()
        paquetes = CS.paquetes_por_agente(ctx)
        self.assertEqual(set(paquetes.keys()), set(CS.AGENTES_SINTESIS))
        for nombre, paquete in paquetes.items():
            self.assertEqual(paquete["tipo"], nombre)

    def test_paquete_contactos_incluye_rotación_y_previas(self):
        ctx = self._ctx_base()
        paquetes = CS.paquetes_por_agente(ctx)
        p = paquetes["contactos"]
        self.assertIn("rotacion", p)
        self.assertIn("sintesis_previas", p)
        self.assertIn("Cole Hastings", p["rotacion"])

    def test_paquete_noticias_incluye_arquitectura_y_libreria(self):
        ctx = self._ctx_base()
        paquetes = CS.paquetes_por_agente(ctx)
        p = paquetes["noticias"]
        self.assertIn("arquitectura_titulos", p)
        self.assertIn("libreria", p)
        self.assertIn("informes_recientes", p)

    def test_paquete_ideas_contiene_lo_integrado_y_regla_no_repetir(self):
        """El paquete 'ideas' incluye lo integrado y la regla de no repetir (SIN1116D)."""
        ctx = self._ctx_base()
        paquetes = CS.paquetes_por_agente(ctx)
        p = paquetes["ideas"]
        self.assertIn("lo_integrado", p)
        self.assertIn("regla_no_repetir", p)
        self.assertIn("NO propongas ideas que ya figuren", p["regla_no_repetir"])
        self.assertIn("sintesis_previas", p["lo_integrado"])
        self.assertIn("arquitectura", p["lo_integrado"])
        self.assertIn("libreria", p["lo_integrado"])

    def test_paquete_guiones_incluye_higgsfield_y_encargos(self):
        ctx = self._ctx_base()
        paquetes = CS.paquetes_por_agente(ctx)
        p = paquetes["guiones"]
        self.assertIn("higgsfield_propuestas", p)
        self.assertIn("videos_en_planeacion", p)
        self.assertIn("formatos_hechos", p)

    def test_paquete_youtube_incluye_categoría_y_calendario(self):
        ctx = self._ctx_base()
        paquetes = CS.paquetes_por_agente(ctx)
        p = paquetes["youtube"]
        self.assertIn("rotacion_categoria", p)
        self.assertIn("shorts_pendientes", p)

    def test_cada_paquete_cabe_en_tope_de_prompt(self):
        """Cada paquete serializado cabe dentro de TOPE_PROMPT (14000)."""
        ctx = self._ctx_base()
        # Añadir datos grandes para probar el recorte
        ctx["sintesis_previas"] = [{"fecha": "2026-11-10", "texto": "x" * 10000}] * 5
        ctx["informes"] = [{"texto": "y" * 5000}] * 20
        paquetes = CS.paquetes_por_agente(ctx)
        for nombre, paquete in paquetes.items():
            tamano = len(json.dumps(paquete, ensure_ascii=False))
            self.assertLessEqual(tamano, CS.TOPE_PROMPT, f"Paquete {nombre} excede tope: {tamano} > {CS.TOPE_PROMPT}")


class TestIntegracionAgenteSintesis(unittest.TestCase):
    """Pruebas de conexión con agente_sintesis: prompt_respaldo_con_contexto y encargar_con_paquetes."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        os.makedirs(self.raiz)

    def tearDown(self):
        self._tmp.cleanup()

    def test_prompt_respaldo_con_contexto_usa_contexto_vivo(self):
        """prompt_respaldo_con_contexto genera prompt usando contexto_vivo encogido."""
        hoy = FECHA
        # Crear síntesis previa para que rotación funcione
        self._escribir("starseed_memory_root/produccion-audiovisual/sintesis/2026-11-10.md",
                       "# Síntesis 2026-11-10\n## Mañana\n- Vídeos: Vídeo 1\n- Contactos: Cole Hastings\n")

        ctx = CS.contexto_vivo(self.raiz, hoy)
        prompt = CS.prompt_respaldo_con_contexto(ctx, hoy)

        self.assertIn("Redacta la síntesis diaria", prompt)
        self.assertIn(hoy, prompt)
        self.assertIn("GitHub y comunidad técnica", prompt)
        self.assertIn("Alcance: contactos", prompt)
        self.assertIn("Promoción y canales", prompt)
        self.assertLessEqual(len(prompt), CS.TOPE_PROMPT)

    def _escribir(self, relativo, contenido):
        ruta = os.path.join(self.raiz, relativo)
        os.makedirs(os.path.dirname(ruta), exist_ok=True)
        with open(ruta, "w", encoding="utf-8") as f:
            if isinstance(contenido, (dict, list)):
                json.dump(contenido, f, ensure_ascii=False)
            else:
                f.write(str(contenido))

    def test_encargar_con_paquetes_enriquece_tareas_con_paquetes(self):
        """encargar_con_paquetes añade CONTEXTO ESPECÍFICO a cada tarea según su rama."""
        hoy = FECHA
        self._escribir("starseed_memory_root/produccion-audiovisual/sintesis/2026-11-10.md",
                       "# Síntesis 2026-11-10\n## Mañana\n- Vídeos: Vídeo 1\n")

        ctx = CS.contexto_vivo(self.raiz, hoy)
        resultado = CS.encargar_con_paquetes(self.raiz, ctx, ahora=datetime(2026, 11, 19, 12, 0, tzinfo=timezone.utc).timestamp())

        self.assertTrue(resultado["ok"])
        self.assertEqual(len(resultado["tareas"]), 7)
        self.assertEqual(set(resultado["paquetes"]), set(CS.AGENTES_SINTESIS))

        # Verificar que cada tarea tiene su contexto específico
        # (La función no ejecuta encargar_fn por defecto, solo retorna las tareas)
        # En una prueba real con encargar_fn mock, verificaríamos el enriquecimiento


class TestRotacionYFuentes(unittest.TestCase):
    """Pruebas de la rotación y fuentes específicas."""

    def test_rotacion_sin_previas_empieza_en_video_4(self):
        """Sin síntesis previas, rotación empieza en Vídeo 4 y 5."""
        rot = CS._rotacion([])
        self.assertEqual(rot["videos"], ["Vídeo 4", "Vídeo 5"])

    def test_rotacion_evita_repetir_videos_de_mananas(self):
        """Rotación salta los vídeos ya usados en las secciones Mañana."""
        mananas = [{"videos": ["Vídeo 4", "Vídeo 5"], "contactos": [], "categorias": []}]
        rot = CS._rotacion(mananas)
        self.assertNotIn("Vídeo 4", rot["videos"])
        self.assertNotIn("Vídeo 5", rot["videos"])
        self.assertEqual(len(rot["videos"]), 2)

    def test_rotacion_contactos_max_3(self):
        """Rotación de contactos devuelve máximo 3."""
        mananas = [{"videos": [], "contactos": ["Cole Hastings"], "categorias": []}]
        rot = CS._rotacion(mananas, contactos=["A", "B", "C", "D", "E"])
        self.assertLessEqual(len(rot["contactos"]), 3)
        self.assertNotIn("Cole Hastings", rot["contactos"])

    def test_rotacion_categorias_max_1(self):
        """Rotación de categorías devuelve máximo 1."""
        mananas = [{"videos": [], "contactos": [], "categorias": ["solarpunk"]}]
        rot = CS._rotacion(mananas, categorias=["cat1", "cat2", "cat3"])
        self.assertLessEqual(len(rot["categorias"]), 1)
        self.assertNotIn("solarpunk", rot["categorias"])

    def test_sintesis_ultimos_7_dias_incluye_manana(self):
        """_sintesis_ultimos_7_dias devuelve síntesis con su sección Mañana."""
        self._tmp = tempfile.TemporaryDirectory()
        raiz = os.path.join(self._tmp.name, "repo")
        os.makedirs(os.path.join(raiz, "starseed_memory_root/produccion-audiovisual/sintesis"))
        with open(os.path.join(raiz, "starseed_memory_root/produccion-audiovisual/sintesis/2026-11-10.md"), "w") as f:
            f.write("# Síntesis\n## Mañana\n- Vídeos: Vídeo 1\n")
        with open(os.path.join(raiz, "starseed_memory_root/produccion-audiovisual/sintesis/2026-11-05.md"), "w") as f:
            f.write("# Síntesis antigua\n")

        salidas = CS._sintesis_ultimos_7_dias(raiz, "2026-11-10")
        self.assertEqual(len(salidas), 2)
        self.assertIn("Vídeo 1", salidas[0]["manana"])
        self._tmp.cleanup()

    def test_arquitectura_titulos_extrae_titulo_y_primer_parrafo(self):
        """_arquitectura_titulos extrae título (primer #) y primer párrafo no vacio."""
        self._tmp = tempfile.TemporaryDirectory()
        raiz = os.path.join(self._tmp.name, "repo")
        os.makedirs(os.path.join(raiz, "architecture"))
        with open(os.path.join(raiz, "architecture/test.md"), "w") as f:
            f.write("# Título Principal\n\nPrimer párrafo real.\n\n## Subsección\nOtro texto.")
        titulos = CS._arquitectura_titulos(raiz)
        self.assertEqual(len(titulos), 1)
        self.assertEqual(titulos[0]["titulo"], "Título Principal")
        self.assertEqual(titulos[0]["resumen"], "Primer párrafo real.")
        self._tmp.cleanup()


class TestPET1130CUnaSintesisPorDia(unittest.TestCase):
    """PET1130C: Una síntesis diaria por día: sin duplicados, sin documentos vacíos y sin días perdidos."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self.raiz = os.path.join(self.tmp, "repo")
        self.home = os.path.join(self.tmp, "home")
        os.makedirs(self.raiz)
        os.makedirs(self.home, exist_ok=True)
        os.makedirs(os.path.join(self.raiz, A.REL_SINTESIS), exist_ok=True)
        os.makedirs(os.path.join(self.raiz, "starseed_memory_root", "produccion-audiovisual", "sintesis", "Duplicados"), exist_ok=True)

    def tearDown(self):
        self._tmp.cleanup()

    def test_sintesis_nativa_busca_existente_antes_de_crear(self):
        """Antes de crear, la síntesis nativa busca la del día: si existe la completa del respaldo,
        añade su parte como sección 'Aportes del enjambre' al MISMO documento."""
        fecha = "2026-11-20"
        # Crear síntesis de respaldo COMPLETA existente (con varias secciones del protocolo)
        ruta_respaldo = os.path.join(self.raiz, A.REL_SINTESIS, f"{fecha}.md")
        texto_respaldo = (
            "# Síntesis diaria 2026-11-20\n\n"
            "## Portada y rotación\n\nContenido del respaldo completo con más de 3000 caracteres.\n\n"
            "## Noticias con fuente y fecha\n\nNoticias del día.\n\n"
            "## Actividad de Maggasukha\n\nActividad del día.\n\n"
            "## Referencias de diseño\n\nReferencias.\n\n"
            "## Mañana (la rotación del día siguiente)\n\nVídeos: Vídeo 6\n"
        )
        with open(ruta_respaldo, "w", encoding="utf-8") as f:
            f.write(texto_respaldo)

        # Simular que la flota genera una síntesis nativa (solo la sección Aportes del enjambre)
        def redactar_nativa(prompt):
            return "## Aportes del enjambre\n\nContenido nativo del día con fuentes y fechas."

        # Llamar a _respaldo que debería detectar la síntesis existente
        estado = A.estado_vacio()
        estado["fecha"] = fecha
        r = A._respaldo(self.raiz, estado, datetime(2026, 11, 20, 13, 54, tzinfo=timezone.utc),
                        redactar=redactar_nativa, subir_drive=lambda f, t: None, seco=False)

        # Verificar que no se creó un archivo nuevo, sino que se actualizó el existente
        with open(ruta_respaldo, encoding="utf-8") as f:
            contenido = f.read()

        self.assertIn("Aportes del enjambre", contenido)
        self.assertIn("Contenido nativo del día", contenido)
        self.assertIn("Contenido del respaldo completo", contenido)
        self.assertEqual(r["accion"], "respaldo_fusionado")

    def test_documento_menos_3000_caracteres_no_se_crea(self):
        """Un documento con menos de 3.000 caracteres no se crea."""
        fecha = "2026-11-21"

        def redactar_corta(prompt):
            return "Síntesis muy corta."  # < 3000 chars

        estado = A.estado_vacio()
        estado["fecha"] = fecha
        r = A._respaldo(self.raiz, estado, datetime(2026, 11, 21, 13, 54, tzinfo=timezone.utc),
                        redactar=redactar_corta, subir_drive=lambda f, t: None, seco=False)

        # No debe crear el archivo
        ruta = os.path.join(self.raiz, A.REL_SINTESIS, f"{fecha}.md")
        self.assertFalse(os.path.exists(ruta))
        self.assertFalse(r.get("ok", True))
        self.assertEqual(r.get("accion"), "sin_sintesis")

    def test_dia_sin_sintesis_mencionado_en_siguiente_avances(self):
        """Si un día no hubo síntesis, la siguiente lo dice en 'Avances del día'."""
        # Día 19 sin síntesis
        # Día 20 con síntesis
        fecha_20 = "2026-11-20"

        def redactar_con_avances(prompt):
            return (
                "# Síntesis diaria 2026-11-20\n\n"
                "## Avances del día\n\n"
                "El 2026-11-19 no hubo síntesis diaria.\n\n"
                "## Portada y rotación\n\nContenido del día 20 con más de 3000 caracteres. " * 20
            )

        estado = A.estado_vacio()
        estado["fecha"] = fecha_20
        r = A._respaldo(self.raiz, estado, datetime(2026, 11, 20, 13, 54, tzinfo=timezone.utc),
                        redactar=redactar_con_avances, subir_drive=lambda f, t: None, seco=False)

        self.assertTrue(r.get("ok"))
        ruta = os.path.join(self.raiz, A.REL_SINTESIS, f"{fecha_20}.md")
        self.assertTrue(os.path.exists(ruta))
        with open(ruta, encoding="utf-8") as f:
            contenido = f.read()
        self.assertIn("no hubo síntesis diaria", contenido)
        self.assertIn("2026-11-19", contenido)

    def test_duplicados_y_vacios_se_mueven_a_duplicados_con_registro(self):
        """Los duplicados y los vacíos existentes se MUEVEN (no se borran) a una subcarpeta 'Duplicados' con un registro."""
        fecha = "2026-11-22"
        # Crear dos archivos para el mismo día (duplicado)
        ruta1 = os.path.join(self.raiz, A.REL_SINTESIS, f"{fecha}.md")
        ruta2 = os.path.join(self.raiz, A.REL_SINTESIS, f"{fecha}-2.md")
        ruta_vacia = os.path.join(self.raiz, A.REL_SINTESIS, f"{fecha}-vacia.md")

        with open(ruta1, "w", encoding="utf-8") as f:
            f.write("# Síntesis diaria 2026-11-22\n\nContenido completo. " * 100)
        with open(ruta2, "w", encoding="utf-8") as f:
            f.write("# Síntesis diaria 2026-11-22 (duplicado)\n\nOtro contenido. " * 50)
        with open(ruta_vacia, "w", encoding="utf-8") as f:
            f.write("")  # vacío

        # Llamar a la función de limpieza (a implementar)
        movidos = A.limpiar_duplicados_y_vacios(self.raiz, fecha)

        # Verificar que se movieron a Duplicados
        carpeta_duplicados = os.path.join(self.raiz, A.REL_SINTESIS, "Duplicados")
        self.assertTrue(os.path.exists(os.path.join(carpeta_duplicados, f"{fecha}-2.md")))
        self.assertTrue(os.path.exists(os.path.join(carpeta_duplicados, f"{fecha}-vacia.md")))
        # El original debe quedar
        self.assertTrue(os.path.exists(ruta1))

        # Verificar registro
        registro = os.path.join(carpeta_duplicados, "registro.jsonl")
        self.assertTrue(os.path.exists(registro))
        with open(registro, encoding="utf-8") as f:
            lineas = f.readlines()
        self.assertGreaterEqual(len(lineas), 2)
        for linea in lineas:
            datos = json.loads(linea)
            self.assertIn("archivo_original", datos)
            self.assertIn("archivo_nuevo", datos)
            self.assertIn("motivo", datos)
            self.assertIn("fecha_movimiento", datos)
            self.assertIn(datos["motivo"], ["duplicado", "vacio"])

    def test_duplicados_no_se_borran_solo_con_palabra_maggasukha(self):
        """Borrar solo con la palabra de Maggasukha."""
        # La función de borrado debe requerir confirmación explícita
        fecha = "2026-11-23"
        carpeta_duplicados = os.path.join(self.raiz, A.REL_SINTESIS, "Duplicados")
        os.makedirs(carpeta_duplicados, exist_ok=True)

        archivo_dup = os.path.join(carpeta_duplicados, f"{fecha}-dup.md")
        with open(archivo_dup, "w", encoding="utf-8") as f:
            f.write("# Duplicado\n\nContenido.")

        # Sin confirmación, no debe borrar
        r = A.borrar_duplicado(archivo_dup, confirmacion_maggasukha=False)
        self.assertFalse(r.get("borrado", False))
        self.assertTrue(os.path.exists(archivo_dup))

        # Con confirmación, sí debe borrar
        r = A.borrar_duplicado(archivo_dup, confirmacion_maggasukha=True)
        self.assertTrue(r.get("borrado", False))
        self.assertFalse(os.path.exists(archivo_dup))
=======
                "destinatario": "org%d/proyecto%d" % (n, n), "canal": "github_discussion",
                "motivo": "Afinidad en red-descentralizada: sincroniza datos locales"}

    def test_seccion_github_enlace_que_hacer_y_aprender(self):
        texto = A.seccion_github(self.fichas, recomendaciones=[self._rec("org3/proyecto3")])
        self.assertIn("## GitHub y comunidad técnica", texto)
        self.assertEqual(texto.count("\n- "), 7)
        self.assertIn("(https://github.com/org3/proyecto3)", texto)
        self.assertIn("Qué aprender o implementar en StarSeed OS (local-first): "
                      "Su patrón de sincronización sin servidor", texto)
        self.assertIn("Sincroniza datos locales sin servidor", texto)

    def test_seccion_github_a_tope_diez(self):
        fichas = [self._ficha("o%d/p%d" % (i, i)) for i in range(12)]
        texto = A.seccion_github(fichas)
        self.assertEqual(texto.count("\n- "), 10)
        self.assertNotIn("o10/p10", texto)

    def test_seccion_github_vacia_sin_fichas(self):
        self.assertEqual(A.seccion_github([]), "")

    def test_seccion_github_propuestas_para_la_libreria(self):
        texto = A.seccion_github(self.fichas[:5], propuestas=[{"id": "lib-proyecto1"}])
        self.assertIn("Propuestas para la Librería", texto)
        self.assertIn("lib-proyecto1", texto)
        self.assertIn("nada se instala solo", texto)

    def test_seccion_alcance_pendientes_con_como_aprobar(self):
        texto = A.seccion_alcance([self._borrador(1), self._borrador(2)])
        self.assertIn("## Alcance: contactos y mensajes para aprobar", texto)
        self.assertIn("algh-20261111-01 → org1/proyecto1, por github_discussion", texto)
        self.assertIn("Motivo: Afinidad en red-descentralizada", texto)
        self.assertIn("/alcance", texto)
        self.assertIn("nada se envía solo", texto)

    def test_seccion_alcance_solo_pendientes_y_a_tope_cinco(self):
        borradores = [self._borrador(1, estado="aprobado")] + [self._borrador(n) for n in range(2, 9)]
        texto = A.seccion_alcance(borradores)
        self.assertEqual(texto.count("\n- "), 5)
        self.assertNotIn("algh-20261111-01", texto)

    def test_seccion_alcance_vacia_sin_pendientes(self):
        self.assertEqual(A.seccion_alcance([]), "")
        self.assertEqual(A.seccion_alcance([self._borrador(1, estado="aprobado")]), "")

    def test_seccion_promocion_repo_canales_sitios_y_nada_publica(self):
        texto = A.seccion_promocion(FECHA)
        for palabra in ("README", "CONTRIBUTING", "good first issues", "Discussions", "topics",
                        "roadmap", "vista previa social", "YouTube", "Instagram Sociedad StarSeed",
                        "Telegram", "Show HN", "dev.to", "Product Hunt", "ecoaldeas",
                        "recomendaciones", "nada se publica ni se envía sin la aprobación"):
            self.assertIn(palabra, texto)

    def test_seccion_promocion_rota_por_dia(self):
        # Día del año 315 (2026-11-11) % 4 = 3; el 316 (2026-11-12) toca «README y CONTRIBUTING».
        hoy = A.seccion_promocion(FECHA)
        manana = A.seccion_promocion("2026-11-12")
        self.assertIn("hoy destacado: roadmap y vista previa social", hoy)
        self.assertIn("hoy destacado: README y CONTRIBUTING", manana)
        self.assertNotEqual(hoy, manana)


    def test_secciones_alcance_github_juntas(self):
        texto = A.secciones_alcance_github(fichas=self.fichas, recomendaciones=[self._rec()],
                                           propuestas=[{"id": "lib-proyecto1"}],
                                           borradores=[self._borrador(1)], fecha=FECHA)
        self.assertIn("## GitHub y comunidad técnica", texto)
        self.assertIn("## Alcance: contactos y mensajes para aprobar", texto)
        self.assertIn("## Promoción y canales", texto)

    def test_secciones_alcance_github_solo_promocion_sin_datos(self):
        texto = A.secciones_alcance_github(fecha=FECHA)
        self.assertIn("## Promoción y canales", texto)
        self.assertNotIn("## GitHub y comunidad técnica", texto)
        self.assertNotIn("## Alcance: contactos y mensajes para aprobar", texto)

    def test_datos_alcance_del_dia_lee_fichas_borradores_y_propuesta(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        raiz = os.path.join(self._tmp.name, "repo")
        for ruta, datos in ((os.path.join(raiz, A.REL_ALCANCE_GITHUB, "%s.json" % FECHA),
                             [{"nombre_publico": "a/b"}]),
                            (os.path.join(raiz, A.REL_ALCANCE_BORRADORES, "borradores-%s.json" % FECHA),
                             [self._borrador(1)]),
                            (os.path.join(raiz, A.REL_ALCANCE_PROPUESTAS, "propuesta-%s.json" % FECHA),
                             {"paquetes": [{"id": "lib-b"}]})):
            os.makedirs(os.path.dirname(ruta), exist_ok=True)
            with open(ruta, "w", encoding="utf-8") as f:
                json.dump(datos, f)
        d = A._datos_alcance_del_dia(raiz, FECHA)
        self.assertEqual([f["nombre_publico"] for f in d["fichas"]], ["a/b"])
        self.assertEqual([b["id"] for b in d["borradores"]], ["algh-20261111-01"])
        self.assertEqual([p["id"] for p in d["propuestas"]], ["lib-b"])

    def test_datos_alcance_del_dia_vacio_sin_archivos(self):
        d = A._datos_alcance_del_dia("/tmp/que-no-existe-1113", FECHA)
        self.assertEqual(d, {"fichas": [], "borradores": [], "propuestas": []})

    def test_prompt_respaldo_lleva_datos_de_alcance(self):
        ctx = ctx_base()
        prompt = A._prompt_respaldo(ctx, FECHA, alcance_texto="## Alcance: contactos y mensajes para aprobar")
        self.assertIn("Datos de alcance del día", prompt)
        self.assertIn("## Alcance: contactos y mensajes para aprobar", prompt)
        self.assertLessEqual(len(prompt), A.TOPE_PROMPT)

    def test_respaldo_incluye_las_tres_secciones_con_datos_del_dia(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        raiz = os.path.join(self._tmp.name, "repo")
        github = os.path.join(raiz, A.REL_ALCANCE_GITHUB)
        os.makedirs(github)
        os.makedirs(os.path.join(raiz, A.REL_ALCANCE_BORRADORES))
        with open(os.path.join(github, "%s.json" % FECHA), "w", encoding="utf-8") as f:
            json.dump([self._ficha()], f)
        with open(os.path.join(raiz, A.REL_ALCANCE_BORRADORES, "borradores-%s.json" % FECHA), "w", encoding="utf-8") as f:
            json.dump([self._borrador(1)], f)
        estado = A.estado_vacio()
        prompts = []

        def redactar(prompt):
            prompts.append(prompt)
            return "Síntesis con alcance aprobable. " * 30

        r = A._respaldo(raiz, estado, AHORA_CDMX_07, redactar=redactar, seco=False)
        self.assertTrue(r["ok"])
        prompt = prompts[0]
        self.assertIn("## GitHub y comunidad técnica", prompt)
        self.assertIn("https://github.com/acme/proyecto", prompt)
        self.assertIn("## Alcance: contactos y mensajes para aprobar", prompt)
        self.assertIn("algh-20261111-01", prompt)
        self.assertIn("## Promoción y canales", prompt)
        for seccion in A.SECCIONES_GITHUB_1113:
            self.assertIn(seccion, A.SECCIONES_RESPALDO)

    def test_respaldo_sin_datos_de_alcance_no_inventa_proyectos(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)
        raiz = os.path.join(self._tmp.name, "repo")
        estado = A.estado_vacio()

        def redactar(prompt):
            prompts.append(prompt)
            return "Síntesis sin alcance. " * 30

        prompts = []
        r = A._respaldo(raiz, estado, AHORA_CDMX_07, redactar=redactar, seco=False)
        self.assertTrue(r["ok"])
        self.assertNotIn("## GitHub y comunidad técnica", prompts[0])
        self.assertNotIn("algh-", prompts[0])
>>>>>>> d22a6d82c (salvavidas · ALC1113Gs: trabajo del agente antes de las puertas (tsc / vitest))


if __name__ == "__main__":
    unittest.main()