"""SUP1218D · Los sueños de Cloudroom prueban la rueda de modelos como el código (antes: el mismo modelo
muerto y la tarea no salía nunca).

Medido el 18-12 (supervisión, 63.ª pasada): los sueños SA120122 y SIN12187 vuelven a «pendiente» con
«Cloudroom no pudo ejecutar el sueño: Error: Failed to create thread: HTTP 400: Model
"opencode/tidepool-alpha-free" is not offered by acp-opencode». Ese modelo está en
`MODELOS_MAQUINA_DEFECTO` y opencode ya no lo ofrece. `modelos_maquina(clave, …)` empieza la rueda en
un punto que depende de la clave de la tarea, así que el mismo sueño elige siempre el mismo modelo
muerto y no sale nunca. Las TAREAS ya lo resuelven: en el bucle `for k, (h, m, _por) in enumerate(probar)`
de `cloudroom_lanzar.py`, si `CM.fallo_de_modelo(err)` es cierto se prueba el siguiente. Los sueños no.

Arreglo probado aquí:
(1) En `cloudroom_suenos.py`, donde se lanza el sueño y se escribe esa nota: si el error es de modelo
(`cloudroom_modelos.fallo_de_modelo`; si todavía no reconoce «is not offered by», trátalo también
como tal aquí), prueba el siguiente modelo de `modelos_maquina` para esa clave, hasta 3 en la misma
pasada, y solo si fallan los 3 devuelve el sueño a «pendiente» con los tres nombres en la nota. Un
error que no es de modelo sigue como hoy: no se insiste.
(2) El modelo rechazado por no existir se aparta 24 h con lo que ya hay para los enfriados
(`leer_enfriados`, `enfriar`, `modelos_maquina`), sin cambiar los 30 min de los que cortan por cupo:
guarda la marca de forma que `modelos_maquina` lo salte ese tiempo. Si quedan todos apartados, la
rueda entera, como ahora.
(3) Quita `opencode/tidepool-alpha-free` de `MODELOS_MAQUINA_DEFECTO`. No cambies el orden del resto.

Pruebas con un `run` de mentira y las rutas en un temporal (nunca `~/.starseed`):
- El primer modelo da ese HTTP 400 y el segundo abre el hilo = el sueño queda lanzado con el segundo.
- Los tres fallan = «pendiente» con los tres en la nota.
- Un error de red = un solo intento.
- Tras el rechazo `modelos_maquina` no devuelve ese modelo a las 2 h y sí a las 25 h.
"""
import json
import os
import shutil
import sys
import tempfile
import unittest
from contextlib import nullcontext
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import cloudroom_lanzar as C  # noqa: E402
import cloudroom_modelos as CM  # noqa: E402
import cloudroom_suenos as S  # noqa: E402

AHORA = 1_800_000_000.0
LOG_MODELO_NO_OFRECIDO = 'Failed to create thread: HTTP 400: Model "opencode/tidepool-alpha-free" is not offered by acp-opencode'
LOG_CUPO = "── Turn ──\nhola\n── Error ───────────────────\n  Provider rate limit reached\n"
LOG_RED = "Connection refused"


class Hecho:
    def __init__(self, rc=0, out="", err=""):
        self.returncode, self.stdout, self.stderr = rc, out, err


def sueno(i, **extra):
    return dict({"id": i, "tipo": "analisis", "titulo": "sueño " + i, "area": "nucleo", "area_nombre": "Núcleo",
                 "lente": "rendimiento-consumo", "sesion": "2026-12-14", "archivos": ["src/a.ts"],
                 "prompt": "analiza " + i}, **extra)


