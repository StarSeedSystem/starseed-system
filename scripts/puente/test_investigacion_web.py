"""Pruebas sin red de MAT1201C: investigación web con citas literales verificadas."""
import json
import os
import sqlite3

import investigacion_web as IW


def _db(tmp, filas):
    ruta = os.path.join(tmp, "state.db")
    con = sqlite3.connect(ruta)
    con.execute("CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT, role TEXT, content TEXT)")
    for sid, role, content in filas:
        con.execute("INSERT INTO messages (session_id, role, content) VALUES (?, ?, ?)", (sid, role, content))
    con.commit()
    con.close()
    return ruta


def _propuestas(*cuerpos):
    return json.dumps({"propuestas": [{"titulo": "Hallazgos %d" % i, "cuerpo": c} for i, c in enumerate(cuerpos)]})


def test_leer_state_db_une_los_mensajes_de_la_ultima_sesion(tmp_path):
    ruta = _db(str(tmp_path), [("vieja", "assistant", "NO"), ("nueva", "assistant", "parte 1"),
                               ("nueva", "user", "…"), ("nueva", "assistant", "parte 2")])
    assert IW.leer_respuesta_state_db(ruta) == "parte 1\nparte 2"
    assert IW.leer_respuesta_state_db(ruta, desde_id=3) == "parte 2"
    assert IW.leer_respuesta_state_db(os.path.join(str(tmp_path), "no.db")) == ""


def test_investigar_usa_state_db_cuando_stdout_llega_vacio(tmp_path):
    cita = "El nuevo plan incluye 46 actuaciones y más de 3,5 millones de euros"
    ruta = _db(str(tmp_path), [("vieja", "assistant", "NO ES LA RESPUESTA")])

    def ejecutar(prompt):
        con = sqlite3.connect(ruta)
        con.execute("INSERT INTO messages (session_id, role, content) VALUES (?, ?, ?)",
                    ("s1", "assistant", _propuestas("«%s» — Ajuntament, 2026 https://ejemplo.org/plan" % cita)))
        con.commit()
        con.close()
        return ""

    r = IW.investigar("P", tid="PAZ1202-03-05-INV", agente="investigador-audiovisual", contexto="paz1202:3:05:inv",
                      ejecutar=ejecutar, bajar=lambda u: (200, "<p>%s.</p>" % cita), db_path=ruta)
    assert r["ok"] and r["error"] is None and "NO ES LA RESPUESTA" not in r["texto"]
    doc = r["doc"]
    assert doc["formato"] == "starseed-imaginacion-agentes" and doc["version"] == 1
    assert (doc["fuente"], doc["modelo"], doc["motor"], doc["tarea"]) == (
        "agentes", "hermes/web", "hermes", "PAZ1202-03-05-INV")
    assert doc["propuestas"][-1]["titulo"] == "Verificación de fuentes y citas (MetaGenesis)"
    assert "1 de 1" in doc["verificacion"]


def test_investigar_marca_por_verificar_si_la_cita_no_esta():
    r = IW.investigar("P", ejecutar=lambda p: _propuestas(
        "«una cita inventada que no existe en la página de verdad» https://ejemplo.org/x"),
        bajar=lambda u: (200, "<p>nada</p>"))
    assert r["ok"] and "0 de 1" in r["verificacion"]


def test_investigar_sin_texto_ni_state_db_falla(tmp_path):
    r = IW.investigar("P", ejecutar=lambda p: "", db_path=os.path.join(str(tmp_path), "no.db"))
    assert not r["ok"] and r["doc"] is None and "no devolvió texto" in r["error"]


def test_investigar_sin_json_falla():
    r = IW.investigar("P", ejecutar=lambda p: "texto corto sin json")
    assert not r["ok"] and r["error"] == "sin el JSON de propuestas"


def test_investigar_inyecta_la_instruccion_web_y_el_cierre():
    visto = {}

    def ejecutar(prompt):
        visto["prompt"] = prompt
        return _propuestas("«una cita bastante larga para verificar aquí» https://x.org/a")

    r = IW.investigar("BASE", ejecutar=ejecutar, bajar=lambda u: (200, "nada"))
    assert r["ok"]
    assert "INVESTIGACIÓN WEB OBLIGATORIA" in visto["prompt"]
    assert "≤ 25 palabras" in visto["prompt"]
    assert visto["prompt"].count("FORMATO DE LA RESPUESTA") == 1


def test_verificar_citas_exige_url_viva_y_cita_literal():
    texto = "«El nuevo plan incluye 46 actuaciones y más de 3,5 millones de euros» https://ejemplo.org/plan"
    filas, resumen = IW.verificar_citas(texto, bajar=lambda u: (200, "<p>El nuevo plan incluye 46 actuaciones y más de 3,5 millones de euros.</p>"))
    assert filas[0][1] == "verificada" and "1 de 1" in resumen
    filas2, _ = IW.verificar_citas(texto, bajar=lambda u: (_ for _ in ()).throw(OSError("sin red")))
    assert filas2[0][1] == "por verificar (OSError)"


def test_documento_es_json_estandar():
    doc = IW.documento("tid", "agente", "ctx", [{"titulo": "t", "cuerpo": "c"}], "0 de 0")
    assert set(("formato", "version", "fuente", "agente", "tarea", "contexto", "modelo", "motor",
                "verificacion", "propuestas")) <= set(doc)
    assert len(doc["generado"]) == 19 and doc["generado"][4] == "-"
