#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PRU1128B · Genera starseed_memory_root/pruebas/bateria-1128.json (cuatro neuronas de prueba).

Aparatos: mac (MaggaBook), maggabox (Maggabox, Linux), tableta (Maggaboard), telefono (Maggaphone).
Bloques: B1 enlace por antena (por par), B2 mensajes de malla, B3 archivos, B4 control y B5 llamadas
(estos cuatro, en cada dirección origen→destino). Los criterios reutilizan el vocabulario del registro real
de la 1118 (enlaces.log y control-neuronas.log). En B4 solo se exige lo que
queda registrado de verdad; lo que necesita el control-neuronas.log (`debe_nativo`) se anota «no medido» si la fuente es el espejo.

Cada prueba lleva `manos`: {persona: [...], direccion: [órdenes sin manos]}. Hoy la dirección solo puede
lanzar sin manos la orden `prueba-control` (B1 y B4); mensajes, archivos y llamadas no tienen orden
automática todavía y se marcan `pendiente_automatizar`.

Uso: python3 scripts/puente/generar_bateria_1128.py [--comprobar]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

SALIDA = Path(__file__).resolve().parents[2] / "starseed_memory_root" / "pruebas" / "bateria-1128.json"

APARATOS = ("mac", "maggabox", "tableta", "telefono")
NOMBRE = {"mac": "MaggaBook", "maggabox": "Maggabox", "tableta": "Maggaboard", "telefono": "Maggaphone"}
CODIGO = {"mac": "MB", "maggabox": "MX", "tableta": "TB", "telefono": "TF"}
BLE_CAPAZ = ("mac", "tableta", "telefono")  # la Maggabox no se prueba por Bluetooth
ANDROID = ("tableta", "telefono")  # su control-neuronas.log no llega a la Mac: solo el espejo
ANTENA_ID = {"ble": "BLE", "wifi": "WIFI", "malla": "MALLA"}
DURACION_MS = 15_000

SIN_FALLO_RELEVO = r"relevo.*agotado destino="
# PRU1129B · «enlace vivo». Antes B1 exigía `· (abierto|ligado) ·`, que solo se escribe al ABRIR el
# enlace: con el enlace ya estable no aparecía en 15 s y la prueba salía «parcial» aunque todo fuera
# bien. Se acepta cualquiera de las pruebas que el registro real deja en la ventana:
#   · `· abierto ·` / `· ligado ·` (la apertura de siempre);
#   · `ble-enlace … escrituras/s=N` (el enlace BLE está moviendo datos);
#   · `control-medio cambio … a=…` (el control eligió un medio vivo, p. ej. a=directo:red-local);
#   · `· hola ·` / `· llamada · … neurona <id>` (intercambio con la neurona del otro extremo).
ENLACE_VIVO = (
    r"(?:· (?:abierto|ligado) ·"
    r"|ble-enlace.*escrituras/s=\d"
    r"|control-medio cambio .* a=\S+"
    r"|· (?:hola|llamada) ·[^\n]*(?:neurona [0-9a-f-]{8,}|senal-recibida|contestada))"
)
CONTROL_PERSONA = (
    "En {destino}, enciende «Control entre mis neuronas» (solo si no está ya encendido).",
    "En {destino}, acepta al controlador {origen} cuando lo pida.",
)


def _pares() -> list[tuple[str, str]]:
    return [(a, b) for i, a in enumerate(APARATOS) for b in APARATOS[i + 1:]]


def _direcciones() -> list[tuple[str, str]]:
    return [(a, b) for a in APARATOS for b in APARATOS if a != b]


def _criterios_enlace(antena: str, a: str, b: str) -> dict[str, dict[str, list[str]]]:
    if antena == "ble":
        debe = [ENLACE_VIVO]
        no_debe = []  # un «perdido» suelto es normal en un enlace vivo (se midió en el registro real): no es fallo
    elif antena == "wifi":
        debe = [ENLACE_VIVO]
        no_debe = []
    else:
        # La malla exige además su propio relevo: si el mensaje cruzó, el enlace estaba vivo.
        debe = [r"relevo.*(entregado destino=|relevo-pasa)", ENLACE_VIVO]
        no_debe = [SIN_FALLO_RELEVO]
    return {x: {"debe": list(debe), "no_debe": list(no_debe)} for x in (a, b)}


