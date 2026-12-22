#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""SIN1222 · Las síntesis diarias por canal: configuración, opciones que aprenden y botones.

Tres síntesis, una por canal: «audiovisual» (diseño de todo tipo), «contactos» y «principal» (avances y próximos
pasos). Este módulo no usa la red: guarda la configuración, interpreta lo que la persona pide y decide qué contestar.
El motor (`sintesis_canales_motor.py`) reúne, redacta y entrega. SOP: `architecture/sintesis-por-canal-1222.md`.

Los datos viven fuera del repositorio, en `~/.starseed/sintesis-canales` (600): pueden nombrar a personas.
"""
from __future__ import annotations

import contextlib
import fcntl
import html
import json
import os
import re
import tempfile
import time
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

ZONA = ZoneInfo("America/Mexico_City")
VENTANA_H = 14  # pasada la hora, se sigue intentando esta cantidad de horas (la Mac o el A1 pudieron estar caídos)
MAX_INDICACIONES = 10
MARCA_CAMBIOS = "✏️ Cambios para la síntesis"
EXTENSIONES = {"corta": (1800, 4500), "media": (3500, 8000), "larga": (6000, 14000)}

#: Formatos de NotebookLM que se pueden pedir de cada síntesis (el audio sale solo si está activado).
FORMATOS = {"audio": "🎧 Audio", "video": "🎬 Vídeo", "infographic": "🖼 Infografía", "slide-deck": "📊 Presentación",
            "mind-map": "🧠 Mapa mental"}

PERFILES = {
    "audiovisual": {
        "letra": "a", "nombre": "diseño", "titulo": "Síntesis de diseño", "hora": "07:50",
        "mision": "diseño de todo tipo para StarSeed: gráfico, interfaz del sistema operativo, 3D, movimiento, vídeo, "
                  "sonido, tipografía, espacios y objetos. No incluyas contactos, mensajes a personas ni difusión: eso va en otra síntesis. Tampoco seguridad ni código. "
                  "En «Ideas de piezas», «Guiones y storyboard» y «Sistema de diseño e interfaz» propones tú: dos o tres propuestas "
                  "originales y concretas (qué se ve, con qué técnica y para qué le sirve a StarSeed), inspiradas en las referencias "
                  "del día y en las piezas en curso. Nombra las piezas por su título, no por su número.",
        "secciones": {
            "esencial": "Lo esencial", "avances": "Avances de producción", "referencias": "Referencias de diseño",
            "ideas": "Ideas de piezas", "guiones": "Guiones y storyboard", "sistema": "Sistema de diseño e interfaz",
            "herramientas": "Herramientas y técnicas", "manana": "Mañana"},
        "categorias": {
            "referencia": "Referencias", "pieza": "Piezas nuevas", "guion": "Guiones",
            "sistema": "Sistema de diseño", "tecnica": "Técnicas y herramientas"},
    },
    "contactos": {
        "letra": "c", "nombre": "contactos", "titulo": "Síntesis de contactos", "hora": "08:10",
        "mision": "seguimiento de los contactos de la lista y búsqueda de otros nuevos afines a StarSeed. Solo información "
                  "pública de organizaciones, proyectos y personas públicas. No propongas enviar nada sin aprobación, no "
                  "publiques correos ni teléfonos y di con claridad qué no se sabe.",
        "secciones": {
            "esencial": "Lo esencial", "seguimiento": "Seguimiento de la lista", "novedades": "Novedades públicas de los contactos",
            "nuevos": "Contactos nuevos", "comunidades": "Comunidades y repositorios",
            "borradores": "Borradores por aprobar", "manana": "Mañana"},
        "categorias": {
            "seguimiento": "Seguimiento", "nuevo": "Contactos nuevos", "borrador": "Borradores para aprobar",
            "comunidad": "Comunidades", "investigacion": "Investigación"},
    },
    "principal": {
        "letra": "p", "nombre": "avances", "titulo": "Síntesis de avances", "hora": "08:30",
        "mision": "qué se ha avanzado en StarSeed en las últimas 24 horas y cuáles son los próximos pasos. Explica cada avance "
                  "por lo que cambia para quien usa el sistema, sin nombres de archivos ni jerga. Distingue lo publicado, lo "
                  "integrado sin publicar y lo que sigue en marcha.",
        "secciones": {
            "esencial": "Lo esencial", "avances": "Lo que se avanzó", "publicado": "Lo que ya está publicado",
            "marcha": "En marcha", "bloqueos": "Bloqueos y riesgos", "decisiones": "Lo que espera tu decisión",
            "pasos": "Próximos pasos"},
        "categorias": {
            "prioridad": "Prioridades", "desbloqueo": "Desbloqueos", "mejora": "Mejoras",
            "prueba": "Pruebas", "investigacion": "Investigación"},
    },
}
CANALES = tuple(PERFILES)
POR_LETRA = {p["letra"]: c for c, p in PERFILES.items()}


# ─── Almacén privado ──────────────────────────────────────────────────────────

def base_dir(base=None):
    if not base and os.environ.get("STARSEED_PRUEBAS"):  # una prueba nunca toca los ajustes de verdad
        return os.path.join(tempfile.gettempdir(), "sintesis-canales-pruebas-%d" % os.getpid())
    return base or os.environ.get("STARSEED_SINTESIS_CANALES_DIR") or os.path.expanduser("~/.starseed/sintesis-canales")


def leer_json(ruta, defecto):
    try:
        with open(ruta, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defecto


def escribir_json(ruta, datos):
    """Escritura atómica (temporal único, 600): dos procesos a la vez no pueden mezclar el archivo."""
    os.makedirs(os.path.dirname(ruta), mode=0o700, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(ruta), prefix=".tmp-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=1)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, ruta)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise


@contextlib.contextmanager
def cerrojo(nombre, base=None, esperar=True):
    """True si se tomó. Con `esperar=False` no se queda parado si otro proceso lo tiene."""
    carpeta = base_dir(base)
    os.makedirs(carpeta, mode=0o700, exist_ok=True)
    with open(os.path.join(carpeta, ".%s.lock" % nombre), "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | (0 if esperar else fcntl.LOCK_NB))
        except OSError:
            yield False
            return
        yield True


def _ruta(nombre, base=None):
    return os.path.join(base_dir(base), nombre)


def ajustes_defecto(canal):
    p = PERFILES[canal]
    return {"hora": p["hora"], "extension": "media", "ocultas": [], "indicaciones": [], "audio": True,
            "opciones": True, "pausa": None}


def ajustes(canal, base=None):
    """Los ajustes vigentes del canal: lo guardado sobre lo de fábrica."""
    guardado = leer_json(_ruta("config.json", base), {})
    propio = guardado.get(canal) if isinstance(guardado, dict) else None
    return {**ajustes_defecto(canal), **(propio if isinstance(propio, dict) else {})}


def cambiar(canal, cambios, base=None):
    """Guarda solo lo que cambia. Devuelve los ajustes nuevos."""
    with cerrojo("config", base):
        todo = leer_json(_ruta("config.json", base), {})
        todo = todo if isinstance(todo, dict) else {}
        todo[canal] = {**(todo.get(canal) or {}), **cambios}
        escribir_json(_ruta("config.json", base), todo)
    return ajustes(canal, base)


# ─── Pausa y hora ─────────────────────────────────────────────────────────────

def hoy_mx(ahora):
    return ahora.astimezone(ZONA).date().isoformat()


def en_pausa(aj, ahora):
    """`pausa` es None, «siempre» o el último día (incluido) sin síntesis."""
    pausa = aj.get("pausa")
    return bool(pausa) and (pausa == "siempre" or hoy_mx(ahora) <= str(pausa))


def toca(canal, aj, entregadas, ahora):
    """¿Hay que preparar ya la de hoy? Una por día, desde su hora y durante `VENTANA_H` horas."""
    if en_pausa(aj, ahora) or hoy_mx(ahora) in (entregadas or ()):
        return False
    h, m = (int(x) for x in str(aj["hora"]).split(":"))
    local = ahora.astimezone(ZONA)
    minutos = local.hour * 60 + local.minute - (h * 60 + m)
    return 0 <= minutos < VENTANA_H * 60


def fecha_humana(iso):
    meses = "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre".split()
    d = date.fromisoformat(iso)
    return "%d de %s" % (d.day, meses[d.month - 1])


def texto_pausa(aj, ahora):
    if not en_pausa(aj, ahora):
        return "activa, llega a las %s" % aj["hora"]
    if aj["pausa"] == "siempre":
        return "en pausa hasta que la reanudes"
    return "en pausa hasta el %s, incluido" % fecha_humana(aj["pausa"])


# ─── Opciones que aprenden de lo que se elige ─────────────────────────────────

def anotar(canal, sucesos, base=None):
    ruta = _ruta("opciones.jsonl", base)
    os.makedirs(os.path.dirname(ruta), mode=0o700, exist_ok=True)
    with cerrojo("opciones", base), open(ruta, "a", encoding="utf-8") as f:
        for s in sucesos:
            f.write(json.dumps({"canal": canal, **s}, ensure_ascii=False) + "\n")
    with contextlib.suppress(OSError):
        os.chmod(ruta, 0o600)


def sucesos(canal, base=None):
    salida = []
    try:
        with open(_ruta("opciones.jsonl", base), encoding="utf-8") as f:
            for linea in f:
                try:
                    s = json.loads(linea)
                except ValueError:
                    continue
                if isinstance(s, dict) and s.get("canal") == canal:
                    salida.append(s)
    except OSError:
        pass
    return salida


def preferencias(canal, historia, hoy):
    """PURA. Peso de cada categoría: elegidas entre mostradas, con las recientes pesando más (mitad cada 21 días)."""
    ref = date.fromisoformat(hoy)
    vistas, elegidas = {}, {}
    for s in historia:
        cat = s.get("categoria")
        if cat not in PERFILES[canal]["categorias"]:
            continue
        try:
            edad = max(0, (ref - date.fromisoformat(str(s.get("fecha"))[:10])).days)
        except ValueError:
            continue
        peso = 0.5 ** (edad / 21)
        if s.get("que") == "mostrada":
            vistas[cat] = vistas.get(cat, 0) + peso
        elif s.get("que") == "elegida":
            elegidas[cat] = elegidas.get(cat, 0) + peso
    return {c: round((elegidas.get(c, 0) + 1) / (vistas.get(c, 0) + 3), 3) for c in PERFILES[canal]["categorias"]}


def aprendido(canal, historia, hoy):
    """PURA. Lo que el redactor debe saber de la persona, en frases. Vacío hasta tener datos."""
    lineas = []
    elegidas = [s for s in historia if s.get("que") == "elegida"]
    if elegidas:
        lineas.append("Lo último que eligió: " + "; ".join(str(s.get("titulo", ""))[:80] for s in elegidas[-5:]))
    mostradas = {}
    for s in historia:
        if s.get("que") == "mostrada":
            mostradas[s.get("categoria")] = mostradas.get(s.get("categoria"), 0) + 1
    pesos = preferencias(canal, historia, hoy)
    cats = PERFILES[canal]["categorias"]
    if elegidas:
        mejor = max(pesos, key=pesos.get)
        lineas.append("Le sirve más: %s." % cats[mejor])
    flojas = [c for c in cats if mostradas.get(c, 0) >= 6 and pesos[c] < 0.15]
    if flojas:
        lineas.append("Casi nunca elige: %s. Ofrécelas solo si hay algo excepcional." % ", ".join(cats[c] for c in flojas))
    votos = [s for s in historia if s.get("que") in ("util", "floja")][-7:]
    if votos and votos[-1]["que"] == "floja":
        lineas.append("La última no le sirvió: sé más concreto y evita repetir temas.")
    return lineas


#: Lo que solo decide Maggasukha en su propia tarjeta. Tocar una opción de la síntesis nunca puede valer como ese permiso.
RE_DECISION = re.compile(r"(?<!para )\b(aprob(?:ar|arl[oa]s?|aci[oó]n)|aprueb\w+|compil\w+|comprar\w*|pagar\w*|gastar\w*|publi(?:car|carl[oa]s?|que)|"
                         r"env[ií](?:ar|arl[oa]s?|e)|borrar\w*|eliminar\w*|higgsfield)\b", re.I)


def normalizar_opciones(canal, crudas, pesos=None, tope=4):
    """PURA. Deja como mucho `tope` opciones válidas, una por categoría, las que más sirven primero."""
    cats, vistas, buenas = PERFILES[canal]["categorias"], set(), []
    for o in crudas if isinstance(crudas, list) else []:
        if not isinstance(o, dict):
            continue
        cat = str(o.get("categoria") or "").strip().lower()
        titulo = re.sub(r"\s+", " ", str(o.get("titulo") or "")).strip()
        encargo = re.sub(r"\s+", " ", str(o.get("encargo") or "")).strip()
        if cat not in cats or cat in vistas or len(titulo) < 4 or len(encargo) < 15 \
                or RE_DECISION.search(titulo + ". " + encargo):
            continue
        vistas.add(cat)
        buenas.append({"categoria": cat, "titulo": titulo if len(titulo) <= 44 else titulo[:43].rstrip() + "…",
                       "encargo": encargo[:600]})
    if pesos:
        buenas.sort(key=lambda o: -pesos.get(o["categoria"], 0))
    return buenas[:tope]


def ajuste_sugerido(canal, aj, historia):
    """PURA. Una mejora de la propia síntesis deducida del uso; None si no hay motivo claro."""
    entregas = [s for s in historia if s.get("que") == "entregada"]
    if len(entregas) < 7:
        return None
    flojas = [s for s in historia if s.get("que") in ("util", "floja")][-6:]
    if sum(s["que"] == "floja" for s in flojas) >= 3 and aj["extension"] != "corta":
        return {"texto": "⚙️ Hacerla más corta", "dato": "ext:corta"}
    if aj["audio"] and not any(s.get("que") == "audio" for s in historia[-120:]) and len(entregas) >= 14:
        return {"texto": "⚙️ Dejar de hacer el audio", "dato": "audio"}
    return None


# ─── Teclados y tarjetas ──────────────────────────────────────────────────────

def _boton(canal, texto, dato):
    crudo = "sin:%s:%s" % (PERFILES[canal]["letra"], dato)
    if len(crudo.encode("utf-8")) > 64:
        raise ValueError("botón demasiado largo: %s" % crudo)
    return {"text": texto, "callback_data": crudo}


def teclado_entrega(canal, fecha, opciones=(), elegidas=(), enlace=None, audio=False, ajuste=None):
    f = fecha.replace("-", "")
    filas = [[_boton(canal, ("✅ " if i in elegidas else "%d · " % (i + 1)) + o["titulo"], "o:%s:%d" % (f, i))]
             for i, o in enumerate(opciones)]
    lectura = [{"text": "📄 Leer completa", "url": enlace}] if enlace else []
    if audio:
        lectura.append(_boton(canal, "🎧 Formatos", "formatos:" + f))
    if lectura:
        filas.append(lectura)
    if ajuste:
        filas.append([_boton(canal, ajuste["texto"], ajuste["dato"])])
    filas.append([_boton(canal, "👍", "util:1"), _boton(canal, "👎", "util:0"),
                  _boton(canal, "⏸ Pausar", "pausas"), _boton(canal, "✏️ Modificar", "menu")])
    return {"inline_keyboard": filas}


def tarjeta_ajustes(canal, aj, ahora):
    p = PERFILES[canal]
    activas = [n for s, n in p["secciones"].items() if s not in aj["ocultas"]]
    lineas = ["<b>⚙️ %s</b>" % p["titulo"], "Está %s." % texto_pausa(aj, ahora),
              "Extensión: %s. Audio: %s." % (aj["extension"], "sí" if aj["audio"] else "no"),
              "Secciones: %s." % html.escape(", ".join(activas))]
    if aj["indicaciones"]:
        lineas += ["", "<b>Lo que me has pedido</b>"] + ["• " + html.escape(i) for i in aj["indicaciones"]]
    pausada = en_pausa(aj, ahora)
    filas = [[_boton(canal, "✏️ Pedir un cambio", "escribir"), _boton(canal, "🧩 Secciones", "secciones")],
             [_boton(canal, ("• " if aj["extension"] == e else "") + e.capitalize(), "ext:" + e) for e in EXTENSIONES],
             [_boton(canal, "🕗 " + h, "hora:" + h.replace(":", "")) for h in ("06:30", "08:00", "10:00", "20:00")],
             [_boton(canal, "🎧 Audio: " + ("quitar" if aj["audio"] else "poner"), "audio"), _boton(canal, "🚀 Enviar ahora", "ahora")],
             [_boton(canal, "▶️ Reanudar", "seguir") if pausada else _boton(canal, "⏸ Pausar", "pausas")]]
    if aj["indicaciones"]:
        filas.insert(1, [_boton(canal, "🧹 Olvidar lo que he pedido", "olvidar")])
    return "\n".join(lineas), {"inline_keyboard": filas}


def tarjeta_pausas(canal):
    return "⏸ <b>%s</b>\n¿Cuánto tiempo la paro?" % PERFILES[canal]["titulo"], {"inline_keyboard": [
        [_boton(canal, "Mañana no", "pausa:1"), _boton(canal, "Una semana", "pausa:7")],
        [_boton(canal, "Un mes", "pausa:30"), _boton(canal, "Hasta que yo diga", "pausa:x")],
        [_boton(canal, "‹ Volver", "menu")]]}


def tarjeta_secciones(canal, aj):
    filas = [[_boton(canal, ("☐ " if s in aj["ocultas"] else "☑️ ") + n, "sec:" + s)]
             for s, n in PERFILES[canal]["secciones"].items() if s != "esencial"]
    return "🧩 <b>%s</b>\nToca una sección para quitarla o ponerla." % PERFILES[canal]["titulo"], \
        {"inline_keyboard": filas + [[_boton(canal, "‹ Volver", "menu")]]}


def tarjeta_formatos(canal, f):
    filas = [[_boton(canal, n, "fmt:%s:%s" % (t, f))] for t, n in FORMATOS.items()]
    return "🎬 <b>%s</b>\n¿En qué formato la quieres? Lo hace NotebookLM a partir del documento." % PERFILES[canal]["titulo"], \
        {"inline_keyboard": filas}


# ─── Lo que la persona escribe ────────────────────────────────────────────────

def _plano(texto):
    return str(texto or "").lower().translate(str.maketrans("áéíóúü", "aeiouu"))


def interpretar(canal, texto, aj, ahora):
    """PURA. (cambios, qué se hizo) a partir de un texto libre. Lo que no es un ajuste conocido queda como indicación."""
    t = _plano(texto).strip()
    if re.match(r"(reanuda|activa|sigue|continua)", t):
        return {"pausa": None}, "La reanudo."
    if re.match(r"(pausa|para|deten)", t):
        m = re.search(r"(\d+)\s*(dia|semana|mes)", t)
        dias = int(m.group(1)) * {"dia": 1, "semana": 7, "mes": 30}[m.group(2)] if m else 7 if "semana" in t else 30 if "mes" in t else None
        return {"pausa": pausa_de(dias, ahora)}, "La paro."
    m = re.search(r"\ba las? (\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|de la tarde|de la noche)?", t)
    if m and int(m.group(1)) < 24 and int(m.group(2) or 0) < 60 and len(t) < 60:
        h = int(m.group(1))
        if m.group(3) and m.group(3) != "am" and h < 12:
            h += 12
        hora = "%02d:%02d" % (h, int(m.group(2) or 0))
        return {"hora": hora}, "Llegará a las %s." % hora
    if len(t) < 40 and re.search(r"\bmas (corta|breve)\b", t):
        return {"extension": "corta"}, "La haré más corta."
    if len(t) < 40 and re.search(r"\bmas (larga|completa|detallada)\b", t):
        return {"extension": "larga"}, "La haré más completa."
    m = re.match(r"(quita|sin|pon|anade)\s+(?:la seccion\s+)?(?:de\s+)?(.+)", t)
    if m:
        for s, n in PERFILES[canal]["secciones"].items():
            if s != "esencial" and _plano(n) == m.group(2).strip(" .«»\""):
                fuera = m.group(1) in ("quita", "sin")
                ocultas = [x for x in aj["ocultas"] if x != s] + ([s] if fuera else [])
                return {"ocultas": ocultas}, ("Quito" if fuera else "Pongo") + " la sección «%s»." % n
    nota = re.sub(r"\s+", " ", str(texto)).strip()[:300]
    if len(nota) < 4:
        return {}, "No entendí el cambio. Escríbelo con más detalle."
    notas = [n for n in aj["indicaciones"] if _plano(n) != _plano(nota)] + [nota]
    return {"indicaciones": notas[-MAX_INDICACIONES:]}, "Anotado: lo aplico desde la próxima."


def pausa_de(dias, ahora):
    return "siempre" if not dias else (ahora.astimezone(ZONA).date() + timedelta(days=int(dias))).isoformat()


# ─── Atender botones y órdenes ────────────────────────────────────────────────

def es_propio(update):
    """¿Este aviso de Telegram es para las síntesis? (botón «sin:», `/sintesis` o respuesta a «Cambios para…»)."""
    cb = (update or {}).get("callback_query")
    if cb:
        return str(cb.get("data") or "").startswith("sin:")
    m = (update or {}).get("message") or {}
    texto = str(m.get("text") or "")
    if re.match(r"/(sintesis|síntesis)(@\w+)?(\s|$)", texto):
        return True
    respondido = m.get("reply_to_message") or {}
    return bool((respondido.get("from") or {}).get("is_bot")) and MARCA_CAMBIOS in str(respondido.get("text") or "")


def _orden_texto(canal, texto, aj, ahora):
    """(cambios, frase, acción) para `/sintesis …`."""
    resto = re.sub(r"^/\S+\s*", "", texto).strip()
    t = _plano(resto)
    if not t or t in ("estado", "ajustes", "opciones"):
        return {}, "", "menu"
    if t in ("ahora", "enviar", "enviar ahora"):
        return {}, "", "ahora"
    if t.startswith("modificar"):
        resto = resto[len("modificar"):].strip(" :")
        if not resto:
            return {}, "", "escribir"
    cambios, frase = interpretar(canal, resto, aj, ahora)
    return cambios, frase, ""


def atender(canal, update, api, ahora, base=None):
    """Atiende un botón o una orden de las síntesis. `api(metodo, datos)` habla con el bot de ese canal.

    Devuelve True si era suyo. Quien llama ya comprobó que viene del chat autorizado.
    """
    if not es_propio(update):
        return False
    cb = update.get("callback_query")
    msg = (cb or {}).get("message") or update.get("message") or {}
    chat = (msg.get("chat") or {}).get("id")
    aj = ajustes(canal, base)

    def enviar(texto, teclado=None):
        datos = {"chat_id": chat, "text": texto, "parse_mode": "HTML"}
        if teclado:
            datos["reply_markup"] = json.dumps(teclado, ensure_ascii=False)
        api("sendMessage", datos)

    def pedir_texto():
        enviar("%s de %s\nResponde a este mensaje con lo que quieras cambiar. Por ejemplo: «a las 7:30», «más corta» o "
               "«céntrate en tipografía esta semana»." % (MARCA_CAMBIOS, PERFILES[canal]["nombre"]),
               {"force_reply": True, "selective": True})

    if not cb:
        texto = str(msg.get("text") or "")
        if texto.startswith("/"):
            cambios, frase, accion = _orden_texto(canal, texto, aj, ahora)
        else:
            (cambios, frase), accion = interpretar(canal, texto, aj, ahora), ""
        if accion == "escribir":
            pedir_texto()
            return True
        if accion == "ahora":
            pedir_ahora(canal, base)
            enviar("🚀 La preparo ahora. Llega aquí en unos minutos.")
            return True
        if cambios:
            aj = cambiar(canal, cambios, base)
        cuerpo, teclado = tarjeta_ajustes(canal, aj, ahora)
        enviar((html.escape(frase) + "\n\n" if frase else "") + cuerpo, teclado)
        return True

    partes = str(cb.get("data")).split(":")
    canal_boton = POR_LETRA.get(partes[1] if len(partes) > 1 else "")
    orden, args = (partes[2] if len(partes) > 2 else ""), partes[3:]
    if canal_boton != canal:
        api("answerCallbackQuery", {"callback_query_id": cb.get("id"), "text": "Ese botón ya no vale."})
        return True

    def aviso(texto=""):
        api("answerCallbackQuery", {"callback_query_id": cb.get("id"), "text": texto[:190]})

    def cambiar_tarjeta(tarjeta):
        """La entrega no se pisa: los ajustes se abren en un mensaje aparte y después se editan en su sitio."""
        cuerpo, teclado = tarjeta
        propia = str(msg.get("text") or "").startswith(("⚙️", "⏸", "🧩"))
        if propia:
            api("editMessageText", {"chat_id": chat, "message_id": msg.get("message_id"), "text": cuerpo, "parse_mode": "HTML",
                                    "reply_markup": json.dumps(teclado, ensure_ascii=False)})
        else:
            enviar(cuerpo, teclado)

    hoy = hoy_mx(ahora)
    if orden == "o" and len(args) == 2:
        _elegir(canal, args[0], args[1], cb, chat, msg, api, aviso, ahora, base)
    elif orden == "util" and args:
        util = args[0] == "1"
        anotar(canal, [{"que": "util" if util else "floja", "fecha": hoy}], base)
        aviso("Gracias, sigo por ahí." if util else "Tomo nota para la próxima.")
        if not util:
            pedir_texto()
    elif orden == "menu":
        aviso()
        cambiar_tarjeta(tarjeta_ajustes(canal, aj, ahora))
    elif orden == "pausas":
        aviso()
        cambiar_tarjeta(tarjeta_pausas(canal))
    elif orden == "secciones":
        aviso()
        cambiar_tarjeta(tarjeta_secciones(canal, aj))
    elif orden == "escribir":
        aviso()
        pedir_texto()
    elif orden == "ahora":
        pedir_ahora(canal, base)
        aviso("La preparo ahora. Llega en unos minutos.")
    elif orden == "formatos" and args and re.fullmatch(r"\d{8}", args[0]):
        aviso()
        enviar(*tarjeta_formatos(canal, args[0]))
    elif orden == "fmt" and len(args) == 2 and args[0] in FORMATOS and re.fullmatch(r"\d{8}", args[1]):
        anotar(canal, [{"que": args[0], "fecha": hoy}], base)
        pedir_formato(canal, args[0], args[1], base=base)
        aviso("Lo preparo. Tarda unos 15 minutos y llega aquí.")
    else:
        cambios, dicho = {}, ""
        if orden == "pausa" and args and args[0] in ("1", "7", "30", "x"):
            cambios = {"pausa": pausa_de(0 if args[0] == "x" else int(args[0]), ahora)}
        elif orden == "seguir":
            cambios = {"pausa": None}
        elif orden == "ext" and args and args[0] in EXTENSIONES:
            cambios = {"extension": args[0]}
        elif orden == "hora" and args and re.fullmatch(r"([01]\d|2[0-3])[0-5]\d", args[0]):
            cambios = {"hora": args[0][:2] + ":" + args[0][2:]}
        elif orden == "audio":
            cambios = {"audio": not aj["audio"]}
        elif orden == "olvidar":
            cambios = {"indicaciones": []}
        elif orden == "sec" and args and args[0] in PERFILES[canal]["secciones"] and args[0] != "esencial":
            s = args[0]
            cambios = {"ocultas": [x for x in aj["ocultas"] if x != s] if s in aj["ocultas"] else aj["ocultas"] + [s]}
        if cambios:
            aj = cambiar(canal, cambios, base)
            dicho = "La síntesis está %s." % texto_pausa(aj, ahora) if "pausa" in cambios else "Guardado."
        aviso(dicho or "Ese botón ya no vale.")
        if cambios:
            cambiar_tarjeta(tarjeta_secciones(canal, aj) if orden == "sec" else tarjeta_ajustes(canal, aj, ahora))
    return True


def _elegir(canal, f, indice, cb, chat, msg, api, aviso, ahora, base):
    fecha = "%s-%s-%s" % (f[:4], f[4:6], f[6:8])
    with cerrojo("estado", base):
        estado = leer_json(_ruta("estado.json", base), {})
        ficha = ((estado.get(canal) or {}).get("entregas") or {}).get(fecha) or {}
        opciones, elegidas = ficha.get("opciones") or [], ficha.setdefault("elegidas", [])
        if not indice.isdigit() or int(indice) >= len(opciones):
            aviso("Esa opción ya no está.")
            return
        i = int(indice)
        nueva = i not in elegidas
        if nueva:
            elegidas.append(i)
            escribir_json(_ruta("estado.json", base), estado)
    op = opciones[i]
    if not nueva:
        aviso("Ya estaba encargada.")
        return
    anotar(canal, [{"que": "elegida", "fecha": hoy_mx(ahora), "categoria": op["categoria"], "titulo": op["titulo"]}], base)
    dejar_saliente({"tipo": "encargo", "canal": canal, "id": "sin-%s-%s-%d" % (PERFILES[canal]["letra"], f, i),
                    "autor": {"medio": "telegram", "id": str((cb.get("from") or {}).get("id") or ""), "reenviado": False},
                    "texto": "%s: %s" % (op["titulo"], op["encargo"])}, base)
    aviso("Encargado. Te cuento aquí cómo queda.")
    api("editMessageReplyMarkup", {"chat_id": chat, "message_id": msg.get("message_id"), "reply_markup": json.dumps(
        teclado_entrega(canal, fecha, opciones, elegidas, ficha.get("enlace"), ficha.get("audio_ofrecido"), ficha.get("ajuste")),
        ensure_ascii=False)})


# ─── Recados para el motor y para la Mac ──────────────────────────────────────

def pedir_ahora(canal, base=None):
    escribir_json(_ruta("pedidos/ahora-%s.json" % canal, base), {"canal": canal})


def pedir_formato(canal, tipo, f, automatico=False, base=None):
    escribir_json(_ruta("pedidos/fmt-%s-%s-%s.json" % (canal, f, tipo), base),
                  {"canal": canal, "tipo": tipo, "fecha": "%s-%s-%s" % (f[:4], f[4:6], f[6:]), "automatico": automatico})


def dejar_saliente(recado, base=None):
    """Un recado que la Mac recoge y publica en el hilo del canal. El id lo hace irrepetible."""
    escribir_json(_ruta("salientes/%s.json" % re.sub(r"[^\w-]", "_", recado["id"]), base), recado)


def salientes(base=None, tope=30):
    carpeta = _ruta("salientes", base)
    nombres = sorted(os.listdir(carpeta)) if os.path.isdir(carpeta) else []
    leidos = [leer_json(os.path.join(carpeta, n), None) for n in nombres if n.endswith(".json")]
    return [x for x in leidos if isinstance(x, dict)][:tope]


def confirmar_salientes(ids, base=None):
    for i in ids or []:
        with contextlib.suppress(OSError):
            os.unlink(_ruta("salientes/%s.json" % re.sub(r"[^\w-]", "_", str(i)), base))


# ─── ¿Quién entrega? ──────────────────────────────────────────────────────────

def latir(base=None, ahora=None):
    escribir_json(_ruta("latido.json", base), {"t": ahora or time.time()})


def motor_manda(base=None, ahora=None):
    """El motor está vivo: los agentes de síntesis anteriores no entregan, para no enviar dos. Si calla 36 h, vuelven solos."""
    t = leer_json(_ruta("latido.json", base), {}).get("t") or 0
    return (ahora or time.time()) - float(t) < 36 * 3600
