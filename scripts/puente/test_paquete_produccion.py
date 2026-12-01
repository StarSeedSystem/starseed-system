#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas sin red de paquete_produccion.py (HGF1129E).

Drive, SSH y CLI son falsos: nada sale de la carpeta temporal y no se genera
nada en Higgsfield. Se comprueba la estructura del paquete, las etapas, la
aprobación solo humana, la puerta de las etapas 1 a 5 y la subida de bocetos.
"""
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import paquete_produccion as pp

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


def _entorno(tmp_path, proyectos=None):
    base = tmp_path / "paquetes"
    ruta = tmp_path / "proyectos.json"
    datos = proyectos if proyectos is not None else {
        "demo": {"folder_name": "Demo", "project_id": "p-123", "numero": 3, "categoria": 1}}
    ruta.write_text(json.dumps(datos), encoding="utf-8")
    return base, ruta


def _ssh_que_apunta(registro):
    def ssh(argv):
        registro.append(argv)
        return {"codigo": 0, "stdout": "", "stderr": ""}
    return ssh


def _paquete(base, clave="demo"):
    return json.loads((base / ("%s.json" % clave)).read_text(encoding="utf-8"))


def _crear(tmp_path, drive=None, ssh=None):
    base, ruta = _entorno(tmp_path)
    registro = []
    r = pp.crear("demo", drive=drive or DriveFalso(), ssh=ssh or _ssh_que_apunta(registro),
                 ruta_proyectos=ruta, base=base, ahora=AHORA)
    return r, base, registro


def test_crear_arma_carpetas_etapas_y_escenas(tmp_path):
    drive = DriveFalso()
    r, base, _registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    paquete = _paquete(base)
    assert list(paquete["etapas"]) == [str(n) for n in range(10)]
    assert all(e["estado"] == "borrador" for e in paquete["etapas"].values())
    assert paquete["higgsfield"]["project_id"] == "p-123"
    for carpeta in pp.CARPETAS:
        assert (base / "demo" / carpeta).is_dir()
        assert any(nombre == carpeta for nombre, _padre in drive.creadas)
    escenas = json.loads(
        (base / "demo" / pp.CARPETA_ESCENAS / "escenas.json").read_text(encoding="utf-8"))
    assert escenas["esquema"] == pp.CAMPOS_ESCENA
    assert escenas["escenas"] == []


def test_crear_reutiliza_la_carpeta_del_video(tmp_path):
    drive = DriveFalso({("Demo", "id-3"): "carpeta-demo"})
    r, _base, _registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    assert ("Demo", "id-3") not in drive.creadas
    assert r["paquete"]["drive"]["carpeta_id"] == "carpeta-demo"


def test_crear_prepara_almacen_y_enlace_en_drive(tmp_path):
    drive = DriveFalso()
    r, _base, registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    plano = " ".join(arg for argv in registro for arg in argv)
    assert "StarSeed-almacen/pesados/produccion/demo" in plano
    assert "capas_privadas/maggasukha/produccion-starseed" in plano
    assert "#03 · Demo" in plano
    assert any("capas_privadas/maggasukha/produccion-starseed" in c for _n, c, _p in drive.textos)


def test_crear_copia_paquete_en_drive(tmp_path):
    drive = DriveFalso()
    r, _base, _registro = _crear(tmp_path, drive=drive)
    assert r["ok"]
    carpeta_06 = r["paquete"]["drive"]["carpetas"]["07 Higgsfield"]
    assert any(n == "paquete.json" and p == carpeta_06 for n, _c, p in drive.textos)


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
    (base / "demo" / pp.CARPETA_ESCENAS / "escenas.json").write_text(json.dumps(escenas), encoding="utf-8")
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
    paquete["etapas"]["7"].update({"estado": "aprobado", "aprobador": "Maggasukha", "fecha": AHORA.isoformat()})
    (base / "demo.json").write_text(json.dumps(paquete), encoding="utf-8")
    r = pp.validar("demo", base=base)
    assert not r["ok"] and any("etapas 1 a 5" in p for p in r["problemas"])


def _frames(base):
    carpeta = base / "demo" / pp.CARPETA_BOCETOS
    (carpeta / "frame_001.png").write_bytes(b"png")
    (carpeta / "frame_002.jpg").write_bytes(b"jpg")
    (carpeta / "nota.txt").write_text("no es fotograma", encoding="utf-8")


def _cli_falso(registro):
    def lanzar(argv):
        registro.append(argv)
        if "upload" in argv:
            return {"codigo": 0, "stdout": json.dumps({"id": "asset-%d" % len(registro)}), "stderr": ""}
        return {"codigo": 0, "stdout": "{}", "stderr": ""}
    return lanzar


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


def _proyecto(tmp_path, drive=None, nombre="Órbita", categoria=1, tipo="video",
              canal_registro=None, ssh_registro=None):
    registro = {"higgsfield": [], "ficha": [], "canal": canal_registro if canal_registro is not None else []}

    def higgsfield(n, d):
        registro["higgsfield"].append((n, d))
        return "hf-99"

    def ficha(caso, etapas):
        registro["ficha"].append((caso["id"], len(etapas)))
        return str(tmp_path / ("ficha-%02d.md" % caso["id"]))

    def canal(texto, botones):
        registro["canal"].append((texto, botones))
        return {"mensaje_raiz": "m-1"}

    r = pp.crear_proyecto(nombre, tipo, categoria, "Una idea", drive=drive or DriveFalso(),
                          ssh=_ssh_que_apunta(ssh_registro if ssh_registro is not None else []),
                          higgsfield=higgsfield, ficha=ficha, canal=canal,
                          ruta_expedientes=tmp_path / "expedientes.json",
                          estructura_ruta=tmp_path / "estructura.json",
                          base=tmp_path / "paquetes", ahora=AHORA)
    return r, registro


def test_crear_proyecto_arma_arbol_y_asigna_numero(tmp_path):
    drive = DriveFalso()
    r, _registro = _proyecto(tmp_path, drive=drive)
    assert r["ok"] and r["numero"] == 1 and r["nuevo"]
    nombres = [nombre for nombre, _padre in drive.creadas]
    assert "1 · Películas y ensayos" in nombres
    assert "#01 · Órbita" in nombres
    for etapa in pp.CARPETAS:
        assert etapa in nombres
    expedientes = json.loads((tmp_path / "expedientes.json").read_text(encoding="utf-8"))
    assert expedientes["casos"][0]["id"] == 1
    estructura = json.loads((tmp_path / "estructura.json").read_text(encoding="utf-8"))
    assert estructura["proyectos"]["1"]["categoria"] == 1


def test_crear_proyecto_vincula_higgsfield_y_ficha(tmp_path):
    r, registro = _proyecto(tmp_path)
    assert r["ok"] and r["higgsfield"] == "hf-99"
    assert registro["higgsfield"] == [("Órbita", "Una idea")]
    assert registro["ficha"] == [(1, 10)]
    assert r["ficha"].endswith("ficha-01.md")


def test_crear_proyecto_manda_tarjeta_corta(tmp_path):
    r, registro = _proyecto(tmp_path)
    texto, botones = registro["canal"][0]
    assert "🎬" in texto and "#1 · Órbita" in texto and len(texto) <= 600
    assert "ver" in botones and "adelante" in botones
    assert r["caso"]["mensaje_raiz"] == "m-1"


def test_crear_proyecto_usa_etapas_de_alcance(tmp_path):
    drive = DriveFalso()
    r, registro = _proyecto(tmp_path, drive=drive, nombre="Canal", categoria=5, tipo="alcance")
    assert r["ok"]
    assert registro["ficha"] == [(1, 4)]
    nombres = [nombre for nombre, _padre in drive.creadas]
    assert "5 · Alcance y comunidad" in nombres
    assert "01 Investigación del canal" in nombres
    assert "01 Guion" not in nombres
    assert list(r["paquete"]["etapas"]) == ["0", "1", "2", "3"]
    assert r["paquete"]["escenas"] == ""
    validacion = pp.validar("caso-01", base=tmp_path / "paquetes")
    assert validacion["ok"] and validacion["problemas"] == []


def test_crear_proyecto_mueve_el_almacen_a_la_capa_personal(tmp_path):
    registro = []
    r, _registro = _proyecto(tmp_path, ssh_registro=registro)
    assert r["ok"]
    plano = " ".join(arg for argv in registro for arg in argv)
    assert "capas_privadas/maggasukha/produccion-starseed" in plano
    assert "#01 · Órbita" in plano and "ln -s " in plano


def test_crear_proyecto_es_idempotente(tmp_path):
    drive = DriveFalso()
    r1, _reg1 = _proyecto(tmp_path, drive=drive)
    r2, reg2 = _proyecto(tmp_path, drive=drive)
    assert r1["ok"] and r2["ok"]
    assert r2["numero"] == r1["numero"] and not r2["nuevo"]
    assert reg2["higgsfield"] == [] and reg2["ficha"] == [] and reg2["canal"] == []
    expedientes = json.loads((tmp_path / "expedientes.json").read_text(encoding="utf-8"))
    assert len(expedientes["casos"]) == 1


def test_crear_proyecto_numera_despues_de_los_existentes(tmp_path):
    (tmp_path / "expedientes.json").write_text(
        json.dumps({"casos": [{"id": 12, "nombre": "Viejo"}]}), encoding="utf-8")
    r, _registro = _proyecto(tmp_path)
    assert r["ok"] and r["numero"] == 13


def test_crear_proyecto_sin_nombre(tmp_path):
    r, _registro = _proyecto(tmp_path, nombre="  ")
    assert not r["ok"] and "nombre" in r["motivo"]


def test_ficha_inicial_sigue_el_formato_del_contrato(tmp_path):
    caso = {"id": 4, "nombre": "Órbita", "tipo": "video", "categoria": 1,
            "descripcion": "Una idea"}
    ruta = pp.ficha_inicial(caso, [{"nombre": "Ficha y plan", "carpeta": "00 Ficha y plan"}],
                            destino=tmp_path)
    texto = Path(ruta).read_text(encoding="utf-8")
    assert "#04 · Órbita" in texto
    assert "## 5. Plan paso a paso" in texto and "## Historial" in texto
    assert "Te toca decidir" in texto