class ModeloNoOfrecido(unittest.TestCase):
    """El modelo que ya no ofrece opencode se detecta como fallo de modelo y se prueba el siguiente."""

    def test_fallo_de_modelo_reconoce_is_not_offered_by(self):
        self.assertTrue(CM.fallo_de_modelo(LOG_MODELO_NO_OFRECIDO))
        self.assertTrue(CM.fallo_de_modelo('HTTP 400: Model "opencode/foo" is not offered by acp-opencode'))
        self.assertTrue(CM.fallo_de_modelo('Model "x" is not offered by acp-opencode'))
        # Otros errores de modelo ya detectados
        self.assertTrue(CM.fallo_de_modelo('HTTP 400: Select a model'))
        self.assertTrue(CM.fallo_de_modelo('unsupported model'))
        self.assertTrue(CM.fallo_de_modelo('cloud supports new Codex'))
        # Un error de red NO es fallo de modelo
        self.assertFalse(CM.fallo_de_modelo(LOG_RED))
        self.assertFalse(CM.fallo_de_modelo('TimeoutExpired'))
        self.assertFalse(CM.fallo_de_modelo(''))


class RuedaSuenos(unittest.TestCase):
    """La rueda de modelos en máquinas propias para sueños salta los enfriados (24 h) y repite hasta 3."""

    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="sup1218d-")
        self.raiz = os.path.join(self.dir, "repo")
        os.makedirs(os.path.join(self.raiz, "src"))
        with open(os.path.join(self.raiz, "src", "a.ts"), "w", encoding="utf-8") as f:
            f.write("const a = 1;\nsetInterval(poll, 1000);\nexport {};\n")
        self.progreso = os.path.join(self.dir, "progreso.json")
        self.ordenes = []
        self.colas = {}
        parches = [
            mock.patch.object(C, "REGISTRO", os.path.join(self.dir, "hilos.json")),
            mock.patch.object(C, "REGISTRO_SUENOS", os.path.join(self.dir, "suenos.json")),
            mock.patch.object(C.traer_nube, "PROGRESO", self.progreso),
            mock.patch.object(C.traer_nube, "CERROJOS", self.dir),
            mock.patch.object(C.traer_nube, "RAIZ", self.raiz),
            mock.patch.object(C.RN, "CerrojoReparto", lambda *a, **k: nullcontext()),
            mock.patch.object(C.CM, "MEDIDORES", os.path.join(self.dir, "medidores.json")),
            mock.patch.object(C.CM, "LIMITES", os.path.join(self.dir, "limites.json")),
            mock.patch.object(C.CM, "SALUD", os.path.join(self.dir, "salud.json")),
            mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELO": "", "STARSEED_CLOUDROOM_PROYECTO": "proj",
                                         "STARSEED_CLOUDROOM_SOLO_SUENOS": "",
                                         "STARSEED_CLOUDROOM_REUSO_TITULOS": "security sweep"}),
            mock.patch.object(C.traer_nube, "_colas_por_id", lambda: dict(self.colas)),
        ]
        for p in parches:
            p.start()
            self.addCleanup(p.stop)

    def poner(self, *tareas):
        self.colas.update({t["id"]: ("cola-suenos-x.json", t) for t in tareas})

    def _cli_spawn(self, respuestas):
        """Simula room-cli: cada spawn devuelve la siguiente respuesta de la lista."""
        i = [0]
        def run(orden, **kw):
            self.ordenes.append((orden, kw.get("input")))
            if orden[1:3] == ["thread", "spawn"]:
                resp = respuestas[i[0]] if i[0] < len(respuestas) else {"ok": True}
                i[0] += 1
                if isinstance(resp, dict) and resp.get("ok"):
                    return Hecho(out=json.dumps({"thread": {"id": "h-suena"}, "environmentId": "e-suena"}))
                return Hecho(rc=1, err=resp.get("err", "error"))
            if orden[1:3] == ["cloud", "status"]:
                return Hecho(out=json.dumps({"authenticated": True, "harnesses": []}))
            if orden[1:3] == ["machine", "list"]:
                return Hecho(out=json.dumps([{"name": "starseed-maggabox", "status": "connected",
                                                "machineProviderId": "ssh", "platform": "linux"}]))
            if orden[1:3] == ["git", "rev-parse"]:
                return Hecho(out="base123\n")
            return Hecho()
        return run

    def test_primer_modelo_falla_segundo_abre_hilo(self):
        """El primer modelo da HTTP 400 'is not offered by', el segundo abre el hilo = sueño lanzado con el segundo."""
        self.ordenes.clear()
        self.poner(sueno("SA1"))
        # Configurar modelos: tidepool (muerto) y big-pickle (vivo)
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": "opencode/tidepool-alpha-free|opencode/big-pickle"}):
            run = self._cli_spawn([
                {"ok": False, "err": LOG_MODELO_NO_OFRECIDO},  # primer modelo falla
                {"ok": True},  # segundo modelo abre
            ])
            # Lanzar un sueño
            r = S.lanzar_suenos(ids=["SA1"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=run,
                                raiz=self.raiz, uso={"repo_nube_ok": "2027-01-15"})
        self.assertEqual(r["lanzadas"], ["SA1"])
        # Verificar que se usó el segundo modelo
        self.assertIn("SA1", r.get("modelos", {}))
        self.assertEqual(r["modelos"]["SA1"], "acp-opencode/opencode/big-pickle")
        # Verificar que se hicieron dos spawns
        spawns = [o for o, _ in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual(len(spawns), 2)

    def test_tres_modelos_fallan_pendiente_con_tres_en_nota(self):
        """Los tres modelos fallan = 'pendiente' con los tres nombres en la nota."""
        self.ordenes.clear()
        self.poner(sueno("SA1"))
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": "opencode/a|opencode/b|opencode/c|opencode/d"}):
            run = self._cli_spawn([
                {"ok": False, "err": LOG_MODELO_NO_OFRECIDO},
                {"ok": False, "err": LOG_MODELO_NO_OFRECIDO},
                {"ok": False, "err": LOG_MODELO_NO_OFRECIDO},
                {"ok": True},  # el cuarto no se probaría (máx 3 por tarea)
            ])
            r = S.lanzar_suenos(ids=["SA1"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=run,
                                raiz=self.raiz, uso={"repo_nube_ok": "2027-01-15"})
        self.assertEqual(r["lanzadas"], [])
        self.assertEqual(r.get("destino", {}).get("SA1"), None)
        prog = json.load(open(self.progreso))
        self.assertEqual(prog["SA1"]["estado"], "pendiente")
        nota = prog["SA1"]["nota"]
        # La rueda empieza en posición distinta según el hash de la tarea: verificar que se probaron 3 modelos
        # y el 4º no, sin asumir cuáles son (el orden depende de la clave)
        import re
        probados = re.search(r'probados: ([^)]+)', nota)
        self.assertIsNotNone(probados, "la nota debe incluir 'probados: ...'")
        modelos_probados = [m.strip() for m in probados.group(1).split(",")]
        self.assertEqual(len(modelos_probados), 3, "solo 3 modelos probados")
        # El modelo que NO se prueba es el que queda fuera de los 3 primeros de la rueda
        # Con 4 modelos en la lista, uno queda fuera. Verificar que no son 4.
        self.assertNotEqual(len(modelos_probados), 4, "el 4º modelo no se prueba")
        # Verificar que se hicieron tres spawns
        spawns = [o for o, _ in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual(len(spawns), 3)

    def test_error_de_red_un_solo_intento(self):
        """Un error de red (no de modelo) = un solo intento, no se prueba el siguiente."""
        self.ordenes.clear()
        self.poner(sueno("SA1"))
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": "opencode/a|opencode/b"}):
            run = self._cli_spawn([{"ok": False, "err": LOG_RED}])
            r = S.lanzar_suenos(ids=["SA1"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=run,
                                raiz=self.raiz, uso={"repo_nube_ok": "2027-01-15"})
        self.assertEqual(r["lanzadas"], [])
        prog = json.load(open(self.progreso))
        self.assertEqual(prog["SA1"]["estado"], "pendiente")
        nota = prog["SA1"]["nota"]
        self.assertIn("Connection refused", nota)
        # Solo un spawn intentado
        spawns = [o for o, _ in self.ordenes if o[1:3] == ["thread", "spawn"]]
        self.assertEqual(len(spawns), 1)


class Enfriado24h(unittest.TestCase):
    """El modelo rechazado por no existir se aparta 24 h (distinto de los 30 min de cupo)."""

    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix="sup1218d-enf-")
        self.addCleanup(shutil.rmtree, self.dir, True)
        self.enfriados = os.path.join(self.dir, "enfriados.json")
        self.p_enfriados = mock.patch.object(C, "ENFRIADOS", self.enfriados)
        self.p_enfriados.start()
        self.addCleanup(self.p_enfriados.stop)

    def test_modelo_rechazado_no_vuelve_a_las_2h_sí_a_las_25h(self):
        """Tras el rechazo, modelos_maquina no devuelve ese modelo a las 2 h y sí a las 25 h."""
        # Usar un modelo que esté en la lista por defecto
        modelo = "opencode/big-pickle"
        # Enfriar el modelo con razon="modelo" (24 h)
        C.enfriar(modelo, AHORA, razon="modelo")
        # A las 2 horas: sigue enfriado
        usados_2h = [m for _p, m, _x in C.modelos_maquina("x", enfriados=C.leer_enfriados(), ahora=AHORA + 2*3600, maximo=99)]
        self.assertNotIn(modelo, usados_2h)
        # A las 25 horas: ya no está enfriado
        usados_25h = [m for _p, m, _x in C.modelos_maquina("x", enfriados=C.leer_enfriados(), ahora=AHORA + 25*3600, maximo=99)]
        self.assertIn(modelo, usados_25h)

    def test_enfriado_modelo_distingue_de_cupo_30min(self):
        """El enfriado por modelo (24h) es independiente del enfriado por cupo (30min)."""
        modelo_cupo = "opencode/nemotron-3.5-lightning-free"
        modelo_modelo = "opencode/big-pickle"
        # Enfriar ambos
        C.enfriar(modelo_cupo, AHORA, razon="cupo")  # por cupo (30 min)
        C.enfriar(modelo_modelo, AHORA, razon="modelo")  # por modelo no ofrecido (24 h)
        enfriados = C.leer_enfriados()
        # Ambos están enfriados ahora
        self.assertIn(modelo_cupo, enfriados)
        self.assertIn(modelo_modelo, enfriados)
        # A los 40 min: el de cupo ya no está enfriado (30 min), el de modelo sí (24h)
        enfriados_40 = C.leer_enfriados()
        # modelos_maquina usa umbrales distintos según la razón
        usados_40 = [m for _p, m, _x in C.modelos_maquina("x", enfriados=enfriados_40, ahora=AHORA + 40*60, maximo=99)]
        self.assertIn(modelo_cupo, usados_40)  # ya pasó el enfriado de 30 min
        self.assertNotIn(modelo_modelo, usados_40)  # sigue enfriado 24h


class TidepoolQuitado(unittest.TestCase):
    """opencode/tidepool-alpha-free ya no está en MODELOS_MAQUINA_DEFECTO."""

    def test_tidepool_no_esta_en_la_lista_por_defecto(self):
        self.assertNotIn("opencode/tidepool-alpha-free", C.MODELOS_MAQUINA_DEFECTO)
        # El orden del resto se mantiene
        esperados = (
            "opencode/deepseek-v4.1-flash-free",
            "opencode/big-pickle",
            "opencode/nemotron-3.5-lightning-free",
            "opencode/mimo-v2.6-flash-free",
            "opencode/flint-v1.1-free",
            "opencode/muse-ember-1.1-free",
            "opencode/hy4-flash-free",
            "opencode/subq-savant-1.4-free",
            "opencode/iceman-free",
            "opencode/nemotron-3.5-super-vl-free",
        )
        self.assertEqual(C.MODELOS_MAQUINA_DEFECTO, esperados)


if __name__ == "__main__":
    unittest.main()
