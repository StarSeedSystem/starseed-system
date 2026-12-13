"""Espacios dedicados (ESP1205): el reparto de la máquina entre trabajos pesados y el enjambre."""
import importlib.util
import json
import os
import tempfile
import time
import unittest
from unittest import mock

import espacios_dedicados as E

AQUI = os.path.dirname(os.path.abspath(__file__))
BIEN = {"alcanzable": True, "carga": 3.0, "nucleos": 8, "presion": 1, "swap_pct": 40.0, "ram_libre_mb": 2500, "procesos": [], "conversando": False}
LLENA = dict(BIEN, carga=14.0, swap_pct=95.0, ram_libre_mb=900, presion=2)


def _cargar(nombre, ruta):
    spec = importlib.util.spec_from_file_location(nombre, ruta)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Cumple(unittest.TestCase):
    def test_maquina_libre_cumple(self):
        self.assertEqual(E.cumple(E.REQUISITOS, BIEN), (True, "cumple"))

    def test_cada_limite_tiene_su_motivo(self):
        self.assertIn("carga", E.cumple(E.REQUISITOS, dict(BIEN, carga=9))[1])
        self.assertIn("swap", E.cumple(E.REQUISITOS, dict(BIEN, swap_pct=93))[1])
        self.assertIn("RAM", E.cumple(E.REQUISITOS, dict(BIEN, ram_libre_mb=700))[1])
        self.assertIn("presión", E.cumple(E.REQUISITOS, dict(BIEN, presion=4))[1])
        self.assertIn("Blender", E.cumple(E.REQUISITOS, dict(BIEN, procesos=["Blender"]))[1])
        self.assertIn("conversación", E.cumple(E.REQUISITOS, dict(BIEN, conversando=True))[1])

    def test_sin_dato_no_se_lanza(self):
        self.assertFalse(E.cumple(E.REQUISITOS, dict(BIEN, ram_libre_mb=None))[0])
        self.assertFalse(E.cumple(E.REQUISITOS, {"alcanzable": False})[0])
        self.assertFalse(E.cumple(E.REQUISITOS, None)[0])

    def test_linux_no_tiene_presion_y_no_se_le_exige(self):
        self.assertTrue(E.cumple(E.REQUISITOS, dict(BIEN, presion=None))[0])

    def test_la_carga_se_mide_por_nucleos(self):
        self.assertTrue(E.cumple(E.REQUISITOS, dict(BIEN, carga=1.5, nucleos=4))[0])
        self.assertFalse(E.cumple(E.REQUISITOS, dict(BIEN, carga=4.8, nucleos=2))[0])

    def test_medida_remota_desde_texto(self):
        m = E.medida_de_texto("maggabox", "0.15\n1716\n4072 527\n0\n4\n")
        self.assertTrue(m["alcanzable"])
        self.assertEqual((m["carga"], m["nucleos"], m["ram_libre_mb"], m["procesos"]), (0.15, 4, 1716.0, []))
        self.assertAlmostEqual(m["swap_pct"], 12.94, places=1)
        self.assertFalse(E.medida_de_texto("a1", "ssh: sin camino")["alcanzable"])


