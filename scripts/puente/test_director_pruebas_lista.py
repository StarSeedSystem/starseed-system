#!/usr/bin/env python3
"""(CB1212) La lista de compilaciones: nada de prueba sale sin el sí de Maggasukha. gh, git, el reloj y el aviso, FALSOS."""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import director_pruebas as DP  # noqa: E402
import director_pruebas_logica as D  # noqa: E402
import mcp_director_ordenes as O  # noqa: E402
from test_director_pruebas import Base, Falso, SHA, SHA2, T0  # noqa: E402

SHA3 = "c" * 40
PET = {"id": "pet-1-abcd", "accion": "compilar", "quien": "director"}


def pet(**campos):
    p, motivo = D.validar_peticion(dict(PET, **campos), None, T0)
    assert p is not None, motivo
    return p


class Logica(unittest.TestCase):
    def test_validar_acepta_los_campos_nuevos_y_las_viejas_siguen_valiendo(self):
        self.assertIsNone(D.validar_peticion(PET)[1])
        p = pet(origen="hermes", cambios=["a", "a", " b  c ", ""], importante=True, aprobada_por_dueno=False)
        self.assertEqual((p["origen"], p["cambios"], p["importante"], p["aprobada_por_dueno"]), ("hermes", ["a", "b c"], True, False))
        viejo = pet()
        for k in ("origen", "cambios", "importante", "aprobada_por_dueno", "grupo"):
            self.assertNotIn(k, viejo)

    def test_validar_rechaza_lo_raro(self):
        for malo in ({"origen": 3}, {"cambios": "uno"}, {"cambios": [1]}, {"cambios": ["x"] * 41}, {"importante": "si"},
                     {"aprobada_por_dueno": "si"}, {"grupo": "grupo-12345"}):
            self.assertIsNotNone(D.validar_peticion(dict(PET, **malo))[1], malo)
        self.assertIsNotNone(D.validar_peticion(dict(PET, accion="cancelar", importante=True))[1])

    def test_aprobar_o_rechazar_solo_valen_si_vienen_del_dueno(self):
        for accion in D.ACCIONES_LISTA:
            self.assertIn("solo Maggasukha", D.validar_peticion(dict(PET, accion=accion))[1])
            self.assertIn("solo Maggasukha", D.validar_peticion(dict(PET, accion=accion, aprobada_por_dueno=False))[1])
            p, m = D.validar_peticion(dict(PET, accion=accion, aprobada_por_dueno=True, grupo="grupo-12345"))
            self.assertIsNone(m)
            self.assertEqual(p["grupo"], "grupo-12345")
        self.assertIsNotNone(D.validar_peticion(dict(PET, accion="aprobar-compilacion", aprobada_por_dueno=True, grupo="../x"))[1])

    def test_sumar_al_grupo_acumula_sin_repetir_y_manda_el_ultimo_commit(self):
        g = D.sumar_al_grupo(None, pet(sha=SHA, cambios=["a", "b"], origen="hermes"), T0)
        self.assertEqual((g["estado"], g["n_peticiones"], g["commit"], g["abierto_en"], g["preguntado_en"]),
                         ("esperando-aprobacion", 1, SHA, D.a_iso(T0), None))
        g2 = D.sumar_al_grupo(g, pet(sha=SHA2, cambios=["b", "c"], importante=True), T0 + 5)
        self.assertEqual((g2["cambios"], g2["n_peticiones"], g2["commit"], g2["importante"]), (["a", "b", "c"], 2, SHA2, True))
        g3 = D.sumar_al_grupo(g2, pet(), T0 + 9)                     # sin sha: no pierde el commit; importante es un OR
        self.assertEqual((g3["commit"], g3["importante"], g3["abierto_en"]), (SHA2, True, D.a_iso(T0)))
        self.assertEqual(g["n_peticiones"], 1)                       # no muta lo que recibe

    def test_sumar_usa_la_nota_si_no_hay_cambios_y_topa_en_40(self):
        g = D.sumar_al_grupo(None, pet(nota="arregla la bienvenida"), T0)
        self.assertEqual(g["cambios"], ["arregla la bienvenida"])
        g = D.sumar_al_grupo(g, pet(cambios=["c%d" % i for i in range(40)]), T0)
        self.assertEqual(len(g["cambios"]), D.MAX_CAMBIOS)

    def test_toca_preguntar(self):
        g = D.sumar_al_grupo(None, pet(), T0)
        self.assertTrue(D.toca_preguntar(g, T0))                                        # al abrir
        g = D.marcar_preguntado(g, T0)
        self.assertFalse(D.toca_preguntar(g, T0 + 11 * 3600))
        self.assertTrue(D.toca_preguntar(g, T0 + 12 * 3600))                            # recordatorio a las 12 h
        self.assertFalse(D.toca_preguntar(g, T0 + 12 * 3600, recordar_h=24))
        imp = D.sumar_al_grupo(g, pet(importante=True), T0 + 60)
        self.assertTrue(D.toca_preguntar(imp, T0 + 60))                                 # pasa a importante: una vez más, en el acto
        imp = D.marcar_preguntado(imp, T0 + 60)
        self.assertFalse(D.toca_preguntar(imp, T0 + 120))                               # y no más
        self.assertFalse(D.toca_preguntar(D.decidir_grupo(g, "aprobar", T0), T0 + 99 * 3600))
        self.assertFalse(D.toca_preguntar(None, T0))

    def test_decidir_grupo(self):
        g = D.sumar_al_grupo(None, pet(), T0)
        a, r = D.decidir_grupo(g, "aprobar", T0 + 1), D.decidir_grupo(g, "rechazar", T0 + 1)
        self.assertEqual((a["estado"], r["estado"], g["estado"]), ("aprobada", "rechazada", "esperando-aprobacion"))
        self.assertEqual(D.decidir_grupo(a, "aprobar", T0 + 9)["decidido_en"], a["decidido_en"])
        with self.assertRaises(ValueError):
            D.decidir_grupo(g, "quizas", T0)

    def test_cabe_hoy(self):
        hoy = [D.a_iso(T0), D.a_iso(T0 + 60)]
        self.assertTrue(D.cabe_hoy([], T0))
        self.assertTrue(D.cabe_hoy(hoy[:1], T0 + 120))
        self.assertFalse(D.cabe_hoy(hoy, T0 + 120))                                     # tope 2 por defecto
        self.assertTrue(D.cabe_hoy(hoy, T0 + 120, tope_dia=3))
        self.assertTrue(D.cabe_hoy(hoy, T0 + 120, importante=True))                     # importante se salta el tope
        self.assertTrue(D.cabe_hoy(hoy, T0 + 86400))                                    # mañana vuelve a caber

    def test_config_y_vista(self):
        self.assertEqual(D.config_pruebas(None), {"tope_dia": 2, "recordar_h": 12.0})
        self.assertEqual(D.config_pruebas({"pruebas": {"tope_dia": 3, "recordar_h": 6}}), {"tope_dia": 3, "recordar_h": 6.0})
        self.assertEqual(D.config_pruebas({"pruebas": {"tope_dia": 0, "recordar_h": "x"}}), {"tope_dia": 2, "recordar_h": 12.0})
        v = D.vista_lista(None, [], T0, 2)
        self.assertEqual((v["estado"], v["n_peticiones"], v["hoy"]), ("sin-grupo", 0, {"lanzadas": 0, "tope": 2}))
        g = D.marcar_preguntado(D.sumar_al_grupo(None, pet(sha=SHA, cambios=["a"]), T0), T0)
        v = D.vista_lista(g, [D.a_iso(T0)], T0, 2)
        for k in ("id", "estado", "n_peticiones", "cambios", "commit", "abierto_en", "preguntado_en", "importante", "hoy"):
            self.assertIn(k, v)
        self.assertEqual((v["estado"], v["commit"], v["hoy"]["lanzadas"]), ("esperando-aprobacion", SHA, 1))

    def test_texto_de_la_pregunta(self):
        t = D.texto_pregunta(D.sumar_al_grupo(None, pet(cambios=["la bienvenida", "el icono"]), T0))
        self.assertIn("Hay 2 cambios que solo llegan a las apps con una compilación de prueba: la bienvenida; el icono.", t)
        self.assertIn("¿Apruebas compilarla?", t)
        self.assertIn("MetaGenesis › Publicación", t)
        self.assertIn("Hay 1 cambio que solo llega", D.texto_pregunta(D.sumar_al_grupo(None, pet(cambios=["uno"]), T0)))
        self.assertNotIn("Mando", t)

    def test_estado_normaliza_lo_nuevo(self):
        e = D.normalizar_estado({"grupo_compilaciones": {"id": "grupo-1", "estado": "esperando-aprobacion"},
                                 "compilaciones_lanzadas": [D.a_iso(T0), "basura", 3]})
        self.assertEqual(e["grupo_compilaciones"]["id"], "grupo-1")
        self.assertEqual(e["compilaciones_lanzadas"], [D.a_iso(T0)])
        self.assertIsNone(D.normalizar_estado({"grupo_compilaciones": {"id": "x", "estado": "rara"}})["grupo_compilaciones"])
        self.assertEqual(D.normalizar_estado(None)["lista_compilaciones"]["estado"], "sin-grupo")


