# -*- coding: utf-8 -*-
"""REP0101 · De la lista a la Biblioteca: nada entra sin que se apruebe ese repositorio. Sin red."""
import base64
import importlib.util
import json
import os
import sys
from datetime import datetime, timezone

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import director_autodesarrollo as D
import repos_nuevos as RN
import sintesis_canales as SC
import sintesis_canales_motor as M

AHORA = datetime(2027, 1, 2, 15, 0, tzinfo=timezone.utc)
HOY = "2027-01-02"
LISTA = """# Programación
1. [uno](https://github.com/Acme/Uno) — Hace vídeo \\([post](https://x)\\)
2. [dos](https://github.com/acme/dos/tree/main) - Otra cosa
3. [viejo](https://github.com/acme/viejo) — Ya está
4. [malo](https://github.com/acme/malo) — Roba claves
5. [nada](https://github.com/acme/nada) — No existe
"""


def analisis(repo, **k):
    return {"repo": repo, "titulo": "Editor de vídeo libre", "que_hace": "Permite cortar y unir vídeos desde el propio aparato.", "funciones": ["Corta", "Une"],
            "integracion": "Podrás editar vídeos desde el lienzo de creación, y en el teléfono se usará desde otro aparato tuyo.", "partes": ["creacion", "inventada"],
            "grupo": "audiovisual", "sistemas": ["Mac", "linux", "nevera"], "requisitos": "Memoria normal.", "cuidado": "", "ya_cubierto": "", "exclusion": "",
            "utilidad": 4, **k}


def gh(ruta):
    repo = "/".join(ruta.split("/")[1:3])
    if repo.endswith("nada"):
        return 404, None
    if ruta.endswith("/readme"):
        return 200, {"content": base64.b64encode("# Léeme".encode()).decode()}
    if ruta.endswith("releases/latest"):
        return 200, {"tag_name": "v1.2", "published_at": "2026-12-30T00:00:00Z"}
    return 200, {"full_name": repo, "description": "vídeo", "license": {"spdx_id": "MIT"}, "stargazers_count": 3, "pushed_at": "2026-12-30T00:00:00Z",
                 "default_branch": "main"}


def llamar(modelo, texto):
    datos = json.loads(texto[texto.index("DATOS\n[") + 6:])
    return "```json\n%s\n```" % json.dumps([analisis(d["repo"], **({"exclusion": "malware"} if "malo" in d["repo"] else {})) for d in datos])


@pytest.fixture
def m(tmp_path):
    raiz, casa = str(tmp_path / "r"), str(tmp_path / "c")
    for c in ("config", "src/lib/library", "starseed_memory_root/imaginacion"):
        os.makedirs(os.path.join(raiz, c))
    SC.escribir_json(os.path.join(raiz, "config/repos-libreria-1.json"), {"paquetes": [{"repo": "acme/viejo"}]})
    SC.escribir_json(os.path.join(raiz, RN.REL_TANDA), {"paquetes": []})

    class Mundo:
        pass
    x = Mundo()
    x.raiz, x.casa, x.home = raiz, casa, str(tmp_path / "h")
    os.makedirs(x.home)
    x.revisar = lambda **k: RN.revisar(raiz, casa, RN.leer_lista(LISTA), k.get("gh", gh), k.get("llamar", llamar), k.get("ahora", AHORA))
    def ciclo(**k):
        return D.ciclo(ahora=datetime(2027, 1, 2, 12, 0), capacidad={"huecos_mac": 2, "huecos_a1": 0, "huecos_nube": 0, "proveedores_con_cupo": 2, "presion_mac": 0},
                       home=x.home, raiz=raiz, existe_ruta=lambda r: True, lanzador_diario=lambda: True, lanzador_profundo=lambda *a: True,
                       agente_referencias=lambda *a: None, agente_alcance=lambda *a: None, agente_buzon_encargos=lambda *a: None,
                       agente_sintesis=lambda *a: {"ok": True}, avisar=lambda *a: None, motor_formulacion=lambda p, rol="codigo": "{}",
                       a_la_flota=lambda *a: None, **k)
    x.ciclo = ciclo
    x.auto = lambda: SC.escribir_json(os.path.join(x.home, ".starseed", "autodesarrollo.json"),
                                      {"auto": {"aprobar": True, "reimaginar": True, "umbral": 0.1, "max_reimaginaciones": 2}})
    return x


def test_lista_y_conocidos(m):
    lista = RN.leer_lista(LISTA)
    assert lista["acme/uno"] == {"repo": "Acme/Uno", "resumen": "Hace vídeo"} and lista["acme/dos"]["repo"] == "acme/dos"
    assert "acme/viejo" in RN.conocidos(m.raiz)


