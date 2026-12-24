# -*- coding: utf-8 -*-
"""HRV1224 · escáner de skills, instalador y last30days en la síntesis. Sin red."""
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import escaner_skills as E
import herramientas_1224 as H
import sintesis_canales_fuentes as F
import skills_1213 as S


def _informe(*hallazgos, completo=True):
    return {"execution_successful": True, "analysis_completeness": {"is_complete": completo},
            "issues": [{"severity": s, "surface": d, "match_fingerprint": "h%d" % n, "pattern": "P", "location": {"file": "a", "start_line": 1}}
                       for n, (s, d) in enumerate(hallazgos)]}


@pytest.mark.parametrize("informe,estado", [
    (_informe(), "limpia"),
    (_informe(("CRITICAL", "tests"), ("HIGH", "docs")), "limpia"),
    (_informe(("HIGH", "instructions")), "avisa"),
    (_informe(completo=False), "avisa"),
    (_informe(("CRITICAL", "code")), "frena"),
    (_informe(("CRITICAL", "instructions")), "frena"),
    (_informe(("CRITICAL", None)), "frena"),
    ({"execution_successful": False}, "sin-revisar"),
    (None, "sin-revisar"),
])
def test_decide_donde_esta_el_hallazgo(informe, estado):
    assert E.dictamen(informe)["estado"] == estado


def test_lo_aceptado_no_frena():
    assert E.dictamen(_informe(("CRITICAL", "code")), {"h0": "ejemplo revisado"})["estado"] == "limpia"


def test_solo_vuelve_a_escanear_si_la_skill_cambia(tmp_path):
    skill, veces = tmp_path / "skill", []
    skill.mkdir()
    (skill / "SKILL.md").write_text("uno")

    def escanear(c):
        veces.append(c)
        return _informe()
    for _ in range(2):
        assert E.revisar(str(skill), str(tmp_path), escanear, {})["estado"] == "limpia"
    assert len(veces) == 1
    (skill / "SKILL.md").write_text("dos")
    E.revisar(str(skill), str(tmp_path), escanear, {})
    assert len(veces) == 2


def test_sin_escaner_o_sin_tiempo_se_dice(tmp_path):
    def tarda(c):
        raise subprocess.TimeoutExpired("x", 1)
    assert "no está instalado" in E.revisar(str(tmp_path), str(tmp_path / "casa"), None, {})["motivos"][0]
    assert E.revisar(str(tmp_path), str(tmp_path / "casa"), tarda, {})["estado"] == "sin-revisar"


def test_el_plan_pierde_solo_lo_que_frena(tmp_path):
    plan, dicho = [], []
    for n in ("buena", "mala", "dudosa"):
        (tmp_path / n).mkdir()
        plan += [{"repo": "r/r", "nombre": n, "ide": i, "origen": str(tmp_path / n)} for i in ("claude", "codex")]
    estados = {"buena": "limpia", "mala": "frena", "dudosa": "sin-revisar"}
    pasan = E.filtrar_plan(plan, lambda c: {"estado": estados[os.path.basename(c)], "motivos": ["m"]}, dicho.append)
    assert [a["nombre"] for a in pasan] == ["buena", "buena", "dudosa", "dudosa"]
    assert len(dicho) == 2


def _clon_falso(tmp_path):
    """Los tres repos con la forma que tienen de verdad (solo los SKILL.md)."""
    seleccion = json.load(open(H.SELECCION, encoding="utf-8"))
    for repo, col in seleccion["colecciones"].items():
        for lista in col["candidatas_por_rol"].values():
            for c in lista:
                d = os.path.join(H.ruta_repo(repo, str(tmp_path)), c["ruta"])
                os.makedirs(d, exist_ok=True)
                open(os.path.join(d, "SKILL.md"), "w").close()
    for sobra in ("cloudflare__security-audit-skill/bench/lean", "anthropics__skills/skills/brand-guidelines"):
        d = os.path.join(H.base_repos(str(tmp_path)), sobra)
        os.makedirs(d)
        open(os.path.join(d, "SKILL.md"), "w").close()


def test_enlaza_la_lista_blanca_en_los_cuatro_agentes_y_frena_la_mala(tmp_path, monkeypatch, capsys):
    _clon_falso(tmp_path)
    monkeypatch.setattr(E.filtrar_plan, "__defaults__", (
        lambda c: {"estado": "frena" if c.endswith("xlsx") else "limpia", "motivos": ["prueba"]}, print))
    assert H.enlazar_skills(str(tmp_path)) == 0
    for ide in (".claude", ".agents", ".codex", ".hermes"):
        assert sorted(os.listdir(tmp_path / ide / "skills")) == [
            "algorithmic-art", "canvas-design", "docx", "mcp-builder", "pdf", "pptx", "security-audit", "theme-factory",
            "web-artifacts-builder", "webapp-testing"]
    assert "frena: anthropics/skills/xlsx" in capsys.readouterr().out


def test_trae_el_commit_fijo_y_no_repite(tmp_path):
    repo, ordenes = "anthropics/skills", []

    def correr(orden, tope=0):
        ordenes.append(orden)
        if "clone" in orden:
            os.makedirs(os.path.join(orden[-1], ".git"))
        en = any("checkout" in o for o in ordenes)
        return SimpleNamespace(returncode=0 if en or "clone" in orden else 128, stdout=H.REPOS[repo] + "\n" if en else "", stderr="")
    ruta = H.traer(repo, str(tmp_path), correr)
    assert ruta == H.ruta_repo(repo, str(tmp_path)) and ordenes[-2][-1] == H.REPOS[repo]
    antes = len(ordenes)
    H.traer(repo, str(tmp_path), correr)
    assert len(ordenes) == antes + 1  # solo mira en qué commit está