def _criterios_direccional(bloque: str, o: str, d: str) -> dict[str, dict[str, list[str]]]:
    if bloque == "B2":
        return {
            o: {"debe": [r"mensaje-malla.*(enviado|entregado)"], "no_debe": [SIN_FALLO_RELEVO]},
            d: {"debe": [r"mensaje-malla.*entregado via="], "no_debe": [SIN_FALLO_RELEVO]},
        }
    if bloque == "B3":
        return {
            o: {"debe": [r"archivo.*(enviado|aceptado)", r"archivo.*(verificado|hash-ok)"], "no_debe": [r"archivo.*fallo"]},
            d: {"debe": [r"archivo.*recibido", r"archivo.*verificado"], "no_debe": [r"archivo.*fallo"]},
        }
    if bloque == "B4":
        # Solo lo que de verdad queda registrado (comprobado en enlaces.log y control-neuronas.log reales):
        #  · aparato que CONTROLA: la línea de cierre `prueba-control fin … resultado=ok` del ejecutor (en su propio
        #    registro o en el espejo de la Mac) o `prueba-control fin id=<orden> ok=true` del actor, y nada de
        #    `prueba-fin … resultado=fallo`;
        #  · aparato Android CONTROLADO: `control-aviso … estado=abierta` y `control-sesion · inicio de=…` (nativa),
        #    que sí llegan por el espejo;
        #  · Mac o Maggabox CONTROLADAS: `"ev":"sesion-abierta"` del control-neuronas.log (el JSON lleva `detalle` ANTES
        #    de `ev`). Va en `debe_nativo`: con otra fuente que local o ssh se anota «no medido», nunca fallo.
        sin_rechazo = [r"motivo=(sin-indicador-nativo|pausa-local)[^\n]*\"ev\":\"sesion-rechazada\""]
        cierre = r"prueba-control fin id=\S+ (destino=\S+ dur=\d+ resultado=ok|ok=true)"
        controla = {"debe": [cierre], "no_debe": [r"prueba-fin id=\S+ resultado=fallo"]}
        if d in ANDROID:
            controlado: dict[str, list[str]] = {
                "debe": [r"control-aviso .*estado=abierta", r"control-sesion · inicio de=\S+ nivel=(controlar|ver)"],
                "no_debe": sin_rechazo,
            }
        else:
            controlado = {
                "debe": [],
                "debe_nativo": [r"nivel=(controlar|ver) alcance=(total|protegido)[^\n]*\"ev\":\"sesion-abierta\""],
                "no_debe": sin_rechazo,
            }
        return {o: controla, d: controlado}
    return {  # B5 llamadas
        o: {"debe": [r"llamada.*inicio", r"llamada.*(contestada|medio=(webrtc|enlace-datos))"], "no_debe": [r"llamada.*fin.*sin-enlace"]},
        d: {"debe": [r"llamada.*(senal-recibida|contestada)", r"llamada.*medio=(webrtc|enlace-datos)"], "no_debe": [r"llamada.*fin.*sin-enlace"]},
    }


def _orden(o: str, d: str, antena: str) -> dict[str, Any]:
    return {"tipo": "prueba-control", "origen": o, "destino": d, "duracion": DURACION_MS,
            "fuente": "malla" if antena == "malla" else "auto"}


def _prueba(pid: str, bloque: str, titulo: str, aparatos: list[str], antena: str, par: str,
            persona: list[str], direccion: list[dict[str, Any]], criterios: dict[str, Any],
            pendiente: bool = False) -> dict[str, Any]:
    pasos = [f"[Persona] {p}" for p in persona]
    for ord_ in direccion:
        pasos.append(f"[Dirección, sin manos] Lanza prueba-control de {NOMBRE[ord_['origen']]} hacia {NOMBRE[ord_['destino']]} "
                     f"({ord_['fuente']}, {ord_['duracion'] // 1000} s).")
    if pendiente:
        pasos.append("[Dirección] Aún no hay orden automática para esta prueba: la lanza la persona (ver Persona).")
    pasos.append("[Dirección, sin manos] Recoge los registros de las neuronas, evalúa los criterios y cierra con el resultado.")
    manos: dict[str, Any] = {"persona": persona, "direccion": direccion}
    if pendiente:
        manos["pendiente_automatizar"] = True
    return {"id": pid, "bloque": bloque, "ronda": int(bloque[1:]), "titulo": titulo, "aparatos": aparatos,
            "antena": antena, "par": par, "pasos": pasos, "manos": manos, "criterios": criterios}


