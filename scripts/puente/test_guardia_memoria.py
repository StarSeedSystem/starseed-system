# -*- coding: utf-8 -*-
"""Las reglas del guardia de memoria, sin tocar ningun proceso.

La decision es una funcion pura: decidir(orquestador_vivo, libre_mb, congelados,
motores) -> [(motor, 'congelar'|'descongelar')]. Aqui se fija lo que debe pasar en
cada caso, umbrales e histeresis incluidos.
"""

import importlib.util
import os
import unittest

_ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "guardia-memoria.py")
_spec = importlib.util.spec_from_file_location("guardia_memoria", _ruta)
G = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(G)

BAJO, SOBRE = G.CONGELAR_BAJO_MB, G.REANUDAR_SOBRE_MB


class ReglasDelGuardia(unittest.TestCase):
    def test_sin_medida_de_memoria_no_se_toca_nada(self):
        self.assertEqual([], G.decidir(True, None, set(), ["llama-server"]))

    def test_congelado_con_presion_2_y_libre_alta_pasa_a_reevaluar(self):
        # Con enjambre vivo, presión de núcleo >= 2 dispara reevaluación aunque haya memoria libre.
        self.assertEqual(
            [("llama-server", "reevaluar")],
            G.decidir(True, BAJO + 1000, {"llama-server"}, ["llama-server"], presion=2),
        )

    def test_presion_1_con_libre_alta_no_hace_nada(self):
        self.assertEqual([], G.decidir(True, BAJO + 1000, set(), ["llama-server"], presion=1))

    def test_presion_none_como_hoy(self):
        # Sin presión medida, se comporta como antes.
        self.assertEqual([], G.decidir(True, BAJO + 1, {"tts-server"}, ["tts-server"], presion=None))

    def test_con_enjambre_y_poca_memoria_se_congelan_los_sueltos(self):
        acciones = G.decidir(True, BAJO - 1, set(), ["llama-server", "tts-server"])
        self.assertEqual(
            [("llama-server", "congelar"), ("tts-server", "congelar")], acciones
        )

    def test_lo_ya_congelado_no_se_recongela_pero_se_reevalua(self):
        # (2026-10-11) Un motor ya congelado no se vuelve a congelar, pero si sigue
        # faltando memoria se REEVALÚA para poder matarlo (regla CNS1010).
        acciones = G.decidir(
            True, BAJO - 1, {"llama-server"}, ["llama-server", "tts-server"]
        )
        self.assertEqual(
            [("llama-server", "reevaluar"), ("tts-server", "congelar")], acciones
        )

    def test_congelado_con_holgura_no_se_reevalua(self):
        self.assertEqual([], G.decidir(True, BAJO + 1, {"tts-server"}, ["tts-server"]))

    def test_reevaluar_mata_tts_siempre_y_llama_solo_tras_20_min_con_swap_alta(self):
        self.assertEqual("matar", G.accion_para("tts-server", 0, 0))
        self.assertEqual("congelar", G.accion_para("llama-server", 5, 95))
        self.assertEqual("congelar", G.accion_para("llama-server", 30, 50))
        self.assertEqual("matar", G.accion_para("llama-server", 30, 95))

    def test_con_holgura_no_se_congela_aunque_el_enjambre_trabaje(self):
        self.assertEqual([], G.decidir(True, BAJO + 1, set(), ["llama-server"]))

    def test_se_descongela_sin_enjambre_y_con_holgura(self):
        acciones = G.decidir(False, SOBRE + 1, {"tts-server"}, ["tts-server"])
        self.assertEqual([("tts-server", "descongelar")], acciones)

    def test_histeresis_entre_los_umbrales_no_se_hace_nada(self):
        # Sin holgura de verdad tampoco se reanuda: nada de ir y volver cada ciclo.
        self.assertEqual(
            [], G.decidir(False, SOBRE - 1, {"tts-server"}, ["tts-server"])
        )

    def test_con_el_enjambre_vivo_no_se_descongela_nada(self):
        self.assertEqual([], G.decidir(True, SOBRE + 1, {"tts-server"}, ["tts-server"]))

    def test_sin_motores_vivos_no_hay_accion_aunque_queden_marcadores(self):
        # El zombi revisado: un marcador viejo sin proceso no descongela a nadie.
        self.assertEqual([], G.decidir(False, SOBRE + 1, {"tts-server"}, []))

    def test_marcador_obsoleto_o_proceso_reanudado_se_limpia(self):
        # Si un motor congelado muere/se reanuda y entra un nuevo proceso 'S',
        # obtener_congelados borra el marcador obsoleto y NO lo incluye en congelados.
        marcas = {"llama-server": {100}}
        guardadas = {}

        def fake_leer(m):
            return marcas.get(m, set())

        def fake_guardar(m, pids):
            guardadas[m] = pids

        # PID 100 no está en ps; el nuevo PID 200 está en estado 'S' (ejecutando)
        motores_dict = {"llama-server": {200: "S"}}
        congelados = G.obtener_congelados(motores_dict, fake_leer, fake_guardar)

        self.assertEqual(set(), congelados)
        self.assertEqual(set(), guardadas.get("llama-server"))

        # Al no estar en congelados, decidir manda congelar al nuevo proceso PID 200
        acciones = G.decidir(True, BAJO - 1, congelados, ["llama-server"])
        self.assertEqual([("llama-server", "congelar")], acciones)

    def test_marcador_valido_con_proceso_parado_se_mantiene(self):
        marcas = {"tts-server": {300}}
        guardadas = {}

        def fake_leer(m):
            return marcas.get(m, set())

        def fake_guardar(m, pids):
            guardadas[m] = pids

        # PID 300 está en estado 'T' (parado/congelado por SIGSTOP)
        motores_dict = {"tts-server": {300: "T"}}
        congelados = G.obtener_congelados(motores_dict, fake_leer, fake_guardar)

        self.assertEqual({"tts-server"}, congelados)


