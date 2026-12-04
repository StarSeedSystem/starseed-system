#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gestor de versiones y compatibilidad para modelos Bonsai en StarSeed OS.

Módulo puro sin dependencias externas (solo stdlib) para:
- Comparar versiones semánticas (major.minor.patch)
- Verificar compatibilidad entre modelo y componentes (GGUF, mmproj, tokenizer)
- Detectar actualizaciones contra registro local
- Leer configuración YAML
- Generar reportes de compatibilidad
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Any, Optional

try:
    import yaml
except ImportError:
    yaml = None


@dataclass(frozen=True, order=True)
class Version:
    """Versión semántica (major.minor.patch[-prerelease][+build])."""
    major: int
    minor: int
    patch: int
    prerelease: Optional[str] = None
    build: Optional[str] = None

    def __str__(self) -> str:
        base = f"{self.major}.{self.minor}.{self.patch}"
        if self.prerelease:
            base += f"-{self.prerelease}"
        if self.build:
            base += f"+{self.build}"
        return base


@dataclass
class ComponenteModelo:
    """Componente de un modelo Bonsai (GGUF, mmproj, tokenizer)."""
    nombre: str
    version: str
    checksum: Optional[str] = None
    url: Optional[str] = None


@dataclass
class ModeloBonsai:
    """Modelo Bonsai completo con sus componentes."""
    id: str
    nombre: str
    version: str
    arquitectura: str
    parametros: str
    componentes: dict[str, ComponenteModelo] = field(default_factory=dict)


class EstadoCompatibilidad(Enum):
    """Estado de compatibilidad de un componente o modelo."""
    COMPATIBLE = "compatible"
    INCOMPATIBLE = "incompatible"
    UNKNOWN = "unknown"


@dataclass
class Incompatibilidad:
    """Detalle de una incompatibilidad detectada."""
    componente: str
    version_esperada: str
    version_encontrada: str
    mensaje: str


@dataclass
class ResultadoCompatibilidad:
    """Resultado de verificación de compatibilidad."""
    modelo_id: str
    estado: EstadoCompatibilidad
    incompatibilidades: list[Incompatibilidad] = field(default_factory=list)

    @property
    def es_compatible(self) -> bool:
        return self.estado == EstadoCompatibilidad.COMPATIBLE


@dataclass
class ActualizacionDisponible:
    """Información de una actualización disponible."""
    componente: str
    version_actual: str
    version_nueva: str
    url: Optional[str] = None


class RegistroVersiones:
    """Registro local de versiones de modelos Bonsai."""

    def __init__(self) -> None:
        self.modelos: dict[str, ModeloBonsai] = {}

    def agregar_modelo(self, modelo: ModeloBonsai) -> None:
        self.modelos[modelo.id] = modelo

    def obtener_modelo(self, modelo_id: str) -> Optional[ModeloBonsai]:
        return self.modelos.get(modelo_id)

    def listar_modelos(self) -> list[ModeloBonsai]:
        return list(self.modelos.values())


