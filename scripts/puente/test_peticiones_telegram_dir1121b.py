"""DIR1121B → CAN1201G: un encargo ya no se degrada a NotebookLM ni a una respuesta libre, ni depende de los «clientes»
del productor: va al buzón de la dirección audiovisual de MetaGenesis y se contesta con UNA tarjeta («📝 Entendí…»)."""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import canal_direccion as CD  # noqa: E402
import peticiones_telegram as mod  # noqa: E402


def _preparar(monkeypatch, plan, tmp_path):
    dichos, hechos = [], []
    monkeypatch.setattr(CD, "BUZON", str(tmp_path / "buzon.jsonl"))
    monkeypatch.setattr(mod, "actualizar", lambda pid, **c: hechos.append(("actualizar", c)))
    monkeypatch.setattr(mod, "decir", lambda t, *a, **k: dichos.append(t))
    monkeypatch.setattr(mod, "interpretar", lambda texto, excluir_id=None: plan)
    monkeypatch.setattr(mod, "hacer_notebooklm", lambda p, pl: hechos.append(("notebooklm", pl["tipo"])))
    monkeypatch.setattr(mod, "responder", lambda p: hechos.append(("responder", None)))
    monkeypatch.setattr(mod, "ejecutar_encargo", lambda *a, **k: hechos.append(("productor", None)))
    monkeypatch.setattr(mod, "_reportar_peticion_fallida", lambda *a, **k: hechos.append(("fallida", a)))
    return dichos, hechos


def _estados(hechos):
    return [c.get("estado") for n, c in hechos if n == "actualizar" and isinstance(c, dict) and c.get("estado")]


def _buzon(tmp_path):
    ruta = tmp_path / "buzon.jsonl"
    return [json.loads(l) for l in ruta.read_text().splitlines()] if ruta.exists() else []


def test_encargo_con_artefactos_va_a_la_direccion_y_no_a_notebooklm(monkeypatch, tmp_path):
    plan = {"tipo": "encargo", "fuente": "ultima_sintesis", "artefactos": [{"tipo": "report", "indicaciones": ""}]}
    dichos, hechos = _preparar(monkeypatch, plan, tmp_path)
    monkeypatch.setattr(mod, "_clientes_de_encargo", lambda: None)
    mod.atender({"id": 1, "texto": "se aprueba el desarrollo del #4 con MetaGenesis", "intentos": 0})
    assert not [h for h in hechos if h[0] in ("notebooklm", "responder", "productor", "fallida")]
    assert _estados(hechos)[-1] == "en_direccion"
    assert len(dichos) == 1 and dichos[0].startswith("📝 Entendí")
    assert _buzon(tmp_path)[0]["analisis"]["casos"] == [4]


def test_encargo_sin_artefactos_tampoco_se_responde_en_libre(monkeypatch, tmp_path):
    dichos, hechos = _preparar(monkeypatch, {"tipo": "encargo", "fuente": "cuaderno", "artefactos": []}, tmp_path)
    monkeypatch.setattr(mod, "_clientes_de_encargo", lambda: None)
    mod.atender({"id": 2, "texto": "desarrolla los guiones", "intentos": 0})
    assert ("responder", None) not in hechos and _estados(hechos)[-1] == "en_direccion"
    assert len(_buzon(tmp_path)) == 1


def test_con_clientes_tampoco_usa_el_productor_de_notebooklm(monkeypatch, tmp_path):
    dichos, hechos = _preparar(monkeypatch, {"tipo": "encargo", "fuente": "cuaderno", "artefactos": []}, tmp_path)
    monkeypatch.setattr(mod, "_clientes_de_encargo", lambda: (object(), object()))
    mod.atender({"id": 4, "texto": "encargo grande", "intentos": 0})
    assert ("productor", None) not in hechos
    assert _estados(hechos)[-1] == "en_direccion"


def test_una_pregunta_sigue_respondiendose(monkeypatch, tmp_path):
    dichos, hechos = _preparar(monkeypatch, {"tipo": "respuesta", "fuente": "cuaderno", "artefactos": []}, tmp_path)
    mod.atender({"id": 5, "texto": "¿cómo va el #4?", "intentos": 0})
    assert ("responder", None) in hechos and _estados(hechos)[-1] == "hecha"
    assert _buzon(tmp_path) == []


def test_los_clientes_nunca_son_las_funciones_sueltas():
    clientes = mod._clientes_de_encargo()
    if clientes is not None:
        nb_c, drive_c = clientes
        assert callable(getattr(drive_c, "doc", None)) and callable(getattr(drive_c, "carpeta", None))
        assert callable(getattr(nb_c, "create", None))
