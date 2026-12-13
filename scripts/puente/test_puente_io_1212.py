"""DIR1212G: lecturas y escrituras JSON con una sola semántica."""
import json
import os
import sys
from pathlib import Path

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import puente_io as IO  # noqa: E402


def test_mirar_devuelve_el_json_si_se_puede_leer(tmp_path):
    ruta = tmp_path / "estado.json"
    ruta.write_text(json.dumps({"estado": "listo"}), encoding="utf-8")

    assert IO.leer_para_mirar(ruta, {"estado": "fallo"}) == {"estado": "listo"}


def test_leer_para_escribir_falla_con_error_propio_si_el_json_no_se_puede_leer(tmp_path):
    ruta = tmp_path / "estado.json"
    ruta.write_text("{roto", encoding="utf-8")

    with pytest.raises(IO.ErrorLecturaJSON):
        IO.leer_para_escribir(ruta)


def test_escribir_atomico_reemplaza_el_json_y_no_deja_temporales(tmp_path):
    ruta = tmp_path / "estado.json"

    IO.escribir_atomico(ruta, {"texto": "á"})

    assert json.loads(ruta.read_text(encoding="utf-8")) == {"texto": "á"}
    assert list(tmp_path.iterdir()) == [ruta]


def test_mirar_devuelve_el_defecto_si_falta_o_el_json_esta_roto(tmp_path):
    defecto = {"estado": "fallo"}
    ruta = tmp_path / "estado.json"
    ruta.write_text("{roto", encoding="utf-8")

    assert IO.leer_para_mirar(ruta, defecto) is defecto
    assert IO.leer_para_mirar(tmp_path / "ausente.json", defecto) is defecto


def test_leer_para_escribir_devuelve_el_json_y_aborta_si_falta(tmp_path):
    ruta = tmp_path / "estado.json"
    ruta.write_text('{"estado": "listo"}', encoding="utf-8")

    assert IO.leer_para_escribir(ruta) == {"estado": "listo"}
    with pytest.raises(IO.ErrorLecturaJSON):
        IO.leer_para_escribir(tmp_path / "ausente.json")


def test_escribir_atomico_no_pisa_el_destino_si_los_datos_no_son_json(tmp_path):
    ruta = tmp_path / "estado.json"
    ruta.write_text('{"antes": 1}', encoding="utf-8")

    with pytest.raises(TypeError):
        IO.escribir_atomico(ruta, {"invalido": object()})

    assert json.loads(ruta.read_text(encoding="utf-8")) == {"antes": 1}
    assert list(tmp_path.iterdir()) == [ruta]


def test_el_temporal_lleva_el_pid_y_es_distinto_en_cada_escritura(tmp_path, monkeypatch):
    temporales = []
    reemplazar = IO.os.replace

    def registrar(origen, destino):
        temporales.append(Path(origen).name)
        return reemplazar(origen, destino)

    monkeypatch.setattr(IO.os, "replace", registrar)
    IO.escribir_atomico(tmp_path / "uno.json", {"n": 1})
    IO.escribir_atomico(tmp_path / "dos.json", {"n": 2})

    assert temporales[0] != temporales[1]
    assert all("-%d-" % os.getpid() in nombre for nombre in temporales)
