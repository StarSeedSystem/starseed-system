"""(CLR1217A) Las máquinas propias (Maggabox, A1) usan una RUEDA de modelos gratis de opencode, no uno solo.

Medido el 17-12 en Cloudroom: los hilos de la Maggabox salían todos con el modelo predeterminado
(«opencode/big-pickle») y 52 de 72 en 72 h acabaron en «Provider rate limit reached». Aquí se prueba:
A. La rueda: solo modelos gratis de opencode, el arranque depende de la tarea (reparte), máx. 3 por tarea.
B. Un modelo que cortó por cupo se enfría 30 min (archivo de estado) y la rueda lo salta; si todos están
   enfriados, igual hay modelo (nunca se queda sin ninguno).
C. Lanzar código y sueños en máquinas propias pide `--model opencode/...` de la rueda, nunca uno de la nube.
D. Un sueño de máquina que acabó en error por cupo enfría su modelo y el relanzamiento usa otro.
E. Un hilo de código de máquina cortado por cupo se reanuda con otro modelo de la rueda (`plan_reanudar_maquina`).
F. (CLR1217B) Una respuesta de sueño con «propuesta» en texto ya no tumba `seguir_suenos` (la Maggabox quedaba
   «ocupada» por un sueño terminado que nadie recogía).

Todo simulado: ni room-cli, ni red, ni la carpeta real del hogar.
"""
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import test_cloudroom_suenos_creditos_1214 as B  # noqa: E402

C, S = B.C, B.S
AHORA = B.AHORA
LOG_CUPO = "── Turn ──\nhola\n── Error ───────────────────\n  Provider rate limit reached\n"


class Rueda(unittest.TestCase):
    def test_solo_gratis_de_opencode_y_como_mucho_tres(self):
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": ""}):
            r = C.modelos_maquina("TAREA1", enfriados={}, ahora=AHORA)
        self.assertEqual(len(r), 3)
        for prov, modelo, _por in r:
            self.assertEqual(prov, "acp-opencode")
            self.assertTrue(modelo.startswith("opencode/"), modelo)
            self.assertIn(modelo, C.MODELOS_MAQUINA_DEFECTO)
        self.assertEqual(len({m for _p, m, _x in r}), 3)  # tres distintos: si uno corta, el siguiente es otro

    def test_el_arranque_depende_de_la_tarea_para_repartir(self):
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": ""}):
            primeros = {C.modelos_maquina("T%d" % i, enfriados={}, ahora=AHORA)[0][1] for i in range(40)}
        self.assertGreaterEqual(len(primeros), 4)  # no todos al mismo modelo (antes: siempre big-pickle)

    def test_un_modelo_enfriado_se_salta_y_vuelve_pasada_la_media_hora(self):
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": "opencode/a|opencode/b|opencode/c"}):
            for clave in ("x", "y", "z", "w"):
                usados = [m for _p, m, _x in C.modelos_maquina(clave, enfriados={"opencode/a": AHORA - 60}, ahora=AHORA)]
                self.assertNotIn("opencode/a", usados)
            luego = [m for _p, m, _x in C.modelos_maquina("x", enfriados={"opencode/a": AHORA - 60},
                                                         ahora=AHORA + C.ENFRIADO_S)]
            self.assertIn("opencode/a", luego)

    def test_todos_enfriados_igual_hay_modelo(self):
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": "opencode/a|opencode/b"}):
            r = C.modelos_maquina("x", enfriados={"opencode/a": AHORA, "opencode/b": AHORA}, ahora=AHORA)
        self.assertEqual(sorted(m for _p, m, _x in r), ["opencode/a", "opencode/b"])

    def test_la_variable_de_entorno_manda(self):
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": "opencode/uno | opencode/dos"}):
            r = C.modelos_maquina("x", enfriados={}, ahora=AHORA, maximo=5)
        self.assertEqual(sorted(m for _p, m, _x in r), ["opencode/dos", "opencode/uno"])

    def test_plan_reanudar_maquina_elige_otro_modelo_no_enfriado(self):
        fila = {"tarea": "A", "harness": "acp-opencode", "modelo": "", "medio": C.MEDIO_LOCAL}
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": "opencode/big-pickle|opencode/b|opencode/c"}):
            plan = C.plan_reanudar_maquina(fila, {"opencode/b": AHORA}, AHORA)
        self.assertEqual(plan, ("acp-opencode", "opencode/c"))  # ni el suyo (predeterminado = big-pickle) ni el enfriado


