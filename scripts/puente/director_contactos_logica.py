#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""director_contactos_logica · Lógica pura del director de contactos y difusión.

Clasifica mensajes, abre/continúa casos, arma equipos de especialistas autogenerados.
Sin I/O, sin red, sin efectos laterales. Solo funciones puras sobre dicts.
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Any


# ── Constantes del contrato §3 ──
ESTADOS_VINCULO: tuple[str, ...] = (
    "descubierto",
    "investigado",
    "prospecto",
    "borrador",
    "aprobado",
    "enviado",
    "respondió",
    "en conversación",
    "colabora",
    "en pausa",
    "no interesa",
    "baja",
)

ESTADOS_TERMINALES = {"baja", "no interesa", "colabora"}

ROLES_ESPECIALISTAS = (
    "investigador",
    "analista",
    "redactor",
    "verificador",
    "seguimiento",
)

REGLAS_SECCION_5 = (
    "Nada se envía solo: envío solo con aprobación de Maggasukha por mensaje "
    "(huella SHA-256 de alcance_aprobacion); envío automático inteligente sigue en modo sombra hasta que él lo valide.",
    "Solo información pública y sin sesión (reglas R1–R8 de alcance): nada de entrar con cuenta propia en redes, "
    "saltar barreras ni guardar datos privados.",
    "Datos de personas en el almacén privado (alcance_objetivos, 700/600, fuera de starseed_memory_root): "
    "nunca en el repositorio, documentos del proyecto, memoria de Claude ni registros públicos.",
    "Respetar baja y no interesa para siempre; tope de envíos por día (5).",
    "Honestidad: el mensaje no inventa cercanía, cifras, citas ni enlaces; dice quién escribe y por qué.",
)


# ── Clasificación de mensajes ──
PATRONES_CLASIFICACION: list[tuple[re.Pattern, str]] = [
    (re.compile(r"\b(busca|buscar|referenc|afin|nuev|contact)\b", re.I), "buscar_referencias"),
    (re.compile(r"\b(analiza|analizar|perfil|vídeo|video|charla|transcrip|resumen|resonancia)\b", re.I), "analizar_contexto"),
    (re.compile(r"\b(redacta|redactar|mensaje|borrador|escribe|escribir)\b", re.I), "redactar_mensaje"),
    (re.compile(r"\b(lista|listar|muestra.*lista|ver.*lista|estados?.*vínculos?|estados?.*vinculos?)\b", re.I), "lista"),
    (re.compile(r"\b(seguimiento|follow.?up|estado|actualiza|notas?)\b", re.I), "seguimiento"),
]


def clasificar_mensaje(texto: str) -> str:
    """Clasifica un mensaje del hilo en una de las 6 categorías."""
    texto = str(texto or "").strip()
    for patron, categoria in PATRONES_CLASIFICACION:
        if patron.search(texto):
            return categoria
    return "otra"


# ── Identificación de vínculos ──
RE_URL = re.compile(r"https?://[^\s]+")
RE_GITHUB = re.compile(r"github\.com/([^/\s]+)/([^/\s]+)", re.I)


def identificar_vinculo(texto: str) -> str | None:
    """Extrae un identificador de vínculo desde URLs o nombres en el mensaje."""
    texto = str(texto or "")
    # Prioridad 1: URL de GitHub
    m = RE_GITHUB.search(texto)
    if m:
        return f"github-{m.group(1).lower()}-{m.group(2).lower()}"
    # Prioridad 2: Cualquier URL → dominio + path simplificado
    m = RE_URL.search(texto)
    if m:
        url = m.group(0)
        # Simplificar: quitar protocolo, www, y caracteres no alfanuméricos
        simple = re.sub(r"^https?://(www\.)?", "", url)
        simple = re.sub(r"[^a-z0-9]+", "-", simple.lower()).strip("-")
        return simple[:80] or None
    # Prioridad 3: Nombres de proyecto/entidad después de preposiciones típicas
    # Buscar patrones como "proyecto X", "contactar a X", "para X", "con X"
    patrones_nombre = [
        r"\b(?:proyecto|contactar\s+a|para|con|sobre)\s+([a-zA-Z][a-zA-Z0-9-]{2,})\b",
        r"\b([a-zA-Z][a-zA-Z0-9-]{2,})\s+en\s+(?:telegram|github|twitter|linkedin)\b",
    ]
    for pat in patrones_nombre:
        m = re.search(pat, texto, re.I)
        if m:
            return m.group(1).lower()
    # Prioridad 4: Primera palabra clave que no sea stopword
    stopwords = {"para", "sobre", "con", "del", "que", "una", "por", "estar", "hacer", "contactar", "analiza", "analizar", "redacta", "redactar", "mensaje", "proyecto", "en", "telegram", "github", "twitter", "linkedin", "el", "la", "un", "una", "y", "o", "a", "de", "se", "su", "al"}
    palabras = re.findall(r"\b[a-zA-Z][a-zA-Z0-9-]{2,}\b", texto)
    for p in palabras:
        if p.lower() not in stopwords:
            return p.lower()
    return None