class GestorVersionesBonsai:
    """Gestor principal de versiones y compatibilidad Bonsai."""

    def __init__(self, registro: Optional[RegistroVersiones] = None) -> None:
        self.registro = registro or RegistroVersiones()

    @classmethod
    def cargar_desde_yaml(cls, ruta: str | Path) -> GestorVersionesBonsai:
        if yaml is None:
            raise RuntimeError("PyYAML no está instalado. Instálalo con: pip install pyyaml")

        with open(ruta, encoding="utf-8") as f:
            datos = yaml.safe_load(f)

        registro = RegistroVersiones()
        for m in datos.get("modelos", []):
            componentes = {}
            for comp_id, comp_data in m.get("componentes", {}).items():
                componentes[comp_id] = ComponenteModelo(
                    nombre=comp_data["nombre"],
                    version=comp_data["version"],
                    checksum=comp_data.get("checksum"),
                    url=comp_data.get("url"),
                )
            modelo = ModeloBonsai(
                id=m["id"],
                nombre=m["nombre"],
                version=m["version"],
                arquitectura=m["arquitectura"],
                parametros=m["parametros"],
                componentes=componentes,
            )
            registro.agregar_modelo(modelo)

        return cls(registro)

    def verificar_compatibilidad(
        self,
        modelo_id: str,
        componentes_locales: dict[str, str]
    ) -> ResultadoCompatibilidad:
        modelo = self.registro.obtener_modelo(modelo_id)
        if modelo is None:
            return ResultadoCompatibilidad(
                modelo_id=modelo_id,
                estado=EstadoCompatibilidad.UNKNOWN,
                incompatibilidades=[Incompatibilidad(
                    componente="modelo",
                    version_esperada="",
                    version_encontrada="",
                    mensaje=f"Modelo '{modelo_id}' no encontrado en el registro"
                )]
            )

        incompatibilidades = []
        for comp_id, version_esperada in componentes_locales.items():
            comp_registro = modelo.componentes.get(comp_id)
            if comp_registro is None:
                incompatibilidades.append(Incompatibilidad(
                    componente=comp_id,
                    version_esperada=version_esperada,
                    version_encontrada="no registrado",
                    mensaje=f"Componente '{comp_id}' no está registrado para este modelo"
                ))
                continue

            if comparar_versiones(version_esperada, comp_registro.version) != 0:
                incompatibilidades.append(Incompatibilidad(
                    componente=comp_id,
                    version_esperada=comp_registro.version,
                    version_encontrada=version_esperada,
                    mensaje=f"Versión incompatible: se esperaba {comp_registro.version}, se encontró {version_esperada}"
                ))

        estado = EstadoCompatibilidad.COMPATIBLE if not incompatibilidades else EstadoCompatibilidad.INCOMPATIBLE
        return ResultadoCompatibilidad(
            modelo_id=modelo_id,
            estado=estado,
            incompatibilidades=incompatibilidades
        )

    def detectar_actualizaciones(
        self,
        modelo_id: str,
        version_local: str
    ) -> list[ActualizacionDisponible]:
        modelo = self.registro.obtener_modelo(modelo_id)
        if modelo is None:
            return []

        actualizaciones = []

        if comparar_versiones(modelo.version, version_local) > 0:
            actualizaciones.append(ActualizacionDisponible(
                componente="modelo",
                version_actual=version_local,
                version_nueva=modelo.version,
            ))

        for comp_id, comp_registro in modelo.componentes.items():
            # En un caso real, se compararía contra la versión instalada localmente
            # Aquí asumimos que se pasa un dict de versiones locales por componente
            pass

        return actualizaciones

    def generar_reporte(
        self,
        modelo_id: str,
        componentes_locales: dict[str, str]
    ) -> str:
        resultado = self.verificar_compatibilidad(modelo_id, componentes_locales)
        modelo = self.registro.obtener_modelo(modelo_id)

        lineas = [
            f"=== Reporte de Compatibilidad: {modelo_id} ===",
            f"Modelo: {modelo.nombre if modelo else 'Desconocido'} v{modelo.version if modelo else 'N/A'}",
            f"Estado: {resultado.estado.value.upper()}",
            "",
            "Componentes:",
        ]

        for comp_id, version_local in componentes_locales.items():
            comp_registro = modelo.componentes.get(comp_id) if modelo else None
            version_esperada = comp_registro.version if comp_registro else "N/A"
            estado_comp = "✓" if comp_registro and comparar_versiones(version_local, version_esperada) == 0 else "✗"
            lineas.append(f"  {estado_comp} {comp_id}: local={version_local} esperado={version_esperada}")

        if resultado.incompatibilidades:
            lineas.append("")
            lineas.append("Incompatibilidades detectadas:")
            for inc in resultado.incompatibilidades:
                lineas.append(f"  - {inc.componente}: {inc.mensaje}")

        return "\n".join(lineas)


# Funciones puras exportadas para uso directo

def parsear_version(version_str: str) -> Version:
    """Parsea una cadena de versión semántica a objeto Version.

    Args:
        version_str: Cadena en formato major.minor.patch[-prerelease][+build]

    Returns:
        Objeto Version con los componentes parseados.

    Raises:
        ValueError: Si el formato no es válido.
    """
    patron = r"^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z\-\.]+))?(?:\+([0-9A-Za-z\-\.]+))?$"
    m = re.match(patron, version_str.strip())
    if not m:
        raise ValueError(f"Formato de versión inválido: '{version_str}'")

    major, minor, patch = int(m.group(1)), int(m.group(2)), int(m.group(3))
    prerelease = m.group(4) if m.group(4) else None
    build = m.group(5) if m.group(5) else None

    return Version(major, minor, patch, prerelease, build)