class Decidir(unittest.TestCase):
    def setUp(self):
        self.t = 1_000_000.0
        self.s = E.nueva("Mesa de bocetos", "true", t=self.t, id="ESP-A")

    def test_con_hueco_arranca_y_retiene(self):
        # Usa nodos=["mac"] para mantener compatibilidad con test original
        s = E.nueva("Mesa de bocetos", "true", t=self.t, id="ESP-A", nodos=["mac"])
        sol, acc, ret = E.decidir(self.t + 60, [s], {"mac": BIEN})
        self.assertEqual((sol[0]["estado"], sol[0]["nodo"], acc[0]["que"], ret), ("en_curso", "mac", "lanzar", {"mac": "ESP-A"}))

    def test_sin_hueco_espera_sin_tocar_el_enjambre(self):
        s = E.nueva("Mesa de bocetos", "true", t=self.t, id="ESP-A", nodos=["mac"])
        sol, acc, ret = E.decidir(self.t + 5 * 60, [s], {"mac": LLENA})
        self.assertEqual((sol[0]["estado"], acc, ret), ("pendiente", [], {}))
        self.assertIn("esperando hueco", sol[0]["motivo"])

    def test_pasada_la_espera_la_mac_cede(self):
        s = E.nueva("Mesa de bocetos", "true", t=self.t, id="ESP-A", nodos=["mac"])
        sol, acc, ret = E.decidir(self.t + 16 * 60, [s], {"mac": LLENA})
        self.assertEqual((sol[0]["estado"], sol[0]["nodo"], ret), ("cediendo", "mac", {"mac": "ESP-A"}))
        self.assertIn("no se lanzan agentes nuevos", acc[0]["texto"])

    def test_cediendo_arranca_cuando_hay_hueco(self):
        c = dict(self.s, estado="cediendo", nodo="mac", cede_desde=self.t)
        sol, acc, ret = E.decidir(self.t + 600, [c], {"mac": BIEN})
        self.assertEqual((sol[0]["estado"], acc[0]["que"], ret), ("en_curso", "lanzar", {"mac": "ESP-A"}))

    def test_nunca_retiene_para_siempre(self):
        c = dict(self.s, estado="cediendo", nodo="mac", cede_desde=self.t)
        sol, acc, ret = E.decidir(self.t + 91 * 60, [c], {"mac": LLENA})
        self.assertEqual((sol[0]["estado"], sol[0]["intentos"], ret), ("pendiente", 1, {}))
        self.assertGreater(sol[0]["no_antes_de"], self.t + 91 * 60)
        self.assertEqual(E.decidir(self.t + 92 * 60, sol, {"mac": BIEN})[0][0]["estado"], "pendiente")  # aplazada una hora
        ultimo = dict(c, intentos=2)
        sol, acc, ret = E.decidir(self.t + 91 * 60, [ultimo], {"mac": LLENA})
        self.assertEqual((sol[0]["estado"], ret), ("caducado", {}))

    def test_al_terminar_suelta(self):
        c = dict(self.s, estado="en_curso", nodo="mac", inicio=self.t, pid=123)
        sol, acc, ret = E.decidir(self.t + 300, [c], {"mac": LLENA}, {"ESP-A": {"vivo": False, "rc": 0}})
        self.assertEqual((sol[0]["estado"], ret), ("hecho", {}))
        sol, _, _ = E.decidir(self.t + 300, [c], {"mac": LLENA}, {"ESP-A": {"vivo": False, "rc": 3}})
        self.assertEqual((sol[0]["estado"], sol[0]["rc"]), ("fallido", 3))
        sol, acc, ret = E.decidir(self.t + 300, [c], {"mac": LLENA}, {"ESP-A": {"vivo": True, "rc": None}})
        self.assertEqual((sol[0]["estado"], ret), ("en_curso", {"mac": "ESP-A"}))

    def test_si_se_pasa_de_tiempo_se_cierra_solo_su_trabajo(self):
        c = dict(self.s, estado="en_curso", nodo="mac", inicio=self.t, pid=123)
        sol, acc, ret = E.decidir(self.t + 91 * 60, [c], {"mac": BIEN}, {"ESP-A": {"vivo": True, "rc": None}})
        self.assertEqual((sol[0]["estado"], acc[0]["que"], ret), ("fallido", "cortar", {}))

    def test_un_espacio_a_la_vez_por_nodo_y_primero_el_urgente(self):
        normal = E.nueva("Normal", "true", t=self.t, id="ESP-N", prioridad=2, nodos=["mac"])
        urgente = E.nueva("Urgente", "true", t=self.t + 30, id="ESP-U", prioridad=1, nodos=["mac"])
        sol, acc, ret = E.decidir(self.t + 60, [normal, urgente], {"mac": BIEN})
        estados = {s["id"]: s["estado"] for s in sol}
        self.assertEqual((estados, ret), ({"ESP-N": "pendiente", "ESP-U": "en_curso"}, {"mac": "ESP-U"}))

    def test_elige_el_nodo_que_cumple(self):
        s = E.nueva("Transcodificar", "true", t=self.t, id="ESP-M", nodos=["mac", "maggabox"])
        sol, acc, ret = E.decidir(self.t + 60, [s], {"mac": LLENA, "maggabox": dict(BIEN, presion=None, nucleos=4)})
        self.assertEqual((sol[0]["estado"], sol[0]["nodo"], acc[0]["nodo"]), ("en_curso", "maggabox", "maggabox"))