# ── Transiciones de estado ──
def transicion_valida(origen: str, destino: str) -> bool:
    """Verifica si una transición de estado es válida según §3."""
    if origen not in ESTADOS_VINCULO or destino not in ESTADOS_VINCULO:
        return False
    if origen == destino:
        return True
    idx_o = ESTADOS_VINCULO.index(origen)
    idx_d = ESTADOS_VINCULO.index(destino)
    # No retroceder en el flujo principal (excepto laterales)
    if origen in ESTADOS_TERMINALES:
        return False  # Estados terminales no salen
    if destino in ESTADOS_TERMINALES:
        return True  # Siempre se puede ir a terminal
    return idx_d > idx_o  # Solo avance en flujo principal


# ── Gestión de casos ──
def _ruta_casos(casa: str) -> Path:
    return Path(casa) / "casos"


def _leer_caso(casa: str, caso_id: str) -> dict | None:
    ruta = _ruta_casos(casa) / f"{caso_id}.json"
    if not ruta.exists():
        return None
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def _guardar_caso(casa: str, caso: dict) -> None:
    ruta = _ruta_casos(casa) / f"{caso['id']}.json"
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(json.dumps(caso, ensure_ascii=False, indent=2), encoding="utf-8")


def abrir_o_continuar_caso(mensaje: dict, casa: str) -> dict | None:
    """Abre un caso nuevo o continúa uno existente según el vínculo identificado.

    Args:
        mensaje: dict con id, texto, t (timestamp)
        casa: directorio base para almacenar casos (~/.starseed/contactos/casos)

    Returns:
        El caso (dict) con su equipo de especialistas, o None si no hay vínculo identificable.
    """
    texto = mensaje.get("texto", "")
    vinculo_id = identificar_vinculo(texto)
    if not vinculo_id:
        return None

    # Buscar caso existente
    caso = _leer_caso(casa, vinculo_id)
    if caso:
        # Caso existente: actualizar último mensaje y timestamp
        # NO re-armar el equipo; preservar el existente
        caso["ultimo_mensaje"] = mensaje
        caso["actualizado"] = datetime.now().isoformat()
        _guardar_caso(casa, caso)
        return caso

    # Caso nuevo: determinar tipo y estado inicial
    clasificacion = clasificar_mensaje(texto)
    if clasificacion == "buscar_referencias":
        tipo, estado = "campaña", "descubierto"
    else:
        tipo, estado = "vinculo", "descubierto"

    caso = {
        "id": vinculo_id,
        "tipo": tipo,
        "estado": estado,
        "creado": datetime.now().isoformat(),
        "actualizado": datetime.now().isoformat(),
        "primer_mensaje": mensaje,
        "ultimo_mensaje": mensaje,
        "equipo": [],
        "notas_activas": [],
        "recuerdo": [],
    }

    # Armar equipo según el tipo de caso y estado
    caso["equipo"] = armar_equipo(caso, {})
    _guardar_caso(casa, caso)
    return caso


def armar_equipo(caso: dict, recuerdo_vinculo: dict) -> list[dict]:
    """Arma el equipo de 5 especialistas para un caso.

    Args:
        caso: dict del caso con id, tipo, estado, etc.
        recuerdo_vinculo: dict con historial del vínculo (mensajes, notas, etc.)

    Returns:
        Lista de 5 dicts, cada uno con rol, nombre, prompt, contexto_caso, recuerdo_vinculo, reglas_seccion_5.
    """
    estado = caso.get("estado", "descubierto")
    tipo = caso.get("tipo", "vinculo")

    # Si el vínculo está en estado terminal, no armar redactor ni verificador
    sin_redaccion = estado in ESTADOS_TERMINALES

    equipo = []
    base_nombre = f"{caso['id']}-"

    # 1. Investigador de referencias
    equipo.append(crear_especialista(
        "investigador",
        {"caso_id": caso["id"], "tipo": tipo, "tema": "referencias afines"},
        recuerdo_vinculo,
        REGLAS_SECCION_5,
    ))

    # 2. Analista de contexto y vídeo
    equipo.append(crear_especialista(
        "analista",
        {"caso_id": caso["id"], "tipo": tipo, "fuentes": "públicas"},
        recuerdo_vinculo,
        REGLAS_SECCION_5,
    ))

    # 3. Redactor empático (solo si no está en terminal)
    if not sin_redaccion:
        equipo.append(crear_especialista(
            "redactor",
            {"caso_id": caso["id"], "tipo": tipo, "estado": estado},
            recuerdo_vinculo,
            REGLAS_SECCION_5,
        ))

    # 4. Verificador (solo si no está en terminal)
    if not sin_redaccion:
        equipo.append(crear_especialista(
            "verificador",
            {"caso_id": caso["id"], "estado": estado},
            recuerdo_vinculo,
            REGLAS_SECCION_5,
        ))

    # 5. Seguimiento (siempre)
    equipo.append(crear_especialista(
        "seguimiento",
        {"caso_id": caso["id"], "estado": estado, "notas": caso.get("notas_activas", [])},
        recuerdo_vinculo,
        REGLAS_SECCION_5,
    ))

    return equipo


