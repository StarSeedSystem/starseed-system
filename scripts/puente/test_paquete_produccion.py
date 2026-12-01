#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de paquete_produccion.py (HGF1129E + PRO1130A).

Drive, SSH y CLI son falsos: nada sale de la carpeta temporal y no se genera
nada en Higgsfield. Se comprueba la estructura del paquete (10 etapas), las
etapas de alcance (4), la aprobación solo humana, la puerta de las etapas
01-05 antes de Higgsfield (07), la subida de bocetos y la nueva función
crear_proyecto().
"""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paquete_produccion as pp
import produccion_estructura as pe

AHORA = datetime(2026, 11, 29, 10, 0, tzinfo=timezone.utc)


class DriveFalso:
    """Drive en memoria: reutiliza carpetas existentes y apunta lo creado."""

    def __init__(self, existentes=None):
        self.existentes = dict(existentes or {})
        self.creadas = []
        self.textos = []
        self._n = 0

    def _id(self):
        self._n += 1
        return "id-%d" % self._n

    def buscar(self, nombre, padre=None):
        return self.existentes.get((nombre, padre))

    def crear_carpeta(self, nombre, padre=None):
        ident = self._id()
        self.existentes[(nombre, padre)] = ident
        self.creadas.append((nombre, padre))
        return ident

    def crear_texto(self, nombre, contenido, padre=None):
        ident = self._id()
        self.textos.append((nombre, contenido, padre))
        return ident


def _ssh_que_apunta(registro):
    def ssh(argv):
        registro.append(argv)
        return {"codigo": 0, "stdout": "", "stderr": ""}
    return ssh


def _cli_falso(registro):
    def lanzar(argv):
        registro.append(argv)
        if "upload" in argv:
            return {"codigo": 0, "stdout": json.dumps({"id": "asset-%d" % len(registro)}), "stderr": ""}
        if "project" in argv and "create" in argv:
            return {"codigo": 0, "stdout": json.dumps({"id": "hf-proj-123"}), "stderr": ""}
        return {"codigo": 0, "stdout": "{}", "stderr": ""}
    return lanzar


def _entorno(tmp_path, proyectos=None):
    base = tmp_path / "paquetes"
    ruta = tmp_path / "proyectos.json"
    # Proyecto con número y categoría para las nuevas pruebas
    datos = proyectos if proyectos is not None else {
        "1-3": {
            "folder_name": "#3 · Película Demo",
            "project_id": "p-123",
            "numero": "3",
            "categoria": "1",
            "tipo": "pelicula",
            "origen": "test",
        }
    }
    ruta.write_text(json.dumps({"proyectos": datos}), encoding="utf-8")
    return base, ruta


def _paquete(base, clave="1-3"):
    return json.loads((base / ("%s.json" % clave)).read_text(encoding="utf-8"))


def _crear(tmp_path, drive=None, ssh=None, clave="1-3"):
    base, ruta = _entorno(tmp_path)
    registro = []
    r = pp.crear(clave, drive=drive or DriveFalso(), ssh=ssh or _ssh_que_apunta(registro),
                 ruta_proyectos=ruta, base=base, ahora=AHORA)
    return r, base, registro


def test_crear_arma_10_etapas_y_escenas(tmp_path):
    drive = DriveFalso()
    r, base, _registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    paquete = _paquete(base)
    # 10 etapas: 00 a 09
    assert list(paquete["etapas"].keys()) == ["00", "01", "02", "03", "04", "05", "06", "07", "08", "09"]
    assert all(e["estado"] == "borrador" for e in paquete["etapas"].values())
    assert paquete["higgsfield"]["project_id"] == "p-123"
    assert paquete["numero_proyecto"] == "3"
    # Carpetas locales creadas (sin 00 que va en raíz)
    for carpeta in ["01 Guion", "02 Storyboard", "03 Plan de escenas", "04 Bocetos Blender",
                    "05 Referencias", "06 Assets", "07 Higgsfield", "08 Montaje y finales",
                    "09 Publicación y difusión", "00 Ficha y plan"]:
        assert (base / "1-3" / carpeta).is_dir(), f"Falta carpeta {carpeta}"
    # Carpetas en Drive creadas
    drive_carpetas = [n for n, _p in drive.creadas]
    for carpeta in ["01 Guion", "02 Storyboard", "03 Plan de escenas", "04 Bocetos Blender",
                    "05 Referencias", "06 Assets", "07 Higgsfield", "08 Montaje y finales",
                    "09 Publicación y difusión"]:
        assert any(carpeta in c for c in drive_carpetas), f"Drive falta {carpeta}"
    # escenas.json
    escenas = json.loads((base / "1-3" / "02 Escenas" / "escenas.json").read_text(encoding="utf-8"))
    assert escenas["esquema"] == pp.CAMPOS_ESCENA
    assert escenas["escenas"] == []


def test_crear_proyecto_alcance_tiene_4_etapas(tmp_path):
    """Proyecto #10 (alcance) usa ETAPAS_ALCANCE (4 etapas)."""
    base = tmp_path / "paquetes"
    ruta = tmp_path / "proyectos.json"
    ruta.write_text(json.dumps({"proyectos": {
        "5-10": {"folder_name": "#10 · Alcance", "project_id": "p-999", "numero": "10",
                 "categoria": "5", "tipo": "alcance", "origen": "test"}
    }}), encoding="utf-8")
    drive = DriveFalso()
    registro = []
    r = pp.crear("5-10", drive=drive, ssh=_ssh_que_apunta(registro),
                 ruta_proyectos=ruta, base=base, ahora=AHORA)
    assert r["ok"]
    paquete = json.loads((base / "5-10.json").read_text(encoding="utf-8"))
    assert list(paquete["etapas"].keys()) == ["00", "01", "02", "03"]
    assert paquete["numero_proyecto"] == "10"
    # No hay escenas.json en alcance
    assert not (base / "5-10" / "02 Escenas").exists()


