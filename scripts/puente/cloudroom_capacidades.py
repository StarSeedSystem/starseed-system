#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Inventario de funciones de Cloudroom a partir de `room-cli --help` y subcomandos.

Módulo PURO: recibe la salida de texto de la CLI inyectada y devuelve el inventario
estructurado. Sin room-cli real, sin red, sin disco.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any


@dataclass
class FuncionCloudroom:
    """Una función de Cloudroom con su metadata."""
    comando: str
    subcomando: str | None
    descripcion: str
    gasta_creditos: bool
    gasta_cupo_mensual: bool
    usa_meta_genesis: bool
    notas: str = ""


def _normalizar(texto: str) -> str:
    return " ".join(texto.split()).strip()


def _extraer_comandos_principales(ayuda: str) -> list[str]:
    """Extrae los comandos de primer nivel de `room-cli --help`."""
    # Buscar la sección de comandos disponibles
    lineas = ayuda.splitlines()
    comandos = []
    en_comandos = False
    for linea in lineas:
        linea = linea.strip()
        if "commands:" in linea.lower() or "comandos:" in linea.lower() or "usage:" in linea.lower():
            en_comandos = True
            continue
        if en_comandos and linea and not linea.startswith("-") and not linea.startswith(" "):
            # Puede ser un comando o el final de la sección
            partes = linea.split()
            if partes and re.match(r"^[a-z-]+$", partes[0]):
                comandos.append(partes[0])
            elif partes and re.match(r"^[A-Z]", partes[0]):
                break
        elif en_comandos and not linea:
            break
    # Fallback: buscar patrones de comandos conocidos
    conocidos = [
        "status", "cloud", "thread", "machine", "loop", "director",
        "workflows", "connect", "vm", "terminal", "file", "environment",
        "skill", "plugin", "marketplace", "instructions", "github",
        "secret", "keep-awake", "internet-watch", "provider-retry", "setup", "usage"
    ]
    for c in conocidos:
        if c not in comandos and f" {c} " in f" {ayuda} ":
            comandos.append(c)
    return list(dict.fromkeys(comandos))


def _extraer_subcomandos(ayuda_comando: str) -> list[str]:
    """Extrae subcomandos de la ayuda de un comando específico."""
    lineas = ayuda_comando.splitlines()
    subs = []
    en_subs = False
    for linea in lineas:
        linea = linea.strip()
        if "commands:" in linea.lower() or "subcommands:" in linea.lower():
            en_subs = True
            continue
        if en_subs and linea and not linea.startswith("-") and not linea.startswith(" "):
            partes = linea.split()
            if partes and re.match(r"^[a-z-]+$", partes[0]):
                subs.append(partes[0])
            elif partes and re.match(r"^[A-Z]", partes[0]):
                break
        elif en_subs and not linea:
            break
    return subs


def _extraer_descripcion(ayuda: str, comando: str, subcomando: str | None = None) -> str:
    """Extrae la descripción de un (sub)comando de la ayuda."""
    # Buscar la línea que contiene el comando
    patron = rf"^\s*{re.escape(comando)}"
    if subcomando:
        patron = rf"^\s*{re.escape(subcomando)}"
    for linea in ayuda.splitlines():
        if re.match(patron, linea.strip()):
            # La descripción suele venir después de 2+ espacios o un tab
            partes = re.split(r"\s{2,}|\t", linea.strip(), maxsplit=1)
            if len(partes) > 1:
                return _normalizar(partes[1])
    return ""


def _detectar_gasto(comando: str, subcomando: str | None, ayuda_completa: str) -> tuple[bool, bool]:
    """Detecta si un comando gasta créditos o cupo mensual."""
    texto = f"{comando} {subcomando or ''}".lower()
    ayuda_lower = ayuda_completa.lower()

    # Comandos que NO gastan créditos ni cupo (solo lectura/local)
    solo_lectura = {
        "status", "cloud status", "cloud check", "cloud github", "cloud env",
        "cloud repo", "cloud setup", "cloud auto-delete",
        "thread list", "thread count", "thread wait", "thread fork",
        "thread worktree", "thread context", "thread tell", "thread log",
        "machine list", "machine show", "machine providers",
        "provider list", "provider models",
        "environment list", "environment show", "environment status",
        "environment diff", "environment diff-files", "environment diff-patch",
        "environment commit",
        "connect",
        "vm", "terminal", "file", "environment",
        "skill", "plugin", "marketplace",
        "instructions", "github", "secret", "keep-awake",
        "internet-watch", "provider-retry", "setup", "usage",
        "director ping", "director scan", "director lessons",
    }

    # Comandos que SÍ gastan cupo mensual (hilos de nube nuevos o ejecuciones autónomas)
    gasta_cupo = {
        "thread spawn",
        "loop create", "loop run",  # ejecuciones programadas que pueden lanzar hilos
        "director autonomous",  # modo autónomo gestiona hilos y gasta cupo
        "workflows create", "workflows run",
        "vm create", "vm start",
        "keep-awake enable",
    }

    # Comandos que pueden gastar créditos (modelos de pago en la nube)
    gasta_creditos = {
        "thread spawn",
        "loop create", "loop run",
        "director autonomous",
        "workflows create", "workflows run",
        "vm create", "vm start",
    }

    key = texto.strip()
    if key in solo_lectura:
        return False, False
    if key in gasta_cupo:
        return True, True
    if key in gasta_creditos:
        return True, True

    # Por defecto: si menciona "cloud" o "spawn" o "nube", asume cupo
    if "cloud" in texto or "spawn" in texto or "nube" in ayuda_lower:
        return True, True
    return False, False


