#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Mensajero único del canal de diseño: plantillas, HTML, límites, voz, sin duplicados, ritmo."""
import hashlib
import html
import json
import os
import re
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Optional


PALABRAS_PROHIBIDAS = {
    "ola", "frente", "encargo", "cola", "a1", "mac", "puerta", "commit", "sha",
    "orquestador", "enjambre", "notebooklm", "canal 3",
}

LIMITE_MENSAJE = 600
LIMITE_PIE_FOTO = 1024
MAX_NO_PEDIDOS_DIA = 8
DEDUP_WINDOW_S = 24 * 3600

DIR_CANAL = os.path.join(os.path.expanduser("~"), ".starseed", "canal")
EXPEDIENTES_PATH = os.path.join(DIR_CANAL, "expedientes.json")
HASHES_PATH = os.path.join(DIR_CANAL, "hashes_enviados.json")
CONTADOR_DIARIO_PATH = os.path.join(DIR_CANAL, "contador_diario.json")

_test_rutas: dict[str, str] = {}


def _rutas_para_test(tmpdir: str) -> dict[str, str]:
    return {
        "expedientes": os.path.join(tmpdir, "expedientes.json"),
        "hashes": os.path.join(tmpdir, "hashes_enviados.json"),
        "contador": os.path.join(tmpdir, "contador_diario.json"),
    }


def _usar_rutas_test(rutas: dict[str, str]) -> None:
    global _test_rutas
    _test_rutas = rutas


def _obtener_ruta_expedientes() -> str:
    return _test_rutas.get("expedientes", EXPEDIENTES_PATH)


def _obtener_ruta_hashes() -> str:
    return _test_rutas.get("hashes", HASHES_PATH)


def _obtener_ruta_contador() -> str:
    return _test_rutas.get("contador", CONTADOR_DIARIO_PATH)

_bloqueo = threading.Lock()
_instancia: Optional["MensajeroCanal"] = None


def _leer_json(ruta: str, defecto: Any) -> Any:
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def _escribir_json(ruta: str, datos: Any) -> None:
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    tmp = ruta + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    os.replace(tmp, ruta)


def _hash_texto(texto: str) -> str:
    return hashlib.sha256(texto.encode()).hexdigest()[:16]


def _filtrar_nombre(texto: str) -> str:
    return re.sub(r"\bAlex\b", "Maggasukha", texto, flags=re.IGNORECASE)


def _quitar_markdown(texto: str) -> str:
    t = re.sub(r"(?m)^\s{0,3}#{1,6}\s+", "", texto)
    t = re.sub(r"\*\*(.+?)\*\*", r"\1", t)
    t = re.sub(r"(?m)^(\s*)[*-]\s+", r"\1• ", t)
    return t


def _filtrar_prohibidas(texto: str) -> str:
    for p in PALABRAS_PROHIBIDAS:
        patron = re.compile(re.escape(p), re.IGNORECASE)
        texto = patron.sub("", texto)
    return texto


def _escapar_html(texto: str) -> str:
    return html.escape(texto, quote=False)


def _limitar_longitud(texto: str, limite: int) -> str:
    if len(texto) <= limite:
        return texto
    return texto[:limite - 1].rstrip() + "…"


def _normalizar_para_dedup(texto: str) -> str:
    t = _filtrar_nombre(texto)
    t = _quitar_markdown(t)
    t = _filtrar_prohibidas(t)
    return " ".join(t.split())


class Tarjeta:
    def __init__(
        self,
        texto: str,
        parse_mode: str = "HTML",
        reply_markup: Optional[dict] = None,
        reply_to_message_id: Optional[int] = None,
        es_pedido: bool = True,
        es_tecnico: bool = False,
    ):
        self.texto = texto
        self.parse_mode = parse_mode
        self.reply_markup = reply_markup
        self.reply_to_message_id = reply_to_message_id
        self.es_pedido = es_pedido
        self.es_tecnico = es_tecnico


def _botones(filas: list[list[dict[str, str]]]) -> dict:
    return {"inline_keyboard": filas}


def caso_nuevo(n: int, nombre: str, fase: str, siguiente: str) -> Tarjeta:
    nombre = _filtrar_nombre(nombre)
    fase = _filtrar_nombre(fase)
    siguiente = _filtrar_nombre(siguiente)
    txt = (
        f"🎬 <b>#{n} · {_escapar_html(nombre)}</b>\n"
        f"{_escapar_html(_quitar_markdown(_filtrar_prohibidas(f'Qué es: {nombre}')))}\n"
        f"<b>Fase:</b> {_escapar_html(fase)}\n"
        f"<b>Siguiente:</b> {_escapar_html(siguiente)}"
    )
    txt = _limitar_longitud(txt, LIMITE_MENSAJE)
    markup = _botones([[
        {"text": "📄 Ver", "callback_data": f"caso:{n}:ver"},
        {"text": "✅ Adelante", "callback_data": f"caso:{n}:adelante"},
        {"text": "✏️ Cambiar", "callback_data": f"caso:{n}:cambiar"},
        {"text": "⏸ Después", "callback_data": f"caso:{n}:despues"},
    ]])
    return Tarjeta(texto=txt, reply_markup=markup)