def test_un_fallo_no_para_las_demas(tmp_path):
    r = H.instalar(str(tmp_path), lambda o, tope=0: SimpleNamespace(returncode=1, stdout="", stderr="sin red"), skills=False)
    assert set(r) == {*H.REPOS, "skillspector"} and all(v.startswith("falló") for v in r.values())


def test_un_intento_al_dia_hasta_que_quede_y_otra_vez_al_subir_version(tmp_path, monkeypatch):
    casa = str(tmp_path)
    assert H.toca(1000.0, casa) and not H.toca(2000.0, casa) and H.toca(1000.0 + 86400, casa)
    H._anotar(casa, 5000.0, True)
    assert not H.toca(10 ** 9, casa)
    monkeypatch.setattr(H, "VERSION_ESCANER", "9.9")
    assert H.toca(10 ** 9, casa)


def test_la_maggabox_se_pide_por_la_terminal_y_solo_cuenta_como_hecha_si_ella_lo_dice(tmp_path):
    casa = str(tmp_path)
    responde = lambda **r: (lambda texto: {"resultado": r})
    assert H.toca(1000.0, casa, "-maggabox", 60) and H.toca(1000.0, casa)
    assert H.instalar_en_maggabox(casa, responde(ok=False, error="timeout")).startswith("falló")
    assert H.instalar_en_maggabox(casa, responde(ok=True, salida="{}")) == "en marcha"
    assert H.instalar_en_maggabox(casa, responde(ok=True, salida='{"ok": true, "firma": "otra"}')) == "en marcha"
    hecho = json.dumps({"ok": True, "firma": H._firma()})
    assert H.instalar_en_maggabox(casa, responde(ok=True, salida=hecho)) == "ok"
    assert not H.toca(10 ** 11, casa, "-maggabox", 60)


def test_la_orden_de_la_maggabox_la_acepta_la_terminal_entre_neuronas():
    import terminal_neuronas as T
    assert T.validar_orden(H.ORDEN_MAGGABOX) is None
    visto = {}

    def ssh(argv, input=None, **_):
        visto["entrada"] = input
        return subprocess.CompletedProcess(argv, 0, "{}", "")
    T.ejecutar_orden("maggabox", H.ORDEN_MAGGABOX, {"token": "", "de": "x", "clave": "", "seq": 0}, ejecutar=ssh, publicar=lambda t: None)
    assert visto["entrada"] == H.ORDEN_MAGGABOX
    assert subprocess.run(["bash", "-n"], input=H.ORDEN_MAGGABOX, text=True).returncode == 0


def _last30days(monkeypatch, tmp_path, salida, visto=None):
    monkeypatch.setattr(H, "traer", lambda repo, casa=None: str(tmp_path))

    def correr(orden, **kw):
        if visto is not None:
            visto.update(kw, orden=orden)
        return SimpleNamespace(returncode=0, stdout=json.dumps(salida), stderr="")
    return F.comunidad("motion design", correr, str(tmp_path))


def test_comunidad_da_enlaces_y_no_lleva_claves(monkeypatch, tmp_path):
    clave = "_".join(("PRUEBA", "CLAVE"))
    monkeypatch.setenv(clave, "valor")
    visto = {}
    r = _last30days(monkeypatch, tmp_path, {"source_status": {"reddit": "ok"}, "results": [
        {"title": "T", "url": "https://r.org/1", "source": "reddit", "summary": "<b>s</b>", "published_at": "2026-12-20", "engagement": {"score": 3, "comments": 2}},
        {"title": "sin enlace", "url": None}]}, visto)
    assert [x["enlace"] for x in r] == ["https://r.org/1"] and r[0]["reacciones"] == 5 and "<b>" not in r[0]["resumen"]
    assert clave not in visto["env"] and visto["env"]["HOME"].startswith(str(tmp_path))
    assert visto["env"]["LAST30DAYS_SKIP_KEYCHAIN"] == "1" and "--no-browser-cookies" in visto["orden"]


def test_comunidad_distingue_nada_nuevo_de_nadie_contesto(monkeypatch, tmp_path):
    assert _last30days(monkeypatch, tmp_path, {"source_status": {"reddit": "no-results", "hackernews": "timeout"}, "results": []}) == []
    with pytest.raises(RuntimeError):
        _last30days(monkeypatch, tmp_path, {"source_status": {"reddit": "unreachable", "hackernews": "auth-failed"}, "results": []})


def test_la_sintesis_de_diseno_la_usa_y_sobrevive_sin_ella(tmp_path):
    def nada(url):
        raise OSError("sin red")
    ahora = datetime(2026, 12, 24, 14, tzinfo=timezone.utc)
    pedido = []
    ctx = F.reunir("audiovisual", ahora, str(tmp_path), nada, mes=lambda q: pedido.append(q) or [{"titulo": "T", "enlace": "https://r.org/1"}])
    assert pedido == ["motion design"] and "https://r.org/1" in F.enlaces(ctx)

    def rota(q):
        raise RuntimeError("no")
    ctx = F.reunir("audiovisual", ahora, str(tmp_path), nada, mes=rota)
    assert any("comunidad_del_mes" in f for f in ctx["faltan"])