def _buscar_uso_en_meta_genesis(comando: str, subcomando: str | None,
                                 medio_cloudroom: str, cloudroom_lanzar: str) -> bool:
    """Busca si MetaGenesis ya usa esta función en sus archivos."""
    key_variants = [
        f"{comando} {subcomando}" if subcomando else comando,
        f"{comando}.{subcomando}" if subcomando else comando,
        f"--{comando}" if not subcomando else f"--{subcomando}",
    ]
    if subcomando:
        key_variants.append(subcomando)

    for fuente in (medio_cloudroom, cloudroom_lanzar):
        for kv in key_variants:
            if kv in fuente:
                return True
    return False


def inventario_desde_ayuda(
    ayuda_general: str,
    ayudas_subcomandos: dict[str, str] | None = None,
    medio_cloudroom_contenido: str = "",
    cloudroom_lanzar_contenido: str = "",
) -> list[FuncionCloudroom]:
    """Construye el inventario a partir de las salidas de ayuda inyectadas.

    Args:
        ayuda_general: salida de `room-cli --help`
        ayudas_subcomandos: dict {comando: salida de `room-cli <comando> --help`}
        medio_cloudroom_contenido: contenido de `scripts/puente/medio_cloudroom.py`
        cloudroom_lanzar_contenido: contenido de `scripts/puente/cloudroom_lanzar.py`

    Returns:
        Lista de FuncionCloudroom con el inventario completo.
    """
    ayudas_subcomandos = ayudas_subcomandos or {}
    comandos = _extraer_comandos_principales(ayuda_general)
    inventario: list[FuncionCloudroom] = []

    for cmd in comandos:
        ayuda_cmd = ayudas_subcomandos.get(cmd, "")
        subs = _extraer_subcomandos(ayuda_cmd) if ayuda_cmd else []

        # Si no hay subcomandos, el comando principal es la función
        if not subs:
            desc = _extraer_descripcion(ayuda_general, cmd)
            gasta_cred, gasta_cupo = _detectar_gasto(cmd, None, ayuda_general)
            usa_mg = _buscar_uso_en_meta_genesis(cmd, None, medio_cloudroom_contenido, cloudroom_lanzar_contenido)
            inventario.append(FuncionCloudroom(
                comando=cmd,
                subcomando=None,
                descripcion=desc,
                gasta_creditos=gasta_cred,
                gasta_cupo_mensual=gasta_cupo,
                usa_meta_genesis=usa_mg,
            ))
        else:
            for sub in subs:
                desc = _extraer_descripcion(ayuda_cmd, sub)
                gasta_cred, gasta_cupo = _detectar_gasto(cmd, sub, ayuda_cmd or ayuda_general)
                usa_mg = _buscar_uso_en_meta_genesis(cmd, sub, medio_cloudroom_contenido, cloudroom_lanzar_contenido)
                inventario.append(FuncionCloudroom(
                    comando=cmd,
                    subcomando=sub,
                    descripcion=desc,
                    gasta_creditos=gasta_cred,
                    gasta_cupo_mensual=gasta_cupo,
                    usa_meta_genesis=usa_mg,
                ))

    # Añadir comandos conocidos que puedan no aparecer en el help (fallback)
    comandos_conocidos = {
        "machine": ["list", "show", "providers", "register", "unregister"],
        "loop": ["create", "list", "run", "delete"],
        "director": ["ping", "scan", "lessons", "autonomous"],
        "workflows": ["create", "list", "run", "status"],
        "connect": [],
        "vm": ["create", "list", "delete", "start", "stop"],
        "terminal": ["open", "close", "send"],
        "file": ["read", "write", "list", "delete"],
        "environment": ["list", "show", "status", "diff", "diff-files", "diff-patch", "commit"],
        "skill": ["install", "list", "remove"],
        "plugin": ["install", "list", "remove"],
        "marketplace": ["search", "install", "list", "remove"],
        "instructions": ["set", "get", "list"],
        "github": ["connect", "disconnect", "repos"],
        "secret": ["set", "get", "list", "delete"],
        "keep-awake": ["enable", "disable", "status"],
        "internet-watch": ["enable", "disable", "status"],
        "provider-retry": ["configure", "status"],
        "setup": ["export", "apply"],
        "usage": ["show", "export"],
        "cloud": ["status", "check", "github", "env", "repo", "setup", "auto-delete"],
        "thread": ["spawn", "wait", "list", "count", "fork", "worktree", "context", "tell", "log"],
    }

    existentes = {(f.comando, f.subcomando) for f in inventario}
    for cmd, subs in comandos_conocidos.items():
        if not subs:
            key = (cmd, None)
            if key not in existentes:
                ayuda_cmd = ayudas_subcomandos.get(cmd, ayuda_general)
                desc = _extraer_descripcion(ayuda_general, cmd) or _extraer_descripcion(ayuda_cmd, cmd)
                gasta_cred, gasta_cupo = _detectar_gasto(cmd, None, ayuda_general)
                usa_mg = _buscar_uso_en_meta_genesis(cmd, None, medio_cloudroom_contenido, cloudroom_lanzar_contenido)
                inventario.append(FuncionCloudroom(
                    comando=cmd,
                    subcomando=None,
                    descripcion=desc,
                    gasta_creditos=gasta_cred,
                    gasta_cupo_mensual=gasta_cupo,
                    usa_meta_genesis=usa_mg,
                ))
        else:
            for sub in subs:
                key = (cmd, sub)
                if key not in existentes:
                    ayuda_cmd = ayudas_subcomandos.get(cmd, ayuda_general)
                    desc = _extraer_descripcion(ayuda_cmd, sub)
                    gasta_cred, gasta_cupo = _detectar_gasto(cmd, sub, ayuda_general)
                    usa_mg = _buscar_uso_en_meta_genesis(cmd, sub, medio_cloudroom_contenido, cloudroom_lanzar_contenido)
                    inventario.append(FuncionCloudroom(
                        comando=cmd,
                        subcomando=sub,
                        descripcion=desc,
                        gasta_creditos=gasta_cred,
                        gasta_cupo_mensual=gasta_cupo,
                        usa_meta_genesis=usa_mg,
                    ))

    return sorted(inventario, key=lambda f: (f.comando, f.subcomando or ""))