class FalsoLista(Falso):
    def __init__(self, tmp):
        super().__init__(tmp)
        self.avisos_principal = []
        self.aviso_ok = True
        self.aviso_revienta = False
        self.cfg = {"tope_dia": 2, "recordar_h": 12.0}

    def config_pruebas(self):
        return dict(self.cfg)

    def avisar_principal(self, texto):
        if self.aviso_revienta:
            raise RuntimeError("telegram caído")
        self.avisos_principal.append(texto)
        return self.aviso_ok, ""


class PuntaAPunta(Base):
    def setUp(self):
        super().setUp()
        self.m = FalsoLista(self.tmp)
        self.m.en_main = {SHA, SHA2, SHA3}

    def estado_json(self):
        with open(os.path.join(self.tmp, DP.ESTADO), encoding="utf-8") as f:
            return json.load(f)

    def orden(self, accion, **campos):
        self.m.t += 1
        return DP.escribir_peticion(self.tmp, accion, "alex", self.m.t, aprobada_por_dueno=True, **campos)

    def test_una_peticion_de_director_no_lanza_y_pregunta_una_vez(self):
        pid = self.pedir_sin_aprobar(quien="director", cambios=["la bienvenida ya no tapa los avisos"], origen="director de pruebas")
        est = self.paso()
        self.assertEqual(self.m.lanzados, [])
        self.assertEqual(self.m.red, 0)                                  # ni git ni gh: nada que consultar
        h = self.hecha(pid)
        self.assertEqual(h["estado"], "hecha")
        self.assertIn("queda en la lista de compilaciones", h["resultado"])
        self.assertIn("la aprueba Maggasukha", h["resultado"])
        self.assertEqual(len(self.m.avisos_principal), 1)
        self.assertIn("¿Apruebas compilarla?", self.m.avisos_principal[0])
        self.assertIn("la bienvenida ya no tapa los avisos", self.m.avisos_principal[0])
        self.assertEqual(est["grupo_compilaciones"]["n_peticiones"], 1)
        self.paso(); self.paso()
        self.assertEqual(len(self.m.avisos_principal), 1)                # una sola vez

    def test_mas_peticiones_se_suman_al_mismo_grupo_sin_otra_pregunta(self):
        self.pedir_sin_aprobar(cambios=["a"], sha=SHA)
        self.paso()
        gid = self.estado_json()["lista_compilaciones"]["id"]
        self.pedir_sin_aprobar(quien="hermes", cambios=["b"], sha=SHA2)
        self.pedir_sin_aprobar(quien="claude", cambios=["a", "c"], sha=SHA3)
        self.paso()
        v = self.estado_json()["lista_compilaciones"]
        self.assertEqual((v["id"], v["estado"], v["n_peticiones"], v["cambios"], v["commit"]),
                         (gid, "esperando-aprobacion", 3, ["a", "b", "c"], SHA3))
        self.assertEqual(len(self.m.avisos_principal), 1)
        self.assertEqual(self.m.lanzados, [])
        self.assertEqual(self.pendientes(), [])

    def test_aprobar_lanza_una_sola_compilacion_con_el_ultimo_commit(self):
        self.pedir_sin_aprobar(cambios=["a"], sha=SHA)
        self.pedir_sin_aprobar(cambios=["b"], sha=SHA2)
        self.pedir_sin_aprobar(cambios=["c"], sha=SHA3)
        self.paso()
        oid = self.orden("aprobar-compilacion")
        est = self.paso()
        self.assertIn("aprobada", self.hecha(oid)["resultado"])
        self.assertIsNone(est["grupo_compilaciones"])
        self.assertEqual(est["lista_compilaciones"]["estado"], "sin-grupo")
        self.assertEqual(est["ultimo_grupo"]["resultado"], "aprobada")
        self.assertEqual(self.m.lanzados, [])                            # la orden solo pide; sale en la pasada siguiente
        est = self.paso()
        self.assertEqual(len(self.m.lanzados), 1)                        # UNA, no tres
        self.assertEqual(est["en_curso"]["sha"], SHA3)                   # la última; nunca las intermedias
        self.assertEqual(est["lista_compilaciones"]["hoy"], {"lanzadas": 1, "tope": 2})
        self.assertEqual(self.m.notas_lanzadas, ["a\nb\nc"])             # la nota humana son los cambios del grupo
        self.paso(); self.paso()
        self.assertEqual(len(self.m.lanzados), 1)

    def test_aprobar_con_el_id_de_otro_grupo_o_sin_grupo_no_hace_nada(self):
        o1 = self.orden("aprobar-compilacion")
        self.paso()
        self.assertIn("no hay ninguna compilación esperando", self.hecha(o1)["resultado"])
        self.pedir_sin_aprobar()
        self.paso()
        o2 = self.orden("aprobar-compilacion", grupo="grupo-1")
        self.paso(); self.paso()
        self.assertEqual(self.hecha(o2)["estado"], "rechazada")
        self.assertEqual(self.m.lanzados, [])
        self.assertEqual(self.estado_json()["lista_compilaciones"]["estado"], "esperando-aprobacion")

    def test_una_orden_sin_la_marca_del_dueno_se_rechaza(self):
        self.pedir_sin_aprobar()
        self.paso()
        d = os.path.join(self.tmp, "pruebas-peticiones")
        json.dump({"formato": 1, "id": "pet-9-aaaa", "accion": "aprobar-compilacion", "quien": "hermes"},
                  open(os.path.join(d, "pet-9-aaaa.json"), "w"))
        self.paso(); self.paso()
        self.assertEqual(self.hecha("pet-9-aaaa")["estado"], "rechazada")
        self.assertIn("solo Maggasukha", self.hecha("pet-9-aaaa")["resultado"])
        self.assertEqual(self.m.lanzados, [])
        self.assertEqual(self.estado_json()["lista_compilaciones"]["estado"], "esperando-aprobacion")

    def test_el_tope_del_dia_deja_la_aprobada_para_manana(self):
        antes = D.normalizar_estado(None)
        antes["compilaciones_lanzadas"] = [D.a_iso(T0 - 600), D.a_iso(T0 - 300)]
        self.m.escribir_json(self.m.ruta(DP.ESTADO), antes)
        self.pedir_sin_aprobar(cambios=["a"], sha=SHA)
        self.paso()
        oid = self.orden("aprobar-compilacion")
        est = self.paso()
        self.assertIn("para mañana", self.hecha(oid)["resultado"])
        self.assertEqual((est["lista_compilaciones"]["estado"], est["lista_compilaciones"]["para_manana"]), ("aprobada", True))
        self.assertTrue(any("para mañana" in t for t in self.m.avisos_principal))
        self.paso(); self.paso()
        self.assertEqual(self.m.lanzados, [])
        # una petición más mientras espera entra en la misma compilación
        self.pedir_sin_aprobar(cambios=["b"], sha=SHA2)
        self.paso()
        self.assertEqual(self.estado_json()["lista_compilaciones"]["cambios"], ["a", "b"])
        # al día siguiente cabe: se pide y sale UNA, del último commit
        self.m.t += 86400
        self.paso(); est = self.paso()
        self.assertEqual(len(self.m.lanzados), 1)
        self.assertEqual(est["en_curso"]["sha"], SHA2)
        self.assertEqual(est["lista_compilaciones"]["estado"], "sin-grupo")

    def test_importante_se_salta_el_tope(self):
        antes = D.normalizar_estado(None)
        antes["compilaciones_lanzadas"] = [D.a_iso(T0 - 600), D.a_iso(T0 - 300)]
        self.m.escribir_json(self.m.ruta(DP.ESTADO), antes)
        self.pedir_sin_aprobar(cambios=["urgente"], importante=True)
        self.paso()
        self.orden("aprobar-compilacion")
        self.paso(); self.paso()
        self.assertEqual(len(self.m.lanzados), 1)

    def test_el_tope_sale_de_la_configuracion(self):
        self.m.cfg["tope_dia"] = 1
        antes = D.normalizar_estado(None)
        antes["compilaciones_lanzadas"] = [D.a_iso(T0 - 300)]
        self.m.escribir_json(self.m.ruta(DP.ESTADO), antes)
        self.pedir_sin_aprobar()
        self.paso()
        self.orden("aprobar-compilacion")
        est = self.paso()
        self.assertEqual(est["lista_compilaciones"]["hoy"], {"lanzadas": 1, "tope": 1})
        self.assertEqual(est["lista_compilaciones"]["estado"], "aprobada")

    def test_rechazar_cierra_sin_compilar_y_lo_anota(self):
        self.pedir_sin_aprobar(cambios=["a", "b"])
        self.paso()
        oid = self.orden("rechazar-compilacion")
        est = self.paso()
        self.assertIn("rechazada", self.hecha(oid)["resultado"])
        self.assertEqual(est["lista_compilaciones"]["estado"], "sin-grupo")
        self.assertEqual((est["ultimo_grupo"]["resultado"], est["ultimo_grupo"]["cambios"]), ("rechazada", ["a", "b"]))
        self.paso(); self.paso()
        self.assertEqual(self.m.lanzados, [])
        # y una petición nueva abre otro grupo y se vuelve a preguntar
        self.pedir_sin_aprobar(cambios=["c"])
        self.paso()
        self.assertEqual(len(self.m.avisos_principal), 2)

    def test_el_boton_del_dueno_compila_directo_y_cubre_la_lista(self):
        self.pedir_sin_aprobar(cambios=["a"])
        self.paso()
        self.pedir("compilar")                                           # el botón de Genesis: aprobada_por_dueno
        est = self.paso()
        self.assertEqual(len(self.m.lanzados), 1)
        self.assertEqual(est["ultimo_grupo"]["resultado"], "cubierta")
        self.assertEqual(est["lista_compilaciones"]["estado"], "sin-grupo")
        self.assertEqual(est["lista_compilaciones"]["hoy"]["lanzadas"], 1)

    def test_el_boton_del_dueno_no_se_frena_por_la_lista_ni_cuenta_los_de_los_directores(self):
        self.pedir_sin_aprobar(); self.pedir_sin_aprobar()
        self.pedir("compilar", sha=SHA2)
        self.paso()
        self.assertEqual(len(self.m.lanzados), 1)                        # solo la del dueño; las otras dos, a la lista

    def test_recordatorio_cada_12_horas_y_aviso_en_el_acto_si_pasa_a_importante(self):
        self.pedir_sin_aprobar(cambios=["a"])
        self.paso()
        self.paso(3600 * 6)
        self.assertEqual(len(self.m.avisos_principal), 1)
        self.paso(3600 * 6 + 60)
        self.assertEqual(len(self.m.avisos_principal), 2)                # a las 12 h
        self.paso(3600)
        self.assertEqual(len(self.m.avisos_principal), 2)
        self.pedir_sin_aprobar(cambios=["b"], importante=True)
        self.paso()
        self.assertEqual(len(self.m.avisos_principal), 3)                # importante: en el acto
        self.pedir_sin_aprobar(cambios=["c"], importante=True)
        self.paso()
        self.assertEqual(len(self.m.avisos_principal), 3)

    def test_si_el_aviso_falla_la_pasada_sigue_y_se_reintenta(self):
        self.m.aviso_revienta = True
        self.pedir_sin_aprobar()
        est = self.paso()
        self.assertEqual(est["grupo_compilaciones"]["n_peticiones"], 1)
        self.assertIsNone(est["grupo_compilaciones"]["preguntado_en"])
        self.m.aviso_revienta = False
        self.paso()
        self.assertEqual(len(self.m.avisos_principal), 1)
        self.assertIsNotNone(self.estado_json()["lista_compilaciones"]["preguntado_en"])

    def test_en_pausa_no_se_pregunta_ni_se_aprueba(self):
        self.pedir_sin_aprobar()
        self.paso()
        open(os.path.join(self.tmp, DP.PAUSA), "w").write("mantenimiento\n")
        self.orden("aprobar-compilacion")
        self.paso(); self.paso()
        self.assertEqual(self.m.lanzados, [])
        self.assertEqual(self.estado_json()["lista_compilaciones"]["estado"], "esperando-aprobacion")

    def test_la_compilacion_aprobada_que_no_sale_se_avisa(self):
        self.m.en_main = set()                                           # el commit aún no está en main: espera, no lanza
        self.m.cabeza = None                                             # y sin cabeza legible para el caso sin commit
        self.pedir_sin_aprobar()
        self.paso()
        self.orden("aprobar-compilacion")
        self.paso(); self.paso()
        self.assertEqual(self.m.lanzados, [])
        self.assertTrue(any("no salió" in t for t in self.m.avisos_principal))

    def test_la_lista_se_ve_en_el_estado_para_genesis(self):
        self.pedir_sin_aprobar(cambios=["a"], sha=SHA, importante=True)
        self.paso()
        v = self.estado_json()["lista_compilaciones"]
        self.assertEqual(set(v) >= {"id", "estado", "n_peticiones", "cambios", "commit", "abierto_en", "preguntado_en", "importante", "hoy"}, True)
        self.assertEqual((v["estado"], v["n_peticiones"], v["cambios"], v["commit"], v["importante"], v["hoy"]),
                         ("esperando-aprobacion", 1, ["a"], SHA, True, {"lanzadas": 0, "tope": 2}))
        self.assertTrue(v["id"].startswith("grupo-"))
        self.assertNotIn(self.tmp, json.dumps(self.estado_json()))

    def test_sin_el_director_vivo_el_estado_inicial_es_sin_grupo(self):
        est = self.paso()
        self.assertEqual(est["lista_compilaciones"]["estado"], "sin-grupo")
        self.assertEqual(self.estado_json()["lista_compilaciones"]["hoy"], {"lanzadas": 0, "tope": 2})


