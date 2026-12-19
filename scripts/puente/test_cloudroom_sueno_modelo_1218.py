"""SUP1218D: Los sueños en máquinas propias reintentan con otro modelo si el primero no existe (HTTP 400 «is not offered by»).

A. Primer modelo da HTTP 400 «is not offered by», segundo abre el hilo = el sueño queda lanzado con el segundo.
B. Los tres fallan = «pendiente» con los tres en la nota.
C. Error de red = un solo intento (no reintenta).
D. Tras el rechazo, `modelos_maquina` no devuelve ese modelo a las 2 h y sí a las 25 h.

Todo simulado: ni room-cli, ni red, ni la carpeta real del hogar.
"""
import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cloudroom_lanzar as C  # noqa: E402
import cloudroom_suenos as S  # noqa: E402
import test_cloudroom_suenos_creditos_1214 as B  # noqa: E402

AHORA = B.AHORA
MODELO_RECHAZADO = "opencode/tidepool-alpha-free"
MODELO_OK = "opencode/big-pickle"
ERROR_MODELO = 'Error: HTTP 400: Model "opencode/tidepool-alpha-free" is not offered by acp-opencode'
ERROR_RED = "ConnectionError: network unreachable"


class Base(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp()
        self.raiz = os.path.join(self.dir, "repo")
        os.makedirs(os.path.join(self.raiz, "src"))
        with open(os.path.join(self.raiz, "src", "a.ts"), "w", encoding="utf-8") as f:
            f.write("const a = 1;\n")
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        self.colas = {}
        self.salidas = {}
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C, "REGISTRO_SUENOS", os.path.join(self.dir, "suenos.json")),
            mock.patch.object(C, "ENFRIADOS", os.path.join(self.dir, "enfriados.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.traer_nube, "RAIZ", self.raiz),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: mock.MagicMock(__enter__=lambda s: None, __exit__=lambda s, *a: None)),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(self.colas)),
            mock.patch.dict(os.environ, {
                "STARSEED_CLOUDROOM_MODELO": "",
                "STARSEED_CLOUDROOM_PROYECTO": "proj",
                "STARSEED_CLOUDROOM_SOLO_SUENOS": "",
                "STARSEED_CLOUDROOM_CREDITOS_DIA": "",
                "STARSEED_CLOUDROOM_REUSO_TITULOS": "",
                "STARSEED_CLOUDROOM_MODELOS_MAQUINA": f"{MODELO_RECHAZADO}|{MODELO_OK}|opencode/nemotron-3.5-lightning-free",
            }),
        ]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)
        self.addCleanup(shutil.rmtree, self.dir, True)

    def poner(self, *tareas):
        self.colas.update({t["id"]: ("cola-suenos-x.json", t) for t in tareas})

    def sueno(self, tid, **extra):
        return dict({
            "id": tid, "tipo": "analisis", "titulo": "sueño " + tid, "area": "nucleo",
            "area_nombre": "Núcleo", "lente": "rendimiento-consumo", "sesion": "2026-12-14",
            "archivos": ["src/a.ts"], "prompt": "analiza " + tid,
        }, **extra)

    def cli(self, hilos=None, maquinas=None, spawn_side_effect=None):
        if maquinas is None:
            maquinas = [
                {"name": "starseed-a1", "status": "connected", "machineProviderId": "ssh", "platform": "linux"},
                {"name": "starseed-maggabox", "status": "connected", "machineProviderId": "ssh", "platform": "linux"},
            ]
        if hilos is None:
            hilos = []

        def correr(orden, **kw):
            self.ordenes.append(orden)
            sub = orden[1:3]
            if sub == ["cloud", "status"]:
                return B.Hecho(out=json.dumps({"authenticated": True, "repos": ["StarSeedSystem/starseed-system"], "harnesses": []}))
            if sub == ["machine", "list"]:
                return B.Hecho(out=json.dumps(maquinas))
            if sub == ["thread", "list"]:
                return B.Hecho(out=json.dumps({"threads": hilos}))
            if sub == ["thread", "output"]:
                return B.Hecho(out=json.dumps({"output": self.salidas.get(orden[3], "")}))
            if sub == ["thread", "spawn"]:
                if spawn_side_effect:
                    return spawn_side_effect(orden)
                titulo = orden[orden.index("--title") + 1]
                return B.Hecho(out=json.dumps({"thread": {"id": "h-%s-%s" % (titulo.split()[0], orden[orden.index("--machine") + 1])}}))
            if sub == ["usage", "--json"]:
                return B.Hecho(out=json.dumps({"credits": 151, "credits_limit": 1000, "resets_at": "2027-01-25T00:00:00Z"}))
            if sub == ["project", "list"]:
                return B.Hecho(out=json.dumps({"projects": [{"id": "proj", "sources": [{"path": self.raiz}]}]}))
            return B.Hecho(out=json.dumps({"ok": True}))
        return correr

    def spawns(self):
        return [o for o in self.ordenes if o[1:3] == ["thread", "spawn"]]

    @staticmethod
    def campo(o, flag):
        return o[o.index(flag) + 1] if flag in o else None

    def prog(self):
        try:
            return json.load(open(self.progreso))
        except OSError:
            return {}

    def lanzar_suenos(self, run, **kw):
        kw.setdefault("uso", {"repo_nube_ok": "2027-01-15"})
        return S.lanzar_suenos(medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=run, raiz=self.raiz, **kw)