def inventario_a_dict(inventario: list[FuncionCloudroom]) -> list[dict[str, Any]]:
    """Convierte el inventario a lista de dicts para serialización."""
    return [
        {
            "comando": f.comando,
            "subcomando": f.subcomando,
            "descripcion": f.descripcion,
            "gasta_creditos": f.gasta_creditos,
            "gasta_cupo_mensual": f.gasta_cupo_mensual,
            "usa_meta_genesis": f.usa_meta_genesis,
            "notas": f.notas,
        }
        for f in inventario
    ]


def leer_archivos_meta_genesis() -> tuple[str, str]:
    """Lee el contenido de los archivos de MetaGenesis que usan Cloudroom."""
    import os
    base = os.path.dirname(os.path.abspath(__file__))
    medio = ""
    lanzar = ""
    try:
        with open(os.path.join(base, "medio_cloudroom.py"), encoding="utf-8") as f:
            medio = f.read()
    except OSError:
        pass
    try:
        with open(os.path.join(base, "cloudroom_lanzar.py"), encoding="utf-8") as f:
            lanzar = f.read()
    except OSError:
        pass
    return medio, lanzar


if __name__ == "__main__":
    import json
    import sys

    # Modo CLI: recibe ayuda por stdin o archivos
    if len(sys.argv) > 1 and sys.argv[1] == "--demo":
        # Demo con ayuda simulada
        ayuda_demo = """
Usage: room-cli <command> [options]

Commands:
  status              Show local daemon status
  cloud               Cloud operations
    status            Show cloud account status
    check             Check cloud connectivity
    github            Manage GitHub connection
    env               Manage environment variables
    repo              Manage connected repositories
    setup             Setup cloud configuration
    auto-delete       Configure auto-delete
  thread              Thread operations
    spawn             Spawn a new thread
    wait              Wait for thread completion
    list              List threads
    count             Count threads
    fork              Fork a thread
    worktree          Manage worktrees
    context           Manage thread context
    tell              Send message to thread
    log               Show thread log
  machine             Machine operations
    list              List registered machines
    show              Show machine details
    providers         List machine providers
    register          Register a machine
    unregister        Unregister a machine
  loop                Scheduled executions
    create            Create a loop
    list              List loops
    run               Run a loop
    delete            Delete a loop
  director            Cloudroom Director
    ping              Ping director
    scan              Scan threads
    lessons           Show lessons learned
    autonomous        Toggle autonomous mode
  workflows           Durable workflows
  connect             Connect from phone
  vm                  Virtual machine sandbox
  terminal            Terminal access
  file                File operations
  environment         Environment operations
  skill               Skill management
  plugin              Plugin management
  marketplace         Marketplace
  instructions        Custom instructions
  github              GitHub integration
  secret              Secret management
  keep-awake          Keep awake
  internet-watch      Internet watch
  provider-retry      Provider retry
  setup               Export/apply config
  usage               Usage statistics
"""
        medio, lanzar = leer_archivos_meta_genesis()
        inv = inventario_desde_ayuda(ayuda_demo, {}, medio, lanzar)
        print(json.dumps(inventario_a_dict(inv), ensure_ascii=False, indent=2))