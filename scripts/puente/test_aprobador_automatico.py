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

    def test_rechazo_de_rama_suelta_pasa_a_revisar(self):
        """Una rama suelta (pendiente_aprobacion) que se decide rechazar pasa a revisar con Antigravity."""
        A.aplicar([decision("R1c", "rechazar", estado="pendiente_aprobacion", motivo="Jev veta")])
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["R1c"]["estado"], "revisar")
        self.assertEqual(corr["R1c"]["por"], "Antigravity")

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


class RechazarSinRevisionHumana(unittest.TestCase):
    """Tests para el cambio de flujo: rechazar → revisar con director Antigravity."""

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

    def test_rechazar_rama_viva_pasa_a_revisar_y_encola_seguimiento_con_antigravity(self):
        """Cuando el aprobador decide rechazar una rama viva, pasa a 'revisar' y encola seguimiento."""
        d = decision("NOM1125D-d4", "rechazar", estado="esperando_aprobacion",
                     motivo="cambia claves de producción", revisor="bloqueante")
        frases = A.aplicar([d])

        # La rama debe pasar a 'revisar' en progreso-correcciones.json
        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["NOM1125D-d4"]["estado"], "revisar")
        self.assertEqual(corr["NOM1125D-d4"]["por"], "Antigravity")

        # Debe encolarse una tarea de revisión en cola-revisiones.json
        with open(os.path.join(A.OLAS, "cola-revisiones.json"), encoding="utf-8") as f:
            seg = json.load(f)
        self.assertEqual(len(seg), 1)
        self.assertEqual(seg[0]["id"], "NOM1125D-d4revisar1")

        # La frase debe indicar que se pasa a revisión, no que es rechazado automáticamente
        self.assertEqual(len(frases), 1)
        self.assertIn("NOM1125D-d4 pasa a revisión", frases[0])
        self.assertIn("Antigravity", frases[0])
        # No debe decir "rechazada automáticamente"
        self.assertNotIn("automáticamente", frases[0])

    def test_rechazar_rama_viva_incluye_motivo_en_lenguaje_llano(self):
        """La nota del rechazo debe explicar por qué en lenguaje llano (no automático)."""
        motivo = "el diff lleva 3 posible(s) clave(s)"
        d = decision("R2c", "rechazar", estado="esperando_aprobacion",
                     motivo=motivo, revisor="bloqueante")
        A.aplicar([d])

        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        # La nota debe explicar el motivo sin "automáticamente"
        nota = corr["R2c"]["nota"]
        self.assertIn(motivo, nota)
        self.assertNotIn("automáticamente", nota.lower())

    def test_two_rechazos_fallidos_confirman_rechazo(self):
        """Tras 2 revisiones fallidas, el director confirma el rechazo."""
        tid = "TRESFRAC"

        # Primera revisión fallida - pasa a revisar
        A.aplicar([decision(tid, "rechazar", estado="esperando_aprobacion",
                          motivo="bloqueo del revisor", revisor="bloqueante")])

        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr1 = json.load(f)
        self.assertEqual(corr1[tid]["estado"], "revisar")
        self.assertEqual(corr1[tid]["intentos_rechazo"], 1)
        self.assertIn("1/2", corr1[tid]["nota"])

        # Segunda revisión fallida - vuelve a pasar a revisar con contador 2
        # El contador se incrementa automáticamente desde progreso-correcciones.json
        with mock.patch.object(A, "_cola_de", return_value="cola-prueba"):
            A.aplicar([decision(tid, "rechazar", estado="revisar",
                              motivo="segunda objeción")])

        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr2 = json.load(f)
        self.assertEqual(corr2[tid]["estado"], "revisar")
        self.assertEqual(corr2[tid]["intentos_rechazo"], 2)
        self.assertIn("2/2", corr2[tid]["nota"])

        # Tercera revisión fallida - ahora se confirma el rechazo
        with mock.patch.object(A, "_cola_de", return_value="cola-prueba"):
            A.aplicar([decision(tid, "rechazar", estado="revisar",
                              motivo="tercera objeción")])

        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr3 = json.load(f)
        self.assertEqual(corr3[tid]["estado"], "rechazada")
        self.assertIn("confirmado por Antigravity", corr3[tid]["nota"])

    def test_rechazar_rama_suelta_sin_revisar_pasa_a_revisar(self):
        """Una rama suelta (pendiente_aprobacion) que se decide rechazar pasa a revisar."""
        d = decision("S1c", "rechazar", estado="pendiente_aprobacion",
                     motivo="Jev veta", revisor="bloqueante")
        A.aplicar([d])

        with open(os.path.join(A.OLAS, "progreso-correcciones.json"), encoding="utf-8") as f:
            corr = json.load(f)
        self.assertEqual(corr["S1c"]["estado"], "revisar")
        self.assertEqual(corr["S1c"]["por"], "Antigravity")

    def test_no_rama_viva_sin_cola_no_se_rechaza_automaticamente(self):
        """Si no hay cola viva, la rama no se rechaza automáticamente."""
        with mock.patch.object(A, "_cola_de", return_value=None):
            d = decision("SN1", "rechazar", estado="esperando_aprobacion",
                         motivo="rechazar", revisor="bloqueante")
            frases = A.aplicar([d])
            # No debe haber frase de rechazo
            self.assertEqual(frases, [])
            # No debe haber progreso-correcciones
            self.assertFalse(os.path.exists(os.path.join(A.OLAS, "progreso-correcciones.json")))


if __name__ == "__main__":
    unittest.main()