def avance(n: int, nombre: str, fase_anterior: str, fase_nueva: str,
           que_se_hizo: str, te_toca: str) -> Tarjeta:
    nombre = _filtrar_nombre(nombre)
    txt = (
        f"🔄 <b>#{n} · {_escapar_html(nombre)}</b> — {_escapar_html(fase_anterior)} → <b>{_escapar_html(fase_nueva)}</b>\n"
        f"{_escapar_html(_quitar_markdown(_filtrar_prohibidas(que_se_hizo)))}\n"
        f"<b>Te toca:</b> {_escapar_html(te_toca)}"
    )
    txt = _limitar_longitud(txt, LIMITE_MENSAJE)
    markup = _botones([[
        {"text": "📄 Ver", "callback_data": f"caso:{n}:ver"},
        {"text": "✅ Aprobar", "callback_data": f"caso:{n}:si"},
        {"text": "✏️ Cambios", "callback_data": f"caso:{n}:cambios"},
    ]])
    return Tarjeta(texto=txt, reply_markup=markup)


def decision(n: int, nombre: str, pregunta: str, opcion_a: str, opcion_b: str) -> Tarjeta:
    nombre = _filtrar_nombre(nombre)
    txt = (
        f"❓ <b>#{n} · {_escapar_html(nombre)}</b>\n"
        f"{_escapar_html(_quitar_markdown(_filtrar_prohibidas(pregunta)))}\n"
        f"A) {_escapar_html(opcion_a)}  ·  B) {_escapar_html(opcion_b)}"
    )
    txt = _limitar_longitud(txt, LIMITE_MENSAJE)
    markup = _botones([[
        {"text": "A", "callback_data": f"caso:{n}:a"},
        {"text": "B", "callback_data": f"caso:{n}:b"},
        {"text": "✏️ Otra cosa", "callback_data": f"caso:{n}:cambios"},
    ]])
    return Tarjeta(texto=txt, reply_markup=markup)


def peticion(recibido: str, plan: str, caso_n: Optional[int] = None) -> Tarjeta:
    recibido = _filtrar_nombre(recibido)
    plan = _filtrar_nombre(plan)
    caso_str = f" · caso #{caso_n}" if caso_n else ""
    txt = (
        f"📝 <b>Entendí:</b> {_escapar_html(_quitar_markdown(_filtrar_prohibidas(recibido)))}\n"
        f"<b>Lo hago así:</b> {_escapar_html(_quitar_markdown(_filtrar_prohibidas(plan)))}{caso_str}"
    )
    txt = _limitar_longitud(txt, LIMITE_MENSAJE)
    return Tarjeta(texto=txt)


def resultado(titulo: str, lineas: list[str], enlaces: Optional[dict[str, str]] = None) -> Tarjeta:
    titulo = _filtrar_nombre(titulo)
    lineas_f = [_filtrar_nombre(_quitar_markdown(_filtrar_prohibidas(l))) for l in lineas]
    txt = f"✅ <b>{_escapar_html(titulo)}</b>\n" + "\n".join(_escapar_html(l) for l in lineas_f)
    txt = _limitar_longitud(txt, LIMITE_MENSAJE)
    botones_fila = []
    if enlaces:
        for etiqueta, url in enlaces.items():
            if etiqueta in ("📄 Documento", "🖼 Imagen", "🎧 Audio", "🎬 Vídeo"):
                botones_fila.append({"text": etiqueta, "url": url})
    markup = _botones([botones_fila]) if botones_fila else None
    return Tarjeta(texto=txt, reply_markup=markup)


def no_pude(que_no_salio: str, por_que: str, que_hago_ahora: str) -> Tarjeta:
    txt = (
        f"⚠️ <b>{_escapar_html(_filtrar_nombre(que_no_salio))}</b>\n"
        f"{_escapar_html(_quitar_markdown(_filtrar_prohibidas(por_que)))} · "
        f"{_escapar_html(_quitar_markdown(_filtrar_prohibidas(que_hago_ahora)))}"
    )
    txt = _limitar_longitud(txt, LIMITE_MENSAJE)
    markup = _botones([[
        {"text": "🔁 Reintentar ya", "callback_data": "caso:0:reintentar"},
        {"text": "⏸ Dejarlo", "callback_data": "caso:0:pausa"},
    ]])
    return Tarjeta(texto=txt, reply_markup=markup)


