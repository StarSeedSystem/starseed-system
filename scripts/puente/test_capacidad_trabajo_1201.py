"""DIR1201L · pruebas PURAS del paso `trabajo`: crear trabajo cuando hay huecos de sobra.

No toca red, GitHub, Telegram, Supabase, room-cli, `agy` ni credenciales: la aplicación usa
dobles inyectados y un directorio temporal.
"""
import json
import os
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import buscar_capacidad as B  # noqa: E402

AHORA = 1793690000.0


def test_huecos_por_medio_suma_libres_y_tope_menos_ocupados():
    total, por = B.huecos_por_medio([
        {"id": "mac", "tope": 3, "ocupados": 2},
        {"id": "nube", "libres": 4},
        {"id": "cloudroom", "huecos": 2},
        {"id": "maggabox", "tope": 2, "vivos": 5},
    ])
    assert total == 7
    assert por == {"mac": 1, "nube": 4, "cloudroom": 2, "maggabox": 0}


def test_huecos_por_medio_tolera_basura_y_dict():
    total, por = B.huecos_por_medio({"mac": {"tope": "3", "ocupados": "1"},
                                     "nube": {"libres": "x"}})
    assert total == 2
    assert por == {"mac": 2, "nube": 0}
    assert B.huecos_por_medio(None) == (0, {})


def test_listas_de_trabajo_une_mac_y_nube_sin_duplicar():
    mac = {"listas": ["A1", "A2", "A3"]}
    nube = {"clases": {"elegibles": ["A2", "A4"]}}
    assert B.listas_de_trabajo(mac, nube) == 4
    assert B.listas_de_trabajo({}, {}) == 0


def test_cadenas_atascadas_por_dependencia_sin_cambios():
    tareas = {
        "AAA1": {"id": "AAA1", "depende": []},
        "AAA2": {"id": "AAA2", "depende": ["AAA1"]},
    }
    progreso = {"AAA1": {"estado": "sin_cambios"}, "AAA2": {"estado": "pendiente"}}
    cadenas = B.cadenas_atascadas(tareas, progreso)
    assert [c["id"] for c in cadenas] == ["AAA1"]
    assert cadenas[0]["dependientes"] == ["AAA2"]


def test_cadenas_atascadas_ignora_sin_cambios_sin_dependientes():
    tareas = {"AAA1": {"id": "AAA1", "depende": []}}
    progreso = {"AAA1": {"estado": "rechazada"}}
    assert B.cadenas_atascadas(tareas, progreso) == []


def test_cadenas_atascadas_sustituida_sin_sucesora_viva():
    # (DIR1205F) Solo cuenta si alguien la espera: sin dependientes, reabrirla era resucitar trabajo viejo.
    tareas = {"BBB1": {"id": "BBB1", "depende": []}, "ZZZ9": {"id": "ZZZ9", "depende": ["BBB1"]}}
    muerta = B.cadenas_atascadas(tareas, {"BBB1": {"estado": "sustituida", "por": "BBB1b"},
                                         "ZZZ9": {"estado": "pendiente"}})
    assert [c["id"] for c in muerta] == ["BBB1"]
    assert "sin sucesora viva" in muerta[0]["motivo"]
    assert B.cadenas_atascadas({"BBB1": {"id": "BBB1", "depende": []}},
                               {"BBB1": {"estado": "sustituida", "por": "BBB1b"}}) == []

    tareas = {
        "BBB1": {"id": "BBB1", "depende": []},
        "BBB1b": {"id": "BBB1b", "depende": []},
        "ZZZ9": {"id": "ZZZ9", "depende": ["BBB1"]},
    }
    viva = B.cadenas_atascadas(tareas, {"BBB1": {"estado": "sustituida", "por": "BBB1b"},
                                       "BBB1b": {"estado": "pendiente"}, "ZZZ9": {"estado": "pendiente"}})
    assert viva == []


def test_plan_trabajo_crea_solo_si_faltan_y_respeta_el_tope():
    plan = B.plan_trabajo(listas=2, huecos=6)
    assert (plan["crear"], plan["huecos"], plan["listas"]) == (4, 6, 2)
    assert B.plan_trabajo(5, 2)["crear"] == 0
    assert B.plan_trabajo(0, 50)["crear"] == B.ENCARGOS_POR_PASADA_MAX
    plan = B.plan_trabajo(0, 3, [{"id": "AAA1", "motivo": "x"}])
    assert plan["reabrir"] == ["AAA1"]


def test_parsear_encargos_solo_independientes_y_archivos_distintos():
    texto = json.dumps({
        "tareas": [
            {"id": "CAP1201", "titulo": "Uno", "archivos": ["src/a.ts"],
             "depende": [], "prompt": "haz uno"},
            {"id": "CAP1202", "titulo": "Depende", "archivos": ["src/b.ts"],
             "depende": ["CAP1201"], "prompt": "no vale"},
            {"id": "CAP1203", "titulo": "Repite archivo", "archivos": ["src/a.ts"],
             "depende": [], "prompt": "no vale"},
            {"id": "CAP1201", "titulo": "Uno", "archivos": ["src/c.ts"],
             "depende": [], "prompt": "repite id y título"},
            {"id": "CAP1204", "titulo": "Dos", "archivos": ["src/d.ts", "src/e.ts"],
             "depende": [], "prompt": "haz dos"},
        ]
    })
    encargos = B.parsear_encargos(texto, ids=["CAP1201"], maximo=8, fecha="1201")
    ids = [e["id"] for e in encargos]
    assert ids == ["CAP1201a", "CAP1204"]
    assert len(ids) == len(set(ids))


