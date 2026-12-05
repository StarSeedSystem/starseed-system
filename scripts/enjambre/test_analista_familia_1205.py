"""SUP1205B · Análisis libre: la salida que ya escribió una derivación de la MISMA tarea cuenta como hecha.

Del 04 al 05-12, unas veinte tareas (PRD1201-*-r1, PRD1201-03-ps-CRI-e3, IRD12013-d3, PAZ1202-03-04-CRI…)
fallaban con «la salida ya es de otra tarea» antes de llamar a ningún modelo: su `salida` la había escrito
el original, un reintento («-r2») o otra parte («-d1»). El revisor las reabría y volvían a fallar (91 fallos
en un solo registro del orquestador). La de OTRA tarea sigue sin pisarse.
"""
import json
import os
import sys

DIRECTORIO = os.path.dirname(os.path.abspath(__file__))
if DIRECTORIO not in sys.path:
    sys.path.insert(0, DIRECTORIO)

from test_analista_libre import SALIDA, Contexto, Llm, corrida, tarea_libre  # noqa: E402,F401  (fixture)
import analista as A  # noqa: E402


def _escribir(ruta, dueno, n=2):
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    doc = {"tarea": dueno, "propuestas": [{"titulo": "propuesta %d" % i, "cuerpo": "x"} for i in range(n)]}
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(doc, f)
    return doc


def test_la_familia_quita_reintentos_escaladas_y_partes():
    assert A._familia_de_tarea("PRD1201-09-01-FIN2-r1") == "PRD1201-09-01-FIN2"
    assert A._familia_de_tarea("PRD1201-09-01-FIN2-r2") == "PRD1201-09-01-FIN2"
    assert A._familia_de_tarea("PRD1201-03-ps-CRI-e3") == "PRD1201-03-ps-CRI"
    assert A._familia_de_tarea("IRD12013-d3") == A._familia_de_tarea("IRD12013-d1") == "IRD12013"
    assert A._familia_de_tarea("IMG-agentes-x-d1c") == "IMG-agentes-x"
    assert A._familia_de_tarea("CAN1130A-d2-d2c") == "CAN1130A"
    # Sin derivaciones al final, el id se queda igual (y los números del medio no se tocan).
    assert A._familia_de_tarea("IRD10241") == "IRD10241"
    assert A._familia_de_tarea("PRD1201-09-01-FIN2") == "PRD1201-09-01-FIN2"
    assert A._familia_de_tarea("RM6b") == "RM6b"
    assert A._familia_de_tarea(None) == ""


def test_la_salida_de_una_derivacion_es_propia_y_la_de_otra_familia_ajena(tmp_path):
    ruta = str(tmp_path / "salida.json")
    doc = _escribir(ruta, "PRD1201-09-01-FIN2-r2")
    for tid in ("PRD1201-09-01-FIN2-r2", "PRD1201-09-01-FIN2-r1", "PRD1201-09-01-FIN2"):
        assert A._salida_previa(ruta, {"id": tid, "modo": "libre"}) == ("propia", doc), tid
    for tid in ("PRD1201-09-01-FIN3", "PRD1201-09-01-FIN2X-r1", "IRD10249"):
        assert A._salida_previa(ruta, {"id": tid, "modo": "libre"}) == ("ajena", None), tid


def test_un_reintento_con_la_salida_ya_escrita_por_su_familia_queda_hecho_sin_llamar(corrida):
    previo = _escribir(corrida.ruta(), "PAZ1202-03-04-CRI-r1")
    llm = Llm()
    doc = corrida(tarea_libre(id="PAZ1202-03-04-CRI"), llm, contexto=Contexto())
    assert llm.llamadas == [] and doc == previo
    ultimo = corrida.estados[-1]
    assert ultimo["estado"] == "informe", ultimo
    assert "ya estaba, de PAZ1202-03-04-CRI-r1" in ultimo["nota"]
    assert corrida.leer() == previo  # no se reescribe


def test_la_de_otra_tarea_sigue_sin_pisarse(corrida):
    previo = _escribir(corrida.ruta(), "IRD10241")
    llm = Llm()
    corrida(tarea_libre(id="IRD10249-r1"), llm, contexto=Contexto())
    assert llm.llamadas == [] and corrida.estados[-1]["estado"] == "fallo"
    assert corrida.leer() == previo
