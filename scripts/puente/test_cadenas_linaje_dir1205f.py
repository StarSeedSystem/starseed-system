"""DIR1205F (05-12) · el director de capacidad ya no resucita tareas sustituidas.

Solo miraba `por`, que casi ninguna sustituida trae: todas salían «sin sucesora viva» y se reabrían a la
vez la madre y sus partes (286 tareas el 05-12; MAL1201A en cinco copias que empezaban de cero).

PURAS: diccionarios en memoria. No tocan red, GitHub, Telegram, Drive, el A1, `agy`, credenciales ni
ninguna carpeta real.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import buscar_capacidad as B  # noqa: E402


def _tareas(*ids, depende=None):
    depende = depende or {}
    return {i: {"id": i, "depende": depende.get(i, [])} for i in ids}


def test_linaje_es_la_descendencia_por_nombre_mas_la_declarada():
    conocidos = {"MAL1", "MAL1-d1", "MAL1-d1-d1", "MAL1-d1b", "MAL10", "MAL2", "OTRA9"}
    ordenados = sorted(conocidos)
    assert B._linaje("MAL1", "", ordenados, conocidos) == ["MAL1-d1", "MAL1-d1-d1", "MAL1-d1b", "MAL10"]
    assert B._linaje("MAL1-d1", "", ordenados, conocidos) == ["MAL1-d1-d1", "MAL1-d1b"]
    assert B._linaje("MAL2", "OTRA9", ordenados, conocidos) == ["OTRA9"]
    assert B._linaje("MAL2", "NOEXISTE", ordenados, conocidos) == []
    assert B._linaje("MAL2", "MAL2", ordenados, conocidos) == []


def test_una_sustituida_con_una_parte_viva_no_se_reabre_aunque_no_traiga_por():
    # El caso real: MAL1201A «dividida en -d1…» sin `por`, con su parte todavía pendiente.
    tareas = _tareas("MAL1", "MAL1-d1", "ESPERA", depende={"ESPERA": ["MAL1"]})
    progreso = {"MAL1": {"estado": "sustituida"}, "MAL1-d1": {"estado": "pendiente"},
                "ESPERA": {"estado": "pendiente"}}
    assert B.cadenas_atascadas(tareas, progreso) == []


def test_la_nieta_viva_tambien_cuenta():
    tareas = _tareas("MAL1", "MAL1-d1", "MAL1-d1b", "ESPERA", depende={"ESPERA": ["MAL1"]})
    progreso = {"MAL1": {"estado": "sustituida"}, "MAL1-d1": {"estado": "sustituida"},
                "MAL1-d1b": {"estado": "en_curso"}, "ESPERA": {"estado": "pendiente"}}
    assert B.cadenas_atascadas(tareas, progreso) == []


def test_si_una_sucesora_llego_a_main_la_madre_no_se_repite():
    tareas = _tareas("MAL1", "MAL1-d1", "MAL1-d2", "ESPERA", depende={"ESPERA": ["MAL1"]})
    progreso = {"MAL1": {"estado": "sustituida"}, "MAL1-d1": {"estado": "commit"},
                "MAL1-d2": {"estado": "sin_cambios"}, "ESPERA": {"estado": "pendiente"}}
    assert B.cadenas_atascadas(tareas, progreso) == []


def test_sin_nadie_esperandola_no_se_reabre_aunque_su_descendencia_muriera():
    tareas = _tareas("VIEJA1010", "VIEJA1010-d1")
    progreso = {"VIEJA1010": {"estado": "sustituida"}, "VIEJA1010-d1": {"estado": "rechazada"}}
    assert B.cadenas_atascadas(tareas, progreso) == []
    # y tampoco la huérfana sin descendencia ninguna (las de octubre que resucitaban el 02-12)
    assert B.cadenas_atascadas(_tareas("RTS1010"), {"RTS1010": {"estado": "sustituida"}}) == []


def test_se_reabre_cuando_alguien_espera_y_toda_la_descendencia_murio():
    tareas = _tareas("BBB1", "BBB1-d1", "ESPERA", depende={"ESPERA": ["BBB1"]})
    progreso = {"BBB1": {"estado": "sustituida"}, "BBB1-d1": {"estado": "sin_cambios"},
                "ESPERA": {"estado": "pendiente"}}
    cadenas = B.cadenas_atascadas(tareas, progreso)
    assert [c["id"] for c in cadenas] == ["BBB1"]
    assert "sin sucesora viva" in cadenas[0]["motivo"] and "ESPERA" in cadenas[0]["motivo"]
    assert cadenas[0]["dependientes"] == ["ESPERA"]


def test_la_sucesora_declarada_en_por_vale_aunque_no_comparta_nombre():
    tareas = _tareas("MAL1201A", "MAL1205B", "ESPERA", depende={"ESPERA": ["MAL1201A"]})
    progreso = {"MAL1201A": {"estado": "sustituida", "por": "MAL1205B"},
                "MAL1205B": {"estado": "pendiente"}, "ESPERA": {"estado": "pendiente"}}
    assert B.cadenas_atascadas(tareas, progreso) == []
    progreso["MAL1205B"] = {"estado": "commit"}
    assert B.cadenas_atascadas(tareas, progreso) == []


def test_las_286_del_05_12_no_vuelven():
    # Muchas sustituidas sin `por`, cada una con una parte viva o sin nadie esperándola: ninguna sale.
    ids, progreso = [], {}
    for n in range(150):
        madre, parte = "RT%04d" % n, "RT%04d-d1" % n
        ids += [madre, parte]
        progreso[madre] = {"estado": "sustituida"}
        progreso[parte] = {"estado": "pendiente" if n % 2 else "sin_cambios"}
    assert B.cadenas_atascadas(_tareas(*ids), progreso) == []


def test_nunca_mas_cadenas_que_huecos_faltan():
    cadenas = [{"id": "C%d" % n, "motivo": "x"} for n in range(40)]
    assert B.plan_trabajo(listas=5, huecos=6, cadenas=cadenas)["reabrir"] == ["C0"]
    assert len(B.plan_trabajo(listas=0, huecos=50, cadenas=cadenas)["reabrir"]) == B.ENCARGOS_POR_PASADA_MAX
    assert B.plan_trabajo(listas=6, huecos=6, cadenas=cadenas)["reabrir"] == []