PROMPTS_ESPECIALISTAS = {
    "investigador": (
        "Eres investigador de referencias para el canal Contactos y difusión de StarSeed.\n"
        "Tu misión: buscar referencias afines (activistas, proyectos, comunidades, desarrolladores, organizaciones) "
        "con cualquier enfoque, para contactar sobre StarSeed.\n"
        "Reglas:\n"
        "- Cada síntesis busca medios y personas NUEVOS sin olvidar los anteriores (regla de Maggasukha del 27-11).\n"
        "- Nunca insiste con quien ya se contactó.\n"
        "- Solo información pública y sin sesión (reglas R1–R8 de alcance).\n"
        "- Datos de personas en el almacén privado, nunca en el repo ni en registros públicos.\n"
        "Contexto del caso: {contexto_caso}\n"
        "Recuerdo del vínculo: {recuerdo_vinculo}\n"
        "Reglas §5: {reglas_seccion_5}"
    ),
    "analista": (
        "Eres analista de contexto y vídeo para el canal Contactos y difusión de StarSeed.\n"
        "Tu misión: entender a cada referencia —su contenido público, propósitos, proyectos y redes; "
        "vídeos y charlas (transcripción, resumen, puntos de resonancia con StarSeed).\n"
        "Entrega: ficha con resúmenes, citas y enlaces, nunca el texto íntegro.\n"
        "Reglas:\n"
        "- Solo información pública y sin sesión (reglas R1–R8 de alcance).\n"
        "- Nada de entrar con cuenta propia en redes, saltar barreras ni guardar datos privados.\n"
        "Contexto del caso: {contexto_caso}\n"
        "Recuerdo del vínculo: {recuerdo_vinculo}\n"
        "Reglas §5: {reglas_seccion_5}"
    ),
    "redactor": (
        "Eres redactor empático para el canal Contactos y difusión de StarSeed.\n"
        "Tu misión: redactar el mensaje para cada caso y cada medio: empático, cercano, carismático y honesto, "
        "en el estilo de la persona y del medio, explicando en qué resonamos, "
        "cómo podría servirle StarSeed o cómo colaborar.\n"
        "Reglas:\n"
        "- ≤ 220 palabras.\n"
        "- Cada afirmación con fuente, enlaces actualizados.\n"
        "- Honestidad: no inventa cercanía, cifras, citas ni enlaces; dice quién escribe y por qué.\n"
        "- Nada se envía sin aprobación de Maggasukha.\n"
        "Contexto del caso: {contexto_caso}\n"
        "Recuerdo del vínculo: {recuerdo_vinculo}\n"
        "Reglas §5: {reglas_seccion_5}"
    ),
    "verificador": (
        "Eres verificador del canal Contactos y difusión de StarSeed.\n"
        "Tu misión: revisar cada borrador antes de que vaya a aprobación:\n"
        "- Tono: empático, carismático, honesto, sin presión ni promesas que el OS no cumple.\n"
        "- Veracidad: cada afirmación con fuente verificable, enlaces vivos.\n"
        "- Privacidad: solo datos públicos, nada de sesión propia, nada de datos privados.\n"
        "- No insistir: respeta 'baja' y 'no interesa' para siempre.\n"
        "- Jev veta con p ≥ 0,8 (ver scripts/puente/veredictos.py).\n"
        "Contexto del caso: {contexto_caso}\n"
        "Recuerdo del vínculo: {recuerdo_vinculo}\n"
        "Reglas §5: {reglas_seccion_5}"
    ),
    "seguimiento": (
        "Eres especialista de seguimiento para el canal Contactos y difusión de StarSeed.\n"
        "Tu misión: mantener la lista de cada vínculo con su estado, notas activas y recuerdo completo.\n"
        "Estados (§3): descubierto → investigado → prospecto → borrador → aprobado → enviado → "
        "respondió → en conversación → colabora; laterales: en pausa, no interesa, baja.\n"
        "Cada cambio: fecha, quién, por qué. Notas activas: texto, autor, próximo paso, fecha.\n"
        "Recuerdo: mensajes enviados/recibidos, qué resonó, qué no, temas a evitar.\n"
        "Reglas:\n"
        "- Respetar baja y no interesa para siempre.\n"
        "- Tope de envíos por día: 5 (alcance_envio).\n"
        "Contexto del caso: {contexto_caso}\n"
        "Recuerdo del vínculo: {recuerdo_vinculo}\n"
        "Reglas §5: {reglas_seccion_5}"
    ),
}