def resumen_dia(fecha: str, avanzó: str, te_toca: str, ideas_nuevas: list[str]) -> Tarjeta:
    fecha = _filtrar_nombre(fecha)
    avanzó = _filtrar_nombre(avanzó) if avanzó else "nada nuevo en tus casos desde ayer"
    te_toca = _filtrar_nombre(te_toca) if te_toca else "ninguna"
    ideas = [_filtrar_nombre(i) for i in ideas_nuevas[:3]] if ideas_nuevas else ["ninguna"]
    txt = (
        f"☀️ <b>Resumen del día · {_escapar_html(fecha)}</b>\n"
        f"<b>Avanzó:</b> {_escapar_html(_quitar_markdown(_filtrar_prohibidas(avanzó)))}\n"
        f"<b>Te toca decidir:</b> {_escapar_html(te_toca)}\n"
        f"<b>Ideas nuevas:</b> {_escapar_html(', '.join(ideas))}"
    )
    txt = _limitar_longitud(txt, LIMITE_MENSAJE)
    markup = _botones([[
        {"text": "📄 Síntesis completa", "callback_data": "resumen:sintesis"},
        {"text": "🎧 Audio, vídeo e infografía", "callback_data": "resumen:multiformato"},
        {"text": "💡 Ver ideas", "callback_data": "resumen:ideas"},
    ]])
    return Tarjeta(texto=txt, reply_markup=markup)


def respuesta(texto: str) -> Tarjeta:
    texto = _filtrar_nombre(texto)
    txt = _escapar_html(_quitar_markdown(_filtrar_prohibidas(texto)))
    txt = _limitar_longitud(txt, LIMITE_MENSAJE)
    return Tarjeta(texto=txt)


def foto(ruta: str, pie: str) -> Tarjeta:
    pie = _filtrar_nombre(pie)
    txt = _escapar_html(_quitar_markdown(_filtrar_prohibidas(pie)))
    txt = _limitar_longitud(txt, LIMITE_PIE_FOTO)
    return Tarjeta(texto=txt)


def tecnico(texto: str) -> Tarjeta:
    texto = _filtrar_nombre(texto)
    txt = _escapar_html(_quitar_markdown(_filtrar_prohibidas(texto)))
    txt = _limitar_longitud(txt, LIMITE_MENSAJE)
    return Tarjeta(texto=txt, es_tecnico=True, es_pedido=False)