class OrdenMcp(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = self._tmp.name
        self._antes = os.environ.get("STARSEED_PRODUCCION_DIR")
        os.environ["STARSEED_PRODUCCION_DIR"] = os.path.join(self.tmp, "produccion")

    def tearDown(self):
        if self._antes is None:
            os.environ.pop("STARSEED_PRODUCCION_DIR", None)
        else:
            os.environ["STARSEED_PRODUCCION_DIR"] = self._antes
        self._tmp.cleanup()

    def test_compilar_prueba_ya_no_compila_deja_la_peticion_en_la_lista(self):
        texto = O._h_compilar({"sha": None, "nota": "arregla X"}, "claude", "motivo de prueba")
        self.assertIn("queda en la lista de compilaciones", texto)
        self.assertIn("la aprueba Maggasukha", texto)
        carpeta = Path(os.environ["STARSEED_PRODUCCION_DIR"]) / DP.PETICIONES
        [archivo] = list(carpeta.glob("*.json"))
        crudo = json.loads(archivo.read_text(encoding="utf-8"))
        self.assertNotIn("aprobada_por_dueno", crudo)
        self.assertEqual(crudo["origen"], "claude")
        self.assertIsNone(D.validar_peticion(crudo, archivo.name)[1])

    def test_y_el_director_no_lanza_nada_con_ella(self):
        O._h_compilar({"sha": None, "nota": ""}, "hermes", "motivo")
        carpeta = os.environ["STARSEED_PRODUCCION_DIR"]
        m = FalsoLista(carpeta)
        m.en_main = {SHA}
        est = DP.pasada(m)
        self.assertEqual(m.lanzados, [])
        self.assertEqual(est["lista_compilaciones"]["estado"], "esperando-aprobacion")
        self.assertEqual(len(m.avisos_principal), 1)


class MediosSinRed(DP.Medios):
    """Los Medios de verdad con la red cortada: aquí solo se prueban sus métodos de disco y de configuración."""

    def sh(self, *a, **k):
        raise AssertionError("una prueba no toca la red")

    def gh_json(self, *a, **k):
        raise AssertionError("una prueba no toca la red")

    def lanzar(self, *a, **k):
        raise AssertionError("una prueba no lanza compilaciones")


class MediosDeVerdad(unittest.TestCase):
    def test_avisar_principal_no_sale_en_una_prueba_automatica(self):
        ok, detalle = MediosSinRed(dir_estado="/no/existe", raiz="/no/existe").avisar_principal("hola")
        self.assertFalse(ok)
        self.assertIn("bloqueado", detalle)

    def test_config_sin_archivo_da_los_valores_de_siempre(self):
        self.assertEqual(MediosSinRed(dir_estado="/no/existe", raiz="/no/existe").config_pruebas(), {"tope_dia": 2, "recordar_h": 12.0})

    def test_la_config_del_repo_trae_el_bloque_de_pruebas(self):
        raiz = Path(__file__).resolve().parents[2]
        self.assertEqual(MediosSinRed(dir_estado="/no/existe", raiz=str(raiz)).config_pruebas(), {"tope_dia": 2, "recordar_h": 12.0})
        self.assertEqual(json.loads((raiz / "config" / "lanzamientos.json").read_text(encoding="utf-8"))["pruebas"]["tope_dia"], 2)


class Terminal(unittest.TestCase):
    def test_pedir_por_defecto_no_va_aprobada_y_con_la_marca_si(self):
        with tempfile.TemporaryDirectory() as tmp:
            antes = os.environ.get("STARSEED_PRODUCCION_DIR")
            os.environ["STARSEED_PRODUCCION_DIR"] = tmp
            try:
                self.assertEqual(DP.main(["pedir", "compilar", "--quien", "claude"]), 0)
                self.assertEqual(DP.main(["pedir", "compilar", "--quien", "alex", "--aprobada-por-dueno", "--cambio", "uno", "--importante"]), 0)
                self.assertEqual(DP.main(["aprobar-compilacion", "--grupo", "grupo-12345"]), 0)
                self.assertEqual(DP.main(["rechazar-compilacion"]), 0)
                self.assertEqual(DP.main(["pedir", "aprobar-compilacion", "--quien", "hermes"]), 2)    # sin la marca del dueño: no
            finally:
                if antes is None:
                    os.environ.pop("STARSEED_PRODUCCION_DIR", None)
                else:
                    os.environ["STARSEED_PRODUCCION_DIR"] = antes
            filas = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(Path(tmp, DP.PETICIONES).glob("*.json"))]
        por_accion = {f["accion"]: f for f in filas}
        self.assertEqual(len(filas), 4)
        compilares = [f for f in filas if f["accion"] == "compilar"]
        self.assertEqual(sorted(bool(f.get("aprobada_por_dueno")) for f in compilares), [False, True])
        self.assertEqual(por_accion["aprobar-compilacion"]["grupo"], "grupo-12345")
        self.assertTrue(por_accion["aprobar-compilacion"]["aprobada_por_dueno"])
        self.assertTrue(por_accion["rechazar-compilacion"]["aprobada_por_dueno"])


if __name__ == "__main__":
    unittest.main()
