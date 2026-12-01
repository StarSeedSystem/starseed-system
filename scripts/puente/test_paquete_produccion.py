#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de paquete_produccion.py (HGF1129E + PRO1130A).

Drive, SSH, CLI y canal son falsos: nada sale de la carpeta temporal y no se
genera nada en Higgsfield. Se comprueba la taxonomía de Producción StarSeed
(10 etapas y 4 de alcance), la ruta nueva de la Maggabox, la aprobación solo
humana, la puerta de las etapas 1 a 5, la subida de bocetos y crear_proyecto()
idempotente (número, árbol, vínculo, ficha inicial y tarjeta 🎬).
"""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paquete_produccion as pp
import produccion_estructura as pe

AHORA = datetime(2026, 11, 29, 10, 0, tzinfo=timezone.utc)
CATEGORIA_1 = "1 · Películas y ensayos"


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


def _entorno(tmp_path, proyectos=None):
    base = tmp_path / "paquetes"
    ruta = tmp_path / "proyectos.json"
    datos = proyectos if proyectos is not None else {
        "demo": {"nombre": "Demo", "folder_name": "#03 · Demo", "project_id": "p-123",
                 "numero": 3, "categoria": 1, "tipo": "pelicula", "origen": "prueba"},
    }
    ruta.write_text(json.dumps({"proyectos": datos}), encoding="utf-8")
    return base, ruta


def _ssh_que_apunta(registro):
    def ssh(argv):
        registro.append(argv)
        return {"codigo": 0, "stdout": "", "stderr": ""}
    return ssh


def _cli_falso(registro):
    def lanzar(argv):
        registro.append(argv)
        if "upload" in argv:
            return {"codigo": 0, "stdout": json.dumps({"id": "asset-%d" % len(registro)}),
                    "stderr": ""}
        if "project" in argv and "create" in argv:
            return {"codigo": 0, "stdout": json.dumps({"id": "hf-proj-123"}), "stderr": ""}
        return {"codigo": 0, "stdout": "{}", "stderr": ""}
    return lanzar


def _paquete(base, clave="demo"):
    return json.loads((base / ("%s.json" % clave)).read_text(encoding="utf-8"))


def _crear(tmp_path, drive=None, ssh=None):
    base, ruta = _entorno(tmp_path)
    registro = []
    r = pp.crear("demo", drive=drive or DriveFalso(), ssh=ssh or _ssh_que_apunta(registro),
                 ruta_proyectos=ruta, base=base, ahora=AHORA)
    return r, base, registro


def _estructura(tmp_path, proyectos=None):
    ruta = tmp_path / "estructura.json"
    estructura = pe.estructura_inicial(AHORA)
    estructura["proyectos"] = dict(proyectos or {})
    pe.guardar_estructura(estructura, ruta)
    return ruta


def test_crear_arma_diez_etapas_y_escenas(tmp_path):
    drive = DriveFalso()
    r, base, _registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    paquete = _paquete(base)
    assert list(paquete["etapas"]) == [str(n) for n in range(10)]
    assert all(e["estado"] == "borrador" for e in paquete["etapas"].values())
    assert paquete["higgsfield"]["project_id"] == "p-123"
    assert paquete["categoria"] == 1
    assert paquete["numero"] == 3
    for carpeta in pp.CARPETAS:
        assert (base / "demo" / carpeta).is_dir()
        assert any(nombre == carpeta for nombre, _padre in drive.creadas)
    escenas = json.loads((base / "demo" / "03 Plan de escenas" / "escenas.json")
                         .read_text(encoding="utf-8"))
    assert escenas["esquema"] == pp.CAMPOS_ESCENA
    assert escenas["escenas"] == []


def test_crear_proyecto_de_alcance_tiene_cuatro_etapas_y_sin_escenas(tmp_path):
    base, ruta = _entorno(tmp_path, proyectos={
        "alcance": {"nombre": "Alcance", "folder_name": "#10 · Alcance",
                    "project_id": "p-999", "numero": 10, "categoria": 5,
                    "tipo": "alcance", "origen": "prueba"},
    })
    drive = DriveFalso()
    r = pp.crear("alcance", drive=drive, ssh=_ssh_que_apunta([]),
                 ruta_proyectos=ruta, base=base, ahora=AHORA)
    assert r["ok"]
    paquete = _paquete(base, "alcance")
    assert list(paquete["etapas"]) == ["0", "1", "2", "3"]
    assert paquete["etapas"]["3"]["carpeta"] == "03 Respuestas y seguimiento"
    assert paquete["escenas"] == ""
    assert not (base / "alcance" / "03 Plan de escenas").exists()
    assert pp.validar("alcance", base=base)["ok"]


def test_crear_reutiliza_la_carpeta_del_proyecto(tmp_path):
    existentes = {
        (pe.NOMBRE_RAIZ, None): "raiz",
        (CATEGORIA_1, "raiz"): "cat-1",
        ("#03 · Demo", "cat-1"): "carpeta-demo",
    }
    drive = DriveFalso(existentes)
    r, _base, _registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    assert ("#03 · Demo", "cat-1") not in drive.creadas
    assert r["paquete"]["drive"]["carpeta_id"] == "carpeta-demo"


def test_crear_prepara_almacen_en_la_capa_personal_y_enlace(tmp_path):
    drive = DriveFalso()
    r, _base, registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    nueva = ("StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/"
             "1 · Películas y ensayos/#03 · Demo")
    vieja = "StarSeed-almacen/pesados/produccion/demo"
    planos = [arg for argv in registro for arg in argv]
    assert any(nueva in arg for arg in planos)
    assert any(vieja in arg for arg in planos)
    assert any(nueva in c for _n, c, _p in drive.textos)


def test_crear_copia_paquete_en_drive(tmp_path):
    drive = DriveFalso()
    r, _base, _registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    carpeta_07 = r["paquete"]["drive"]["carpetas"]["07 Higgsfield"]
    assert any(n == "paquete.json" and p == carpeta_07 for n, _c, p in drive.textos)


def test_crear_sin_clave_devuelve_motivo(tmp_path):
    base, ruta = _entorno(tmp_path, proyectos={})
    r = pp.crear("demo", drive=DriveFalso(), ssh=lambda a: {"codigo": 0},
                 ruta_proyectos=ruta, base=base, ahora=AHORA)
    assert not r["ok"] and "proyectos.json" in r["motivo"]


def test_estado_resume_las_etapas(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    r = pp.estado("demo", base=base)
    assert r["ok"] and len(r["etapas"]) == 10
    assert r["aprobadas"] == [] and r["siguiente"] == "0"
    assert not pp.estado("otra", base=base)["ok"]


def test_validar_paquete_recien_creado(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    r = pp.validar("demo", base=base)
    assert r["ok"] and r["problemas"] == []


def test_validar_detecta_estado_invalido(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    paquete = _paquete(base)
    paquete["etapas"]["0"]["estado"] = "inventado"
    (base / "demo.json").write_text(json.dumps(paquete), encoding="utf-8")
    r = pp.validar("demo", base=base)
    assert not r["ok"] and any("estado inválido" in p for p in r["problemas"])


def test_validar_detecta_escena_incompleta(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    escenas = {"version": 1, "clave": "demo", "esquema": pp.CAMPOS_ESCENA,
               "escenas": [{"plano": "general"}]}
    (base / "demo" / "03 Plan de escenas" / "escenas.json").write_text(
        json.dumps(escenas), encoding="utf-8")
    r = pp.validar("demo", base=base)
    assert not r["ok"] and any("sin campos" in p for p in r["problemas"])


def test_aprobar_solo_una_persona(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    assert not pp.aprobar("demo", "1", "agente-opencode", base=base, ahora=AHORA)["ok"]
    assert not pp.aprobar("demo", "1", "", base=base, ahora=AHORA)["ok"]
    r = pp.aprobar("demo", "1", "Maggasukha", base=base, ahora=AHORA)
    assert r["ok"]
    etapa = _paquete(base)["etapas"]["1"]
    assert etapa["estado"] == "aprobado"
    assert etapa["aprobador"] == "Maggasukha"
    assert etapa["fecha"] == AHORA.isoformat()


def test_validar_no_aprueba_higgsfield_sin_las_etapas_1_a_5(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    paquete = _paquete(base)
    paquete["etapas"]["7"].update({"estado": "aprobado", "aprobador": "Maggasukha",
                                   "fecha": AHORA.isoformat()})
    (base / "demo.json").write_text(json.dumps(paquete), encoding="utf-8")
    r = pp.validar("demo", base=base)
    assert not r["ok"] and any("etapas 1 a 5" in p for p in r["problemas"])


def _frames(base):
    carpeta = base / "demo" / "04 Bocetos Blender"
    (carpeta / "frame_001.png").write_bytes(b"png")
    (carpeta / "frame_002.jpg").write_bytes(b"jpg")
    (carpeta / "nota.txt").write_text("no es fotograma", encoding="utf-8")


def test_subir_bocetos_solo_fotogramas_y_sin_generar(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    _frames(base)
    registro = []
    r = pp.subir_bocetos("demo", lanzar=_cli_falso(registro), base=base)
    assert r["ok"] and sorted(r["subidos"]) == ["frame_001.png", "frame_002.jpg"]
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
    pp.subir_bocetos("demo", lanzar=_cli_falso([]), base=base)
    registro = []
    r = pp.subir_bocetos("demo", lanzar=_cli_falso(registro), base=base)
    assert r["ok"] and r["subidos"] == [] and registro == []


def test_subir_bocetos_sin_fotogramas(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    r = pp.subir_bocetos("demo", lanzar=_cli_falso([]), base=base)
    assert r["ok"] and r["subidos"] == [] and "no hay fotogramas" in r["motivo"]


def test_subir_bocetos_sin_paquete(tmp_path):
    base, _ruta = _entorno(tmp_path)
    r = pp.subir_bocetos("demo", lanzar=_cli_falso([]), base=base)
    assert not r["ok"]


def test_subir_bocetos_registra_fallo_sin_reintentar(tmp_path):
    _r, base, _registro = _crear(tmp_path)
    _frames(base)
    registro = []

    def lanzar(argv):
        registro.append(argv)
        return {"codigo": 2, "stdout": "", "stderr": "sin sesión"}

    r = pp.subir_bocetos("demo", lanzar=lanzar, base=base)
    assert not r["ok"] and len(r["fallos"]) == 2
    assert len(registro) == 2
    assert _paquete(base)["bocetos_subidos"] == []


def test_crear_proyecto_asigna_numero_crea_arbol_ficha_tarjeta(tmp_path):
    base, ruta_proy = _entorno(tmp_path, proyectos={})
    ruta_est = _estructura(tmp_path, {
        "3": {"numero": 3, "nombre": "#03 · Uno"},
        "4": {"numero": 4, "nombre": "#04 · Dos"},
        "6": {"numero": 6, "nombre": "#06 · Tres"},
        "7": {"numero": 7, "nombre": "#07 · Cuatro"},
    })
    drive = DriveFalso()
    ssh, cli, enviados = [], [], []

    r = pp.crear_proyecto(
        "Nueva Película", "pelicula", "Películas y ensayos", "banco de ideas",
        drive=drive, ssh=_ssh_que_apunta(ssh), higgsfield_cli=_cli_falso(cli),
        enviar=enviados.append, base=base, ahora=AHORA,
        ruta_proyectos=ruta_proy, ruta_estructura=ruta_est)

    assert r["ok"], r.get("motivo")
    assert r["existente"] is False
    assert r["caso"] == "#8"
    assert r["nombre"] == "#08 · Nueva Película"
    assert r["project_id_higgsfield"] == "hf-proj-123"
    assert r["categoria"] == CATEGORIA_1
    assert "Películas y ensayos" in r["ficha"]
    assert "MAGI-2" in r["ficha"] and "Criterios de calidad" in r["ficha"]
    assert "Archivos y enlaces" in r["ficha"]
    assert "🎬 <b>#08 · Nueva Película</b>" in r["tarjeta_canal"]
    assert len(r["tarjeta_canal"]) <= 600
    assert "[📄 Ver]" in r["tarjeta_canal"]
    assert enviados == [r["tarjeta_canal"]]
    assert r["enviado"] is True
    assert Path(r["ficha_path"]).is_file()
    assert any(n == "ficha.md" for n, _c, _p in drive.textos)
    assert "#03 · Demo" not in str(r["paquete"]["drive"])
    assert r["maggabox_ruta"].endswith(
        "1 · Películas y ensayos/#08 · Nueva Película")

    proyectos = json.loads(ruta_proy.read_text(encoding="utf-8"))["proyectos"]
    assert proyectos["1-8"]["project_id"] == "hf-proj-123"
    assert proyectos["1-8"]["numero"] == 8
    estructura = json.loads(ruta_est.read_text(encoding="utf-8"))
    assert estructura["proyectos"]["1-8"]["higgsfield"] == "hf-proj-123"
    assert 8 in estructura["categorias"]["1"]["proyectos"]
    assert any(argv[:3] == ["higgsfield", "project", "create"] for argv in cli)


def test_crear_proyecto_es_idempotente_por_nombre(tmp_path):
    base, ruta_proy = _entorno(tmp_path, proyectos={})
    ruta_est = _estructura(tmp_path)
    drive = DriveFalso()
    cli, enviados = [], []

    primero = pp.crear_proyecto(
        "Nueva Película", "pelicula", "Películas y ensayos", "banco",
        drive=drive, ssh=_ssh_que_apunta([]), higgsfield_cli=_cli_falso(cli),
        enviar=enviados.append, base=base, ahora=AHORA,
        ruta_proyectos=ruta_proy, ruta_estructura=ruta_est)
    assert primero["ok"] and primero["caso"] == "#1"
    altas = len([a for a in cli if a[:3] == ["higgsfield", "project", "create"]])
    carpetas = len(drive.creadas)

    segundo = pp.crear_proyecto(
        "Nueva Película", "pelicula", "Películas y ensayos", "banco",
        drive=drive, ssh=_ssh_que_apunta([]), higgsfield_cli=_cli_falso(cli),
        enviar=enviados.append, base=base, ahora=AHORA,
        ruta_proyectos=ruta_proy, ruta_estructura=ruta_est)

    assert segundo["ok"] and segundo["existente"] is True
    assert segundo["caso"] == primero["caso"]
    assert segundo["clave"] == primero["clave"]
    assert segundo["enviado"] is False
    assert len(enviados) == 1
    assert len([a for a in cli if a[:3] == ["higgsfield", "project", "create"]]) == altas
    assert len(drive.creadas) == carpetas


def test_crear_proyecto_categoria_no_reconocida_falla(tmp_path):
    base, ruta_proy = _entorno(tmp_path, proyectos={})
    r = pp.crear_proyecto(
        "Test", "test", "Categoría Inexistente", "test", drive=DriveFalso(),
        ssh=lambda a: {"codigo": 0},
        higgsfield_cli=lambda a: {"codigo": 0, "stdout": '{"id": "x"}'},
        base=base, ahora=AHORA, ruta_proyectos=ruta_proy)
    assert not r["ok"] and "categoría no reconocida" in r["motivo"]


def test_crear_proyecto_falla_si_higgsfield_falla(tmp_path):
    base, ruta_proy = _entorno(tmp_path, proyectos={})

    def cli_falla(_argv):
        return {"codigo": 1, "stdout": "", "stderr": "auth required"}

    r = pp.crear_proyecto(
        "Test", "test", "Películas y ensayos", "test", drive=DriveFalso(),
        ssh=lambda a: {"codigo": 0}, higgsfield_cli=cli_falla,
        base=base, ahora=AHORA, ruta_proyectos=ruta_proy)
    assert not r["ok"] and "Higgsfield" in r["motivo"]


def test_crear_proyecto_higgsfield_crea_sin_gastar():
    registro = []
    r = pp.crear_proyecto_higgsfield("Test Project", lanzar=_cli_falso(registro))
    assert r["ok"] and r["project_id"] == "hf-proj-123"
    assert any(argv[:3] == ["higgsfield", "project", "create"] for argv in registro)
    assert all("generate" not in argv for argv in registro)


def test_generar_ficha_inicial_contiene_las_secciones_del_contrato():
    ficha = pp.generar_ficha_inicial("3", "#03 · Test", "1 · Películas y ensayos",
                                     "hf-123", AHORA)
    for titulo in ("Qué es y para qué", "Lo que ya está hecho", "En producción ahora",
                   "Te toca decidir", "Plan paso a paso", "Opciones y variaciones",
                   "Higgsfield", "Criterios de calidad", "Archivos y enlaces"):
        assert titulo in ficha
    assert "#03 · Test" in ficha
    assert "1 · Películas y ensayos" in ficha
    assert "hf-123" in ficha
    assert "MAGI-2" in ficha


def test_crear_tarjeta_canal_formato_html_y_limite():
    tarjeta = pp.crear_tarjeta_canal("3", "#03 · Test", "Idea", "Guion profesional")
    assert "🎬 <b>#03 · Test</b>" in tarjeta
    assert "<b>Fase:</b> Idea" in tarjeta
    assert "<b>Siguiente:</b> Guion profesional" in tarjeta
    assert "[📄 Ver]" in tarjeta and "[✅ Adelante]" in tarjeta
    assert len(tarjeta) <= 600
    for prohibida in ("Alex", "ola", "frente", "encargo", "cola", "orquestador"):
        assert prohibida not in tarjeta
