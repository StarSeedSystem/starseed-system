# -*- coding: utf-8 -*-
"""contactos_borrador · El borrador de un caso: se comprueba, se guarda en privado y se enseña (CON1222D).

Un borrador es un texto para un destinatario por un medio. `validar_borrador` dice TODO lo que falla y cómo
arreglarlo. Se guarda en `<almacén privado>/casos/<caso>/borrador.json` (600). Contrato:
`architecture/canal-contactos-piloto-1222.md`.
"""
from __future__ import annotations

import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

import alcance_objetivos as AO
import alcance_plan as P
import contactos_aprobacion as CA

MAX_PALABRAS = P.MAX_PALABRAS_BORRADOR
#: Lo que se ha escrito y espera decisión; el resto de estados los pone una persona.
ESPERA = "esperando-aprobacion"
RE_CIFRA = re.compile(r"\d[\d.,]*")
RE_CITA = re.compile(r"«([^»]+)»|“([^”]+)”|\"([^\"]+)\"")
RE_URL = re.compile(r"https?://\S+")
RE_CERCANIA = re.compile(
    r"\b(como (te )?(dije|coment[ée]|hablamos)|querid[oa] amig[oa]|amig[oa] m[ií][oa]|te sigo desde hace|soy (muy )?fan|"
    r"as we discussed|my friend|(big|huge|long-?time) (fan|follower|subscriber)|i('ve| have) (followed|been following) you)\b", re.I)
RE_BAJA = re.compile(r"no recibir más|no volver(emos|é) a escribir|not (receive|hear)|won'?t (write|contact|message)", re.I)


def _dichas(fuentes) -> list[tuple[str, str]]:
    return [(str(f.get("afirmacion") or "").strip(), str(f.get("url") or "").strip())
            for f in fuentes or [] if isinstance(f, dict)]


def validar_borrador(texto: str, fuentes: list[dict]) -> list[str]:
    """Todos los fallos, cada uno con su arreglo; lista vacía si sirve. PURA.

    `fuentes`: `[{"afirmacion": "trozo literal del texto", "url": "https://…"}]`, una por cada cosa que se
    dice de la persona.
    """
    t, fallos = str(texto or "").strip(), []
    if not t:
        return ["No hay texto: escribe el mensaje."]
    palabras = len(re.findall(r"\S+", t))
    if palabras > MAX_PALABRAS:
        fallos.append(f"Tiene {palabras} palabras y el máximo son {MAX_PALABRAS}: quita {palabras - MAX_PALABRAS}.")
    if P.RE_EMAIL.search(t):
        fallos.append("Lleva un correo: el destinatario y las respuestas van en el medio, no en el texto.")
    if "maggasukha" in t.lower():
        fallos.append("Nombra a una persona del equipo: firma como «Fundación StarSeed».")
    if "StarSeed" not in t:
        fallos.append("No dice quién escribe: preséntate y firma como «Fundación StarSeed».")
    if P.REPO_STARSEED not in t:
        fallos.append(f"Falta dónde comprobar quiénes somos: añade {P.REPO_STARSEED}.")
    if not RE_BAJA.search(t):
        fallos.append("No ofrece dejar de escribir: añade que con un «no» no se insiste.")
    pedidos = RE_URL.sub("", t).count("?")
    if pedidos != 1:
        fallos.append(f"Tiene {pedidos} preguntas: deja un solo pedido claro, en una pregunta.")
    if (m := RE_CERCANIA.search(t)):
        fallos.append(f"Finge cercanía («{m.group(0)}»): quítalo.")
    dichas = _dichas(fuentes)
    if not dichas:
        fallos.append("No hay fuentes: por cada cosa que dices de la persona, pon el enlace donde se ve.")
    for afirmacion, url in dichas:
        if not afirmacion or afirmacion not in t:
            fallos.append(f"La fuente {url or '(sin enlace)'} no corresponde a ninguna frase del texto: copia la frase exacta.")
        if not url.startswith("https://"):
            fallos.append(f"«{afirmacion[:60]}» no tiene un enlace https donde comprobarlo.")
    con_fuente = " ".join(a for a, _ in dichas)
    limpio = RE_URL.sub("", t)
    for cifra in dict.fromkeys(c.strip(".,") for c in RE_CIFRA.findall(limpio)):
        if cifra and cifra not in con_fuente:
            fallos.append(f"La cifra «{cifra}» no tiene fuente: añádela a las fuentes o quítala.")
    for grupos in RE_CITA.findall(limpio):
        cita = next(g for g in grupos if g)
        if cita.lower() not in ("no", "sí", "yes") and cita not in con_fuente:
            fallos.append(f"La cita «{cita[:60]}» no tiene fuente: añádela a las fuentes o quítala.")
    return fallos


