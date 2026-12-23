# -*- coding: utf-8 -*-
"""contactos_entrega · Lo aprobado se entrega a mano, con todo preparado (CON1222G).

No envía nada: deja el texto exacto, el medio y el enlace donde pegarlo, y espera a que una persona diga
«ya lo envié». Antes de preparar y antes de anotar vuelve a mirar la huella, las bajas y el tope del día.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import alcance_objetivos as AO
import contactos_aprobacion as CA
import contactos_borrador as CB

CERRADOS = ("baja", "no interesa")


def _hoy(vinculos: list[dict], ahora: datetime) -> int:
    dia = ahora.astimezone().date()
    return sum(1 for v in vinculos for m in v["recuerdo"]["mensajes_enviados"]
               if datetime.fromisoformat(m["fecha"]).astimezone().date() == dia)


def impedimento(b: dict, home=None, ahora=None, confirmando: bool = False) -> str:
    """Por qué NO se puede entregar ahora mismo; vacío si se puede.

    `confirmando`: la persona ya lo mandó. El tope del día no borra algo que ya ocurrió.
    """
    ahora = ahora or datetime.now(timezone.utc)
    v = AO.obtener_vinculo(b["vinculo"], b["lista"], home)
    valor = str(b["medio"].get("valor") or b["medio"].get("lugar") or "")
    if v["estado"] in CERRADOS:
        return f"el vínculo está en «{v['estado']}»: no se le escribe"
    if v["estado"] == "en pausa":
        return "el vínculo está en pausa"
    if AO.esta_suprimido(valor, home=home) or AO.esta_suprimido(correo=valor, home=home):
        return "pidió no recibir mensajes"
    if CA.huella(b["texto"], b["destinatario"], b["canal"]) != b["huella"]:
        return "el texto, el destinatario o el medio cambiaron: hay que aprobarlo otra vez"
    if not CA.aprobada(b["texto"], b["destinatario"], b["canal"]):
        return "no tiene una aprobación viva"
    enviados = v["recuerdo"]["mensajes_enviados"]
    if any(m["texto"] == b["texto"] for m in enviados):
        return "ese mensaje ya consta como enviado"
    # `puede_contactar` cuenta el tope del día y los 14 días entre mensajes a la misma persona.
    objetivo = {"tipo": "proyecto", "categoria": "otro", "nivel": "medio"}
    registro = {"eventos": [{"tipo": "mensaje", "fecha": m["fecha"]} for m in enviados],
                "envios_hoy": _hoy(AO.listar_vinculos(home=home), ahora)}
    if not confirmando and not AO.puede_contactar(objetivo, registro, ahora=ahora, automatico=False):
        return "se llegó al tope de mensajes de hoy o hace poco que se le escribió"
    return ""


def enlace_para_pegar(b: dict) -> str:
    """Dónde se manda. En correo abre la redacción de Gmail ya rellena; nadie pulsa «Enviar» por la persona."""
    medio, valor = b["medio"]["medio"], str(b["medio"].get("valor") or b["medio"].get("lugar") or "")
    if medio == "email":
        return "https://mail.google.com/mail/?view=cm&fs=1&to=%s&su=%s&body=%s" % (
            quote(valor), quote(b.get("asunto") or "StarSeed OS"), quote(b["texto"]))
    return valor


def preparar(b: dict, home=None, ahora=None) -> dict:
    """La entrega asistida: `{"ok", "aviso", "texto"}`. El texto va aparte para copiarlo tal cual."""
    motivo = impedimento(b, home, ahora)
    if motivo:
        return {"ok": False, "motivo": motivo}
    corta = b["huella"][:8]
    lineas = [f"Aprobado. Listo para mandar a {b['destinatario']} por {b['medio']['medio']}:", enlace_para_pegar(b)]
    if b.get("asunto") and b["medio"]["medio"] != "email":
        lineas.append(f"Asunto: {b['asunto']}")
    lineas += ["Debajo va el texto exacto para copiarlo. Cuando lo mandes, contesta:", f"enviado {corta}"]
    return {"ok": True, "aviso": "\n".join(lineas), "texto": b["texto"]}


def confirmar(b: dict, quien: str, home=None, ahora=None) -> dict:
    """La persona dice que ya lo mandó: se anota, cambia el estado y se fija cuándo mirar si respondió."""
    ahora = ahora or datetime.now(timezone.utc)
    motivo = impedimento(b, home, ahora, confirmando=True)
    if motivo:
        return {"ok": False, "motivo": motivo}
    v = AO.obtener_vinculo(b["vinculo"], b["lista"], home)
    if v["estado"] == "aprobado":
        AO.mover_estado(v["id"], v["lista"], "enviado", quien, f"enviado por {b['medio']['medio']}", home=home, ahora=ahora)
    AO.agregar_mensaje_enviado(v["id"], v["lista"], b["texto"], b["canal"], fecha=ahora, home=home)
    dia = (ahora + timedelta(days=AO.DIAS_RECORDATORIO)).date().isoformat()
    AO.anotar(v["id"], v["lista"], "Mensaje enviado", quien, proximo_paso=f"mirar si respondió el {dia}", home=home)
    CB.guardar({**b, "estado": "enviado", "enviado": ahora.isoformat(timespec="seconds")}, home)
    return {"ok": True, "seguimiento": dia}
