"""Pruebas de avisos_sin_mac: avisos de la rama direccion/salida → registro del canal.

Git simulado (subprocess.run falso) y transporte de Telegram falso: nada sale a la red.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))

import avisos_sin_mac as am  # noqa: E402
import sincronizador_direccion as sd  # noqa: E402

N1 = "avisos/20261128T100000Z-aaaa1.json"
N2 = "avisos/20261128T110500Z-bbbb2.json"
N3 = "avisos/20261127T235959Z-cccc3.json"


def _aviso(texto: str = "Hola desde GitHub") -> str:
    return json.dumps({"canal": "principal", "de": "director-presidente", "texto": texto})


# ── puro ────────────────────────────────────────────────────────────────────

def test_nombre_valido_acepta_el_patron() -> None:
    assert am.nombre_valido(N1)
    assert am.nombre_valido("avisos/20261128T100000Z-abc-123.json")


@pytest.mark.parametrize("malo", [
    "avisos/x.json",
    "avisos/20261128T100000Z-abc.txt",
    "avisos/20261128T100000Z-ab.json",          # id de 2 (< 4)
    "avisos/20261128T100000Z-ABCD.json",        # mayúsculas
    "otra/20261128T100000Z-abcd.json",
    "avisos/../20261128T100000Z-abcd.json",
    "avisos/sub/20261128T100000Z-abcd.json",
])
def test_nombre_valido_rechaza(malo: str) -> None:
    assert not am.nombre_valido(malo)


def test_leer_aviso_valido() -> None:
    aviso = am.leer_aviso(_aviso("Texto"))
    assert aviso is not None
    assert aviso["texto"] == "Texto"


@pytest.mark.parametrize("texto", [
    "no es json",
    "[]",
    json.dumps({"canal": "otro", "de": "director-presidente", "texto": "x"}),
    json.dumps({"canal": "principal", "de": "alguien", "texto": "x"}),
    json.dumps({"canal": "principal", "de": "director-presidente", "texto": ""}),
    json.dumps({"canal": "principal", "de": "director-presidente", "texto": "x" * 3501}),
    json.dumps({"canal": "principal", "de": "director-presidente"}),
])
def test_leer_aviso_invalido_se_ignora(texto: str) -> None:
    assert am.leer_aviso(texto) is None


def test_leer_aviso_limites_del_texto() -> None:
    assert am.leer_aviso(_aviso("x")) is not None
    assert am.leer_aviso(_aviso("x" * 3500)) is not None


def test_pendientes_filtra_vistos_y_ordena_por_fecha() -> None:
    assert am.pendientes([N2, N1, N3], {N1}) == [N3, N2]
    assert am.pendientes([N2, N1], {N1, N2}) == []
    assert am.pendientes([], set()) == []


def test_pendientes_descarta_nombres_invalidos() -> None:
    assert am.pendientes(["avisos/raro.json", N1], set()) == [N1]


def test_entrada_de_canal_origen_id_y_hora() -> None:
    aviso = am.leer_aviso(_aviso("Entrada"))
    assert aviso is not None
    e = am.entrada_de_canal(N1, aviso)
    assert e["origen"] == "github-sin-mac"
    assert e["id"] == "20261128T100000Z-aaaa1.json"
    assert e["texto"] == "Entrada"
    assert "2026-11-28" in json.dumps(e) and "10:00:00" in json.dumps(e)


# ── efectos con git simulado ────────────────────────────────────────────────

class GitFalso:
    def __init__(self, archivos: Dict[str, str], rama: bool = True) -> None:
        self.archivos = archivos
        self.rama = rama
        self.llamadas: List[List[str]] = []

    def __call__(self, cmd: Any, *a: Any, **k: Any) -> subprocess.CompletedProcess:
        cmd = list(cmd)
        self.llamadas.append(cmd)
        if not self.rama:
            return subprocess.CompletedProcess(cmd, 128, "", "fatal: no rama")
        if "ls-tree" in cmd:
            return subprocess.CompletedProcess(cmd, 0, "\n".join(self.archivos) + "\n", "")
        if "show" in cmd:
            clave = cmd[-1].split(":", 1)[1]
            return subprocess.CompletedProcess(cmd, 0, self.archivos[clave], "")
        return subprocess.CompletedProcess(cmd, 0, "", "")


@pytest.fixture()
def entorno(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Dict[str, Any]:
    monkeypatch.setenv("HOME", str(tmp_path))
    registro: List[Dict[str, Any]] = []
    telegram: List[Any] = []
    monkeypatch.setattr(sd, "_escribir_jsonl_canal", lambda c, r, raiz=None: registro.append(r))
    monkeypatch.setattr(sd, "enviar_telegram_canal", lambda *a, **k: telegram.append((a, k)) or True)
    return {"registro": registro, "telegram": telegram, "tmp": tmp_path}


def _correr(monkeypatch: pytest.MonkeyPatch, git: GitFalso) -> int:
    monkeypatch.setattr(subprocess, "run", git)
    return am.main(["--una-pasada"])


def test_pasada_registra_en_orden_y_no_reenvia(entorno: Dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    git = GitFalso({N2: _aviso("segundo"), N1: _aviso("primero"), "avisos/raro.json": _aviso("x")})
    assert _correr(monkeypatch, git) == 0
    assert [r["texto"] for r in entorno["registro"]] == ["primero", "segundo"]
    assert entorno["telegram"] == []


def test_pasada_es_idempotente(entorno: Dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    git = GitFalso({N1: _aviso("uno")})
    assert _correr(monkeypatch, git) == 0
    assert _correr(monkeypatch, git) == 0
    assert len(entorno["registro"]) == 1
    assert entorno["telegram"] == []


def test_no_duplica_si_el_id_ya_esta_en_el_registro(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HOME", str(tmp_path))
    aviso = am.leer_aviso(_aviso("Ya estaba"))
    assert aviso is not None
    sd._escribir_jsonl_canal("principal", am.entrada_de_canal(N1, aviso), raiz=tmp_path)
    monkeypatch.setattr(subprocess, "run", GitFalso({N1: _aviso("Otra vez")}))
    assert am.una_pasada(raiz=tmp_path, vistos_path=str(tmp_path / "v.json"),
                         salida=lambda *_: None) == 0
    ruta = sd._archivo_canal_jsonl("principal", raiz=tmp_path)
    assert len([l for l in ruta.read_text(encoding="utf-8").splitlines() if l.strip()]) == 1


def test_aviso_invalido_no_se_registra(entorno: Dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    git = GitFalso({N1: "esto no es json", N2: _aviso("bueno")})
    assert _correr(monkeypatch, git) == 0
    assert [r["texto"] for r in entorno["registro"]] == ["bueno"]


def test_sin_rama_sale_con_cero(entorno: Dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    assert _correr(monkeypatch, GitFalso({}, rama=False)) == 0
    assert entorno["registro"] == []
    assert entorno["telegram"] == []


def test_sin_git_sale_con_cero(entorno: Dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    def roto(*a: Any, **k: Any) -> Any:
        raise FileNotFoundError("git")

    monkeypatch.setattr(subprocess, "run", roto)
    assert am.main(["--una-pasada"]) == 0
    assert entorno["registro"] == []