def test_validar_limpia_y_exige():
    a = RN.validar(analisis("a/b"))
    assert a["partes"] == ["creacion"] and a["sistemas"] == ["mac", "linux"] and a["utilidad"] == 4
    with pytest.raises(ValueError):
        RN.validar({"titulo": "x"})


def test_funciones_en_texto_corrido_no_se_parten_en_letras():
    f = RN.validar({**analisis("a/b"), "funciones": "Lee documentos de Office. Convierte los PDF en texto\n- Exporta a Markdown"})["funciones"]
    assert f == ["Lee documentos de Office.", "Convierte los PDF en texto", "Exporta a Markdown"]
    with pytest.raises(ValueError):
        RN.validar({**analisis("a/b"), "funciones": list("Leedif")})


def test_el_titulo_dice_para_que_sirve_y_github_va_al_final(m):
    m.revisar()
    m.ciclo()
    texto, teclado = RN.pagina(0, m.raiz)
    assert "github.com" not in texto and "href" not in texto
    assert [b["text"] for b in teclado["inline_keyboard"][0]] == ["✅ Aprobar 1", "❌ Descartar 1", "🔎 Ver 1"]
    ficha = RN.detalle(RN.clave_corta("Acme/Uno"), 0, m.raiz)[0]
    assert ficha.count("href") == 1 and ficha.endswith('<a href="https://github.com/Acme/Uno">Ver en GitHub</a>')
    assert "**[" not in RN.seccion(RN.resumen(m.raiz, AHORA))


def test_usos_en_una_sola_busqueda():
    u = RN.usos(["Acme/No-Existe-" + "x1", "abhigyanpatwari/gitnexus"], RN.RAIZ)
    assert set(u) <= {"abhigyanpatwari/gitnexus"} and all(1 <= len(v) <= 5 for v in u.values())


def test_revisar_propone_lo_nuevo_y_no_repite(m):
    r = m.revisar()
    assert r == {"ok": True, "lista": 5, "por_analizar": 0, "propuestos_hoy": 2}
    repos = RN.leer_registro(m.raiz)["repos"]
    assert {k: v["estado"] for k, v in repos.items()} == {"acme/uno": "propuesto", "acme/dos": "propuesto", "acme/malo": "excluido", "acme/nada": "no-existe"}
    assert m.revisar(llamar=lambda *a: pytest.fail("no se vuelve a analizar"))["propuestos_hoy"] == 2


def test_si_el_modelo_o_github_fallan_se_repite(m):
    assert m.revisar(llamar=lambda *a: "no sé")["por_analizar"] == 3
    assert m.revisar(gh=lambda r: (0, None))["por_analizar"] == 3
    assert m.revisar()["ok"]


def test_el_director_nunca_los_aprueba_solo(m):
    m.auto()
    m.revisar()
    for _ in range(3):
        m.ciclo()
    ps = [p for p in RN._propuestas(m.raiz)[1] if RN.es_de_repos(p)]
    assert len(ps) == 2 and {p["estado"] for p in ps} == {"esperando-aprobacion"}
    assert not os.path.exists(os.path.join(m.raiz, "starseed_memory_root/olas"))
    assert len(RN.resumen(m.raiz, AHORA)["pendientes"]) == 2


def test_aprobar_registra_y_encarga_y_descartar_calla(m):
    m.auto()
    m.revisar()
    m.ciclo()
    assert RN.decidir("acme/uno", "aprobar", m.raiz).startswith("✅")
    assert RN.decidir("acme/dos", "descartar", m.raiz).startswith("❌")
    assert not RN.pendientes(m.raiz)
    antes = open(os.path.join(m.raiz, RN.REL_TANDA)).read()
    assert not RN.registrar(m.raiz, m.casa, gh, lambda *a: False)["ok"]
    assert open(os.path.join(m.raiz, RN.REL_TANDA)).read() == antes
    commits = []
    assert RN.registrar(m.raiz, m.casa, gh, lambda *a: commits.append(a) or True)["registrados"] == ["Acme/Uno"]
    (f,) = SC.leer_json(os.path.join(m.raiz, RN.REL_TANDA), {})["paquetes"]
    assert (f["id"], f["canal"], f["version_actual"], f["preinstalar"]) == ("lib-acme-uno", "releases", "v1.2", "siempre") and len(commits) == 1
    assert RN.registrar(m.raiz, m.casa, gh, lambda *a: pytest.fail("ya está"))["registrados"] == []
    cola = m.ciclo()["cola"]
    (t,) = SC.leer_json(os.path.join(m.raiz, "starseed_memory_root/olas", cola), [])
    assert t["id"].startswith("REP-") and "Acme/Uno" in t["prompt"] and len(t["archivos"]) <= 3
    assert m.ciclo()["cola"] is None