def test_crear_reutiliza_la_carpeta_del_video(tmp_path):
    drive = DriveFalso({("#3 · Película Demo", "id-3"): "carpeta-demo"})
    r, _base, _registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    assert ("#3 · Película Demo", "id-3") not in drive.creadas
    assert r["paquete"]["drive"]["carpeta_id"] == "carpeta-demo"


def test_crear_prepara_almacen_nueva_ruta_y_enlace_en_drive(tmp_path):
    drive = DriveFalso()
    r, _base, registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    # Verificar que SSH recibió la ruta nueva (capas_privadas)
    planos = [arg for argv in registro for arg in argv]
    assert any("capas_privadas/maggasukha/produccion-starseed" in arg for arg in planos), planos
    # Verificar que se escribió el enlace en Drive
    assert any("capas_privadas/maggasukha/produccion-starseed" in c for _n, c, _p in drive.textos)


def test_crear_copia_paquete_en_drive_carpeta_higgsfield(tmp_path):
    drive = DriveFalso()
    r, _base, _registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    # paquete.json se sube a la carpeta Higgsfield (07 Higgsfield)
    carpeta_07 = r["paquete"]["drive"]["carpetas"].get("07 Higgsfield")
    assert carpeta_07, "Falta carpeta 07 Higgsfield en Drive"
    assert any(n == "paquete.json" and p == carpeta_07 for n, _c, p in drive.textos)


def test_crear_sin_clave_devuelve_motivo(tmp_path):
    base, ruta = _entorno(tmp_path, proyectos={})
    r = pp.crear("demo", drive=DriveFalso(), ssh=lambda a: {"codigo": 0},
                 ruta_proyectos=ruta, base=base, ahora=AHORA)
    assert not r["ok"] and "proyectos.json" in r["motivo"]