class MensajeroCanal:
    _instancia: Optional["MensajeroCanal"] = None
    _lock = threading.Lock()

    def __new__(cls, *args, **kwargs):
        with cls._lock:
            if cls._instancia is None:
                cls._instancia = super().__new__(cls)
            return cls._instancia

    def __init__(self, cliente: Any, chat_diseño: str, chat_mando: str):
        if hasattr(self, "_inicializado"):
            self.cliente = cliente
            self.chat_diseño = chat_diseño
            self.chat_mando = chat_mando
            return
        self.cliente = cliente
        self.chat_diseño = chat_diseño
        self.chat_mando = chat_mando
        self.hashes_enviados = _leer_json(_obtener_ruta_hashes(), {})
        self.contador_diario = _leer_json(_obtener_ruta_contador(), {"fecha": "", "count": 0})
        self.expedientes = _leer_json(_obtener_ruta_expedientes(), {})
        self._inicializado = True

    @classmethod
    def reset_para_tests(cls) -> None:
        with cls._lock:
            cls._instancia = None

    def _guardar_estado(self) -> None:
        _escribir_json(_obtener_ruta_hashes(), self.hashes_enviados)
        _escribir_json(_obtener_ruta_contador(), self.contador_diario)
        _escribir_json(_obtener_ruta_expedientes(), self.expedientes)

    def _limpiar_hashes_antiguos(self) -> None:
        ahora = time.time()
        self.hashes_enviados = {
            h: ts for h, ts in self.hashes_enviados.items()
            if ahora - ts < DEDUP_WINDOW_S
        }

    def _verificar_contador_diario(self) -> bool:
        hoy = datetime.now().date().isoformat()
        if self.contador_diario.get("fecha") != hoy:
            self.contador_diario = {"fecha": hoy, "count": 0}
        return self.contador_diario["count"] < MAX_NO_PEDIDOS_DIA

    def _incrementar_contador(self) -> None:
        self.contador_diario["count"] += 1

    def _es_duplicado(self, texto: str) -> bool:
        self._limpiar_hashes_antiguos()
        h = _hash_texto(_normalizar_para_dedup(texto))
        if h in self.hashes_enviados:
            return True
        self.hashes_enviados[h] = time.time()
        return False

    def enviar(self, tarjeta: Tarjeta) -> dict:
        chat_id = self.chat_mando if tarjeta.es_tecnico else self.chat_diseño

        if not tarjeta.es_pedido and not tarjeta.es_tecnico:
            if not self._verificar_contador_diario():
                return {"ok": False, "motivo": "techo_diario_alcanzado"}

        if self._es_duplicado(tarjeta.texto):
            return {"ok": False, "motivo": "duplicado"}

        if not tarjeta.es_tecnico:
            self._incrementar_contador()

        kwargs = {
            "chat_id": chat_id,
            "text": tarjeta.texto,
            "parse_mode": tarjeta.parse_mode,
        }
        if tarjeta.reply_markup:
            kwargs["reply_markup"] = json.dumps(tarjeta.reply_markup)
        if tarjeta.reply_to_message_id:
            kwargs["reply_to_message_id"] = tarjeta.reply_to_message_id

        resultado = self.cliente.sendMessage(**kwargs)
        self._guardar_estado()
        return resultado

    def editar(self, message_id: int, tarjeta: Tarjeta) -> dict:
        chat_id = self.chat_diseño
        kwargs = {
            "chat_id": chat_id,
            "message_id": message_id,
            "text": tarjeta.texto,
            "parse_mode": tarjeta.parse_mode,
        }
        if tarjeta.reply_markup:
            kwargs["reply_markup"] = json.dumps(tarjeta.reply_markup)
        resultado = self.cliente.editMessageText(**kwargs)
        return resultado

    def foto(self, tarjeta: Tarjeta) -> dict:
        chat_id = self.chat_diseño
        kwargs = {
            "chat_id": chat_id,
            "photo": tarjeta.texto,
            "caption": tarjeta.texto,
            "parse_mode": tarjeta.parse_mode,
        }
        if tarjeta.reply_markup:
            kwargs["reply_markup"] = json.dumps(tarjeta.reply_markup)
        if tarjeta.reply_to_message_id:
            kwargs["reply_to_message_id"] = tarjeta.reply_to_message_id
        resultado = self.cliente.sendPhoto(**kwargs)
        return resultado

    def procesar_entrada(self, texto: str, update_id: int) -> None:
        texto = _filtrar_nombre(texto).strip()
        t_lower = texto.lower()

        if t_lower in {"si", "sí", "ok", "vale", "dale", "adelante", "hazlo"}:
            self._responder_sin_pregunta()
            return

        m = re.match(r"#(\d+)\s+cambios?:\s*(.+)", texto, re.IGNORECASE)
        if m:
            n = int(m.group(1))
            cambio = m.group(2).strip()
            self._registrar_cambio_caso(n, cambio)
            return

        m = re.match(r"#(\d+)\s+(si|no|a|b|pausa|ver)", texto, re.IGNORECASE)
        if m:
            n = int(m.group(1))
            accion = m.group(2).lower()
            self._procesar_accion_caso(n, accion)
            return

    def _responder_sin_pregunta(self) -> None:
        tarjeta = respuesta("Maggasukha, no tengo ninguna pregunta abierta. ¿A qué te refieres con «sí»? Dime el número del caso.")
        self.enviar(tarjeta)

    def _registrar_cambio_caso(self, n: int, cambio: str) -> None:
        clave = str(n)
        if clave not in self.expedientes:
            self.expedientes[clave] = {"id": n, "historial": []}
        self.expedientes[clave]["cambios"] = cambio
        self.expedientes[clave]["historial"].append({
            "fecha": datetime.now().isoformat(),
            "que": f"Cambio: {cambio}",
            "de": "Maggasukha",
        })
        self._guardar_estado()

    def _procesar_accion_caso(self, n: int, accion: str) -> None:
        clave = str(n)
        if clave not in self.expedientes:
            self.expedientes[clave] = {"id": n, "historial": []}
        self.expedientes[clave]["estado"] = accion
        self.expedientes[clave]["historial"].append({
            "fecha": datetime.now().isoformat(),
            "que": f"Acción: {accion}",
            "de": "Maggasukha",
        })
        self._guardar_estado()

    def obtener_caso(self, n: int) -> Optional[dict]:
        return self.expedientes.get(str(n))


def get_mensajero(cliente: Any, chat_diseño: str, chat_mando: str) -> MensajeroCanal:
    return MensajeroCanal(cliente, chat_diseño, chat_mando)