class AccionPara(unittest.TestCase):
    """CNS1010: decision pura por motor (congelar, matar, nada)."""

    def test_tts_server_siempre_matar(self):
        self.assertEqual("matar", G.accion_para("tts-server", 0, 10))
        self.assertEqual("matar", G.accion_para("tts-server", 35, 95))

    def test_llama_server_congelar_por_defecto(self):
        self.assertEqual("congelar", G.accion_para("llama-server", 5, 40))
        self.assertEqual("congelar", G.accion_para("llama-server", 19, 79))

    def test_llama_server_matar_si_25min_y_swap_85(self):
        self.assertEqual("matar", G.accion_para("llama-server", 25, 85))
        self.assertEqual("matar", G.accion_para("llama-server", 21, 100))

    def test_llama_server_seguir_congelado_con_swap_40(self):
        self.assertEqual("congelar", G.accion_para("llama-server", 25, 40))

    def test_motor_desconocido_nada(self):
        self.assertEqual("nada", G.accion_para("desconocido", 10, 50))

    def test_tts_server_no_depende_de_tiempo(self):
        self.assertEqual("matar", G.accion_para("tts-server", 60, 0))

    def test_llama_server_umbral_estricto_20_min(self):
        # 20 min exacto no mata; 20,1 min con swap 80 % sí.
        self.assertEqual("congelar", G.accion_para("llama-server", 20, 80))
        self.assertEqual("matar", G.accion_para("llama-server", 20.1, 80))

    def test_llama_server_umbral_swap_estricto_80(self):
        self.assertEqual("congelar", G.accion_para("llama-server", 25, 79.9))
        self.assertEqual("matar", G.accion_para("llama-server", 25, 80))

    def test_llama_server_con_cero_minutos_y_cero_swap(self):
        self.assertEqual("congelar", G.accion_para("llama-server", 0, 0))

    def test_tts_server_con_minutos_y_swap_extremos(self):
        self.assertEqual("matar", G.accion_para("tts-server", 100, 100))
        self.assertEqual("matar", G.accion_para("tts-server", 99, 1))

    def test_llama_server_con_un_minuto_y_swap_79_pct(self):
        self.assertEqual("congelar", G.accion_para("llama-server", 1, 79))

    def test_llama_server_con_21_minutos_y_swap_80_pct(self):
        self.assertEqual("matar", G.accion_para("llama-server", 21, 80))

    def test_motor_desconocido_con_cero_todos_los_parametros(self):
        self.assertEqual("nada", G.accion_para("otro-motor", 0, 0))

    def test_tts_server_siempre_mata_aunque_swap_cero(self):
        self.assertEqual("matar", G.accion_para("tts-server", 0, 0))

    def test_llama_server_con_large_congelado_min_y_swap_bajo(self):
        self.assertEqual("congelar", G.accion_para("llama-server", 50, 10))


if __name__ == "__main__":
    unittest.main()


class ConAlexHablandoLosMotoresNoSeCongelan(unittest.TestCase):
    """(2026-09-22) El guardia congeló la voz y BitNet en plena conversación con Astraura."""

    def test_con_conversacion_nunca_congela_aunque_falte_memoria(self):
        self.assertEqual([], G.decidir(True, 10, set(), ["llama-server", "tts-server"], conversando=True))

    def test_con_conversacion_reanuda_los_que_congelo(self):
        acciones = G.decidir(True, 10, {"llama-server"}, ["llama-server", "tts-server"], conversando=True)
        self.assertEqual(acciones, [("llama-server", "descongelar")])

    def test_sin_conversacion_la_regla_de_siempre(self):
        self.assertEqual(G.decidir(True, 10, set(), ["llama-server"], conversando=False),
                         [("llama-server", "congelar")])


