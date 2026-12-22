# -*- coding: utf-8 -*-
"""contactos_ordenes · Decidir sobre un borrador desde cualquier chat del canal (CON1222F).

`aprobar <huella>`, `editar <huella>: texto`, `rechazar <huella>`, `enviado <huella>` y `baja <huella>`. Quién
lo pide lo certifica el medio (campo `autor` que pone el cartero o la consola), nunca el texto. Un «sí» suelto
no aprueba nada.
"""
from __future__ import annotations

import re

import alcance_objetivos as AO
import contactos_aprobacion as CA
import contactos_borrador as CB
import contactos_entrega as CE

RE_ORDEN = re.compile(
    r"^\s*/?(?P<verbo>aprobar|apruebo|editar|rechazar|rechazo|enviado|ya lo envi[ée]|baja)\s+(?P<huella>[0-9a-f]{4,64})\b"
    r"\s*:?\s*(?P<resto>.*)$", re.I | re.S)
VERBOS = {"apruebo": "aprobar", "rechazo": "rechazar", "ya lo envié": "enviado", "ya lo envie": "enviado"}
SIN_AUTOR = ("Desde este chat no puedo comprobar quién eres, así que no hice nada. Decídelo desde Telegram "
             "(@StarSeed_Contactos_bot) o desde el canal en MetaGenesis en la Mac.")


def interpretar(texto: str) -> dict | None:
    """`{"verbo", "huella", "resto"}` o None si no es una orden. PURA."""
    m = RE_ORDEN.match(str(texto or ""))
    if not m:
        return None
    verbo = m["verbo"].lower()
    resto = m["resto"].strip()
    verbo = VERBOS.get(verbo, verbo)
    # «aprobar 1a2b3c4d pero cambia el final» no es una aprobación.
    if verbo != "editar" and resto:
        return {"verbo": "dudosa", "huella": m["huella"].lower(), "resto": resto}
    return {"verbo": verbo, "huella": m["huella"].lower(), "resto": resto}


def autor_de(mensaje: dict) -> tuple[CA.Autor | None, str]:
    """El autor que certificó el medio, o (None, "")."""
    a = mensaje.get("autor")
    if not isinstance(a, dict) or not a.get("id") or not a.get("medio"):
        return None, ""
    return CA.Autor(str(a["id"]), agente=bool(a.get("agente")), reenviado=bool(a.get("reenviado")),
                    citado=bool(a.get("citado"))), str(a["medio"])


def _estado(b: dict, destino: str, quien: str, motivo: str, home=None) -> None:
    v = AO.obtener_vinculo(b["vinculo"], b["lista"], home)
    if v["estado"] == destino:
        return
    if AO.es_transicion_valida(v["estado"], destino):
        AO.mover_estado(v["id"], v["lista"], destino, quien, motivo, home=home)
    elif destino == "borrador" and v["estado"] == "aprobado":
        # La cadena no vuelve atrás sola; al editar lo aprobado, aquí sí: lo ha pedido una persona.
        AO.forzar_estado(v["id"], v["lista"], destino, quien, motivo, home=home)


def atender(mensaje: dict, home=None, canales=None, duenas=None) -> dict | None:
    """Cumple la orden y devuelve `{"ok", "respuestas": [textos], "borrador"?}`; None si no era una orden."""
    orden = interpretar(mensaje.get("texto"))
    if orden is None:
        return None

    def no(texto):
        return {"ok": False, "respuestas": [texto]}

    if orden["verbo"] == "dudosa":
        return no("No lo apliqué: la orden lleva algo más detrás. Para cambiar el texto usa "
                  f"«editar {orden['huella'][:8]}: texto nuevo»; para lo demás, la orden sola.")
    autor, medio = autor_de(mensaje)
    if autor is None:
        return no(SIN_AUTOR)
    encontrados = CB.por_huella(orden["huella"], home)
    if len(encontrados) != 1:
        return no("Esa clave vale para dos borradores: escribe más caracteres." if encontrados else
                  "No encuentro ese borrador. Puede que se editara y tenga otra clave: usa los 8 caracteres de la última tarjeta.")
    b, verbo = encontrados[0], orden["verbo"]
    quien = f"{medio}:{autor.id}"
    if b["estado"] == "enviado" and verbo != "baja":
        return no("Ese mensaje ya consta como enviado.")
    if verbo == "enviado":
        canales = CA._canales() if canales is None else canales
        motivo = CA._motivo_de_rechazo(autor, medio, canales, CA._duenas(canales) if duenas is None else duenas)
        r = {"ok": False, "motivo": motivo} if motivo else CE.confirmar(b, quien, home)
        if not r["ok"]:
            return no(f"No lo anoté: {r['motivo']}.")
        return {"ok": True, "borrador": {**b, "estado": "enviado"}, "respuestas": [
            f"Anotado como enviado a {b['destinatario']}. El {r['seguimiento']} te recuerdo mirar si respondió."]}
    if verbo == "editar" and not orden["resto"]:
        return {"ok": True, "respuestas": [f"Escribe «editar {b['huella'][:8]}:» y detrás el texto nuevo entero. "
                                           "El de ahora va debajo para copiarlo.", b["texto"]]}
    if verbo == "editar":
        fallos = CB.validar_borrador(orden["resto"], [f for f in b["fuentes"] if f["afirmacion"] in orden["resto"]])
        if fallos:
            return no("No guardé el cambio:\n" + "\n".join(f"• {f}" for f in fallos))
        r = CA.decidir("editar", orden["resto"], b["destinatario"], b["canal"], autor, medio, canales, duenas)
        if not r["ok"]:
            return no(f"No guardé el cambio: {r['motivo']}.")
        b = CB.guardar({**b, "texto": orden["resto"], "traduccion": "", "huella": r["huella"], "estado": CB.ESPERA,
                        "version": int(b.get("version") or 1) + 1,
                        "fuentes": [f for f in b["fuentes"] if f["afirmacion"] in orden["resto"]]}, home)
        _estado(b, "borrador", quien, "texto editado", home)
        return {"ok": True, "respuestas": [CB.tarjeta(b)], "borrador": b}
    r = CA.decidir("aprobar" if verbo == "aprobar" else "rechazar", b["texto"], b["destinatario"], b["canal"],
                   autor, medio, canales, duenas)
    if not r["ok"]:
        return no(f"No hice nada: {r['motivo']}.")
    if verbo == "aprobar":
        entrega = CE.preparar(b, home)
        if not entrega["ok"]:
            return no(f"Aprobado, pero no se puede entregar: {entrega['motivo']}.")
        _estado(b, "aprobado", quien, "mensaje aprobado", home)
        b = CB.guardar({**b, "estado": "aprobado"}, home)
        return {"ok": True, "respuestas": [entrega["aviso"], entrega["texto"]], "borrador": b}
    b = CB.guardar({**b, "estado": "rechazado"}, home)
    if verbo == "baja":
        AO.suprimir(str(b["medio"].get("valor") or b["medio"].get("lugar")), home=home)
        _estado(b, "baja", quien, "no contactar", home)
        return {"ok": True, "respuestas": [f"{b['destinatario']} queda en baja: no se le vuelve a escribir."],
                "borrador": b}
    return {"ok": True, "borrador": b, "respuestas": [f"Borrador rechazado. No se envía nada a {b['destinatario']}. "
                                       "Si quieres otro enfoque, dime cuál en este chat."]}