def test_estado_resume_10_etapas(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    r = pp.estado("1-3", base=base)
    assert r["ok"] and len(r["etapas"]) == 10
    assert r["aprobadas"] == [] and r["siguiente"] == "00"
    assert not pp.estado("otra", base=base)["ok"]


def test_validar_paquete_recien_creado(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    r = pp.validar("1-3", base=base)
    assert r["ok"] and r["problemas"] == []


def test_validar_detecta_estado_invalido(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    paquete = _paquete(base)
    paquete["etapas"]["00"]["estado"] = "inventado"
    (base / "1-3.json").write_text(json.dumps(paquete), encoding="utf-8")
    r = pp.validar("1-3", base=base)
    assert not r["ok"] and any("estado inválido" in p for p in r["problemas"])


def test_validar_detecta_escena_incompleta(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    escenas = {"version": 1, "clave": "1-3", "esquema": pp.CAMPOS_ESCENA,
               "escenas": [{"plano": "general"}]}
    (base / "1-3" / "02 Escenas" / "escenas.json").write_text(json.dumps(escenas), encoding="utf-8")
    r = pp.validar("1-3", base=base)
    assert not r["ok"] and any("sin campos" in p for p in r["problemas"])


def test_aprobar_solo_una_persona(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    assert not pp.aprobar("1-3", "01", "agente-opencode", base=base, ahora=AHORA)["ok"]
    assert not pp.aprobar("1-3", "01", "", base=base, ahora=AHORA)["ok"]
    r = pp.aprobar("1-3", "01", "Maggasukha", base=base, ahora=AHORA)
    assert r["ok"]
    etapa = _paquete(base)["etapas"]["01"]
    assert etapa["estado"] == "aprobado"
    assert etapa["aprobador"] == "Maggasukha"
    assert etapa["fecha"] == AHORA.isoformat()


def test_validar_no_aprueba_higgsfield_sin_etapas_01_a_05(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    paquete = _paquete(base)
    # Etapa 07 = Higgsfield
    paquete["etapas"]["07"].update({"estado": "aprobado", "aprobador": "Maggasukha", "fecha": AHORA.isoformat()})
    (base / "1-3.json").write_text(json.dumps(paquete), encoding="utf-8")
    r = pp.validar("1-3", base=base)
    assert not r["ok"] and any("etapas 01-05" in p for p in r["problemas"])


def _frames(base, clave="1-3"):
    carpeta = base / clave / "04 Bocetos Blender"
    carpeta.mkdir(parents=True, exist_ok=True)
    (carpeta / "frame_001.png").write_bytes(b"png")
    (carpeta / "frame_002.jpg").write_bytes(b"jpg")
    (carpeta / "nota.txt").write_text("no es fotograma", encoding="utf-8")


def test_subir_bocetos_solo_fotogramas_y_sin_generar(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    _frames(base)
    registro = []
    r = pp.subir_bocetos("1-3", lanzar=_cli_falso(registro), base=base)
    assert r["ok"] and sorted(r["subidos"]) == ["frame_001.png", "frame_002.jpg"]
    # upload create + project assets add por cada foto = 4 llamadas
    assert len(registro) == 4
    assert all("generate" not in argv for argv in registro)
    assert any(argv[:3] == ["higgsfield", "upload", "create"] for argv in registro)
    assert any(argv[:4] == ["higgsfield", "project", "assets", "add"] for argv in registro)
    altas = [argv for argv in registro if argv[:4] == ["higgsfield", "project", "assets", "add"]]
    assert all("p-123" in argv for argv in altas)
    assert all("00 Bocetos Blender" in argv for argv in altas)


def test_subir_bocetos_no_repite(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    _frames(base)
    pp.subir_bocetos("1-3", lanzar=_cli_falso([]), base=base)
    registro = []
    r = pp.subir_bocetos("1-3", lanzar=_cli_falso(registro), base=base)
    assert r["ok"] and r["subidos"] == [] and registro == []


def test_subir_bocetos_sin_fotogramas(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    r = pp.subir_bocetos("1-3", lanzar=_cli_falso([]), base=base)
    assert r["ok"] and r["subidos"] == [] and "no hay fotogramas" in r["motivo"]


def test_subir_bocetos_sin_paquete(tmp_path):
    base, _ruta = _entorno(tmp_path)
    r = pp.subir_bocetos("1-3", lanzar=_cli_falso([]), base=base)
    assert not r["ok"]


def test_subir_bocetos_registra_fallo_sin_reintentar(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    _frames(base)
    registro = []

    def lanzar(argv):
        registro.append(argv)
        return {"codigo": 2, "stdout": "", "stderr": "sin sesión"}

    r = pp.subir_bocetos("1-3", lanzar=lanzar, base=base)
    assert not r["ok"] and len(r["fallos"]) == 2
    assert len(registro) == 2  # solo upload create, no reintenta project assets add
    assert _paquete(base)["bocetos_subidos"] == []


# --- Pruebas de crear_proyecto() ---

def test_crear_proyecto_asigna_numero_crea_arbol_ficha_tarjeta(tmp_path):
    """crear_proyecto() hace todo de una vez: número, Drive, Maggabox, Higgsfield, ficha, tarjeta."""
    base = tmp_path / "paquetes"
    ruta = tmp_path / "proyectos.json"
    # Categoría 1 (Películas) ya tiene proyectos 3,4,6,7 → siguiente es 8
    # Sembrar proyectos.json con los proyectos existentes de la taxonomía
    proyectos_existentes = {
        "1-3": {"numero": "3", "categoria": "1"},
        "1-4": {"numero": "4", "categoria": "1"},
        "1-6": {"numero": "6", "categoria": "1"},
        "1-7": {"numero": "7", "categoria": "1"},
    }
    ruta.write_text(json.dumps({"proyectos": proyectos_existentes}), encoding="utf-8")

    drive = DriveFalso()
    registro_ssh = []
    registro_cli = []

    r = pp.crear_proyecto(
        nombre="Nueva Película",
        tipo="pelicula",
        categoria="Películas y ensayos",
        origen="banco de ideas",
        drive=drive,
        ssh=_ssh_que_apunta(registro_ssh),
        higgsfield_cli=_cli_falso(registro_cli),
        base=base,
        ahora=AHORA,
        ruta_proyectos=ruta,
    )

    assert r["ok"], r.get("motivo")
    assert r["caso"] == "#8"
    assert r["nombre"] == "#8 · Nueva Película"
    assert r["project_id_higgsfield"] == "hf-proj-123"
    assert "ficha" in r and "Ficha y plan" in r["ficha"]
    assert "tarjeta_canal" in r and "🎬 <b>#8 · Nueva Película</b>" in r["tarjeta_canal"]
    assert "paquete" in r
    assert "drive_carpeta_id" in r
    assert "maggabox_ruta" in r

    # Verificar que se creó la ficha local
    ficha_path = Path(r["ficha_path"])
    assert ficha_path.exists()
    ficha_content = ficha_path.read_text(encoding="utf-8")
    assert "#8 · Nueva Película" in ficha_content
    assert "Películas y ensayos" in ficha_content

    # Verificar que se escribió en proyectos.json
    proyectos = json.loads(ruta.read_text(encoding="utf-8"))
    assert "1-8" in proyectos.get("proyectos", {})
    assert proyectos["proyectos"]["1-8"]["project_id"] == "hf-proj-123"
    assert proyectos["proyectos"]["1-8"]["numero"] == "8"


def test_crear_proyecto_categoria_no_reconocida_falla(tmp_path):
    base = tmp_path / "paquetes"
    ruta = tmp_path / "proyectos.json"
    ruta.write_text(json.dumps({"proyectos": {}}), encoding="utf-8")

    r = pp.crear_proyecto(
        nombre="Test",
        tipo="test",
        categoria="Categoría Inexistente",
        origen="test",
        drive=DriveFalso(),
        ssh=lambda a: {"codigo": 0},
        higgsfield_cli=lambda a: {"codigo": 0, "stdout": '{"id": "x"}'},
        base=base,
        ahora=AHORA,
    )
    assert not r["ok"]
    assert "categoría no reconocida" in r["motivo"]


def test_crear_proyecto_higgsfield_falla_si_cli_falla(tmp_path):
    base = tmp_path / "paquetes"
    ruta = tmp_path / "proyectos.json"
    ruta.write_text(json.dumps({"proyectos": {}}), encoding="utf-8")

    def cli_falla(argv):
        return {"codigo": 1, "stdout": "", "stderr": "auth required"}

    r = pp.crear_proyecto(
        nombre="Test",
        tipo="test",
        categoria="Películas y ensayos",
        origen="test",
        drive=DriveFalso(),
        ssh=lambda a: {"codigo": 0},
        higgsfield_cli=cli_falla,
        base=base,
        ahora=AHORA,
    )
    assert not r["ok"]
    assert "Higgsfield" in r["motivo"]


def test_crear_proyecto_higgsfield_crea_proyecto(tmp_path):
    """crear_proyecto_higgsfield crea proyecto y devuelve id."""
    registro = []
    r = pp.crear_proyecto_higgsfield("Test Project", lanzar=_cli_falso(registro))
    assert r["ok"]
    assert r["project_id"] == "hf-proj-123"
    assert any("project" in argv and "create" in argv for argv in registro)


def test_generar_ficha_inicial_contiene_campos_requeridos():
    ficha = pp.generar_ficha_inicial("3", "#3 · Test", "Películas y ensayos", "hf-123", AHORA)
    assert "#3 · Test" in ficha
    assert "Películas y ensayos" in ficha
    assert "hf-123" in ficha
    assert "Guion profesional" in ficha
    assert "MAGI-2" in ficha
    assert "Criterios de calidad" in ficha
    assert "Archivos y enlaces" in ficha


def test_crear_tarjeta_canal_formato_html():
    tarjeta = pp.crear_tarjeta_canal("3", "#3 · Test", "Idea", "Guion profesional")
    assert "🎬 <b>#3 · Test</b>" in tarjeta
    assert "<b>Fase:</b> Idea" in tarjeta
    assert "<b>Siguiente:</b> Guion profesional" in tarjeta
    assert "[📄 Ver]" in tarjeta
    assert "[✅ Adelante]" in tarjeta


def test_main_crear_proyecto(capsys, tmp_path):
    base = tmp_path / "paquetes"
    ruta = tmp_path / "proyectos.json"
    # Sembrar con proyectos 1 y 2 para que el siguiente sea 3
    proyectos_existentes = {
        "1-1": {"numero": "1", "categoria": "1"},
        "1-2": {"numero": "2", "categoria": "1"},
    }
    ruta.write_text(json.dumps({"proyectos": proyectos_existentes}), encoding="utf-8")

    with patch("paquete_produccion.Drive") as mock_drive_cls:
        mock_drive = DriveFalso()
        mock_drive_cls.desde_entorno.return_value = mock_drive
        with patch("paquete_produccion._ssh", side_effect=_ssh_que_apunta([])):
            with patch("paquete_produccion._lanzar", side_effect=_cli_falso([])):
                with patch("paquete_produccion._proyectos_path", return_value=ruta):
                    pp.main(["crear-proyecto", "Mi Película", "pelicula", "Películas y ensayos", "banco"])

    out = capsys.readouterr().out
    data = json.loads(out)
    assert data["ok"]
    assert data["caso"] == "#3"  # Primer proyecto en cat 1


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])