class Vuelta(unittest.TestCase):
    def test_vuelta_arranca_guarda_y_el_gobernador_retiene_y_suelta(self):
        with tempfile.TemporaryDirectory() as d:
            t = time.time()
            E.guardar([E.nueva("Mesa", "true", t=t - 3600, id="ESP-V", nodos=["mac"])], d)
            avisos = []
            r = E.vuelta(d=d, t=t, medir_fn=lambda nodos, mem: {"mac": LLENA}, avisar=avisos.append)
            self.assertEqual(r["retener"], {"mac": "ESP-V"})
            self.assertEqual(E.leer(d)[0]["estado"], "cediendo")
            g = E.pasar_por_gobernador({"trabajadores": 3, "motivo": "máximo"}, d=d,
                                       vuelta_fn=lambda d=None, mem=None: E.vuelta(d=d, t=t + 60, medir_fn=lambda n, m: {"mac": BIEN},
                                                                                   lanzar_fn=lambda s, nodo, d: 4242, avisar=avisos.append))
            self.assertTrue(g["retener_arranques"])
            self.assertGreater(g["retener_hasta"], time.time())
            self.assertEqual((g["trabajadores"], g["espacio"]["id"], E.leer(d)[0]["pid"]), (1, "ESP-V", 4242))
            g = E.pasar_por_gobernador({"trabajadores": 3, "motivo": "máximo"}, d=d,
                                       vuelta_fn=lambda d=None, mem=None: E.vuelta(d=d, t=t + 120, medir_fn=lambda n, m: {"mac": BIEN},
                                                                                   vida_fn=lambda s, d: {"vivo": False, "rc": 0}, avisar=avisos.append))
            self.assertEqual((g["retener_arranques"], g["retener_hasta"], g["espacio"], g["trabajadores"], E.leer(d)[0]["estado"]), (False, 0, None, 3, "hecho"))
            self.assertEqual(len(avisos), 3)
            self.assertTrue(os.path.exists(os.path.join(d, "sucesos.jsonl")))

    def test_pedir_dos_veces_el_mismo_trabajo_da_un_solo_espacio(self):
        with tempfile.TemporaryDirectory() as d:
            a = E.pedir("Mesa", "python3 mesa.py", d=d, prioridad=1)
            b = E.pedir("Mesa otra vez", "python3 mesa.py", d=d)
            self.assertEqual((a["id"], len(E.leer(d)), E.leer(d)[0]["prioridad"]), (b["id"], 1, 1))

    def test_con_reposo_no_se_insiste_en_un_trabajo_que_acaba_de_fallar(self):
        with tempfile.TemporaryDirectory() as d:
            E.guardar([dict(E.nueva("Taller", "python3 taller.py", id="ESP-F"), estado="caducado", fin=time.time() - 600)], d)
            self.assertIsNone(E.pedir("Taller", "python3 taller.py", d=d, reposo_min=360))
            self.assertEqual(E.pedir("Taller", "python3 taller.py", d=d, reposo_min=5)["estado"], "pendiente")

    def test_el_director_pide_espacio_para_el_taller_y_no_lo_lanza_el_mismo(self):
        import sys
        import types
        import director_audiovisual as D
        with tempfile.TemporaryDirectory() as d:
            falso = types.ModuleType("taller_produccion")
            falso.TALLER, falso.pendientes = os.path.join(d, "taller"), lambda: [("PAZ1202", 4, "clave 1"), ("PAZ1202", 5, "c2"), ("X", 1, "c3")]
            pedidos = []
            previo = (sys.modules.get("taller_produccion"), D.TALLER_AUTOMATICO, D.TALLER_MAX, D.subprocess.Popen, E.DIR)
            sys.modules["taller_produccion"], D.TALLER_AUTOMATICO, D.TALLER_MAX, E.DIR = falso, True, 2, d

            def nunca(*a, **k):
                raise AssertionError("el director no debe lanzar el taller directamente")
            D.subprocess.Popen = nunca
            try:
                D.lanzar_taller({}, pedir=lambda titulo, orden, **kw: pedidos.append((titulo, orden, kw)) or {"id": "ESP-T"})
            finally:
                D.TALLER_AUTOMATICO, D.TALLER_MAX, D.subprocess.Popen, E.DIR = previo[1:]
                if previo[0] is None:
                    sys.modules.pop("taller_produccion", None)
                else:
                    sys.modules["taller_produccion"] = previo[0]
            self.assertEqual(len(pedidos), 2)  # como mucho TALLER_MAX
            self.assertIn("taller_produccion.py", pedidos[0][1])
            self.assertIn("'clave 1'", pedidos[0][1])
            self.assertEqual((pedidos[0][2]["pide"], pedidos[0][2]["reposo_min"]), ("director-audiovisual", 360))

    def test_sin_peticiones_no_mide_ni_retiene(self):
        with tempfile.TemporaryDirectory() as d:
            def no(*a):
                raise AssertionError("no debe medir")
            self.assertEqual(E.vuelta(d=d, medir_fn=no)["retener"], {})
            self.assertFalse(E.pasar_por_gobernador({"trabajadores": 2}, d=d)["retener_arranques"])

    def test_trabajo_real_en_la_mac_deja_su_codigo_de_salida(self):
        with tempfile.TemporaryDirectory() as d:
            for orden, rc in (("true", 0), ("exit 3", 3)):
                s = dict(E.nueva("Prueba", orden, id="ESP-R%d" % rc, cwd=d), nodo="mac")
                s["pid"] = E.lanzar(s, "mac", d)
                self.assertTrue(s["pid"])
                fin = time.time() + 10
                while time.time() < fin and E.vida_de(s, d)["vivo"]:
                    time.sleep(0.1)
                self.assertEqual(E.vida_de(s, d), {"vivo": False, "rc": rc})