class SuenosModeloRechazado(Base):
    """Pruebas de la rueda de modelos en sueños de máquina (SUP1218D)."""

    def test_primer_modelo_rechazado_segundo_funciona(self):
        """A. Primer modelo da HTTP 400 «is not offered by», segundo abre el hilo = sueño lanzado con el segundo."""
        self.poner(self.sueno("A"))
        modelos_llamados = []

        def spawn(orden):
            modelo = self.campo(orden, "--model")
            modelos_llamados.append(modelo)
            if modelo == MODELO_RECHAZADO:
                return B.Hecho(rc=1, err=ERROR_MODELO)
            return B.Hecho(out=json.dumps({"thread": {"id": "h-A-starseed-a1"}}))

        r = self.lanzar_suenos(self.cli(spawn_side_effect=spawn))
        self.assertEqual(r["lanzadas"], ["A"])
        self.assertEqual(modelos_llamados, [MODELO_RECHAZADO, MODELO_OK])
        self.assertEqual(self.prog()["A"]["estado"], "reasignada")
        # El modelo se registra en el registro de hilos, no en el progreso
        registro = S.leer_registro()
        self.assertEqual(len(registro), 1)
        self.assertEqual(registro[0]["modelo"], MODELO_OK)
        enfriados = C.leer_enfriados()
        self.assertIn(MODELO_RECHAZADO, enfriados)
        self.assertEqual(enfriados[MODELO_RECHAZADO]["tipo"], "modelo")

    def test_tres_modelos_rechazados_vuelve_a_pendiente_con_tres_en_nota(self):
        """B. Los tres fallan = «pendiente» con los tres en la nota."""
        self.poner(self.sueno("A"))
        modelos_llamados = []

        def spawn(orden):
            modelo = self.campo(orden, "--model")
            modelos_llamados.append(modelo)
            return B.Hecho(rc=1, err=ERROR_MODELO)

        r = self.lanzar_suenos(self.cli(spawn_side_effect=spawn))
        self.assertEqual(r["lanzadas"], [])
        self.assertEqual(len(modelos_llamados), 3)
        self.assertEqual(self.prog()["A"]["estado"], "pendiente")
        nota = self.prog()["A"]["nota"]
        for m in modelos_llamados:
            self.assertIn(m, nota)
        self.assertIn("fueron rechazados", nota)

    def test_error_de_red_un_solo_intento(self):
        """C. Error de red = un solo intento (no reintenta)."""
        self.poner(self.sueno("A"))
        modelos_llamados = []

        def spawn(orden):
            modelo = self.campo(orden, "--model")
            modelos_llamados.append(modelo)
            return B.Hecho(rc=1, err=ERROR_RED)

        r = self.lanzar_suenos(self.cli(spawn_side_effect=spawn))
        self.assertEqual(r["lanzadas"], [])
        self.assertEqual(len(modelos_llamados), 1)
        self.assertEqual(modelos_llamados[0], MODELO_RECHAZADO)
        self.assertEqual(self.prog()["A"]["estado"], "pendiente")
        self.assertNotIn("fueron rechazados", self.prog()["A"]["nota"])

    def test_modelo_rechazado_enfriado_24h_no_vuelve_a_salir_en_modelos_maquina(self):
        """D. Tras el rechazo, `modelos_maquina` no devuelve ese modelo a las 2 h y sí a las 25 h."""
        C.enfriar(MODELO_RECHAZADO, AHORA, tipo="modelo")
        enfriados = C.leer_enfriados()

        # A las 2 horas: sigue enfriado
        r = C.modelos_maquina("tarea-x", enfriados=enfriados, ahora=AHORA + 2 * 3600, maximo=5)
        modelos = [m for _p, m, _x in r]
        self.assertNotIn(MODELO_RECHAZADO, modelos, "A las 2h el modelo rechazado no debería aparecer")

        # A las 25 horas: ya no está enfriado
        r = C.modelos_maquina("tarea-x", enfriados=enfriados, ahora=AHORA + 25 * 3600, maximo=5)
        modelos = [m for _p, m, _x in r]
        self.assertIn(MODELO_RECHAZADO, modelos, "A las 25h el modelo rechazado debería volver a aparecer")


