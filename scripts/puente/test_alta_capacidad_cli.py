# -*- coding: utf-8 -*-
"""Pruebas del carril de alta capacidad CLI (ALT1021Cd): salida --json con datos falsos.

Todo se inyecta por variables de entorno y carpetas temporales; el CLI corre como
subproceso, solo lee disco y no lanza agentes ni toca el progreso.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timedelta, timezone

AQUI = os.path.dirname(os.path.abspath(__file__))
CLI = os.path.join(AQUI, "alta-capacidad.py")


def _ahora_iso():
    return datetime.now(timezone.utc).isoformat()


def _limites_frescos():
    return {"lecturas": [{"t": _ahora_iso(), "semana_pct": 40, "sesion_pct": 40}]}


class AltaCapacidadDatosFalsos(unittest.TestCase):
    def _entorno(self, tareas, progreso, limites):
        raiz = tempfile.mkdtemp(prefix="alta-cap-")
        self.addCleanup(shutil.rmtree, raiz, ignore_errors=True)
        olas = os.path.join(raiz, "starseed_memory_root", "olas")
        os.makedirs(olas)
        cola = os.path.join(olas, "cola-test-alta.json")
        with open(cola, "w", encoding="utf-8") as f:
            json.dump({"tareas": tareas}, f, ensure_ascii=False)
        archivo_progreso = os.path.join(olas, "progreso.json")
        with open(archivo_progreso, "w", encoding="utf-8") as f:
            json.dump(progreso, f, ensure_ascii=False)
        archivo_limites = os.path.join(raiz, "limites-claude.json")
        with open(archivo_limites, "w", encoding="utf-8") as f:
            json.dump(limites, f, ensure_ascii=False)
        return cola, archivo_progreso, archivo_limites

    COLA = [
        {"id": "ALTA", "titulo": "Animación fina", "capacidad": "alta"},
        {"id": "DEP", "titulo": "Depende", "capacidad": "alta", "depende": ["ALTA"]},
        {"id": "BLOQ", "titulo": "Bloqueada", "alta_capacidad": True, "estado": "bloqueada"},
        {"id": "TRES", "titulo": "Tercera", "capacidad": "alta"},
        {"id": "FALLO", "titulo": "Fallida", "capacidad": "alta", "estado": "fallo_tests", "intentos_auto": 2},
        {"id": "FACIL", "titulo": "Fácil", "capacidad": "normal"},
        {"id": "HECHA", "titulo": "Hecha", "capacidad": "alta", "estado": "commit"},
    ]
    PROGRESO = {
        "ALTA": {"estado": "pendiente"},
        "TRES": {"estado": "pendiente"},
        "FALLO": {"estado": "fallo_tests", "intentos_auto": 2},
        "HECHA": {"estado": "commit"},
    }
    LIMITE = os.path.join(tempfile.gettempdir(), "alta-cap-limite.json")

    def _limites(self, semana=None, sesion=None, hace_min=None, raiz=None):
        ahora = datetime.now(timezone.utc)
        lecturas = []
        if hace_min:
            t = (ahora - timedelta(minutes=hace_min)).isoformat()
            lecturas.append({"t": t, "semana_pct": 30, "sesion_pct": 30})
        else:
            t = ahora.isoformat()
            lecturas.append({"t": t, "semana_pct": semana or 30, "sesion_pct": sesion or 40})
        if raiz:
            with open(self.LIMITE, "w", encoding="utf-8") as f:
                json.dump({"lecturas": lecturas}, f, ensure_ascii=False)
            return self.LIMITE
        return {"lecturas": lecturas}

    def _correr(self, *argumentos):
        return subprocess.run(
            [sys.executable, CLI, "--json", *argumentos],
            capture_output=True, text=True, timeout=60,
        )

    @classmethod
    def tearDownClass(cls):
        if os.path.exists(cls.LIMITE):
            os.remove(cls.LIMITE)


class AltaCapacidadCLI(unittest.TestCase):
    def _entorno(self, tareas, progreso, limites):
        raiz = tempfile.mkdtemp(prefix="alta-cap-")
        self.addCleanup(shutil.rmtree, raiz, ignore_errors=True)
        olas = os.path.join(raiz, "starseed_memory_root", "olas")
        os.makedirs(olas)
        cola = os.path.join(olas, "cola-test-alta.json")
        with open(cola, "w", encoding="utf-8") as f:
            json.dump({"tareas": tareas}, f, ensure_ascii=False)
        archivo_progreso = os.path.join(olas, "progreso.json")
        with open(archivo_progreso, "w", encoding="utf-8") as f:
            json.dump(progreso, f, ensure_ascii=False)
        archivo_limites = os.path.join(raiz, "limites-claude.json")
        with open(archivo_limites, "w", encoding="utf-8") as f:
            json.dump(limites, f, ensure_ascii=False)
        return cola, archivo_progreso, archivo_limites

    def _correr(self, *argumentos, env_extra=()):
        env = dict(os.environ)
        for nombre, valor in env_extra:
            env[nombre] = valor
        return subprocess.run(
            [sys.executable, CLI, *argumentos],
            capture_output=True, text=True, env=env, timeout=60,
        )

    COLA = [
        {"id": "T1", "titulo": "Pieza grande", "capacidad": "alta"},
        {"id": "T2", "titulo": "Bloqueada que pide fuerza", "alta_capacidad": True},
        {"id": "T3", "titulo": "Ya hecha", "capacidad": "alta"},
        {"id": "T4", "titulo": "Pieza normal", "capacidad": "normal"},
        {"id": "T5", "titulo": "Con alguien delante", "capacidad": "alta", "depende": ["T9"]},
        {"id": "T1", "titulo": "Repetida", "capacidad": "alta"},
    ]
    PROGRESO = {
        "T1": {"estado": "pendiente"},
        "T2": {"estado": "bloqueante", "alta_capacidad": True},
        "T3": {"estado": "commit"},
        "T5": {"estado": "fallo_tests", "intentos_auto": 3},
    }

    def _preparar(self, limites=None):
        return self._entorno(self.COLA, self.PROGRESO, limites or _limites_frescos())

    def test_json_con_cupo_lista_candidatas_y_elegidas(self):
        cola, progreso, limites = self._preparar()
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites, "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        d = json.loads(r.stdout)
        self.assertTrue(d["cupo"]["ok"])
        self.assertIn("semana 40", d["cupo"]["motivo"])
        self.assertEqual([c["id"] for c in d["candidatas"]], ["T1", "T2", "T5"])
        self.assertEqual(d["elegidas"], ["T1"])
        t1 = d["candidatas"][0]
        self.assertEqual((t1["titulo"], t1["estado"], t1["intentos"]), ("Pieza grande", "pendiente", 0))

    def test_json_con_cupo(self):
        cola, progreso, limites = self._preparar()
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites, "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        datos = json.loads(r.stdout)
        self.assertEqual(set(datos), {"cupo", "candidatas", "elegidas"})
        self.assertEqual(set(datos["cupo"]), {"ok", "motivo"})
        self.assertTrue(datos["cupo"]["ok"])
        ids = [c["id"] for c in datos["candidatas"]]
        self.assertEqual(sorted(ids), ["T1", "T2", "T5"])
        self.assertEqual(ids.count("T1"), 1)
        filas = {c["id"]: c for c in datos["candidatas"]}
        self.assertEqual(filas["T1"], {"id": "T1", "titulo": "Pieza grande",
                                       "estado": "pendiente", "intentos": 0})
        self.assertEqual(filas["T5"]["intentos"], 3)
        self.assertEqual(filas["T5"]["estado"], "fallo_tests")
        self.assertEqual(datos["elegidas"], ["T1"])

    def test_texto_y_en_marcha(self):
        cola, progreso, limites = self._preparar()
        # Asegurar que los límites están bien configurados para pasar el cupo
        with open(limites, "w", encoding="utf-8") as f:
            json.dump({"lecturas": [{"t": _ahora_iso(), "semana_pct": 30, "sesion_pct": 40}]}, f)
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites, "--en-marcha", "1")
        self.assertEqual(r.returncode, 0, r.stderr)
        primera = r.stdout.splitlines()[0]
        self.assertTrue(primera.startswith("Cupo de Claude: sí ·"), primera)
        self.assertIn("T1 · Pieza grande · pendiente · 0 intento(s)", r.stdout)
        self.assertIn("Elegidas ahora (1 en marcha): T1", r.stdout)

    def test_texto_por_defecto_en_marcha_cero(self):
        cola, progreso, limites = self._preparar()
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("Elegidas ahora (0 en marcha): T1", r.stdout)

    def test_orden_y_relevo_con_hueco(self):
        cola, progreso, limites = self._entorno(
            [
                {"id": "A", "titulo": "Reciente", "capacidad": "alta"},
                {"id": "B", "titulo": "Con más intentos", "capacidad": "alta",
                 "intentos_auto": 5},
            ],
            {}, _limites_frescos(),
        )
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites, "--json", "--en-marcha", "1")
        self.assertEqual(r.returncode, 0, r.stderr)
        datos = json.loads(r.stdout)
        self.assertEqual(datos["elegidas"], ["B"])

    def test_sin_lectura_de_limites_cupo_no(self):
        cola, progreso, limites = self._preparar(limites={"lecturas": []})
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites, "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        datos = json.loads(r.stdout)
        self.assertFalse(datos["cupo"]["ok"])
        self.assertIn("lectura vieja", datos["cupo"]["motivo"])
        self.assertEqual(datos["elegidas"], [])

    def test_tope_de_sesion_bloquea(self):
        viejo = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
        cola, progreso, limites = self._preparar(
            limites={"lecturas": [{"t": viejo, "semana_pct": 10, "sesion_pct": 70}]}
        )
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites, "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        datos = json.loads(r.stdout)
        self.assertFalse(datos["cupo"]["ok"])
        self.assertIn("tope superado", datos["cupo"]["motivo"])

    def test_rutas_por_entorno(self):
        cola, progreso, limites = self._preparar()
        r = self._correr(
            "--json",
            env_extra=[
                ("STARSEED_ROOT", os.path.dirname(os.path.dirname(os.path.dirname(cola)))),
                ("STARSEED_PROGRESO", progreso),
                ("STARSEED_LIMITES_CLAUDE", limites),
            ],
        )
        self.assertEqual(r.returncode, 0, r.stderr)
        datos = json.loads(r.stdout)
        self.assertEqual([c["id"] for c in datos["candidatas"]], ["T1", "T2", "T5"])
        self.assertEqual(datos["elegidas"], ["T1"])

    def test_no_toca_el_progreso(self):
        cola, progreso, limites = self._preparar()
        with open(progreso, encoding="utf-8") as f:
            antes = f.read()
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites, "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        with open(progreso, encoding="utf-8") as f:
            despues = f.read()
        self.assertEqual(antes, despues)

    def test_ignora_cola_de_suenos(self):
        cola, progreso, limites = self._preparar()
        olas = os.path.dirname(cola)
        with open(os.path.join(olas, "cola-suenos-1027.json"), "w", encoding="utf-8") as f:
            json.dump([{"id": "SU1", "titulo": "Sueño", "capacidad": "alta"}], f,
                      ensure_ascii=False)
        r = self._correr("--olas", olas, "--progreso", progreso,
                         "--limites", limites, "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        datos = json.loads(r.stdout)
        self.assertNotIn("SU1", [c["id"] for c in datos["candidatas"]])

    def test_sin_progreso_vacio(self):
        cola, progreso, limites = self._preparar()
        os.remove(progreso)
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites, "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        datos = json.loads(r.stdout)
        self.assertEqual(set(datos), {"cupo", "candidatas", "elegidas"})
        self.assertTrue(datos["cupo"]["ok"])
        self.assertEqual(sorted(c["id"] for c in datos["candidatas"]), ["T1", "T3", "T5"])
        self.assertEqual(datos["elegidas"], ["T1", "T3"])

    def test_en_marcha_reduce_las_elegidas_y_llena_el_tope(self):
        cola, progreso, limites = self._preparar()
        d = json.loads(self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                          "--limites", limites, "--json", "--en-marcha", "1").stdout)
        self.assertEqual(d["elegidas"], ["T1"])
        d = json.loads(self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                          "--limites", limites, "--json", "--en-marcha", "2").stdout)
        self.assertFalse(d["cupo"]["ok"])
        self.assertIn("2 Opus en marcha", d["cupo"]["motivo"])
        self.assertEqual(d["elegidas"], [])

    def test_olas_por_entorno_sin_raiz(self):
        cola, progreso, limites = self._preparar()
        olas = os.path.dirname(cola)
        env = dict(os.environ, STARSEED_OLAS=olas, STARSEED_LIMITES_CLAUDE=limites)
        env.pop("STARSEED_ROOT", None)
        r = subprocess.run([sys.executable, CLI, "--json"], capture_output=True, text=True,
                           timeout=30, env=env)
        self.assertEqual(r.returncode, 0, r.stderr)
        d = json.loads(r.stdout)
        self.assertTrue(d["cupo"]["ok"])
        self.assertEqual(d["elegidas"], ["T1"])

    def test_cupo_por_limites_y_lectura_vieja(self):
        cola, progreso, limites = self._preparar()
        with open(limites, "w", encoding="utf-8") as f:
            json.dump({"lecturas": [{"t": datetime.now(timezone.utc).isoformat(), "semana_pct": 30, "sesion_pct": 75}]}, f)
        d = json.loads(self._correr("--olas", os.path.dirname(cola), "--progreso", progreso, "--limites", limites, "--json").stdout)
        self.assertFalse(d["cupo"]["ok"])
        self.assertIn("sesión", d["cupo"]["motivo"])
        self.assertEqual(d["elegidas"], [])
        with open(limites, "w", encoding="utf-8") as f:
            json.dump({"lecturas": [{"t": datetime.now(timezone.utc).isoformat(), "semana_pct": 85, "sesion_pct": 30}]}, f)
        d = json.loads(self._correr("--olas", os.path.dirname(cola), "--progreso", progreso, "--limites", limites, "--json").stdout)
        self.assertFalse(d["cupo"]["ok"])
        self.assertIn("semana", d["cupo"]["motivo"])
        self.assertEqual(d["elegidas"], [])
        viejo = (datetime.now(timezone.utc) - timedelta(minutes=400)).isoformat()
        with open(limites, "w", encoding="utf-8") as f:
            json.dump({"lecturas": [{"t": viejo, "semana_pct": 30, "sesion_pct": 30}]}, f)
        d = json.loads(self._correr("--olas", os.path.dirname(cola), "--progreso", progreso, "--limites", limites, "--json").stdout)
        self.assertFalse(d["cupo"]["ok"])
        self.assertIn("lectura vieja", d["cupo"]["motivo"])
        os.remove(limites)
        d = json.loads(self._correr("--olas", os.path.dirname(cola), "--progreso", progreso, "--limites", limites, "--json").stdout)
        self.assertFalse(d["cupo"]["ok"])
        self.assertIn("lectura vieja", d["cupo"]["motivo"])

    def test_solo_lee_y_la_salida_humana_dice_el_cupo(self):
        cola, progreso, limites = self._preparar()
        # Asegurar que los límites están bien configurados para pasar el cupo
        with open(limites, "w", encoding="utf-8") as f:
            json.dump({"lecturas": [{"t": _ahora_iso(), "semana_pct": 30, "sesion_pct": 40}]}, f)
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("Cupo de Claude: sí", r.stdout)
        self.assertIn("T1 · Pieza grande · pendiente · 0 intento(s)", r.stdout)
        self.assertIn("Elegidas ahora (0 en marcha): T1", r.stdout)
        with open(progreso, "rb") as f:
            antes = f.read()
        r = self._correr("--olas", os.path.dirname(cola), "--progreso", progreso,
                         "--limites", limites, "--json")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(open(progreso, "rb").read(), antes)


if __name__ == "__main__":
    unittest.main()