# (2026-10-31) Sin enjambre, un motor congelado no se queda en «T» para siempre.
def test_sin_enjambre_reanuda_tras_minutos_aunque_falte_memoria():
    import importlib.util as _u, os as _o
    _s = _u.spec_from_file_location("gm31", _o.path.join(_o.path.dirname(__file__), "guardia-memoria.py"))
    gm = _u.module_from_spec(_s); _s.loader.exec_module(gm)
    m = gm.MOTORES[0]
    assert gm.decidir(False, 900, {m}, [m], minutos={m: 16}) == [(m, "descongelar")]
    assert gm.decidir(False, 900, {m}, [m], minutos={m: 5}) == []
    assert gm.decidir(False, 900, {m}, [m]) == []  # sin minutos: como antes
    assert gm.decidir(True, 900, {m}, [m], minutos={m: 99}) == [(m, "reevaluar")]  # con enjambre: igual que antes


# (2026-10-31 · 1031) El sueño del BitNet: congelado retiene su RAM (mlock); dormida se suelta.
def test_falta_memoria_medida_o_presion_sin_medida_es_nada():
    assert G.falta_memoria(None, None) is False  # sin medida no se decide nada
    assert G.falta_memoria(BAJO - 1, None) is True
    assert G.falta_memoria(BAJO + 1, None) is False
    assert G.falta_memoria(BAJO + 1, 2) is True   # presión del kernel manda aunque haya libre
    assert G.falta_memoria(None, 3) is True
    assert G.falta_memoria(None, 1) is False


def test_toca_pedir_sueno_reglas():
    hay = "llama-server" in ("llama-server",)
    # sin BitNet vivo, nada
    assert G.toca_pedir_sueno(False, False, BAJO - 1, None, None) is False
    # con Alex conversando nada (la conversación manda)
    assert G.toca_pedir_sueno(hay, True, BAJO - 1, None, None) is False
    # con holgura nada
    assert G.toca_pedir_sueno(hay, False, BAJO + 1, None, None) is False
    # primera vez con falta de memoria: pedir
    assert G.toca_pedir_sueno(hay, False, BAJO - 1, None, None) is True
    assert G.toca_pedir_sueno(hay, False, None, 2, None) is True
    # dentro del cooldown (5 min < SUENO_CADA_MIN): no insistir
    assert G.toca_pedir_sueno(hay, False, BAJO - 1, None, 5.0) is False
    # pasado el cooldown: tocar de nuevo
    assert G.toca_pedir_sueno(hay, False, BAJO - 1, None, G.SUENO_CADA_MIN + 0.1) is True


def test_sin_tocar_al_dormido_quita_daños_y_deja_la_vida():
    acciones = [("llama-server", "congelar"), ("tts-server", "congelar"),
                ("llama-server", "reevaluar"), ("llama-server", "descongelar")]
    assert G.sin_tocar_al_dormido(acciones, "llama-server") == [
        ("tts-server", "congelar"), ("llama-server", "descongelar")]


def test_bitnet_recien_arrancado_no_se_congela():
    import importlib.util as _u, os as _o
    _s = _u.spec_from_file_location("gm1102", _o.path.join(_o.path.dirname(__file__), "guardia-memoria.py"))
    gm = _u.module_from_spec(_s); _s.loader.exec_module(gm)
    assert gm.minutos_de_etime("06:23") == 6 + 23 / 60.0
    assert gm.minutos_de_etime("01-02:00:00") == 1440 + 120
    assert gm.minutos_de_etime("basura") is None
    acc = [("llama-server", "congelar"), ("tts-server", "congelar")]
    assert gm.sin_congelar_en_arranque(acc, {"llama-server": 3.0, "tts-server": 30.0}, gracia=10) == [("tts-server", "congelar")]
    assert gm.sin_congelar_en_arranque(acc, {"llama-server": None}, gracia=10) == acc
    assert gm.sin_congelar_en_arranque([("llama-server", "descongelar")], {"llama-server": 1.0}) == [("llama-server", "descongelar")]


def test_gracia_de_arranque_va_por_pid():
    import importlib.util as _u, os as _o
    _s = _u.spec_from_file_location("gm1102b", _o.path.join(_o.path.dirname(__file__), "guardia-memoria.py"))
    gm = _u.module_from_spec(_s); _s.loader.exec_module(gm)
    # BitNet viejo (30 min) + Ollama recién nacido (2 min): se congela el viejo, no el que carga.
    assert gm.pids_a_congelar({1: "S", 2: "R", 3: "T"}, {1: 30.0, 2: 2.0, 3: 40.0}, gracia=10) == {1}
    assert gm.pids_a_congelar({1: "S"}, {}, gracia=10) == {1}  # sin edad: como siempre
    # Con el más viejo de 30 min la acción sigue; con todos jóvenes, no entra.
    acc = [("llama-server", "congelar")]
    assert gm.sin_congelar_en_arranque(acc, {"llama-server": 30.0}, gracia=10) == acc
    assert gm.sin_congelar_en_arranque(acc, {"llama-server": 2.0}, gracia=10) == []
