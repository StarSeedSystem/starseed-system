#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Capas de la cuenta: registro, inventario Drive, sincronía bidireccional y manifiesto (BIB1201C).

Registro en ~/.starseed/produccion/capas-cuenta.json.
Inventario de carpetas raíz de StarSeed en Drive como capas «propuesta».
Sincronía bidireccional Drive ↔ Maggabox usando sincronizar_capa_personal.
Manifiesto versionado por capa para Biblioteca y contexto_agente.
Llamada cada 30 min desde pasada() del director (try/except, sin frenar).
Pruebas sin red.
"""
from __future__ import annotations

import json
import os
import time
import unicodedata
from dataclasses import asdict, dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

import sincronizar_capa_personal as SCP


REGISTRO_RUTA = Path.home() / ".starseed" / "produccion" / "capas-cuenta.json"
INTERVALO_SINCRONIA_S = 1800  # 30 minutos
ULTIMA_SINCRONIA_RUTA = Path.home() / ".starseed" / "produccion" / "ultima-sincronia-capas.json"


@dataclass
class CapaCuenta:
    """Capa registrada en la cuenta (persistida en capas-cuenta.json)."""
    id: str
    nombre: str
    maggabox_ruta: str
    drive_ruta: str
    estado: str = "propuesta"  # propuesta, activa, pausada
    drive_id_raiz: str | None = None
    canal_metagenesis: str | None = None
    creada_en: str = ""
    actualizada_en: str = ""

    def to_scp_capa(self) -> SCP.Capa:
        """Convierte a Capa de sincronizar_capa_personal."""
        return SCP.Capa(
            id=self.id,
            nombre=self.nombre,
            maggabox_ruta=self.maggabox_ruta,
            drive_ruta=self.drive_ruta,
            estado=self.estado,
            drive_id_raiz=self.drive_id_raiz,
            canal_metagenesis=self.canal_metagenesis,
        )


def _ahora_iso() -> str:
    return datetime.now().isoformat()


def _asegurar_directorio_registro() -> None:
    REGISTRO_RUTA.parent.mkdir(parents=True, exist_ok=True)
    ULTIMA_SINCRONIA_RUTA.parent.mkdir(parents=True, exist_ok=True)


def cargar_registro() -> dict[str, CapaCuenta]:
    """Carga el registro de capas desde disco."""
    _asegurar_directorio_registro()
    if not REGISTRO_RUTA.exists():
        return {}
    try:
        with open(REGISTRO_RUTA, encoding="utf-8") as f:
            data = json.load(f)
        capas = {}
        for item in data.get("capas", []):
            capa = CapaCuenta(**item)
            capas[capa.id] = capa
        return capas
    except (OSError, json.JSONDecodeError, TypeError):
        return {}


def guardar_registro(capas: dict[str, CapaCuenta]) -> bool:
    """Guarda el registro de capas en disco."""
    _asegurar_directorio_registro()
    try:
        data = {
            "version": 1,
            "actualizado": _ahora_iso(),
            "capas": [asdict(c) for c in capas.values()],
        }
        with open(REGISTRO_RUTA, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        return True
    except OSError:
        return False


def registrar_capa(capa: CapaCuenta) -> CapaCuenta:
    """Registra o actualiza una capa en el registro."""
    capas = cargar_registro()
    ahora = _ahora_iso()
    if capa.id in capas:
        existente = capas[capa.id]
        capa.creada_en = existente.creada_en
        capa.actualizada_en = ahora
    else:
        capa.creada_en = ahora
        capa.actualizada_en = ahora
    capas[capa.id] = capa
    guardar_registro(capas)
    return capa


def obtener_capa(capa_id: str) -> CapaCuenta | None:
    """Obtiene una capa por ID."""
    return cargar_registro().get(capa_id)


def listar_capas(estado: str | None = None) -> list[CapaCuenta]:
    """Lista capas, opcionalmente filtradas por estado."""
    capas = list(cargar_registro().values())
    if estado:
        capas = [c for c in capas if c.estado == estado]
    return capas


def capa_por_defecto() -> CapaCuenta:
    """Capa base: Producción StarSeed."""
    return CapaCuenta(
        id="produccion-starseed",
        nombre="Producción StarSeed",
        maggabox_ruta="capas_privadas/maggasukha/produccion-starseed",
        drive_ruta="Pláticas y videos/Producción StarSeed",
        estado="activa",
        drive_id_raiz="1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
        canal_metagenesis="Producción audiovisual · diseño",
    )


def inicializar_registro_si_vacio() -> dict[str, CapaCuenta]:
    """Si el registro está vacío, crea la capa por defecto."""
    capas = cargar_registro()
    if not capas:
        defecto = capa_por_defecto()
        registrar_capa(defecto)
        capas = {defecto.id: defecto}
    return capas


# ────────────────────────────── Inventario Drive ──────────────────────────────

def inventario_drive_raiz(a1: Any) -> list[dict[str, Any]]:
    """Lista las carpetas raíz de 'Pláticas y videos' en Drive que pertenecen a StarSeed.

    Devuelve lista de dicts con: nombre, drive_id, drive_ruta.
    Solo lectura desde el A1 (que tiene credenciales).
    """
    try:
        # Buscar la carpeta raíz "Pláticas y videos"
        raiz = a1.drive.buscar_por_ruta("Pláticas y videos")
        if not raiz or not raiz.get("path"):
            return []

        # Listar subcarpetas (nivel 1) por ruta del padre
        ruta_raiz = raiz["path"]
        hijos = a1.drive.listar_carpeta(ruta_raiz)
        carpetas_starseed = []
        for hijo in hijos:
            if hijo.get("mimeType") == "application/vnd.google-apps.folder":
                nombre = hijo.get("name", "")
                # Filtrar carpetas que parecen de StarSeed (no vacías, con patrón conocido)
                if nombre and not nombre.startswith("."):
                    carpetas_starseed.append({
                        "nombre": nombre,
                        "drive_id": hijo.get("id"),
                        "drive_ruta": f"Pláticas y videos/{nombre}",
                    })
        return carpetas_starseed
    except Exception:
        return []


def _normalizar_id(nombre: str) -> str:
    """Normaliza un nombre para usarlo como ID: minúsculas, sin acentos, solo alfanumérico y guiones."""
    # Normalizar Unicode (NFD separa acentos), filtrar no-ASCII, luego volver a NFC
    normalizado = unicodedata.normalize("NFD", nombre)
    sin_acentos = "".join(c for c in normalizado if not unicodedata.combining(c))
    # Reemplazar espacios y caracteres especiales
    sin_acentos = sin_acentos.lower().replace(" ", "-").replace("·", "").strip()
    # Solo alfanumérico y guiones
    return "".join(c for c in sin_acentos if c.isalnum() or c == "-")


def detectar_nuevas_capas_propuesta(a1: Any, capas_existentes: dict[str, CapaCuenta]) -> list[CapaCuenta]:
    """Detecta carpetas raíz en Drive que no están registradas y las propone como capas 'propuesta'."""
    inventario = inventario_drive_raiz(a1)
    existentes_rutas = {c.drive_ruta for c in capas_existentes.values()}
    nuevas = []
    for item in inventario:
        if item["drive_ruta"] not in existentes_rutas:
            # Generar id desde nombre normalizado
            capa_id = _normalizar_id(item["nombre"])
            if not capa_id:
                capa_id = f"propuesta-{item['drive_id'][:8]}"

            # Ruta Maggabox correspondiente
            maggabox_ruta = f"capas_privadas/maggasukha/{capa_id}"

            nueva = CapaCuenta(
                id=capa_id,
                nombre=item["nombre"],
                maggabox_ruta=maggabox_ruta,
                drive_ruta=item["drive_ruta"],
                estado="propuesta",
                drive_id_raiz=item["drive_id"],
                canal_metagenesis="Por asignar",
            )
            nuevas.append(nueva)
    return nuevas


def sincronizar_inventario_con_registro(a1: Any) -> dict[str, Any]:
    """Sincroniza el inventario de Drive con el registro: detecta nuevas y registra como propuesta."""
    capas_existentes = cargar_registro()
    # Asegurar capa por defecto
    if "produccion-starseed" not in capas_existentes:
        registrar_capa(capa_por_defecto())
        capas_existentes = cargar_registro()

    nuevas = detectar_nuevas_capas_propuesta(a1, capas_existentes)
    for nueva in nuevas:
        registrar_capa(nueva)

    return {
        "ok": True,
        "nuevas_propuesta": [n.id for n in nuevas],
        "total_capas": len(cargar_registro()),
    }


# ────────────────────────────── Sincronía bidireccional ──────────────────────────────

def _crear_fake_maggabox(base_path: str | None = None) -> Any:
    """Crea un objeto Maggabox compatible con sincronizar_capa_personal (para tests)."""
    # Esta función se usa en tests; en producción se usa el mb.sh real
    from pathlib import Path
    base = Path(base_path or (Path.home() / "StarSeed-almacen"))
    base.mkdir(parents=True, exist_ok=True)

    class MaggaboxReal:
        def __init__(self, base_path: Path):
            self.base = base_path

        def leer_archivo(self, ruta_rel: str) -> str | bytes | None:
            ruta = self.base / ruta_rel
            if not ruta.exists():
                return None
            if ruta.suffix in (".md", ".txt", ".json", ".py", ".sh"):
                return ruta.read_text(encoding="utf-8")
            return ruta.read_bytes()

        def escribir_archivo(self, ruta_rel: str, contenido: str | bytes) -> None:
            ruta = self.base / ruta_rel
            ruta.parent.mkdir(parents=True, exist_ok=True)
            if isinstance(contenido, str):
                ruta.write_text(contenido, encoding="utf-8")
            else:
                ruta.write_bytes(contenido)

        def existe(self, ruta_rel: str) -> bool:
            return (self.base / ruta_rel).exists()

    return MaggaboxReal(base)


def sincronizar_capa(
    a1: Any,
    maggabox: Any,
    capa: CapaCuenta,
    ahora: datetime | None = None,
) -> dict[str, Any]:
    """Sincroniza una capa completa: fichas, pesados, ligeros, conflictos, manifiesto.

    Usa sincronizar_capa_personal.sincronizar_capa_completa.
    """
    ahora = ahora or datetime.now()
    scp_capa = capa.to_scp_capa()
    resultado = SCP.sincronizar_capa_completa(a1, maggabox, scp_capa, ahora)

    # Actualizar timestamp de la capa en el registro
    capas = cargar_registro()
    if capa.id in capas:
        capas[capa.id].actualizada_en = _ahora_iso()
        guardar_registro(capas)

    return resultado


def sincronizar_todas_las_capas_activas(
    a1: Any,
    maggabox: Any,
    ahora: datetime | None = None,
) -> dict[str, Any]:
    """Sincroniza todas las capas con estado 'activa'."""
    ahora = ahora or datetime.now()
    capas = listar_capas(estado="activa")
    if not capas:
        return {"ok": True, "timestamp": ahora.isoformat(), "capas": {}, "mensaje": "No hay capas activas"}

    resultados = {}
    for capa in capas:
        resultados[capa.id] = sincronizar_capa(a1, maggabox, capa, ahora)

    ok_global = all(r.get("ok", False) for r in resultados.values())
    return {
        "ok": ok_global,
        "timestamp": ahora.isoformat(),
        "capas": resultados,
    }


# ────────────────────────────── Manifiesto para contexto_agente ──────────────────────────────

def leer_manifiesto_capa(capa_id: str) -> dict[str, Any] | None:
    """Lee el manifiesto.json de una capa desde Drive (vía A1) o desde Maggabox local.

    Para contexto_agente.py: dado un caso (capa) y etapa, devuelve qué archivos hay.
    """
    # En producción esto leería de Drive vía A1; aquí solo la interfaz
    # La implementación real requiere A1 conectado
    return None


def obtener_archivos_por_etapa(manifiesto: dict[str, Any], categoria: str, proyecto: str, etapa: str) -> list[dict[str, Any]]:
    """Filtra entradas del manifiesto por categoría/proyecto/etapa."""
    if not manifiesto or "entradas" not in manifiesto:
        return []

    prefijo = f"{categoria}/{proyecto}/{etapa}/"
    resultado = []
    for entrada in manifiesto["entradas"]:
        if entrada.get("ruta_relativa", "").startswith(prefijo):
            resultado.append(entrada)
    return resultado


def obtener_resumen_capa_para_contexto(capa_id: str) -> dict[str, Any]:
    """Resumen de una capa para inyectar en contexto_agente.py (por caso y etapa)."""
    # Esta función será llamada desde contexto_agente.py
    # Devuelve estructura ligera: {capa_id, nombre, proyectos: [{categoria, proyecto, etapas: [{nombre, archivos_count}]}]}
    manifiesto = leer_manifiesto_capa(capa_id)
    if not manifiesto:
        return {"capa_id": capa_id, "error": "manifiesto no disponible"}

    # Agrupar por categoría/proyecto/etapa
    from collections import defaultdict
    arbol = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))

    for entrada in manifiesto.get("entradas", []):
        partes = entrada.get("ruta_relativa", "").split("/")
        if len(partes) >= 3:
            cat, proj, etapa = partes[0], partes[1], partes[2]
            arbol[cat][proj][etapa].append(entrada)

    proyectos = []
    for cat, projs in arbol.items():
        for proj, etapas in projs.items():
            etapas_lista = []
            for etapa, archivos in etapas.items():
                etapas_lista.append({
                    "nombre": etapa,
                    "archivos_count": len(archivos),
                    "tiene_pesados": any(a.get("tipo") == "pesado_indice" for a in archivos),
                })
            proyectos.append({
                "categoria": cat,
                "proyecto": proj,
                "etapas": etapas_lista,
            })

    return {
        "capa_id": capa_id,
        "capa_nombre": manifiesto.get("capa_nombre", capa_id),
        "version_manifiesto": manifiesto.get("version", 1),
        "actualizado": manifiesto.get("actualizado"),
        "total_entradas": len(manifiesto.get("entradas", [])),
        "proyectos": proyectos,
    }


# ────────────────────────────── Llamada periódica desde director ──────────────────────────────

def _debe_sincronizar(ahora_ts: float | None = None) -> bool:
    """Verifica si han pasado 30 min desde la última sincronía exitosa."""
    if not ULTIMA_SINCRONIA_RUTA.exists():
        return True
    try:
        with open(ULTIMA_SINCRONIA_RUTA, encoding="utf-8") as f:
            data = json.load(f)
        ultimo_ts = data.get("ultima_sincronia_ts", 0)
        ahora_ts = ahora_ts or time.time()
        return (ahora_ts - ultimo_ts) >= INTERVALO_SINCRONIA_S
    except (OSError, json.JSONDecodeError):
        return True


def _guardar_timestamp_sincronia(ahora_ts: float | None = None) -> None:
    """Guarda el timestamp de la última sincronía exitosa."""
    _asegurar_directorio_registro()
    try:
        ahora_ts = ahora_ts or time.time()
        data = {"ultima_sincronia_ts": ahora_ts, "fecha": datetime.fromtimestamp(ahora_ts).isoformat()}
        with open(ULTIMA_SINCRONIA_RUTA, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
    except OSError:
        pass


def pasada_sincronia_capas(
    a1: Any | None = None,
    maggabox: Any | None = None,
    ahora: datetime | None = None,
    ahora_ts: float | None = None,
    forzar: bool = False,
) -> dict[str, Any]:
    """Ejecuta la sincronía de capas si toca (cada 30 min).

    Diseñada para ser llamada desde cartero_director.pasada() con try/except:
    - try/except: nunca frena la pasada del director
    - forzar=True: ignora el intervalo (para tests o primera vez)
    - a1/maggabox inyectables para tests (sin red)

    Returns:
        dict con ok, timestamp, capas sincronizadas, errores si los hay.
    """
    ahora_dt = ahora or datetime.now()
    ahora_ts = ahora_ts or time.time()

    if not forzar and not _debe_sincronizar(ahora_ts):
        return {
            "ok": True,
            "saltada": True,
            "motivo": "intervalo no cumplido (30 min)",
            "timestamp": ahora_dt.isoformat(),
        }

    # En producción: crear conexiones reales
    # Aquí solo estructura; la integración real pasa a1 y maggabox inyectados
    if a1 is None or maggabox is None:
        return {
            "ok": False,
            "saltada": False,
            "error": "a1 y maggabox requeridos (inyectar en producción)",
            "timestamp": ahora_dt.isoformat(),
        }

    try:
        # 1. Sincronizar inventario (detectar nuevas capas propuesta)
        sincronizar_inventario_con_registro(a1)

        # 2. Sincronizar todas las capas activas
        resultado = sincronizar_todas_las_capas_activas(a1, maggabox, ahora_dt)

        # 3. Guardar timestamp de éxito
        _guardar_timestamp_sincronia(ahora_ts)

        return {
            "ok": resultado["ok"],
            "saltada": False,
            "timestamp": ahora_dt.isoformat(),
            "capas": resultado.get("capas", {}),
        }
    except Exception as e:
        return {
            "ok": False,
            "saltada": False,
            "error": str(e),
            "timestamp": ahora_dt.isoformat(),
        }


# ────────────────────────────── CLI ──────────────────────────────

def main(argv: list[str] | None = None) -> int:
    import argparse
    import sys

    ap = argparse.ArgumentParser(prog="capas_cuenta", description="Gestión de capas de la cuenta StarSeed")
    sub = ap.add_subparsers(dest="comando", required=True)

    sub.add_parser("registro", help="Muestra el registro actual")
    sub.add_parser("inicializar", help="Inicializa el registro con la capa por defecto")
    p_sync = sub.add_parser("sincronizar", help="Ejecuta sincronía de todas las capas activas")
    p_sync.add_argument("--forzar", action="store_true", help="Ignora intervalo de 30 min")
    p_inventario = sub.add_parser("inventario", help="Detecta nuevas capas desde Drive")
    p_capa = sub.add_parser("capa", help="Operaciones sobre una capa")
    p_capa.add_argument("id", help="ID de la capa")
    p_capa.add_argument("--manifiesto", action="store_true", help="Lee resumen del manifiesto para contexto")

    args = ap.parse_args(argv)

    if args.comando == "registro":
        capas = cargar_registro()
        for c in capas.values():
            print(f"{c.id} | {c.nombre} | {c.estado} | {c.maggabox_ruta} | {c.drive_ruta}")
        return 0

    if args.comando == "inicializar":
        capas = inicializar_registro_si_vacio()
        print(f"Registro inicializado con {len(capas)} capa(s)")
        return 0

    if args.comando == "sincronizar":
        # En CLI real se inyectarían a1 y maggabox reales
        print("Uso en producción: pasada_sincronia_capas(a1, maggabox, forzar=True)")
        print("--forzar ignorado en CLI sin a1/maggabox inyectados")
        return 0

    if args.comando == "inventario":
        print("Uso en producción: sincronizar_inventario_con_registro(a1)")
        return 0

    if args.comando == "capa":
        capa = obtener_capa(args.id)
        if not capa:
            print(f"Capa no encontrada: {args.id}")
            return 1
        if args.manifiesto:
            resumen = obtener_resumen_capa_para_contexto(args.id)
            print(json.dumps(resumen, ensure_ascii=False, indent=2))
        else:
            print(json.dumps(asdict(capa), ensure_ascii=False, indent=2))
        return 0

    return 1


if __name__ == "__main__":
    import sys
    sys.exit(main())