class EnfriadosCompatibilidad(Base):
    """Verifica que el enfriado por cupo (30 min) sigue funcionando igual."""

    def setUp(self):
        super().setUp()
        # Añadir modelos de prueba a la lista de la rueda
        modelos_test = "opencode/otro|opencode/otro2|opencode/antiguo"
        modelos_base = f"{MODELO_RECHAZADO}|{MODELO_OK}|opencode/nemotron-3.5-lightning-free"
        p = mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": f"{modelos_base}|{modelos_test}"})
        p.start()
        self.addCleanup(p.stop)

    def test_enfriado_cupo_expira_30_min(self):
        C.enfriar("opencode/otro", AHORA, tipo="cupo")
        enfriados = C.leer_enfriados()
        self.assertEqual(enfriados["opencode/otro"]["tipo"], "cupo")

        r = C.modelos_maquina("x", enfriados=enfriados, ahora=AHORA + 29 * 60, maximo=8)
        self.assertNotIn("opencode/otro", [m for _p, m, _x in r])
        enfriados = C.leer_enfriados()
        r = C.modelos_maquina("x", enfriados=enfriados, ahora=AHORA + 31 * 60, maximo=8)
        self.assertIn("opencode/otro", [m for _p, m, _x in r])

    def test_enfriado_modelo_expira_24h(self):
        C.enfriar("opencode/otro2", AHORA, tipo="modelo")
        enfriados = C.leer_enfriados()
        self.assertEqual(enfriados["opencode/otro2"]["tipo"], "modelo")

        r = C.modelos_maquina("x", enfriados=enfriados, ahora=AHORA + 23 * 3600, maximo=8)
        self.assertNotIn("opencode/otro2", [m for _p, m, _x in r])
        enfriados = C.leer_enfriados()
        r = C.modelos_maquina("x", enfriados=enfriados, ahora=AHORA + 25 * 3600, maximo=8)
        self.assertIn("opencode/otro2", [m for _p, m, _x in r])

    def test_formato_antiguo_sin_tipo_sigue_funcionando(self):
        """Compatibilidad: entradas antiguas sin 'tipo' se tratan como 'cupo' (30 min)."""
        ruta = C.ENFRIADOS
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump({"opencode/antiguo": AHORA - 100}, f)
        enfriados = C.leer_enfriados()
        self.assertEqual(enfriados["opencode/antiguo"]["tipo"], "cupo")
        r = C.modelos_maquina("x", enfriados=enfriados, ahora=AHORA, maximo=8)
        self.assertNotIn("opencode/antiguo", [m for _p, m, _x in r])
        enfriados = C.leer_enfriados()
        r = C.modelos_maquina("x", enfriados=enfriados, ahora=AHORA + 31 * 60, maximo=8)
        self.assertIn("opencode/antiguo", [m for _p, m, _x in r])


if __name__ == "__main__":
    unittest.main()