def test_parsear_encargos_rellena_id_y_archivos_seguros():
    texto = "bla bla ```json\n" + json.dumps([
        {"titulo": "Sin id", "archivos": ["/abs.ts", "../fuera.ts", "src/ok.ts"],
         "depende": [], "prompt": "vale"},
    ]) + "\n```"
    encargos = B.parsear_encargos(texto, maximo=8, fecha="1201")
    assert len(encargos) == 1
    assert encargos[0]["archivos"] == ["src/ok.ts"]
    assert encargos[0]["id"] == "CAP1201"
    assert encargos[0]["depende"] == []


def test_texto_trabajo_dice_lo_que_hizo():
    linea = B.texto_trabajo({"huecos": 6, "listas": 2, "crear": 4}, creados=4)
    assert "creé 4 encargos porque había 6 huecos y 2 listas" in linea
    linea = B.texto_trabajo({"huecos": 6, "listas": 2, "crear": 4}, aplicado=False)
    assert "crearía 4 encargos" in linea
    assert "no creé encargos" in B.texto_trabajo({"huecos": 1, "listas": 3}, creados=0)


def test_trabajo_aplicar_reabre_y_escribe_la_cola():
    raiz = tempfile.mkdtemp()
    tareas = {
        "AAA1": {"id": "AAA1", "depende": [], "archivos": ["src/ya.ts"]},
        "AAA2": {"id": "AAA2", "depende": ["AAA1"], "archivos": []},
    }
    progreso = {"AAA1": {"estado": "sin_cambios"}, "AAA2": {"estado": "pendiente"}}
    corregidos, preguntas = [], []

    def corregir(tid, campos):
        corregidos.append((tid, campos))

    def pedir_plan(prompt, crear, ahora):
        preguntas.append((prompt, crear))
        return json.dumps([
            {"id": "CAP1299", "titulo": "Nuevo uno", "archivos": ["src/nuevo_uno.ts"],
             "depende": [], "prompt": "haz el módulo uno"},
            {"id": "CAP1298", "titulo": "Nuevo dos", "archivos": ["src/nuevo_dos.ts"],
             "depende": [], "prompt": "haz el módulo dos"},
        ])

    resultado = B.trabajo(
        True, AHORA,
        medios=[{"id": "mac", "tope": 3, "ocupados": 0},
                {"id": "nube", "tope": 3, "ocupados": 0},
                {"id": "cloudroom", "libres": 0},
                {"id": "maggabox", "libres": 0}],
        listas=1, raiz=raiz, corregir=corregir, pedir_plan=pedir_plan,
        tareas=tareas, progreso=progreso,
    )
    assert resultado["huecos"] == 6 and resultado["creados"] == 2
    assert resultado["reabiertos"] == ["AAA1"]
    assert corregidos[0][0] == "AAA1" and corregidos[0][1]["estado"] == "pendiente"
    assert preguntas and preguntas[0][1] == 5
    carpeta = os.path.join(raiz, "starseed_memory_root", "olas")
    archivos = [n for n in os.listdir(carpeta) if n.startswith("cola-capacidad-")]
    assert len(archivos) == 1
    datos = json.load(open(os.path.join(carpeta, archivos[0]), encoding="utf-8"))
    assert [t["id"] for t in datos["tareas"]] == ["CAP1299", "CAP1298"]
    assert "creé 2 encargos porque había 6 huecos y 1 listas" in resultado["linea"]


def test_trabajo_sin_aplicar_no_toca_nada():
    llamadas = []
    resultado = B.trabajo(
        False, AHORA,
        medios=[{"id": "mac", "libres": 4}], listas=1,
        corregir=lambda *a: llamadas.append(a),
        pedir_plan=lambda *a: llamadas.append(a),
        tareas={"AAA1": {"id": "AAA1", "depende": []}},
        progreso={"AAA1": {"estado": "sin_cambios"}},
    )
    assert resultado["creados"] == 0
    assert llamadas == []
    assert "crearía" in resultado["linea"]


def test_trabajo_no_repite_si_lo_de_hoy_sigue_pendiente():
    raiz = tempfile.mkdtemp()
    carpeta = os.path.join(raiz, "starseed_memory_root", "olas")
    os.makedirs(carpeta)
    nombre = "cola-capacidad-%s.json" % time.strftime("%Y%m%d", time.localtime(AHORA))
    with open(os.path.join(carpeta, nombre), "w", encoding="utf-8") as f:
        json.dump({"ola": "capacidad", "tareas": [
            {"id": "CAP1201", "titulo": "Ya pedido", "archivos": ["src/x.ts"]},
            {"id": "CAP1202", "titulo": "Ya pedido 2", "archivos": ["src/y.ts"]},
            {"id": "CAP1203", "titulo": "Ya pedido 3", "archivos": ["src/z.ts"]},
        ]}, f, ensure_ascii=False)
    pedidas = []

    def pedir_plan(prompt, crear, ahora):
        pedidas.append(crear)
        return "[]"

    resultado = B.trabajo(
        True, AHORA, medios=[{"id": "mac", "libres": 6}], listas=1, raiz=raiz,
        pedir_plan=pedir_plan,
        tareas={str(i): {"id": str(i)} for i in range(1)},
        progreso={},
    )
    assert pedidas == [2]
    assert resultado["creados"] == 0