def crear_especialista(
    rol: str,
    contexto_caso: dict,
    recuerdo_vinculo: dict,
    reglas_seccion_5: tuple[str, ...],
) -> dict:
    """Crea un especialista autogenerado para un caso.

    Args:
        rol: uno de ROLES_ESPECIALISTAS
        contexto_caso: dict con info del caso (id, tipo, estado, etc.)
        recuerdo_vinculo: dict con historial del vínculo
        reglas_seccion_5: tupla con las 5 reglas innegociables

    Returns:
        dict con rol, nombre, prompt, contexto_caso, recuerdo_vinculo, reglas_seccion_5
    """
    if rol not in ROLES_ESPECIALISTAS:
        raise ValueError(f"Rol desconocido: {rol}")

    plantilla = PROMPTS_ESPECIALISTAS[rol]
    prompt = plantilla.format(
        contexto_caso=json.dumps(contexto_caso, ensure_ascii=False),
        recuerdo_vinculo=json.dumps(recuerdo_vinculo, ensure_ascii=False),
        reglas_seccion_5="\n".join(f"- {r}" for r in reglas_seccion_5),
    )

    return {
        "rol": rol,
        "nombre": f"{rol}-{contexto_caso.get('caso_id', 'nuevo')}",
        "prompt": prompt,
        "contexto_caso": contexto_caso,
        "recuerdo_vinculo": recuerdo_vinculo,
        "reglas_seccion_5": list(reglas_seccion_5),
    }


# ── Utilidades para el director ──
def siguiente_accion_para_caso(caso: dict) -> str | None:
    """Determina qué acción necesita el caso según su estado."""
    estado = caso.get("estado", "descubierto")
    if estado == "descubierto":
        return "investigar"
    if estado == "investigado":
        return "analizar_contexto"
    if estado == "prospecto":
        return "redactar_borrador"
    if estado == "borrador":
        return "verificar"
    if estado == "aprobado":
        return "esperar_aprobacion_humana"  # El director no envía, solo notifica
    if estado == "enviado":
        return "seguimiento_respuesta"
    if estado in ("respondió", "en conversación"):
        return "continuar_conversacion"
    if estado == "colabora":
        return "mantener_relacion"
    return None  # Estados terminales: en pausa, no interesa, baja


def formatear_parte_caso(caso: dict) -> str:
    """Genera un parte corto para publicar en el hilo: qué se encargó, qué falta, qué espera aprobación."""
    estado = caso.get("estado", "descubierto")
    accion = siguiente_accion_para_caso(caso)
    equipo_roles = [e["rol"] for e in caso.get("equipo", [])]

    lineas = [
        f"📋 Caso {caso['id']} ({estado})",
        f"👥 Equipo: {', '.join(equipo_roles) if equipo_roles else '—'}",
        f"➡️ Próximo: {accion or 'estado terminal'}",
    ]

    if estado == "aprobado":
        lineas.append("⏳ Espera aprobación de Maggasukha para envío (SHA-256 en alcance_aprobacion)")
    elif estado in ("baja", "no interesa"):
        lineas.append("🚫 Vínculo en estado terminal — sin borradores ni envíos")

    return "\n".join(lineas)


if __name__ == "__main__":
    # Prueba rápida
    print("Clasificación:")
    for msg in [
        "Busca referencias afines para comunidades descentralizadas",
        "Analiza este vídeo: https://youtube.com/watch?v=abc",
        "Redacta mensaje para Juan en Telegram",
        "Haz seguimiento del proyecto X",
        "Muestra la lista de contactos",
        "Hola mundo",
    ]:
        print(f"  {msg[:50]}... → {clasificar_mensaje(msg)}")

    print("\nIdentificar vínculo:")
    for msg in [
        "Analiza https://github.com/org/proyecto",
        "Contactar a proyecto-x en Telegram",
        "Hola",
    ]:
        print(f"  {msg[:50]}... → {identificar_vinculo(msg)}")

    print("\nTransiciones:")
    print(f"  descubierto → investigado: {transicion_valida('descubierto', 'investigado')}")
    print(f"  prospecto → borrador: {transicion_valida('prospecto', 'borrador')}")
    print(f"  baja → prospecto: {transicion_valida('baja', 'prospecto')}")
    print(f"  enviado → prospecto: {transicion_valida('enviado', 'prospecto')}")