def test_deshacer(m):
    m.revisar()
    m.ciclo()
    RN.decidir("acme/uno", "descartar", m.raiz)
    assert "vuelve a esperar" in RN.decidir("acme/uno", "volver", m.raiz)
    assert len(RN.pendientes(m.raiz)) == 2


def test_la_sintesis_lo_recuerda_cada_dia_hasta_decidir(m, tmp_path):
    m.revisar()
    m.ciclo()
    r = RN.resumen(m.raiz, datetime(2027, 1, 9, 15, tzinfo=timezone.utc))
    assert "Acme/Uno" in RN.seccion(r) and "No los propongo" not in RN.seccion(r)
    assert "malware" in RN.seccion(RN.resumen(m.raiz, AHORA))
    llamadas = []
    pieza = {"opciones": [], "resumen": "Algo", "titulo": "t"}
    for repos, hay in ((r, True), ({}, False)):
        llamadas.clear()
        M.entregar("principal", HOY, pieza, lambda me, d, a=None: llamadas.append(d) or {"ok": True, "result": {"message_id": 1}}, "77",
                   SC.ajustes_defecto("principal"), "https://docs.google.com/x", repos=repos)
        todo = json.dumps(llamadas, ensure_ascii=False)
        assert ("rep:n:0" in todo) is hay and ("esperan tu decisión" in todo) is hay
    for p in ("acme/uno", "acme/dos"):
        RN.decidir(p, "descartar", m.raiz)
    assert RN.seccion(RN.resumen(m.raiz, datetime(2027, 1, 9, 15, tzinfo=timezone.utc))) == ""


def test_botones(m):
    m.revisar()
    m.ciclo()
    dichos = []

    def api(metodo, d):
        dichos.append((metodo, d))
        return {"ok": True}

    def toca(dato):
        dichos.clear()
        RN.atender({"callback_query": {"id": "1", "data": dato, "message": {"message_id": 3, "chat": {"id": 7}}}}, api, m.raiz)
        return dichos[-1]
    assert toca("rep:n:0")[0] == "sendMessage"
    metodo, d = toca("rep:p:0")
    botones = sum(d["reply_markup"]["inline_keyboard"], [])
    assert metodo == "editMessageText" and all(len(b["callback_data"].encode()) <= 64 for b in botones)
    assert "Cómo se integraría" in toca(next(b["callback_data"] for b in botones if b["callback_data"].startswith("rep:v")))[1]["text"]
    aprobar = next(b["callback_data"] for b in botones if b["callback_data"].startswith("rep:a"))
    d = toca(aprobar)[1]
    assert "aprobado" in d["text"] and "rep:u:" in json.dumps(d["reply_markup"]) and len(RN.pendientes(m.raiz)) == 1
    assert "ya estaba decidido" in toca(aprobar)[1]["text"]
    assert RN.es_propio({"message": {"text": "/repos"}}) and not RN.es_propio({"message": {"text": "/reposo"}})


def test_una_vez_al_dia_y_registro(m):
    lanzados = []

    def vez(t):
        RN._mirado["t"] = 0
        return RN.lanzar_si_toca(m.casa, m.raiz, t, lanzados.append)
    RN._mirado.update(t=0, mtime=None)
    noche = datetime(2027, 1, 2, 5, 0, tzinfo=SC.ZONA).timestamp()
    assert vez(noche) is None and vez(noche + 3700) == "revisar" and vez(noche + 3800) is None and vez(noche + 8000) == "revisar"
    SC.escribir_json(RN._casa("estado.json", m.casa), {"hecho": HOY})
    m.revisar()
    m.ciclo()
    assert vez(noche + 9000) is None
    RN.decidir("acme/uno", "aprobar", m.raiz)
    os.utime(os.path.join(m.raiz, RN.REL_PROPUESTAS), (1, 1))
    assert vez(noche + 9400) == "registrar" and vez(noche + 9500) is None


def test_accion_para_decidir():
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "acciones-de-alex.py")
    spec = importlib.util.spec_from_file_location("acciones_rep", ruta)
    A = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(A)
    assert A.accion_repos_nuevos({"pendientes": []}) is None and A.accion_repos_nuevos(None) is None
    assert "2 por decidir" in A.accion_repos_nuevos({"pendientes": [{"repo": "a/b"}, {"repo": "c/d"}]})["titulo"]