class Estado(B.Base):
    def setUp(self):
        super().setUp()
        p = mock.patch.object(C, "ENFRIADOS", os.path.join(self.dir, "enfriados.json"))
        p.start()
        self.addCleanup(p.stop)

    def suenos(self, run, ahora):
        return S.lanzar_suenos(medio={"estado": "usable"}, ahora=ahora, cli="room-cli", run=run, raiz=self.raiz,
                               uso={"repo_nube_ok": "2027-01-15"})

    def test_enfriar_y_leer(self):
        self.assertEqual(C.leer_enfriados(), {})
        C.enfriar("opencode/big-pickle", AHORA)
        C.enfriar("", AHORA + 1)  # el predeterminado de opencode cuenta como big-pickle
        enfriados = C.leer_enfriados()
        self.assertIn("opencode/big-pickle", enfriados)
        entrada = enfriados["opencode/big-pickle"]
        self.assertIsInstance(entrada, dict)
        self.assertEqual(entrada["t"], AHORA + 1)
        self.assertEqual(entrada["razon"], "cupo")

    def test_el_codigo_en_maquinas_pide_un_modelo_de_la_rueda(self):
        C.enfriar("opencode/deepseek-v4.1-flash-free", AHORA)
        self.poner(B.codigo("A"), B.codigo("B"))
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": ""}):
            r = C.lanzar(["A", "B"], medio={"estado": "usable"}, ahora=AHORA, cli="room-cli",
                         uso={"tope_mensual_hasta": "2027-01-24"}, run=self.cli([]))
        self.assertEqual(r["lanzadas"], ["A", "B"])
        for o in self.spawns():
            self.assertEqual(self.campo(o, "--provider"), "acp-opencode")
            self.assertIn(self.campo(o, "--model"), C.MODELOS_MAQUINA_DEFECTO)
            self.assertNotEqual(self.campo(o, "--model"), "opencode/deepseek-v4.1-flash-free")

    def test_los_suenos_en_maquinas_piden_un_modelo_de_la_rueda(self):
        self.poner(B.sueno("A"), B.sueno("B"))
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": ""}):
            self.suenos(self.cli([]), AHORA)
        spawns = self.spawns()
        self.assertTrue(spawns)
        for o in spawns:
            self.assertIn(self.campo(o, "--model"), C.MODELOS_MAQUINA_DEFECTO)

    def test_un_sueno_cortado_por_cupo_enfria_su_modelo_y_vuelve_con_otro(self):
        self.poner(B.sueno("A"))
        with mock.patch.dict(os.environ, {"STARSEED_CLOUDROOM_MODELOS_MAQUINA": "opencode/a|opencode/b"}):
            self.suenos(self.cli([]), AHORA)
            primero = self.campo(self.spawns()[0], "--model")
            hilo = S.leer_registro()[0]["hilo"]
            base = self.cli([{"id": hilo, "status": "error"}])

            def run(orden, **kw):
                if orden[1:3] == ["thread", "log"]:
                    self.ordenes.append(orden)
                    return B.Hecho(out=LOG_CUPO)
                return base(orden, **kw)
            S.seguir_suenos(aplicar=True, ahora=AHORA + 60, run=run, cli="room-cli", raiz=self.raiz)
            self.assertIn(primero, C.leer_enfriados())
            self.assertEqual(self.prog()["A"]["estado"], "pendiente")
            self.ordenes.clear()
            self.suenos(self.cli([]), AHORA + 120)
            segundo = self.campo(self.spawns()[0], "--model")
        self.assertNotEqual(primero, segundo)


class RespuestaRara(B.Base):
    """(CLR1217B) Medido el 17-12: `seguir_suenos` se caía entero con AttributeError cuando un hallazgo traía
    «propuesta» como texto. Nadie recogía los sueños terminados y la Maggabox seguía «ocupada» 15 h (su tope es 1)."""

    def respuesta(self, propuesta):
        return json.dumps({"resumen": "Resumen.", "hallazgos": [
            {"titulo": "Unificar sondeos", "seccion": "mejora", "archivo": "src/a.ts", "linea": 2, "impacto": 4,
             "esfuerzo": 2, "confianza": 0.8, "detalle": "Tres sondeos iguales.", "propuesta": propuesta}]})

    def test_propuesta_en_texto_no_tumba_la_construccion(self):
        for propuesta in ("Un solo intervalo.", {"archivos": "src/a.ts"}, None, ["src/a.ts"]):
            S.construir_resultado(B.sueno("A"), self.respuesta(propuesta), "m", self.raiz, AHORA)  # no lanza

    def test_seguir_no_se_cae_y_libera_el_hueco(self):
        self.poner(B.sueno("A"), B.sueno("B"))
        S.lanzar_suenos(medio={"estado": "usable"}, ahora=AHORA, cli="room-cli", run=self.cli([]), raiz=self.raiz,
                        uso={"repo_nube_ok": "2027-01-15"})
        filas = S.leer_registro()
        self.assertEqual(len(filas), 2)
        for f in filas:
            self.salidas[f["hilo"]] = self.respuesta("Un solo intervalo.")
        malo = filas[0]["hilo"]
        self.salidas[malo] = "no es json"

        hilos = [{"id": f["hilo"], "status": "idle"} for f in filas]
        r = S.seguir_suenos(aplicar=True, ahora=AHORA + 60, run=self.cli(hilos), cli="room-cli", raiz=self.raiz)
        self.assertEqual(len(r["acciones"]), 2)
        fin = {x["hilo"]: x.get("final") for x in S.leer_registro()}
        bueno = filas[1]["hilo"]
        self.assertEqual(fin[bueno], "informe")  # el terminado se recoge: el hueco de la máquina queda libre


if __name__ == "__main__":
    unittest.main()
