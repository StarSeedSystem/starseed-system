"""Pruebas de la parte que APLICA del aprobador automático (DSB1010), sin red ni git reales."""
import json
import os
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import aprobador_automatico as A  # noqa: E402
import aprobador_logica as L  # noqa: E402


def decision(tid, accion, estado="esperando_aprobacion", **extra):
    c = {"tid": tid, "sucesora": extra.pop("sucesora", None), "objecion": extra.pop("objecion", ""),
         "_rama": {"rama": "ola/%s" % tid, "sha": "a" * 40}, "_tarea": {"id": tid, "titulo": "T"}}
    d = {"tid": tid, "accion": accion, "estado": estado, "motivo": extra.pop("motivo", "m"), "contexto": c}
    d.update(extra)
    return d


class Aplicar(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        A._configurar(self.tmp.name)
        os.makedirs(A.OLAS)
        self.addCleanup(self.tmp.cleanup)
        self.parche = mock.patch.object(A, "_cola_de", return_value="cola-prueba")
        self.parche.start()
        self.addCleanup(self.parche.stop)

    def _control(self):
        with open(os.path.join(A.OLAS, "control-cola-prueba.json"), encoding="utf-8") as f:
            return json.load(f)

    def test_rama_viva_aprobada_va_por_el_archivo_de_control_una_sola_vez(self):
        frases = A.aplicar([decision("X1", "aprobar")])
        self.assertEqual(self._control()["X1"]["accion"], "aprobar")
        self.assertEqual(self._control()["X1"]["quien"], "aprobador")
        self.assertEqual(len(frases), 1)
        # La pasada siguiente (3 min después) no repite la orden ni el aviso.
        self.assertEqual(A.aplicar([decision("X1", "aprobar")]), [])

    def test_liberar_suelta_el_trabajador_y_deja_la_copia_sustituida(self):
        A.aplicar([decision("X2b", "liberar", sucesora="X2c")])
        self.assertEqual(self._control()["X2b"]["accion"], "rechazar")
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["X2b"]["estado"], "sustituida")
        self.assertEqual(corr["X2b"]["por"], "X2c")

    def test_reservada_se_avisa_una_vez_con_el_nombre_de_maggasukha(self):
        d = decision("M1", "reservar_alex", motivo="la decide Maggasukha: trae una migración")
        self.assertEqual(A.aplicar([d]), ["M1 espera a Maggasukha — la decide Maggasukha: trae una migración"])
        self.assertEqual(A.aplicar([d]), [])
        self.assertFalse(os.path.exists(os.path.join(A.OLAS, "control-cola-prueba.json")))

    def test_reserva_guardada_con_el_nombre_viejo_no_se_vuelve_a_avisar(self):
        A._escribir_json(A.ESTADO, {"reservadas_avisadas": {"M1": "la decide Alex: trae una migración"}})
        d = decision("M1", "reservar_alex", motivo="la decide Maggasukha: trae una migración")
        self.assertEqual(A.aplicar([d]), [])

    def test_el_motivo_de_reserva_sale_a_nombre_de_maggasukha(self):
        d = L.decidir({"tid": "M2", "estado": "esperando_aprobacion", "minutos": 20,
                       "reserva": "trae una migración"})
        self.assertEqual(d["accion"], "reservar_alex")
        self.assertEqual(d["motivo"], "la decide Maggasukha: trae una migración")

    def test_suelta_con_seguimiento_integra_y_encola_la_objecion(self):
        d = decision("L1c", "aprobar_con_seguimiento", estado="pendiente_aprobacion", objecion="falta X")
        with mock.patch.object(A, "_integrar_suelta", return_value=(True, "en verde")), \
                mock.patch.object(A, "_git", return_value=(0, "abcd1234\n")):
            frases = A.aplicar([d])
        self.assertIn("L1cobj", frases[0])
        with open(os.path.join(A.OLAS, "cola-seguimientos.json"), encoding="utf-8") as f:
            seg = json.load(f)
        self.assertEqual([t["id"] for t in seg], ["L1cobj"])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["L1c"]["estado"], "commit")

    def test_main_ocupado_se_reintenta_callado(self):
        d = decision("L2c", "aprobar", estado="pendiente_aprobacion")
        with mock.patch.object(A, "_integrar_suelta", return_value=(False, "main ocupado (otra integración)")):
            self.assertEqual(A.aplicar([d]), [])
        self.assertFalse(os.path.exists(os.path.join(A.OLAS, "progreso-correcciones.json")))

    def test_rechazo_de_rama_suelta_queda_como_correccion(self):
        A.aplicar([decision("R1c", "rechazar", estado="pendiente_aprobacion", motivo="Jev veta")])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f)["R1c"]["estado"], "rechazada")

    def test_primer_rechazo_va_a_revisar_y_encola_seguimiento_antigravity(self):
        d = decision("R2c", "rechazar", estado="pendiente_aprobacion", motivo="impacto alto")
        A.aplicar([d])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["R2c"]["estado"], "revisar")
        self.assertIn("revisión humana", corr["R2c"]["nota"].lower())
        with open(os.path.join(A.OLAS, "cola-seguimientos.json"), encoding="utf-8") as f:
            seg = json.load(f)
        self.assertEqual(len(seg), 1)
        self.assertEqual(seg[0]["id"], "R2c-revision")
        self.assertIn("antigravity", seg[0].get("modelo", "").lower())

    def test_segundo_rechazo_va_a_rechazada_despues_de_dos_revisiones_fallidas(self):
        # Primera vez: va a revisar
        d1 = decision("R3c", "rechazar", estado="pendiente_aprobacion", motivo="impacto alto")
        A.aplicar([d1])
        # Simular que ya pasó por una revisión (contador en progreso-correcciones)
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        corr["R3c"]["intentos_revision"] = 1
        A._escribir_json(os.path.join(A.OLAS, "progreso-correcciones.json"), corr)
        # Segunda vez: va a rechazada
        d2 = decision("R3c", "rechazar", estado="pendiente_aprobacion", motivo="impacto alto")
        A.aplicar([d2])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["R3c"]["estado"], "rechazada")
        self.assertIn("2 revisiones", corr["R3c"]["nota"])

    def test_rechazo_con_confirmacion_director_va_a_rechazada_inmediatamente(self):
        d = decision("R4c", "rechazar", estado="pendiente_aprobacion", motivo="Jev veta",
                     confirmacion_director=True)
        A.aplicar([d])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["R4c"]["estado"], "rechazada")
        self.assertIn("director confirmó", corr["R4c"]["nota"].lower())

    def test_avanzar_main_usa_ff_seguro_cuando_esta_disponible(self):
        import ff_seguro
        with mock.patch.object(ff_seguro, "avanzar_ff", return_value=(0, "ok")) as m:
            rc, out = A._avanzar_main("abc123")
        self.assertEqual((rc, out), (0, "ok"))
        m.assert_called_once_with(A.RAIZ, "abc123", extra=("-q",))

    def test_merge_ff_only_solo_aparece_en_la_vuelta_atras(self):
        with open(os.path.join(os.path.dirname(__file__), "aprobador_automatico.py"), encoding="utf-8") as f:
            texto = f.read()
        # Solo debe aparecer una vez: dentro de _avanzar_main como vuelta atrás
        self.assertEqual(texto.count('["merge", "--ff-only", "-q", nuevo]'), 1)