def comparar_versiones(v1: str, v2: str) -> int:
    """Compara dos versiones semánticas.

    Args:
        v1: Primera versión.
        v2: Segunda versión.

    Returns:
        1 si v1 > v2, -1 si v1 < v2, 0 si son iguales.
    """
    ver1 = parsear_version(v1)
    ver2 = parsear_version(v2)

    # Comparar major, minor, patch
    for a, b in [(ver1.major, ver2.major), (ver1.minor, ver2.minor), (ver1.patch, ver2.patch)]:
        if a > b:
            return 1
        if a < b:
            return -1

    # Si son iguales en números, comparar prerelease
    # Una versión sin prerelease es mayor que una con prerelease
    if ver1.prerelease is None and ver2.prerelease is None:
        return 0
    if ver1.prerelease is None:
        return 1
    if ver2.prerelease is None:
        return -1

    # Comparar prerelease lexicográficamente por partes
    partes1 = ver1.prerelease.split(".")
    partes2 = ver2.prerelease.split(".")
    for p1, p2 in zip(partes1, partes2):
        # Intentar comparar como números si ambos son dígitos
        if p1.isdigit() and p2.isdigit():
            n1, n2 = int(p1), int(p2)
            if n1 > n2:
                return 1
            if n1 < n2:
                return -1
        else:
            if p1 > p2:
                return 1
            if p1 < p2:
                return -1

    # Si todo es igual hasta la longitud menor, la más larga es mayor
    if len(partes1) > len(partes2):
        return 1
    if len(partes1) < len(partes2):
        return -1

    return 0


def verificar_compatibilidad(
    registro: RegistroVersiones,
    modelo_id: str,
    componentes_locales: dict[str, str]
) -> ResultadoCompatibilidad:
    """Función auxiliar para verificar compatibilidad sin instanciar el gestor."""
    gestor = GestorVersionesBonsai(registro)
    return gestor.verificar_compatibilidad(modelo_id, componentes_locales)


def generar_reporte_compatibilidad(
    registro: RegistroVersiones,
    modelo_id: str,
    componentes_locales: dict[str, str]
) -> str:
    """Función auxiliar para generar reporte sin instanciar el gestor."""
    gestor = GestorVersionesBonsai(registro)
    return gestor.generar_reporte(modelo_id, componentes_locales)


if __name__ == "__main__":
    # Demo rápida
    import tempfile

    yaml_demo = """
modelos:
  - id: "bonsai-9b"
    nombre: "Ternary Bonsai 9B"
    version: "1.2.0"
    arquitectura: "1.58-bit ternario"
    parametros: "9B"
    componentes:
      gguf:
        nombre: "gguf"
        version: "1.2.0"
        url: "https://huggingface.co/example/bonsai-9b.gguf"
      mmproj:
        nombre: "mmproj"
        version: "1.2.0"
      tokenizer:
        nombre: "tokenizer"
        version: "1.1.0"
"""
    with tempfile.NamedTemporaryFile(mode='w', suffix='.yaml', delete=False) as f:
        f.write(yaml_demo)
        temp_path = f.name

    try:
        gestor = GestorVersionesBonsai.cargar_desde_yaml(temp_path)
        print("Modelos cargados:", [m.id for m in gestor.registro.listar_modelos()])

        reporte = gestor.generar_reporte("bonsai-9b", {
            "gguf": "1.2.0",
            "mmproj": "1.2.0",
            "tokenizer": "1.1.0",
        })
        print("\n" + reporte)

        # Test con incompatibilidad
        reporte2 = gestor.generar_reporte("bonsai-9b", {
            "gguf": "1.1.0",
            "mmproj": "1.2.0",
            "tokenizer": "1.1.0",
        })
        print("\n" + reporte2)
    finally:
        Path(temp_path).unlink()