# ── Guardar y buscar ──
def _carpeta(caso_id: str, home=None) -> Path:
    if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{0,199}", str(caso_id)):
        raise ValueError("identificador de caso no válido")
    return Path(AO.ruta_almacen(home)) / "casos" / caso_id


def guardar(borrador: dict, home=None) -> dict:
    carpeta = _carpeta(borrador["caso"], home)
    AO.preparar_almacen(home)
    carpeta.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(carpeta, 0o700)
    tmp = carpeta / f"borrador.json.tmp-{os.getpid()}"
    with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as f:
        json.dump(borrador, f, ensure_ascii=False, indent=1)
    os.replace(tmp, carpeta / "borrador.json")
    return borrador


def leer(caso_id: str, home=None) -> dict | None:
    try:
        d = json.loads((_carpeta(caso_id, home) / "borrador.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return d if isinstance(d, dict) and d.get("huella") else None


def todos(home=None) -> list[dict]:
    carpetas = sorted((Path(AO.ruta_almacen(home)) / "casos").glob("*/borrador.json"))
    return [b for b in (leer(c.parent.name, home) for c in carpetas) if b]


def por_huella(corta: str, home=None) -> list[dict]:
    """Los borradores cuya huella empieza así (con menos de 8 caracteres no se busca)."""
    corta = str(corta or "").lower()
    return [b for b in todos(home) if b["huella"].startswith(corta)] if len(corta) >= 8 else []


def crear(caso_id: str, vinculo: dict, medio: dict, texto: str, fuentes: list[dict], *, asunto: str = "",
          traduccion: str = "", otros_medios: list[dict] | None = None, home=None) -> dict:
    """Valida y guarda. Devuelve `{"ok": True, "borrador"}` o `{"ok": False, "fallos"}`."""
    fallos = validar_borrador(texto, fuentes)
    destino = str((medio or {}).get("valor") or (medio or {}).get("lugar") or "").strip()
    if not destino or not str((medio or {}).get("fuente_url") or "").startswith("https://"):
        fallos.append("Falta el medio de contacto o el enlace donde la persona lo publica.")
    if fallos:
        return {"ok": False, "fallos": fallos}
    texto = str(texto).strip()
    return {"ok": True, "borrador": guardar({
        "caso": caso_id, "vinculo": vinculo["id"], "lista": vinculo["lista"], "destinatario": vinculo["nombre"],
        "medio": medio, "otros_medios": otros_medios or [], "canal": f"{medio['medio']}:{destino}", "asunto": asunto,
        "texto": texto, "traduccion": traduccion, "fuentes": fuentes, "estado": ESPERA, "version": 1,
        "huella": CA.huella(texto, vinculo["nombre"], f"{medio['medio']}:{destino}"),
        "creado": datetime.now(timezone.utc).isoformat(timespec="seconds")}, home)}


NOMBRES = {"email": "correo", "formulario": "formulario web", "asistido": "chat, a mano", "github_discussion": "GitHub"}


def _medio(m: dict) -> str:
    return f"{NOMBRES.get(m['medio'], m['medio'])} · {m.get('valor') or m.get('lugar')}"


def tarjeta(b: dict) -> str:
    """Lo que se lee en el canal antes de decidir: qué, a quién, por dónde y de dónde sale cada cosa."""
    corta, medio = b["huella"][:8], b["medio"]
    lineas = [f"Borrador para {b['destinatario']} · espera tu decisión",
              f"Por: {_medio(medio)}",
              f"Lo publica en: {medio['fuente_url']}"]
    if b.get("asunto"):
        lineas.append(f"Asunto: {b['asunto']}")
    lineas += ["", b["texto"], ""]
    if b.get("traduccion"):
        lineas += ["En español:", b["traduccion"], ""]
    lineas.append("De dónde sale lo que decimos:")
    lineas += [f"• {f['afirmacion']} — {f['url']}" for f in b["fuentes"]]
    if b.get("otros_medios"):
        lineas += ["", "También publica:", *(f"• {_medio(m)}" for m in b["otros_medios"])]
    if b.get("revision"):
        lineas += ["", f"Revisión del agente: {b['revision']}"]
    lineas += ["", "No se ha enviado nada. Contesta con una de estas:",
               f"aprobar {corta}", f"editar {corta}: el texto nuevo", f"rechazar {corta}"]
    return "\n".join(lineas)