class LogicaRevisar(unittest.TestCase):
    def test_en_aprobacion_incluye_revisar(self):
        self.assertIn("revisar", L.EN_APROBACION)

    def test_primer_intento_bloqueante_va_a_revisar_no_rechazar(self):
        c = {"tid": "T1b", "estado": "esperando_aprobacion", "minutos": 20,
             "revisor": "bloqueante", "puertas_ok": True, "archivos": ["a.ts"], "lineas": 100,
             "riesgo": None, "reserva": "", "sucesora": None, "hermana_en_curso": None,
             "faltan": [], "objecion": "falta test"}
        d = L.decidir(c)
        self.assertEqual(d["accion"], "revisar")
        self.assertIn("primera revisión", d["motivo"].lower())

    def test_segundo_intento_bloqueante_va_a_revisar_con_contador(self):
        c = {"tid": "T2c", "estado": "esperando_aprobacion", "minutos": 20,
             "revisor": "bloqueante", "puertas_ok": True, "archivos": ["a.ts"], "lineas": 100,
             "riesgo": None, "reserva": "", "sucesora": None, "hermana_en_curso": None,
             "faltan": [], "objecion": "falta test", "intento_revision": 1}
        d = L.decidir(c)
        self.assertEqual(d["accion"], "revisar")
        self.assertIn("segunda revisión", d["motivo"].lower())

    def test_tercer_intento_bloqueante_va_a_rechazada(self):
        c = {"tid": "T3d", "estado": "esperando_aprobacion", "minutos": 20,
             "revisor": "bloqueante", "puertas_ok": True, "archivos": ["a.ts"], "lineas": 100,
             "riesgo": None, "reserva": "", "sucesora": None, "hermana_en_curso": None,
             "faltan": [], "objecion": "falta test", "intento_revision": 2}
        d = L.decidir(c)
        self.assertEqual(d["accion"], "rechazar")
        self.assertIn("2 revisiones fallidas", d["motivo"].lower())

    def test_confirmacion_director_va_a_rechazada_inmediatamente(self):
        c = {"tid": "T4b", "estado": "esperando_aprobacion", "minutos": 20,
             "revisor": "bloqueante", "puertas_ok": True, "archivos": ["a.ts"], "lineas": 100,
             "riesgo": None, "reserva": "", "sucesora": None, "hermana_en_curso": None,
             "faltan": [], "objecion": "falta test", "confirmacion_director": True}
        d = L.decidir(c)
        self.assertEqual(d["accion"], "rechazar")
        self.assertIn("director confirmó", d["motivo"].lower())


if __name__ == "__main__":
    unittest.main()
