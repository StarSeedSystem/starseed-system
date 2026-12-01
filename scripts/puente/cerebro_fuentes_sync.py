#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Cerebro de la cuenta: manifiesto vivo de respaldos, proyectos, canales y memorias de MetaGenesis.

Escanea fuentes configurables y produce starseed_memory_root/cerebro/manifiesto-cuenta.json
siguiendo el formato de src/lib/almacenes (fragmentos, sincronia, manifiesto).
"""
from __future__ import annotations

import hashlib
import json
import mimetypes
import os
import sys
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

# Inicializar mimetypes
mimetypes.init()


# ─── Tipos y constantes ────────────────────────────────────────────────────

PATRONES_SECRETOS: tuple[str, ...] = (
    ".env",
    "*.pem",
    "*.key",
    "*backup_code*",
    "*credential*",
    "*secret*",
    "id_rsa*",
    "*token*",
)

MEDIOS_CONOCIDOS: tuple[str, ...] = ("mac", "maggabox", "maggabit", "drive", "github", "a1")

TIPOS_ARCHIVO: tuple[str, ...] = ("desarrollo", "producción", "respaldo", "memoria")

EXTENSION_A_MIME: Dict[str, str] = {
    # Código
    "ts": "text/typescript",
    "tsx": "text/typescript",
    "js": "text/javascript",
    "jsx": "text/javascript",
    "py": "text/x-python",
    "rs": "text/rust",
    "go": "text/x-go",
    "java": "text/x-java",
    "cpp": "text/x-c++",
    "c": "text/x-c",
    "h": "text/x-c",
    "cs": "text/x-csharp",
    # Markup / datos
    "json": "application/json",
    "yaml": "application/yaml",
    "yml": "application/yaml",
    "toml": "application/toml",
    "xml": "application/xml",
    "html": "text/html",
    "css": "text/css",
    "scss": "text/scss",
    "md": "text/markdown",
    "mdx": "text/markdown",
    # Imágenes
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "gif": "image/gif",
    "webp": "image/webp",
    "svg": "image/svg+xml",
    "ico": "image/x-icon",
    # Fuentes
    "woff": "font/woff",
    "woff2": "font/woff2",
    "ttf": "font/ttf",
    "otf": "font/otf",
    # Vídeo / audio
    "mp4": "video/mp4",
    "webm": "video/webm",
    "mp3": "audio/mpeg",
    "wav": "audio/wav",
    "ogg": "audio/ogg",
    # Archivos
    "zip": "application/zip",
    "tar": "application/x-tar",
    "gz": "application/gzip",
    "pdf": "application/pdf",
    # Shell / config
    "sh": "application/x-sh",
    "bash": "application/x-sh",
    "zsh": "application/x-sh",
    "fish": "application/x-sh",
    "conf": "text/plain",
    "ini": "text/plain",
    "cfg": "text/plain",
    "log": "text/plain",
    "txt": "text/plain",
}


def _mime_para_extension(ext: str) -> str:
    ext_l = ext.lower().lstrip(".")
    if ext_l in EXTENSION_A_MIME:
        return EXTENSION_A_MIME[ext_l]
    # Fallback a mimetypes
    mime = mimetypes.guess_type(f"x.{ext_l}")[0]
    return mime or "application/octet-stream"


def _es_secreto(nombre: str) -> bool:
    """Verifica si un nombre de archivo coincide con patrones de secretos."""
    nombre_lower = nombre.lower()
    for patron in PATRONES_SECRETOS:
        if patron.startswith("*") and patron.endswith("*"):
            if patron[1:-1] in nombre_lower:
                return True
        elif patron.startswith("*"):
            if nombre_lower.endswith(patron[1:]):
                return True
        elif patron.endswith("*"):
            if nombre_lower.startswith(patron[:-1]):
                return True
        else:
            if nombre_lower == patron.lower():
                return True
    return False


def _tipo_por_ruta(ruta_rel: str) -> str:
    """Determina el tipo de archivo según su ruta relativa."""
    ruta_lower = ruta_rel.lower()
    if any(p in ruta_lower for p in ("/dist/", "/build/", "/out/", "/.next/", "/target/")):
        return "producción"
    if "respaldos" in ruta_lower or "backup" in ruta_lower:
        return "respaldo"
    if ("memoria" in ruta_lower or "starseed_memory_root" in ruta_lower or
        "metagenesis" in ruta_lower or "mando/director" in ruta_lower):
        return "memoria"
    return "desarrollo"


def _proyecto_por_ruta(ruta_rel: str) -> str:
    """Extrae el nombre del proyecto de la ruta."""
    partes = ruta_rel.split("/")
    # Buscar patrones conocidos: proyectos/<nombre>/, projects/<nombre>/, etc.
    for i, parte in enumerate(partes):
        if parte in ("proyectos", "projects", "projects", "repo", "repos") and i + 1 < len(partes):
            return partes[i + 1]
    # Si está en starseed_memory_root, el proyecto es "metagenesis"
    if "starseed_memory_root" in ruta_rel or "metagenesis.md" == ruta_rel:
        return "metagenesis"
    # Primer directorio como fallback
    return partes[0] if partes else "desconocido"


def _canal_por_ruta(ruta_rel: str) -> str:
    """Extrae el canal de la ruta."""
    ruta_lower = ruta_rel.lower()
    if "mando/director" in ruta_lower:
        # Extraer nombre del archivo .jsonl
        nombre = Path(ruta_rel).stem
        return nombre.upper()
    if "canales-direccion.json" in ruta_lower:
        return "CONFIG-CANALES"
    if "starseed_memory_root" in ruta_lower:
        return "MEMORY-ROOT"
    if "metagenesis.md" == ruta_lower:
        return "METAGENESIS"
    return "GENERAL"


# ─── Configuración ─────────────────────────────────────────────────────────


@dataclass
class Config:
    """Configuración del motor de sincronía."""
    raices_fuentes: List[str]
    cerebro_destino: str
    manifiesto_ruta: str
    medio_actual: str = "mac"
    config_ruta: str = "~/.starseed/cerebro-fuentes.json"
    incremental: bool = True
    excluir_secretos: bool = True

    @classmethod
    def desde_archivo(cls, ruta: str = "~/.starseed/cerebro-fuentes.json") -> "Config":
        """Carga configuración desde archivo con valores por defecto."""
        ruta_exp = Path(ruta).expanduser()
        if ruta_exp.exists():
            with open(ruta_exp, "r", encoding="utf-8") as f:
                datos = json.load(f)
        else:
            datos = {}

        # Valores por defecto según la especificación
        home = Path.home()
        raices_defecto = [
            str(home / "StarSeed-almacen" / "respaldos"),
            str(home / "StarSeed-almacen" / "respaldos-mac"),
            str(home / "StarSeed-almacen" / "versiones"),
            str(home / "StarSeed-almacen" / "proyectos"),
            str(home / "StarSeed-almacen" / "espejo"),
            str(home / ".starseed" / "canales-direccion.json"),
            str(Path.cwd() / "starseed_memory_root"),
            str(Path.cwd() / "metagenesis.md"),
        ]

        return cls(
            raices_fuentes=datos.get("raices_fuentes", raices_defecto),
            cerebro_destino=datos.get("cerebro_destino", str(home / ".starseed" / "cerebro")),
            manifiesto_ruta=datos.get("manifiesto_ruta", str(Path.cwd() / "starseed_memory_root" / "cerebro" / "manifiesto-cuenta.json")),
            medio_actual=datos.get("medio_actual", "mac"),
            config_ruta=ruta,
            incremental=datos.get("incremental", True),
            excluir_secretos=datos.get("excluir_secretos", True),
        )

    def guardar(self) -> None:
        """Guarda la configuración actual."""
        ruta_exp = Path(self.config_ruta).expanduser()
        ruta_exp.parent.mkdir(parents=True, exist_ok=True)
        datos = {
            "raices_fuentes": self.raices_fuentes,
            "cerebro_destino": self.cerebro_destino,
            "manifiesto_ruta": self.manifiesto_ruta,
            "medio_actual": self.medio_actual,
            "incremental": self.incremental,
            "excluir_secretos": self.excluir_secretos,
        }
        with open(ruta_exp, "w", encoding="utf-8") as f:
            json.dump(datos, f, indent=2, ensure_ascii=False)


# ─── Modelo de entrada del manifiesto ─────────────────────────────────────


@dataclass
class EntradaManifiesto:
    """Una entrada en el manifiesto de la cuenta (formato universal)."""
    ruta_relativa: str
    proyecto: str
    canal: str
    tipo: str
    formato_universal: Dict[str, str]  # {"extension": "...", "mime": "..."}
    tamano: int
    sha256: str
    fecha: str  # ISO 8601
    medios: Dict[str, bool]  # {"mac": true, "maggabox": false, ...}

    def a_dict(self) -> Dict[str, Any]:
        return {
            "ruta_relativa": self.ruta_relativa,
            "proyecto": self.proyecto,
            "canal": self.canal,
            "tipo": self.tipo,
            "formato_universal": self.formato_universal,
            "tamano": self.tamano,
            "sha256": self.sha256,
            "fecha": self.fecha,
            "medios": self.medios,
        }

    @classmethod
    def desde_dict(cls, d: Dict[str, Any]) -> "EntradaManifiesto":
        return cls(
            ruta_relativa=d["ruta_relativa"],
            proyecto=d["proyecto"],
            canal=d["canal"],
            tipo=d["tipo"],
            formato_universal=d["formato_universal"],
            tamano=d["tamano"],
            sha256=d["sha256"],
            fecha=d["fecha"],
            medios=d.get("medios", {m: False for m in MEDIOS_CONOCIDOS}),
        )


@dataclass
class ManifiestoCuenta:
    """Manifiesto completo de la cuenta."""
    version: int = 1
    fecha_creacion: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"))
    fecha_actualizacion: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"))
    entradas: List[EntradaManifiesto] = field(default_factory=list)
    metadatos: Dict[str, Any] = field(default_factory=dict)

    def a_dict(self) -> Dict[str, Any]:
        return {
            "version": self.version,
            "fecha_creacion": self.fecha_creacion,
            "fecha_actualizacion": self.fecha_actualizacion,
            "entradas": [e.a_dict() for e in self.entradas],
            "metadatos": self.metadatos,
        }

    @classmethod
    def desde_dict(cls, d: Dict[str, Any]) -> "ManifiestoCuenta":
        ahora = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        m = cls(
            version=d.get("version", 1),
            fecha_creacion=d.get("fecha_creacion", ahora),
            fecha_actualizacion=d.get("fecha_actualizacion", ahora),
            metadatos=d.get("metadatos", {}),
        )
        m.entradas = [EntradaManifiesto.desde_dict(e) for e in d.get("entradas", [])]
        return m

    def entrada_por_ruta(self) -> Dict[str, EntradaManifiesto]:
        return {e.ruta_relativa: e for e in self.entradas}


# ─── Motor de sincronía ───────────────────────────────────────────────────


@dataclass
class ResultadoSincronia:
    """Resultado de una pasada de sincronía."""
    archivos_procesados: int = 0
    archivos_nuevos: int = 0
    archivos_actualizados: int = 0
    archivos_sin_cambios: int = 0
    secretos_excluidos: int = 0
    errores: List[str] = field(default_factory=list)
    duracion_ms: int = 0


class MotorSincronia:
    """Motor principal de sincronía del cerebro de la cuenta."""

    def __init__(self, config: Config):
        self.config = config
        self.manifiesto: ManifiestoCuenta = ManifiestoCuenta()
        self._cargar_manifiesto_existente()

    def _cargar_manifiesto_existente(self) -> None:
        """Carga el manifiesto existente si hay y incremental está activo."""
        ruta = Path(self.config.manifiesto_ruta)
        if self.config.incremental and ruta.exists():
            try:
                with open(ruta, "r", encoding="utf-8") as f:
                    datos = json.load(f)
                self.manifiesto = ManifiestoCuenta.desde_dict(datos)
            except Exception as e:
                print(f"[cerebro] Aviso: no se pudo cargar manifiesto previo: {e}", file=sys.stderr)
                self.manifiesto = ManifiestoCuenta()
        else:
            self.manifiesto = ManifiestoCuenta()

    def _guardar_manifiesto(self) -> None:
        """Guarda el manifiesto en disco."""
        ruta = Path(self.config.manifiesto_ruta)
        ruta.parent.mkdir(parents=True, exist_ok=True)
        self.manifiesto.fecha_actualizacion = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(self.manifiesto.a_dict(), f, indent=2, ensure_ascii=False)

    def _sha256_archivo(self, ruta: Path) -> str:
        """Calcula SHA-256 de un archivo."""
        h = hashlib.sha256()
        with open(ruta, "rb") as f:
            for chunk in iter(lambda: f.read(65536), b""):
                h.update(chunk)
        return h.hexdigest()

    def _procesar_archivo(self, ruta_abs: Path, raiz: Path, medio: str) -> Optional[EntradaManifiesto]:
        """Procesa un archivo individual y devuelve su entrada de manifiesto."""
        try:
            stat = ruta_abs.stat()
            tamano = stat.st_size
            mtime = datetime.fromtimestamp(stat.st_mtime).isoformat()
            sha256 = self._sha256_archivo(ruta_abs)
            ruta_rel = ruta_abs.relative_to(raiz).as_posix()

            # Determinar metadatos
            ext = ruta_abs.suffix.lstrip(".").lower()
            mime = _mime_para_extension(ext)
            tipo = _tipo_por_ruta(ruta_rel)
            proyecto = _proyecto_por_ruta(ruta_rel)
            canal = _canal_por_ruta(ruta_rel)

            # Verificar si ya existe en manifiesto
            entrada_existente = self.manifiesto.entrada_por_ruta().get(ruta_rel)
            if entrada_existente and entrada_existente.sha256 == sha256:
                # Sin cambios: actualizar medio
                medios_actualizados = dict(entrada_existente.medios)
                medios_actualizados[medio] = True
                return EntradaManifiesto(
                    ruta_relativa=ruta_rel,
                    proyecto=entrada_existente.proyecto,
                    canal=entrada_existente.canal,
                    tipo=entrada_existente.tipo,
                    formato_universal=entrada_existente.formato_universal,
                    tamano=tamano,
                    sha256=sha256,
                    fecha=entrada_existente.fecha,
                    medios=medios_actualizados,
                )

            # Nueva entrada o actualizada
            medios = {m: False for m in MEDIOS_CONOCIDOS}
            medios[medio] = True
            if entrada_existente:
                # Preservar medios previos
                for m, v in entrada_existente.medios.items():
                    if v:
                        medios[m] = True

            return EntradaManifiesto(
                ruta_relativa=ruta_rel,
                proyecto=proyecto,
                canal=canal,
                tipo=tipo,
                formato_universal={"extension": ext, "mime": mime},
                tamano=tamano,
                sha256=sha256,
                fecha=mtime,
                medios=medios,
            )
        except Exception as e:
            return None

    def _escanear_raiz(self, raiz_str: str, medio: str, resultado: ResultadoSincronia) -> None:
        """Escanea una raíz de fuentes."""
        raiz = Path(raiz_str).expanduser()
        if not raiz.exists():
            return

        if raiz.is_file():
            # Archivo individual (ej. metagenesis.md, canales-direccion.json)
            nombre = raiz.name
            if self.config.excluir_secretos and _es_secreto(nombre):
                resultado.secretos_excluidos += 1
                return
            entrada = self._procesar_archivo(raiz, raiz.parent, medio)
            if entrada:
                self._actualizar_entrada(entrada, resultado)
            return

        # Directorio: recorrer recursivamente
        for ruta_abs in raiz.rglob("*"):
            if not ruta_abs.is_file():
                continue
            nombre = ruta_abs.name
            if self.config.excluir_secretos and _es_secreto(nombre):
                resultado.secretos_excluidos += 1
                continue
            entrada = self._procesar_archivo(ruta_abs, raiz, medio)
            if entrada:
                self._actualizar_entrada(entrada, resultado)

    def _actualizar_entrada(self, entrada: EntradaManifiesto, resultado: ResultadoSincronia) -> None:
        """Actualiza el manifiesto con una entrada."""
        entradas_por_ruta = self.manifiesto.entrada_por_ruta()
        if entrada.ruta_relativa in entradas_por_ruta:
            existente = entradas_por_ruta[entrada.ruta_relativa]
            if existente.sha256 == entrada.sha256:
                # Sin cambios, solo actualizar medios
                for m, v in entrada.medios.items():
                    if v:
                        existente.medios[m] = True
                resultado.archivos_sin_cambios += 1
            else:
                # Actualizado
                idx = self.manifiesto.entradas.index(existente)
                self.manifiesto.entradas[idx] = entrada
                resultado.archivos_actualizados += 1
                resultado.archivos_procesados += 1
        else:
            # Nuevo
            self.manifiesto.entradas.append(entrada)
            resultado.archivos_nuevos += 1
            resultado.archivos_procesados += 1

    def escanear_y_sincronizar(self) -> ResultadoSincronia:
        """Ejecuta una pasada completa de escaneo y sincronía."""
        import time
        inicio = time.perf_counter()
        resultado = ResultadoSincronia()

        # Determinar medio actual
        medio = self.config.medio_actual

        # Escanear cada raíz configurada
        for raiz in self.config.raices_fuentes:
            self._escanear_raiz(raiz, medio, resultado)

        # Guardar manifiesto
        self._guardar_manifiesto()

        resultado.duracion_ms = int((time.perf_counter() - inicio) * 1000)
        return resultado

    def generar_informe(self, resultado: ResultadoSincronia) -> str:
        """Genera informe corto para el canal principal."""
        lineas = [
            f"🧠 Cerebro: sincronía completada en {resultado.duracion_ms} ms",
            f"   📄 Procesados: {resultado.archivos_procesados} (nuevos: {resultado.archivos_nuevos}, actualizados: {resultado.archivos_actualizados}, sin cambios: {resultado.archivos_sin_cambios})",
            f"   🔒 Secretos excluidos: {resultado.secretos_excluidos}",
        ]
        if resultado.errores:
            lineas.append(f"   ⚠️ Errores: {len(resultado.errores)}")
        return "\n".join(lineas)


# ─── Punto de entrada CLI ─────────────────────────────────────────────────


def main() -> int:
    """Función principal para uso como script."""
    import argparse

    parser = argparse.ArgumentParser(description="Cerebro de la cuenta: sincroniza fuentes al manifiesto vivo")
    parser.add_argument("--config", default="~/.starseed/cerebro-fuentes.json", help="Ruta al archivo de configuración")
    parser.add_argument("--medio", default="mac", help="Medio actual (mac, maggabox, maggabit, drive, github, a1)")
    parser.add_argument("--no-incremental", action="store_true", help="Fuerza escaneo completo")
    parser.add_argument("--informe", action="store_true", help="Solo muestra informe del manifiesto actual")
    args = parser.parse_args()

    config = Config.desde_archivo(args.config)
    config.medio_actual = args.medio
    if args.no_incremental:
        config.incremental = False

    motor = MotorSincronia(config)

    if args.informe:
        if motor.manifiesto:
            total = len(motor.manifiesto.entradas)
            por_tipo: Dict[str, int] = {}
            por_medio: Dict[str, int] = {m: 0 for m in MEDIOS_CONOCIDOS}
            for e in motor.manifiesto.entradas:
                por_tipo[e.tipo] = por_tipo.get(e.tipo, 0) + 1
                for m, v in e.medios.items():
                    if v:
                        por_medio[m] += 1
            print(f"Manifiesto: {total} entradas")
            print(f"  Por tipo: {por_tipo}")
            print(f"  Por medio: {por_medio}")
        return 0

    resultado = motor.escanear_y_sincronizar()
    print(motor.generar_informe(resultado))
    return 0 if not resultado.errores else 1


if __name__ == "__main__":
    sys.exit(main())