class RetencionEnElOrquestador(unittest.TestCase):
    """Con `retener_arranques` el orquestador no lanza agentes nuevos (tope 0); sin ella, nunca baja de 1."""

    def setUp(self):
        enj = _cargar("starseed_enjambre_esp", os.path.join(AQUI, "..", "enjambre", "starseed-enjambre.py"))
        self.tope, self.estado = enj.tope_gobernador, enj._GOBERNADOR

    def _tope(self, contenido, edad_s=0):
        self.estado.update({"mtime": 0.0, "tope": None, "leido": 0.0, "avisado": None})
        d = tempfile.mkdtemp()
        ruta = os.path.join(d, "gobernador.json")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(contenido, f)
        os.utime(ruta, (time.time() - edad_s, time.time() - edad_s))
        return self.tope(3, ruta=ruta, ahora=time.time())

    def test_retiene_y_suelta(self):
        viva = time.time() + 200
        self.assertEqual(self._tope({"trabajadores": 1, "retener_arranques": True, "retener_hasta": viva}), 0)
        self.assertEqual(self._tope({"trabajadores": 1, "retener_arranques": False, "retener_hasta": viva}), 1)
        self.assertEqual(self._tope({"trabajadores": 0}), 3)

    def test_una_retencion_caducada_o_sin_fecha_no_retiene(self):
        """06-12 00:11: la cuarentena apartó el reparto y la marca se quedó puesta en gobernador.json."""
        self.assertEqual(self._tope({"trabajadores": 2, "retener_arranques": True, "retener_hasta": time.time() - 5}), 2)
        self.assertEqual(self._tope({"trabajadores": 2, "retener_arranques": True}), 2)

    def test_un_gobernador_muerto_no_retiene(self):
        self.assertEqual(self._tope({"trabajadores": 1, "retener_arranques": True, "retener_hasta": time.time() + 9999}, edad_s=4000), 3)



class Claude1206(unittest.TestCase):
    M = {"nodo": "mac", "alcanzable": True, "procesos": [], "conversando": False, "nucleos": 8, "carga": 2.0, "presion": 1,
         "ram_libre_mb": 3000, "swap_pct": 10.0}

    def test_un_espacio_que_necesita_a_claude_necesita_esperar_hueco_y_luego_intenta(self):
        s = E.nueva("mesa", "x", t=0, requisitos={"claude": True}, espera_min=0, nodos=["mac"])
        sol, acc, ret = E.decidir(600, [s], {"mac": dict(self.M, carga=30, claude_descansa_min=40)})
        self.assertEqual(sol[0]["estado"], "cediendo")
        self.assertEqual(ret, {"mac": sol[0]["id"]})
        self.assertIn("Claude descansa", sol[0]["motivo"])
        sol, acc, ret = E.decidir(660, sol, {"mac": dict(self.M, claude_descansa_min=0)})
        self.assertEqual(sol[0]["estado"], "en_curso")

    def test_si_claude_se_agota_mientras_el_nodo_cede_el_nodo_se_suelta(self):
        s = dict(E.nueva("mesa", "x", t=0, requisitos={"claude": True}), estado="cediendo", nodo="mac", cede_desde=0)
        sol, acc, ret = E.decidir(60, [s], {"mac": dict(self.M, carga=30, claude_descansa_min=40)})
        self.assertEqual(sol[0]["estado"], "pendiente"); self.assertEqual(ret, {})

    def test_sin_pedir_a_claude_su_descanso_no_importa(self):
        self.assertTrue(E.cumple(E.REQUISITOS, dict(self.M, claude_descansa_min=40))[0])


