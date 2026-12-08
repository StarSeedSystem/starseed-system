#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Canal de estilo: instrucción de sistema común y filtro de salida para el canal de diseño.

CAN1130E: Voz de los agentes del canal: estilo común y filtro de salida con pruebas de salidas malas.

2. Filtro de salida:
   - corrige el nombre (Alex → Maggasukha)
   - quita el markdown crudo y lo pasa a HTML
   - corta a la plantilla
   - si el texto pasa de 600 caracteres, lo resume con el modelo gratuito o lo convierte en documento con enlace
   - marca y registra la jerga prohibida
"""
import json
import os
import re
import time
from typing import Any, Optional

PALABRAS_PROHIBIDAS = {
    "ola",
    "frente",
    "encargo",
    "cola",
    "a1",
    "mac",
    "puerta",
    "commit",
    "sha",
    "orquestador",
    "enjambre",
    "notebooklm",
    "canal 3",
    "canal3",
}

PALABRAS_PROHIBIDAS_JERGA = ("alex", "canal 3", "frentes", "encargo", "cola", "a1", "mac", "puerta", "commit", "sha-256", "orquestador", "enjambre", "notebooklm")

INSTRUCCION_SISTEMA = """Eres el mensajero del canal de diseño, responsable de redactar y filtrar mensajes
para Maggasukha en @StarSeed_Design_bot. Escribe en español natural, frases cortas, sin jerga interna.
Se llama Maggasukha. Sigue estos principios:

1. Una idea por mensaje. Máximo unas 6 líneas (≤ 600 caracteres; ≤ 1024 en el pie de una imagen).
2. Todo es un caso con número (#2) y nombre humano.
3. Cada mensaje responde tres preguntas: qué es, en qué va y qué necesito de ti.
4. La voz de Maggasukha: español natural, frases cortas, sin jerga interna.
5. Cada respuesta corta ("sí", "ok", "dale") se aplica a la última pregunta abierta.
6. Silencio técnico: lo que no le pide nada ni le informa de un caso va al Mando.

Plantillas literales:
- 🎬 Caso nuevo: 🎬 <b>#{n} · {nombre}</b>\\n{qué es, en una frase}\\n<b>Fase:</b> {Idea|Guion|Storyboard|Bocetos 3D|Producción|Entrega}\\n<b>Siguiente:</b> {siguiente paso y quién lo hace}
- 📝 Entendí: {su pedido en una línea, con sus palabras}\\n<b>Lo hago así:</b> {plan en una línea} · {caso #n, si aplica}
- ✅ {título corto}: {resultado en 3-6 líneas} con el enlace
"""

CAMINO_ESCRITURA = os.path.join(os.path.expanduser("~"), ".starseed", "peticiones", "canal_estilo.jsonl")


def _leer_escribir_tecnicos(ruta: str = CAMINO_ESCRITURA, modo: str = "a", texto: str = "") -> Any:
    """Lee o escribe en el archivo de mensajes técnicos."""
    if modo == "a":
        os.makedirs(os.path.dirname(ruta) or ".", exist_ok=True)
        with open(ruta, "a", encoding="utf-8") as f:
            f.write(texto + "\n")
        return None
    try:
        with open(ruta, "r", encoding="utf-8") as f:
            return json.load(f)
    except (OSError, json.JSONDecodeError):
        return {"mensajes": []}


def es_tecnico(texto: Optional[str]) -> bool:
    """Devuelve True si el texto contiene jerga técnica prohibida en el canal."""
    if not texto:
        return False
    t = texto.lower()
    for palabra in PALABRAS_PROHIBIDAS:
        if palabra in t:
            return True
    return False


def filtro_jerga(texto: Optional[str]) -> tuple[str, list[str]]:
    """Reemplaza la jerga prohibida por su versión apropiada. Devuelve (texto, jerga_encontrada)."""
    if not texto:
        return texto or "", []
    jerga_encontrada = []
    
    reemplazos = {
        r"\bCanal 3\b": "canal de diseño",
        r"\bcanal3\b": "canal de diseño",
        r"\bencargo\b": "trabajo",
        r"\bcola\b": "lista",
    }
    
    resultado = texto
    for error, correcto in reemplazos.items():
        if re.search(error, resultado, re.IGNORECASE):
            jerga_encontrada.extend(re.findall(error, resultado, re.IGNORECASE))
            resultado = re.sub(error, correcto, resultado, flags=re.IGNORECASE)
    
    return resultado, jerga_encontrada


def corregir_nombre(texto: Optional[str]) -> str:
    """Sustituye 'Alex' por 'Maggasukha'."""
    if not texto:
        return ""
    if re.search(r"\bAlex\b", texto):
        veces = len(re.findall(r"\bAlex\b", texto))
        print(f"canal_estilo: nombre 'Alex' sustituido por 'Maggasukha' ({veces} vez/veces)")
        return re.sub(r"\bAlex\b", "Maggasukha", texto)
    return texto


def quitar_markdown(texto: Optional[str]) -> str:
    """Quita encabezados y negritas para preparar para HTML o texto plano."""
    if not texto:
        return ""
    t = texto
    t = re.sub(r"(?m)^ {0,3}#{1,6}\s*", "", t)
    t = re.sub(r"\*\*(.+?)\*\*", r"\1", t)
    t = re.sub(r"(?m)^(\s*)[*-]\s+", r"\1• ", t)
    return t


def limitar_texto(texto: Optional[str], limite: int = 600) -> str:
    """Corta texto al límite indicado."""
    if not texto:
        return ""
    if len(texto) <= limite:
        return texto
    return texto[:limite - 1].rstrip() + "…"


def filtro_salida(texto: Optional[str], limite: int = 600) -> dict[str, Any]:
    """Filtro de salida completo para mensajes del canal.
    
    Devuelve un dict con:
    - texto: el texto filtrado
    - jerga: lista de palabras prohibidas encontradas
    - cortado: si el texto fue cortado por el límite
    - original_len: longitud original
    """
    if not texto:
        return {"texto": "", "jerga": [], "cortado": False, "original_len": 0}
    
    original_len = len(texto)
    
    texto = corregir_nombre(texto)
    
    texto, jerga = filtro_jerga(texto)
    
    texto = quitar_markdown(texto)
    
    cortado = len(texto) > limite
    texto = limitar_texto(texto, limite)
    
    return {
        "texto": texto,
        "jerga": jerga,
        "cortado": cortado,
        "original_len": original_len
    }


def obtener_instruccion_sistema() -> str:
    """Devuelve la instrucción de sistema común para todos los remitentes del canal."""
    return INSTRUCCION_SISTEMA


def registrar_mensaje(mensaje: dict[str, Any]) -> None:
    """Registra un mensaje procesado en el archivo de registro."""
    _leer_escribir_tecnicos(CAMINO_ESCRITURA, modo="a", texto=json.dumps(mensaje, ensure_ascii=False))


def contar_mensajes_tecnicos() -> int:
    """Cuenta los mensajes técnicos registrados."""
    datos = _leer_escribir_tecnicos()
    return len(datos.get("mensajes", []))


__all__ = [
    "es_tecnico",
    "filtro_jerga",
    "corregir_nombre",
    "quitar_markdown",
    "limitar_texto",
    "filtro_salida",
    "obtener_instruccion_sistema",
    "registrar_mensaje",
    "contar_mensajes_tecnicos",
    "PALABRAS_PROHIBIDAS",
    "INSTRUCCION_SISTEMA",
]