def construir() -> dict[str, Any]:
    pruebas: list[dict[str, Any]] = []
    # B1 · enlace por antena (el par es simétrico: un control del primero al segundo lo ejercita)
    for a, b in _pares():
        for antena in ("ble", "wifi", "malla"):
            if antena == "ble" and not (a in BLE_CAPAZ and b in BLE_CAPAZ):
                continue
            persona = [t.format(origen=NOMBRE[a], destino=NOMBRE[b]) for t in CONTROL_PERSONA]
            pruebas.append(_prueba(
                f"B1-{CODIGO[a]}{CODIGO[b]}-{ANTENA_ID[antena]}", "B1",
                f"Enlace por {antena} entre {NOMBRE[a]} y {NOMBRE[b]}", [a, b], antena, f"{a}↔{b}",
                persona, [_orden(a, b, antena)], _criterios_enlace(antena, a, b)))
    # B2..B5 · en cada dirección
    textos = {
        "B2": ("Mensaje de malla {O}→{D}", ["Envía un mensaje de {O} a {D} por la malla.", "Comprueba que {D} lo recibe."], True),
        "B3": ("Archivo {O}→{D} con huella", ["Envía un archivo pequeño de {O} a {D} por la malla.", "Comprueba que {D} lo acepta y que la huella coincide."], True),
        "B4": ("Control remoto {O}→{D}", None, False),
        "B5": ("Llamada {O}→{D}", ["Llama desde {O} a {D}.", "Contesta en {D} y confirma que hay audio y vídeo."], True),
    }
    for bloque, (titulo, pasos_p, pendiente) in textos.items():
        for o, d in _direcciones():
            fmt = {"o": o, "d": d, "O": NOMBRE[o], "D": NOMBRE[d]}
            if pasos_p is None:
                persona = [t.format(origen=NOMBRE[o], destino=NOMBRE[d]) for t in CONTROL_PERSONA]
                direccion = [_orden(o, d, "malla")]
            else:
                persona, direccion = [p.format(**fmt) for p in pasos_p], []
            pruebas.append(_prueba(
                f"{bloque}-{CODIGO[o]}-{CODIGO[d]}", bloque, titulo.format(**fmt),
                [o, d], "malla", f"{o}→{d}", persona, direccion, _criterios_direccional(bloque, o, d), pendiente))
    return {
        "bateria": "1128",
        "descripcion": ("Batería PRU1128B de la malla con las cuatro neuronas de prueba (MaggaBook, Maggabox, Maggaboard, Maggaphone): "
                        "B1 enlace por antena en cada par, B2 mensajes, B3 archivos, B4 control y B5 llamadas en cada dirección. "
                        "`manos.direccion` son las órdenes que la dirección lanza sin manos (prueba-control); `manos.persona`, "
                        "lo único que hace la persona. Criterios: patrones del registro real, sin credenciales ni direcciones. "
                        "B1 acepta como «enlace vivo» la apertura (`· abierto|ligado ·`), `ble-enlace … escrituras/s=N`, "
                        "`control-medio cambio … a=…` o un intercambio `hola`/`llamada` con la neurona del otro extremo: "
                        "así una prueba con el enlace ya estable no sale «parcial» por no volver a abrirlo."),
        "pruebas": pruebas,
    }


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    texto = json.dumps(construir(), ensure_ascii=False, indent=2) + "\n"
    if "--comprobar" in argv:
        ok = SALIDA.exists() and SALIDA.read_text(encoding="utf-8") == texto
        print("al día" if ok else "desfasada: ejecuta el generador sin --comprobar")
        return 0 if ok else 1
    SALIDA.write_text(texto, encoding="utf-8")
    print(f"escrita {SALIDA} ({len(construir()['pruebas'])} pruebas)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