class NecesitaTests(unittest.TestCase):
    """Pruebas para el parámetro `necesita` en espacios dedicados (NOD1206B)."""

    def setUp(self):
        self.t = 1_000_000.0

    def test_nueva_con_necesita_filtra_nodos(self):
        """nueva() con necesita=['blender'] filtra nodos según catálogo."""
        with mock.patch("espacios_dedicados.CN") as mock_cn:
            mock_cn.capacidades_vigentes.return_value = {
                "mac": mock.Mock(nodo="mac", tiene=lambda h: h == "blender"),
                "maggabox": mock.Mock(nodo="maggabox", tiene=lambda h: h == "blender"),
                "a1": mock.Mock(nodo="a1", tiene=lambda h: False),
            }
            mock_cn.filtrar_por_herramienta.return_value = [
                mock.Mock(nodo="mac"),
                mock.Mock(nodo="maggabox"),
            ]
            s = E.nueva("Render", "blender -b", t=self.t, necesita=["blender"])
            self.assertEqual(s["nodos"], ["mac", "maggabox"])
            self.assertEqual(s["estado"], "pendiente")

    def test_nueva_sin_nodo_si_ninguno_tiene_herramienta(self):
        """nueva() pone estado 'sin_nodo' si ningún nodo tiene la herramienta."""
        with mock.patch("espacios_dedicados.CN") as mock_cn:
            mock_cn.capacidades_vigentes.return_value = {
                "mac": mock.Mock(nodo="mac", tiene=lambda h: False),
                "maggabox": mock.Mock(nodo="maggabox", tiene=lambda h: False),
                "a1": mock.Mock(nodo="a1", tiene=lambda h: False),
            }
            mock_cn.filtrar_por_herramienta.return_value = []
            s = E.nueva("Render", "blender -b", t=self.t, necesita=["blender"])
            self.assertEqual(s["estado"], "sin_nodo")
            self.assertIn("ningún nodo tiene blender", s["motivo"])
            self.assertIn("instale con:", s["motivo"])

    def test_nueva_sin_necesita_usa_nodos_base(self):
        """Sin necesita, usa la lista de nodos base."""
        with mock.patch("espacios_dedicados.CN") as mock_cn:
            s = E.nueva("General", "echo hola", t=self.t, nodos=["mac", "a1"])
            self.assertEqual(s["nodos"], ["mac", "a1"])
            self.assertEqual(s["estado"], "pendiente")

    def test_pedir_propaga_necesita(self):
        """pedir() pasa necesita a nueva()."""
        with mock.patch("espacios_dedicados.CN") as mock_cn:
            mock_cn.capacidades_vigentes.return_value = {}
            mock_cn.filtrar_por_herramienta.return_value = []
            with tempfile.TemporaryDirectory() as d:
                s = E.pedir("Test", "blender -b", d=d, necesita=["blender"])
                self.assertEqual(s["estado"], "sin_nodo")

    def test_medida_de_texto_salida_incompleta(self):
        """medida_de_texto maneja salida con menos de 5 líneas."""
        m = E.medida_de_texto("mac", "0.5\n1000\n")
        self.assertFalse(m["alcanzable"])
        self.assertIn("salida incompleta", m.get("error", ""))

    def test_medida_de_texto_swap_incompleto(self):
        """medida_de_texto maneja línea de swap incompleta."""
        m = E.medida_de_texto("mac", "0.5\n1000\n100\n0\n8\n")
        self.assertFalse(m["alcanzable"])
        self.assertIn("parseo", m.get("error", ""))

    def test_medida_de_texto_valida(self):
        """medida_de_texto parsea salida válida correctamente."""
        out = "0.15\n1716\n4072 527\n0\n4\n"
        m = E.medida_de_texto("maggabox", out)
        self.assertTrue(m["alcanzable"])
        self.assertEqual((m["carga"], m["nucleos"], m["ram_libre_mb"]), (0.15, 4, 1716.0))
        self.assertAlmostEqual(m["swap_pct"], 12.94, places=1)


if __name__ == "__main__":
    unittest.main()
