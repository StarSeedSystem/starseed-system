#!/usr/bin/env python3
"""CON1222E · Puerta única de aprobación del canal «Contactos y difusión».

Se aprueba un texto, un destinatario y un canal de envío (huella SHA-256). Decide el identificador que da
el medio, nunca un nombre escrito. El registro guarda huellas, sin datos de la persona contactada.
`aprobadores` (en el canal `contactos` de `~/.starseed/canales-direccion.json`) y `duena` son listas de
«medio:identificador», por ejemplo «telegram:123». La persona dueña aprueba siempre.
"""
import hashlib
import json
import time
from dataclasses import dataclass
from typing import Any, Dict, Optional, Set

import alcance_aprobacion as registro

ACCIONES = {"aprobar": "aprobado", "editar": "editado", "rechazar": "rechazado"}
# En un chat privado de Telegram, el id del chat es el id de la persona. Los grupos (negativos) no valen.
CHATS_DE_LA_DUENA = ("TELEGRAM_CONTACTOS_CHAT_ID", "TELEGRAM_MAGGACORTEX_CHAT_ID", "TELEGRAM_CHAT_ID")


@dataclass(frozen=True)
class Autor:
    """Quién da la orden, según el medio. Las marcas las pone el medio, no el texto del mensaje."""
    id: str
    agente: bool = False
    reenviado: bool = False
    citado: bool = False


def huella(texto: str, destinatario: str, canal: str) -> str:
    """Huella SHA-256 de texto, destinatario y canal."""
    crudo = json.dumps([texto, destinatario, canal], ensure_ascii=False)
    return hashlib.sha256(crudo.encode("utf-8")).hexdigest()


def _clave(destinatario: str, canal: str) -> str:
    return huella("", destinatario, canal)


def _canales() -> Dict[str, Any]:
    from sincronizador_direccion import cargar_canales_direccion
    return cargar_canales_direccion()


def _duenas(canales: Dict[str, Any]) -> Set[str]:
    from entorno import leer_clave
    propias = (canales.get("contactos") or {}).get("duena")
    ids = {str(x).strip() for x in propias} if isinstance(propias, list) else set()
    for nombre in CHATS_DE_LA_DUENA:
        chat = str(leer_clave(nombre)).strip()
        if chat.isdigit():
            ids.add(f"telegram:{chat}")
    return ids


def _motivo_de_rechazo(autor: Any, medio: str, canales: Dict[str, Any], duenas: Set[str]) -> str:
    """Vacío si la persona puede decidir; si no, por qué. Ante la duda, no puede."""
    if not isinstance(autor, Autor) or not str(autor.id).strip() or not medio:
        return "falta el identificador que da el medio"
    if autor.agente or autor.reenviado or autor.citado:
        return "un agente, un reenvío o un texto citado no aprueban"
    lista = (canales.get("contactos") or {}).get("aprobadores")
    permitidos = set(duenas) | ({str(x).strip() for x in lista} if isinstance(lista, list) else set())
    if f"{medio}:{str(autor.id).strip()}" not in permitidos:
        return "esa persona no está entre quienes aprueban"
    return ""


def _anular(destinatario: str, canal: str) -> None:
    """Anula toda aprobación viva para ese destinatario por ese canal."""
    clave = _clave(destinatario, canal)
    for r in registro._leer_registros():
        misma = r.get("clave") == clave or (r.get("destinatario"), r.get("canal")) == (destinatario, canal)
        if misma and r.get("estado") == "aprobado":
            registro._invalidar_hash(r.get("hash"))


def decidir(accion: str, texto: str, destinatario: str, canal: str, autor: Autor, medio: str,
            canales: Optional[Dict[str, Any]] = None, duenas: Optional[Set[str]] = None) -> Dict[str, Any]:
    """Aprobar, editar o rechazar. En «editar», `texto` es el nuevo y queda sin aprobar."""
    if accion not in ACCIONES or not all(str(v or "").strip() for v in (texto, destinatario, canal)):
        return {"ok": False, "motivo": "acción desconocida o faltan texto, destinatario o canal"}
    canales = _canales() if canales is None else canales
    duenas = _duenas(canales) if duenas is None else duenas
    motivo = _motivo_de_rechazo(autor, medio, canales, duenas)
    if motivo:
        return {"ok": False, "motivo": motivo}
    _anular(destinatario, canal)
    marca = huella(texto, destinatario, canal)
    registro._guardar_registro({
        "hash": marca, "clave": _clave(destinatario, canal), "estado": ACCIONES[accion],
        "quien": f"{medio}:{str(autor.id).strip()}", "cuando": time.strftime("%Y-%m-%d %H:%M:%S"),
    })
    return {"ok": True, "motivo": "", "huella": marca, "estado": ACCIONES[accion]}


def aprobada(texto: str, destinatario: str, canal: str) -> bool:
    """¿Sigue viva la aprobación de este texto exacto? Manda el último registro de la huella."""
    marca = huella(texto, destinatario, canal)
    estados = [r.get("estado") for r in registro._leer_registros() if r.get("hash") == marca]
    return bool(estados) and estados[-1] == "aprobado"


def aprobar_alcance(hash_id: str, huella_vista: str, autor: Autor, medio: str,
                    canales: Optional[Dict[str, Any]] = None, duenas: Optional[Set[str]] = None) -> Dict[str, Any]:
    """Adaptador: `peticiones_alcance.aprobar_alcance` solo tras pasar por la puerta."""
    import peticiones_alcance
    entrada = peticiones_alcance.obtener_por_id(hash_id) or {}
    texto = entrada.get("mensaje_borrador")
    destinatario, canal = entrada.get("destinatario"), entrada.get("canal_url")
    if not isinstance(texto, str) or texto.startswith("Error generando mensaje"):
        return {"ok": False, "motivo": "no hay borrador que aprobar"}
    if huella_vista != huella(texto, str(destinatario), str(canal)):
        return {"ok": False, "motivo": "el borrador cambió: revísalo y aprueba de nuevo"}
    resultado = decidir("aprobar", texto, destinatario, canal, autor, medio, canales, duenas)
    if resultado["ok"]:
        peticiones_alcance.aprobar_alcance(hash_id)
    return resultado

