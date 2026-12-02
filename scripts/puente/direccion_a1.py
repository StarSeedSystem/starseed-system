#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Dirección audiovisual A1 — funciones para publicar, avisar y NotebookLM (DAV1201).

Porta de ~/.starseed/canal/prd1201_a1.py al repo sin depender de archivos externos.
Modo: Sin red (pruebas) o con clientes reales (ejecución).
"""
from __future__ import annotations

import json
import os
import subprocess
import tempfile
import time
from dataclasses import dataclass
from typing import Any

CARPETA_PRODUCCION = os.path.expanduser("~/.starseed/produccion")
DRIVE_CARPETA = "Pláticas y videos/Producción StarSeed"
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_A1_BOT_TOKEN", "")
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_A1_CHAT_ID", "")


@dataclass
class ResultadoPublicar:
    ok: bool
    enlace: str = ""
    ficha: str = ""
    estado: str = ""
    error: str = ""
    id: str = ""


def leer_token_google(alias: str = "alex") -> str | None:
    """Lee el refresh_token del archivo de cuentas y devuelve access_token."""
    ruta = os.path.expanduser(f"~/.starseed/cuentas/{alias}.json")
    if not os.path.exists(ruta):
        return None
    try:
        with open(ruta, encoding="utf-8") as f:
            c = json.load(f)
    except (OSError, json.JSONDecodeError):
        return None
    if not c.get("refresh_token"):
        return None
    import urllib.request
    datos = urllib.parse.urlencode({
        "client_id": c.get("client_id", ""),
        "client_secret": c.get("client_secret", ""),
        "refresh_token": c.get("refresh_token", ""),
        "grant_type": "refresh_token",
    }).encode()
    req = urllib.request.Request(
        c.get("token_uri") or "https://oauth2.googleapis.com/token",
        data=datos,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            respuesta = json.loads(r.read().decode())
            return respuesta.get("access_token")
    except Exception:
        return None


def urlparse_encode(params: dict[str, str]) -> str:
    import urllib.parse
    return urllib.parse.urlencode(params)


def publicar_documento_drive(
    titulo: str,
    contenido_md: str,
    carpeta: str,
    cliente_drive: Any = None,
) -> ResultadoPublicar:
    """Publica un documento Markdown como Google Doc y devuelve el enlace.

    Args:
        titulo: Título del documento
        contenido_md: Contenido en Markdown
        carpeta: Ruta de Drive donde publicar (ej: "00 Ficha y plan/#01 · Película principal")
        cliente_drive: Cliente Drive con methods crear_o_actualizar(path, contenido, mime) -> dict

    Si cliente_drive es None, falla gracefulmente (modo prueba o sin red).
    """
    if cliente_drive is None:
        return ResultadoPublicar(ok=False, error="sin cliente Drive")

    ruta_drive = f"{DRIVE_CARPETA}/{carpeta}/{titulo}.md"
    try:
        doc = cliente_drive.crear_o_actualizar(ruta_drive, contenido_md, "text/markdown")
        if doc and doc.get("id"):
            enlace = f"https://docs.google.com/document/d/{doc['id']}"
            return ResultadoPublicar(
                ok=True,
                enlace=enlace,
                ficha=enlace,
                estado="creado",
            )
        return ResultadoPublicar(ok=False, error="sin id de Drive")
    except Exception as e:
        return ResultadoPublicar(ok=False, error=str(e)[:200])


def publicar_pedido_drive(
    titulo: str,
    contenido_md: str,
    cliente_drive: Any = None,
) -> ResultadoPublicar:
    """Publica un pedido/documento en Drive.
    
    Usa la carpeta '0 · Índice y tablero/Pedidos del canal'.
    """
    if cliente_drive is None:
        return ResultadoPublicar(ok=False, error="sin cliente Drive")

    carpeta = "0 · Índice y tablero/Pedidos del canal"
    ruta_drive = f"{DRIVE_CARPETA}/{carpeta}/{titulo}.md"
    try:
        doc = cliente_drive.crear_o_actualizar(ruta_drive, contenido_md, "text/markdown")
        if doc and doc.get("id"):
            enlace = f"https://docs.google.com/document/d/{doc['id']}"
            return ResultadoPublicar(
                ok=True,
                enlace=enlace,
                ficha=enlace,
                estado="creado",
            )
        return ResultadoPublicar(ok=False, error="sin id de Drive")
    except Exception as e:
        return ResultadoPublicar(ok=False, error=str(e)[:200])


def avisar_telegram(
    html: str,
    botones: list[list[str]] | None = None,
    cliente: Any = None,
) -> ResultadoPublicar:
    """Envía un aviso al chat de Telegram.

    Args:
        html: HTML del mensaje (sin etiquetas de botón)
        botones: Lista de [texto, url] para botones
        cliente: Cliente con method enviarMensaje(texto, botones) -> dict

    Si cliente es None, falla gracefulmente.
    """
    if cliente is None:
        return ResultadoPublicar(ok=False, error="sin cliente Telegram")

    try:
        r = cliente.enviar_mensaje(html, botones=botones)
        if r.get("ok"):
            return ResultadoPublicar(ok=True, enlace="aviso enviado", estado="enviado")
        return ResultadoPublicar(ok=False, error=r.get("description", "error desconocido"))
    except Exception as e:
        return ResultadoPublicar(ok=False, error=str(e)[:200])


def nb_consultar(
    pregunta: str,
    timeout: int = 300,
    cliente_nb: Any = None,
) -> str:
    """Consulta NotebookLM con una pregunta y devuelve la respuesta.

    Args:
        pregunta: Texto de la pregunta
        timeout: Timeout en segundos
        cliente_nb: Cliente con method consultar(q) -> respuesta

    Si cliente_nb es None, devuelve string vacío (modo prueba).
    """
    if cliente_nb is None:
        return ""
    try:
        return cliente_nb.consultar(pregunta, timeout=timeout)
    except Exception:
        return ""


def subir_archivo(
    archivo_local: str,
    carpeta_drive: str,
    cliente_drive: Any = None,
) -> ResultadoPublicar:
    """Sube un archivo local a Google Drive en la carpeta especificada.

    Args:
        archivo_local: Ruta al archivo local
        carpeta_drive: Carpeta de Drive destino (ej: "#01/04 Bocetos Blender/escena_01")
        cliente_drive: Cliente Drive con method subir_archivo(ruta_local, carpeta) -> dict

    Returns:
        ResultadoPublicar con ok, enlace, id, estado, error
    """
    if cliente_drive is None:
        return ResultadoPublicar(ok=False, error="sin cliente Drive")

    if not os.path.exists(archivo_local):
        return ResultadoPublicar(ok=False, error=f"archivo no existe: {archivo_local}")

    try:
        if hasattr(cliente_drive, "subir_archivo"):
            r = cliente_drive.subir_archivo(archivo_local, carpeta_drive)
            return ResultadoPublicar(
                ok=True,
                enlace=r.get("enlace", f"https://drive.google.com/file/d/{r.get('id', '')}"),
                id=r.get("id", ""),
                estado="subido",
            )
        return ResultadoPublicar(ok=False, error="cliente sin método subir_archivo")
    except Exception as e:
        return ResultadoPublicar(ok=False, error=str(e)[:200])


def contexto_marca_breve(
    marca_texto: str,
    publicos: str,
) -> str:
    """Genera el fragmento de contexto marca breve para MetaGenesis.

    Args:
        marca_texto: Texto de la identidad de marca
        publicos: Texto de los públicos

    Devuelve el texto combinado recortado a ~1100 chars.
    """
    combinado = f"# Identidad StarSeed (breve)\n\n" + (marca_texto[:1100] if marca_texto else "") + "\n\n" + (publicos[:700] if publicos else "")
    return combinado.strip()


def preparar_contexto_starseed(
    marca: str,
    fundamentos_nb: str,
    publicos: str,
) -> dict[str, str]:
    """Prepara los fragmentos de contexto StarSeed.

    Args:
        marca: Texto de la filosofía como firma
        fundamentos_nb: Fundamentos vía NotebookLM (opcional)
        publicos: Texto de los públicos

    Returns:
        Dict con 'marca', 'fundamentos', 'publicos', 'os' claves
    """
    return {
        "marca": marca[:1900] if marca else "",
        "fundamentos": (fundamentos_nb or "")[:1800],
        "publicos": publicos[:2500] if publicos else "",
        "os": "StarSeed OS (áreas reales, en desarrollo)",
    }


# ─── CLI ───────────────────────────────────────────────────────────────────────


def cli_publicar(args: list[str]) -> int:
    """CLI: publicar documento en Drive.

    Uso: direccion_a1.py publicar <etapa> <titulo> <carpeta>
    Lee contenido del stdin.
    """
    if len(args) < 4:
        print("uso: direccion_a1.py publicar <etapa> <titulo> <carpeta>")
        print("  lee contenido del stdin")
        return 1

    etapa = args[1]
    titulo = args[2]
    carpeta = args[3]

    try:
        contenido = subprocess.run(
            ["cat"],
            capture_output=True,
            text=True,
            timeout=60
        )
        md = contenido.stdout
    except Exception as e:
        print(f"error leyendo stdin: {e}")
        return 1

    r = publicar_documento_drive(titulo, md, carpeta)
    if r.ok:
        print(json.dumps({"ok": True, "enlace": r.enlace, "estado": r.estado}, ensure_ascii=False))
        return 0
    print(json.dumps({"ok": False, "error": r.error}, ensure_ascii=False))
    return 1


def cli_publicar_pedido(args: list[str]) -> int:
    """CLI: publicar pedido/documento en Drive.
    
    Uso: direccion_a1.py publicar_pedido <titulo>
    Lee contenido del stdin.
    """
    if not args:
        print("uso: direccion_a1.py publicar_pedido <titulo>")
        print("  lee contenido del stdin")
        return 1

    titulo = args[0]
    try:
        md = input()
    except Exception as e:
        print(f"error leyendo stdin: {e}")
        return 1

    r = publicar_pedido_drive(titulo, md)
    if r.ok:
        print(json.dumps({"ok": True, "enlace": r.enlace, "estado": r.estado}, ensure_ascii=False))
        return 0
    print(json.dumps({"ok": False, "error": r.error}, ensure_ascii=False))
    return 1


def cli_avisar(args: list[str]) -> int:
    """CLI: enviar aviso por Telegram.

    Uso: direccion_a1.py avisar <botones.json>
    Lee HTML del stdin.
    """
    if not args:
        print("uso: direccion_a1.py avisar <botones.json>")
        print("  lee HTML del stdin")
        return 1

    try:
        with open(args[0], encoding="utf-8") as f:
            botones = json.load(f)
    except Exception as e:
        print(f"error leyendo botones: {e}")
        return 1

    try:
        html = input()
    except Exception as e:
        print(f"error leyendo stdin: {e}")
        return 1

    r = avisar_telegram(html, botones=botones)
    if r.ok:
        print(json.dumps({"ok": True, "enlace": r.enlace}, ensure_ascii=False))
        return 0
    print(json.dumps({"ok": False, "error": r.error}, ensure_ascii=False))
    return 1


def cli_nb(args: list[str]) -> int:
    """CLI: consultar NotebookLM.

    Uso: direccion_a1.py nb <numero>
    Pregunta de investigación por número de caso.
    """
    if not args:
        print("uso: direccion_a1.py nb <numero>")
        return 1

    try:
        numero = int(args[0])
    except ValueError:
        print("error: numero debe ser entero")
        return 1

    pregunta = f"Para caso #{numero:02d}: ¿qué material de la biblioteca es relevante? Resume ideas clave, datos citables, decisiones previas y referencias, en 300 palabras como mucho."
    respuesta = nb_consultar(pregunta)

    print(json.dumps({"ok": True, "respuesta": respuesta}, ensure_ascii=False))
    return 0


def cli_subir_archivo(args: list[str]) -> int:
    """CLI: subir archivo a Drive.

    Uso: direccion_a1.py subir_archivo <archivo_local> <carpeta_drive>
    """
    if len(args) < 2:
        print("uso: direccion_a1.py subir_archivo <archivo_local> <carpeta_drive>")
        return 1

    archivo_local = args[0]
    carpeta_drive = args[1]

    r = subir_archivo(archivo_local, carpeta_drive)
    if r.ok:
        print(json.dumps({"ok": True, "enlace": r.enlace, "id": r.id, "estado": r.estado}, ensure_ascii=False))
        return 0
    print(json.dumps({"ok": False, "error": r.error}, ensure_ascii=False))
    return 1


def main(argv: list[str]) -> int:
    if not argv:
        print(json.dumps({"ok": True, "mensaje": "Módulo direccion_a1.py cargado"}, ensure_ascii=False, indent=2))
        return 0

    cmd = argv[0]
    rest_args = argv[1:]

    if cmd == "publicar":
        return cli_publicar(rest_args)
    if cmd == "publicar_pedido":
        return cli_publicar_pedido(rest_args)
    if cmd == "avisar":
        return cli_avisar(rest_args)
    if cmd == "nb":
        return cli_nb(rest_args)
    if cmd == "subir_archivo":
        return cli_subir_archivo(rest_args)

    return 0


if __name__ == "__main__":
    import sys
    raise SystemExit(main(sys.argv[1:] if len(sys.argv) > 1 else []))