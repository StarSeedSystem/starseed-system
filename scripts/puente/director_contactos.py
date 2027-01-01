#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""director_contactos · Director de Contactos y Difusión (CON1206D).

Lee el hilo `contactos.jsonl`, clasifica cada mensaje nuevo, abre/continúa casos,
arma equipos de especialistas autogenerados, hace su trabajo aquí mismo
(`contactos_especialista`), monta el borrador y lo enseña en todos los medios del
canal para que una persona decida. Nunca envía nada a nadie.
"""
from __future__ import annotations

import argparse
import fcntl
import json
import os
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any

AQUI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(AQUI))
if AQUI not in sys.path:
    sys.path.insert(0, AQUI)

import contactos_borrador as CB  # noqa: E402
import contactos_canal as CC  # noqa: E402
import contactos_enrutar as CEN  # noqa: E402
import contactos_especialista as CES  # noqa: E402
import contactos_ordenes as CO  # noqa: E402
import contactos_recogida as CR  # noqa: E402
import alcance_objetivos as AO  # noqa: E402
from director_chat import en_pruebas  # noqa: E402
import director_contactos_logica as DCL  # noqa: E402
from alcance_objetivos import ruta_almacen  # noqa: E402

# ── Rutas ──
HiloContactos = os.path.join(REPO, "starseed_memory_root", "mando", "director", "contactos.jsonl")
CASA = os.environ.get("STARSEED_DIRECTOR_CONTACTOS") or os.path.expanduser("~/.starseed/contactos")
ESTADO = os.path.join(CASA, "estado.json")
PASOS_POR_PASADA = 6  # encargos seguidos antes de soltar el turno


def _leer_json(ruta: str, defecto: Any = None) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return defecto


def _escribir_json(ruta: str, datos: Any) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def _cargar_estado() -> dict[str, Any]:
    return _leer_json(ESTADO, {"vistos": [], "casos_procesados": {}})


def _guardar_estado(estado: dict[str, Any]) -> None:
    _escribir_json(ESTADO, estado)


def _leer_hilo_nuevos(vistos: list[str]) -> list[dict]:
    """Lo que ha escrito una persona (o reenvió otro canal) y aún no se ha atendido."""
    return CC.nuevos(CEN._leer_jsonl(HiloContactos), vistos)


def _crear_tarea_especialista(caso: dict, especialista: dict, ahora: datetime, home: str | None = None) -> dict:
    """Deja el encargo de un especialista en el almacén privado y devuelve su ficha."""
    caso_id = caso["id"]
    rol = especialista["rol"]
    almacen_dir = ruta_almacen(home)
    salida_path = os.path.join(almacen_dir, "casos", caso_id, f"{rol}.json")
    os.makedirs(os.path.dirname(salida_path), mode=0o700, exist_ok=True)
    os.chmod(os.path.dirname(salida_path), 0o700)
    with open(salida_path, "w", encoding="utf-8") as f:
        json.dump({
            "caso_id": caso_id,
            "rol": rol,
            "prompt": especialista["prompt"],
            "contexto": {
                "caso_id": caso_id,
                "rol": rol,
                "estado": caso.get("estado"),
                "reglas_seccion_5": especialista.get("reglas_seccion_5", []),
            },
        }, f, ensure_ascii=False, indent=1)
    os.chmod(salida_path, 0o600)
    return {
        "id": f"contactos:{caso_id}:{rol}:{int(ahora.timestamp() * 1000)}",
        "agente": f"contactos-{rol}",
        "tipo": "analisis",
        "modo": "libre",
        "rol": "diseno",  # Usa rol diseño como el director audiovisual
        "capacidad": "alta",
        "prompt": especialista["prompt"],
        "salida": salida_path,
        "contexto": {
            "caso_id": caso_id,
            "rol": rol,
            "estado": caso.get("estado"),
            "reglas_seccion_5": especialista.get("reglas_seccion_5", []),
        },
        "creada": ahora.isoformat(),
    }


AYUDA = ("Esto lo puedo hacer en este canal: mándame el enlace de una persona o proyecto y abro su caso (ficha, medios de "
         "contacto y borrador). Escribe «casos» para ver cómo va cada uno. Nada se envía sin tu aprobación.")
PALABRAS_ACCION = {
    "investigar": "buscar quién es y qué publica",
    "analizar_contexto": "entender en qué coincide con StarSeed",
    "redactar_borrador": "escribir el borrador",
    "verificar": "revisar el borrador",
    "seguimiento_respuesta": "mirar si respondió",
    "continuar_conversacion": "preparar la respuesta",
    "mantener_relacion": "mantener el contacto",
}


def _conversar(msg: dict, preguntar=None) -> str:
    """RES0101C: una pregunta o una charla recibe una respuesta de verdad; la ayuda fija queda para cuando nadie puede.

    A los modelos solo les llega el hilo y el estado de los casos, sin correos ni teléfonos.
    """
    import director_presidente as presidente
    import respuestas_canales as respuestas
    limpio = {**msg, "texto": CES.sin_datos(str(msg.get("texto") or ""))}
    hilo = [{**r, "texto": CES.sin_datos(str(r.get("texto") or ""))} for r in CEN._leer_jsonl(HiloContactos)[-12:]]
    prompt = respuestas.prompt_canal("contactos", limpio, hilo) + (
        "\n\nEstado de los casos:\n" + CES.sin_datos(_resumen_casos()) + "\n\nEn este canal un caso se abre mandando el "
        "enlace de la persona o el proyecto. Tú no abres casos, no apruebas borradores ni envías nada: si pide eso, di "
        "cómo se hace (el enlace, o los botones del borrador) y no digas que ya está hecho.")
    if en_pruebas() and preguntar is None:
        return AYUDA  # las pruebas nunca llaman a un modelo de verdad
    texto, modelo = (preguntar or respuestas.preguntar)(
        prompt, nombrado=presidente.agente_nombrado(limpio["texto"]), canal="contactos")
    if not texto:
        print(f"[contactos] nadie pudo contestar: {modelo}", file=sys.stderr)
    return texto or AYUDA


def _resumen_casos() -> str:
    casos = estado_director()["casos"]
    if not casos:
        return "Todavía no hay casos abiertos. Mándame el enlace de una persona o proyecto."
    borradores = {b["caso"]: b for b in CB.todos()}
    lineas = ["Casos del canal:"]
    for c in casos:
        b = borradores.get(c["id"])
        extra = f" · borrador {b['huella'][:8]} ({b['estado'].replace('-', ' ')})" if b else ""
        lineas.append(f"• {b['destinatario'] if b else c['id']}: {c['estado']}{extra}")
    return "\n".join(lineas)


def _encargar(caso: dict, ahora: datetime) -> tuple[str | None, list[dict]]:
    """Los encargos que tocan ahora. No se repite uno que ya tiene resultado o sigue pendiente."""
    accion = DCL.siguiente_accion_para_caso(caso)
    carpeta = Path(ruta_almacen()) / "casos" / caso["id"]
    tareas = []
    for esp in caso.get("equipo", []):
        rol = esp["rol"]
        if _rol_relevante_para_accion(rol, accion or "", caso.get("estado")) and not (carpeta / f"{rol}.json").exists():
            tareas.append(_crear_tarea_especialista(caso, esp, ahora))
    return accion, tareas


def _atender_mensaje(msg: dict, ahora: datetime, seco: bool, raiz: str | None, conversar=None) -> dict[str, Any]:
    texto = str(msg.get("texto") or "")
    ident = msg.get("id", "")
    orden = CO.interpretar(texto)
    if orden is not None:
        if seco:
            return {"mensaje": ident, "accion": "orden", "caso": None}
        r = CO.atender(msg)
        b = r.get("borrador") or {}
        for i, respuesta in enumerate(r["respuestas"]):
            ultimo = i == len(r["respuestas"]) - 1
            botones = None
            if ultimo and b.get("estado") == CB.ESPERA:
                botones = CC.botones_de(b["huella"])
            elif ultimo and b.get("estado") == "aprobado":
                botones = CC.boton_enviado(b["huella"])
            CC.publicar(respuesta, botones, raiz=raiz)
        if b:
            caso = DCL._leer_caso(CASA, b["caso"])
            if caso:  # manda el vínculo, que es donde quedó la decisión
                caso["estado"] = CR.ESTADO_CASO.get(AO.obtener_vinculo(b["vinculo"], b["lista"])["estado"], caso["estado"])
                DCL._guardar_caso(CASA, caso)
        return {"mensaje": ident, "accion": "orden", "caso": b.get("caso"), "ok": r["ok"]}
    if texto.strip().lower().rstrip("?¿.!") in ("casos", "/casos", "lista", "/lista", "estado", "/estado"):
        if not seco:
            CC.publicar(_resumen_casos(), raiz=raiz)
        return {"mensaje": ident, "accion": "lista", "caso": None}
    # Una charla suelta no abre un caso: hace falta un enlace o una petición de contacto.
    if not DCL.RE_URL.search(texto) and not CEN.es_peticion_de_contactos(texto):
        # Lo escrito dentro de Hermes o de Antigravity ya lo contesta ese mismo agente.
        if not seco and msg.get("canal") not in ("hermes", "antigravity"):
            CC.publicar((conversar or _conversar)(msg), raiz=raiz)
        return {"mensaje": ident, "accion": "sin_vinculo", "caso": None}
    if seco:
        return {"mensaje": ident, "accion": "caso", "caso": DCL.identificar_vinculo(texto)}
    caso = DCL.abrir_o_continuar_caso(msg, CASA)
    if not caso:
        CC.publicar(AYUDA, raiz=raiz)
        return {"mensaje": ident, "accion": "sin_vinculo", "caso": None}
    accion, tareas = _encargar(caso, ahora)
    haciendo = PALABRAS_ACCION.get(accion or "", "esperar tu decisión")
    CC.publicar(f"Caso abierto: {caso['id']} · {caso['estado']}.\nAhora toca {haciendo}. "
                "Cuando haya un borrador te lo enseño aquí para que decidas.", raiz=raiz)
    return {"mensaje": ident, "caso": caso["id"], "estado": caso.get("estado"), "accion": accion,
            "tareas_encargadas": len(tareas)}


def _avanzar(recogida: list[dict], ahora: datetime) -> int:
    """Un caso que acaba de recibir un resultado sigue solo: se encarga el paso siguiente, sin esperar a nadie."""
    n = 0
    for parte in recogida:
        caso = DCL._leer_caso(CASA, parte["caso"]) if parte.get("recogidos") else None
        if caso:
            n += len(_encargar(caso, ahora)[1])
    return n


def pasada(seco: bool = False, raiz: str | None = None) -> dict[str, Any]:
    """Una pasada del director: recoge resultados, atiende lo que se ha escrito y contesta en el canal."""
    os.makedirs(CASA, mode=0o700, exist_ok=True)
    with open(os.path.join(CASA, "pasada.lock"), "w") as cerrojo:
        try:
            fcntl.flock(cerrojo, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return {"ok": True, "mensaje": "Ya hay una pasada en marcha", "procesados": 0}
        return _pasada(seco, raiz)


def _atender_nuevos(seco: bool, raiz: str | None, ahora: datetime) -> list[dict]:
    estado = _cargar_estado()
    vistos = list(estado.get("vistos") or [])
    resultados = []
    for msg in _leer_hilo_nuevos(vistos):
        if not seco:
            # Se apunta ANTES de atenderlo: si algo se corta a medias, una orden no se cumple dos veces.
            vistos.append(str(msg["id"]))
            estado["vistos"] = vistos[-CC.VISTOS_MAX:]
            _guardar_estado(estado)
        try:
            resultados.append(_atender_mensaje(msg, ahora, seco, raiz))
        except Exception as e:  # noqa: BLE001 — un mensaje roto no deja sin respuesta a los demás
            resultados.append({"mensaje": msg.get("id"), "error": f"{type(e).__name__}: {e}"[:200]})
            CC.publicar("No pude atender ese mensaje por un fallo mío. No se envió ni se aprobó nada.", raiz=raiz)
    return resultados


def _casos_abiertos() -> list[dict]:
    casos = (DCL._leer_caso(CASA, f.stem) for f in sorted((Path(CASA) / "casos").glob("*.json")))
    return [c for c in casos if c and c.get("estado") not in CR.CERRADOS]


def _avisar_una_vez(caso: dict, clave: str, texto: str, raiz: str | None) -> None:
    if clave not in caso.setdefault("avisos", []):
        CC.publicar(texto, raiz=raiz)
        caso["avisos"].append(clave)
        DCL._guardar_caso(CASA, caso)


def _recoger_y_montar(raiz: str | None, ahora: datetime) -> list[dict]:
    """Pasa los resultados a cada caso, encarga lo siguiente y enseña el borrador que esté listo."""
    recogida = CR.recoger_todos(CASA)
    _avanzar(recogida, ahora)
    for caso in _casos_abiertos():
        for rol in ("investigador", "analista", "redactor"):
            if CES.agotado(caso["id"], rol):
                _avisar_una_vez(caso, f"parado:{rol}", f"El caso {caso['id']} está parado: el {rol} lo intentó "
                                f"{CES.INTENTOS_MAX} veces y no salió bien. Nada se envió.", raiz)
        try:
            r = CES.montar_borrador(caso) if "sin-medio" not in caso.get("avisos", []) else None
        except Exception as e:  # noqa: BLE001 — un caso roto no para a los demás
            print(f"[contactos] {caso['id']}: {type(e).__name__}: {e}", file=sys.stderr)
            continue
        if r and r["ok"]:
            CC.publicar(CB.tarjeta(r["borrador"]), CC.botones_de(r["borrador"]["huella"]), raiz=raiz)
        elif r:
            _avisar_una_vez(caso, "sin-medio", f"El mensaje de {caso['id']} está escrito, pero no puedo enseñarlo como "
                            "borrador:\n" + "\n".join(r["fallos"]), raiz)
    return recogida


def _pasada(seco: bool, raiz: str | None) -> dict[str, Any]:
    ahora = datetime.now()
    # Primero lo que ya entregaron los especialistas: el caso se encarga con su estado al día (CON1222B)
    recogida = [] if seco else _recoger_y_montar(raiz, ahora)
    resultados = _atender_nuevos(seco, raiz, ahora)
    hechos = 0
    while not seco and hechos < PASOS_POR_PASADA:
        casos = _casos_abiertos()
        toca = CES.pendiente([c["id"] for c in casos])
        if not toca:
            break
        CES.trabajar(next(c for c in casos if c["id"] == toca[0]), toca[1])
        hechos += 1
        recogida += _recoger_y_montar(raiz, ahora)
        resultados += _atender_nuevos(seco, raiz, ahora)  # quien escribe no espera a que acabe todo
    return {"ok": True, "procesados": len(resultados), "resultados": resultados, "recogida": recogida,
            "especialistas": hechos, **({} if resultados else {"mensaje": "Sin mensajes nuevos"})}


def _rol_relevante_para_accion(rol: str, accion: str, estado: str) -> bool:
    """Determina si un rol de especialista es relevante para la acción actual."""
    if estado in ("baja", "no interesa", "colabora"):
        return rol in ("seguimiento",)  # Solo seguimiento en terminales

    mapa = {
        "investigar": {"investigador", "analista"},
        "analizar_contexto": {"analista"},
        "redactar_borrador": {"redactor"},
        "verificar": {"verificador"},
        "esperar_aprobacion_humana": set(),  # El director no encarga, espera
        "seguimiento_respuesta": {"seguimiento", "analista"},
        "continuar_conversacion": {"redactor", "verificador", "seguimiento"},
        "mantener_relacion": {"seguimiento"},
    }
    return rol in mapa.get(accion, set())


def estado_director() -> dict[str, Any]:
    """Devuelve estado actual del director para --estado."""
    estado = _cargar_estado()
    casos_dir = Path(CASA) / "casos"
    casos = []
    if casos_dir.exists():
        for f in casos_dir.glob("*.json"):
            try:
                c = json.loads(f.read_text(encoding="utf-8"))
                casos.append({
                    "id": c.get("id"),
                    "tipo": c.get("tipo"),
                    "estado": c.get("estado"),
                    "equipo": [e["rol"] for e in c.get("equipo", [])],
                    "actualizado": c.get("actualizado"),
                })
            except (OSError, json.JSONDecodeError):
                pass
    return {
        "ok": True,
        "atendidos": len(estado.get("vistos") or []),
        "casos": casos,
        "total_casos": len(casos),
    }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Director de Contactos y Difusión")
    ap.add_argument("--estado", action="store_true", help="Mostrar estado del director")
    ap.add_argument("--seco", action="store_true", help="Ejecución en seco (no escribe ni publica)")
    ap.add_argument("--raiz", help="Raíz del repo (para pruebas)")
    args = ap.parse_args(argv)

    if args.estado:
        print(json.dumps(estado_director(), ensure_ascii=False, indent=1))
        return 0

    r = pasada(seco=args.seco, raiz=args.raiz)
    print(json.dumps(r, ensure_ascii=False, indent=1))
    return 0 if r.get("ok") else 1


if __name__ == "__main__":
    sys.exit(main())
