#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Sincronía viva Drive ↔ Maggabox de todas las capas de la cuenta (BIB1201C).
Registro ~/.starseed/produccion/capas-cuenta.json, inventario de carpetas raíz de StarSeed
en Drive como capas propuesta, sincronía bidireccional y manifiesto versionado.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, asdict
from datetime import datetime
from pathlib import Path
from typing import Any

import sincronizar_capa_personal as SCP

REGISTRO_CAPAS_CUENTA = Path.home() / ".starseed" / "produccion" / "capas-cuenta.json"


@dataclass
class CapaCuentaConfig:
    """Configuración de una capa de cuenta para la Biblioteca y el enjambre."""
    id: str
    nombre: str
    maggabox_ruta: str
    drive_ruta: str
    estado: str = "propuesta"
    drive_id_raiz: str | None = None
    canal_metagenesis: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "CapaCuentaConfig":
        return cls(
            id=data["id"],
            nombre=data["nombre"],
            maggabox_ruta=data["maggabox_ruta"],
            drive_ruta=data["drive_ruta"],
            estado=data.get("estado", "propuesta"),
            drive_id_raiz=data.get("drive_id_raiz"),
            canal_metagenesis=data.get("canal_metagenesis"),
        )


def inicializar_registro(ruta: Path | None = None) -> list[CapaCuentaConfig]:
    """Inicializa o carga el registro de capas de cuenta como objetos CapaCuentaConfig."""
    r = Path(ruta or REGISTRO_CAPAS_CUENTA)
    r.parent.mkdir(parents=True, exist_ok=True)
    if r.exists():
        try:
            with open(r, encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    return [CapaCuentaConfig.from_dict(d) for d in data]
        except Exception:
            pass
    # Crear archivo vacío si no existe o está corrupto
    with open(r, "w", encoding="utf-8") as f:
        json.dump([], f, ensure_ascii=False, indent=2)
    return []


def guardar_registro_capas(
    capas: list[CapaCuentaConfig],
    ruta: Path | None = None,
) -> bool:
    """Guarda el registro de capas en el archivo JSON."""
    r = Path(ruta or REGISTRO_CAPAS_CUENTA)
    r.parent.mkdir(parents=True, exist_ok=True)
    try:
        with open(r, "w", encoding="utf-8") as f:
            json.dump([c.to_dict() for c in capas], f, ensure_ascii=False, indent=2)
        return True
    except Exception:
        return False


def inventario_capas_desde_drive(
    a1: Any,
    maggabox: Any,
    capa_base: str = "capas_privadas/maggasukha",
    canal: str = "propuesta",
) -> list[CapaCuentaConfig]:
    """Inventario de carpetas raíz de StarSeed en Drive como capas propuesta."""
    capas: list[CapaCuentaConfig] = []
    raza_drive = "Pláticas y videos/"

    # Listar carpetas raíz de Drive (simulado con el cliente A1)
    if not hasattr(a1, "drive") or not hasattr(a1.drive, "listar_carpeta"):
        return capas

    try:
        raiz_drive = raza_drive.rstrip("/")
        items = a1.drive.listar_carpeta(raiz_drive) if raiz_drive else []
    except Exception:
        items = []

    for item in items:
        nombre = item.get("name", "") or ""
        if not nombre:
            continue
        # Ignorar archivos y carpetas ocultas
        if nombre.startswith(".") or nombre.startswith("_"):
            continue

        drive_ruta = f"{raza_drive}{nombre}"
        capa_id = nombre.lower().replace(" ", "-").replace("·", "").strip("-")
        maggabox_ruta = f"{capa_base}/maggasukha/{capa_id}"

        capa = CapaCuentaConfig(
            id=capa_id,
            nombre=nombre,
            maggabox_ruta=maggabox_ruta,
            drive_ruta=drive_ruta,
            estado=canal,
        )
        capas.append(capa)

    return capas


class ClienteMaggabox:
    """Cliente SSH para la Maggabox usando mb.sh o ssh directo."""

    def __init__(self, base_ruta: str = "~/StarSeed-almacen"):
        self.base = Path(os.path.expanduser(base_ruta))

    def leer_archivo(self, ruta_rel: str) -> str | bytes | None:
        """Lee un archivo de la Maggabox vía SSH."""
        ruta = self.base / ruta_rel
        if ruta.exists():
            if ruta.suffix in (".md", ".txt", ".json", ".py", ".sh"):
                return ruta.read_text(encoding="utf-8")
            return ruta.read_bytes()
        return None

    def escribir_archivo(self, ruta_rel: str, contenido: str | bytes) -> bool:
        """Escribe un archivo en la Maggabox vía SSH."""
        ruta = self.base / ruta_rel
        try:
            ruta.parent.mkdir(parents=True, exist_ok=True)
            if isinstance(contenido, str):
                ruta.write_text(contenido, encoding="utf-8")
            else:
                ruta.write_bytes(contenido)
            return True
        except Exception:
            return False

    def existe(self, ruta_rel: str) -> bool:
        return (self.base / ruta_rel).exists()

    def listar_recursivo(self, ruta_rel: str = "") -> list[Path]:
        base = self.base / ruta_rel
        if not base.exists():
            return []
        return list(base.rglob("*"))


def generar_manifiesto_capa(
    maggabox: Any,
    a1: Any,
    capa: CapaCuentaConfig | SCP.Capa,
    ahora: datetime,
) -> dict[str, Any]:
    """Genera el manifiesto.json versionado de una capa."""
    scp_capa = SCP.Capa(**asdict(capa)) if isinstance(capa, CapaCuentaConfig) else capa
    return SCP.generar_manifiesto_capa(maggabox, a1, scp_capa, ahora)


def subir_manifiesto_a_drive(
    a1: Any,
    capa: CapaCuentaConfig,
    manifiesto: dict[str, Any],
) -> bool:
    """Sube el manifiesto.json a la raíz de la capa en Drive."""
    scp_capa = SCP.Capa(**asdict(capa))
    return SCP.subir_manifiesto_a_drive(a1, scp_capa, manifiesto)


def sincronizar_capa_completa(
    a1: Any,
    maggabox: Any,
    capa: CapaCuentaConfig | SCP.Capa,
    ahora: datetime | None = None,
) -> dict[str, Any]:
    """Sincronización completa de una capa: fichas, pesados, ligeros, conflictos, manifiesto."""
    ahora = ahora or datetime.now()
    scp_capa = SCP.Capa(**asdict(capa)) if isinstance(capa, CapaCuentaConfig) else capa
    return SCP.sincronizar_capa_completa(a1, maggabox, scp_capa, ahora)


def pasada(
    a1: Any,
    maggabox: Any,
    capas: list[CapaCuentaConfig] | None = None,
    ahora: datetime | None = None,
    registro_path: Path | None = None,
) -> dict[str, Any]:
    """Pasada principal: sincroniza todas las capas activas y actualiza el registro.
    
    Esta función es llamada cada 30 min desde el director (try/except, sin frenar la pasada).
    """
    ahora = ahora or datetime.now()
    ruta_registro = Path(registro_path or REGISTRO_CAPAS_CUENTA)

    # Cargar o inicializar registro
    if capas is None:
        capas = inicializar_registro(ruta_registro)

    resultados = {
        "ok": True,
        "timestamp": ahora.isoformat(),
        "capas": {},
        "errores": [],
    }

    try:
        for capa in capas:
            if capa.estado != "activa":
                resultados["capas"][capa.id] = {
                    "ok": True,
                    "saltada": True,
                    "motivo": f"estado={capa.estado}",
                }
                continue

            try:
                res = sincronizar_capa_completa(a1, maggabox, capa, ahora)
                res["manifiesto"] = res.get("manifiesto", {})
                res["manifiesto"].setdefault("ok", True)
                resultados["capas"][capa.id] = res
            except Exception as e:
                resultados["capas"][capa.id] = {"ok": False, "error": str(e)}
                resultados["errores"].append(f"Error en capa {capa.id}: {e}")
                resultados["ok"] = False
    except Exception as e:
        resultados["errores"].append(f"Error crítico en pasada: {e}")
        resultados["ok"] = False

    # Guardar registro actualizado
    guardar_registro_capas(capas, ruta_registro)

    return resultados