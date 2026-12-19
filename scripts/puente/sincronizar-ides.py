#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Regenera PUENTE-DE-MANDO.md desde Genesis VIVO y lo reparte a los cuatro IDE.

No copia estado a mano: lee localhost:9002 y el latido en disco, escribe UN documento
canónico en la raíz del repo, y deja en cada IDE un puntero a ese mismo archivo. Así
Claude, Codex, Hermes y Antigravity abren su chat con el mismo contexto y el mismo
estado, sin que nadie tenga que resumirle nada a nadie.

  python3 scripts/puente/sincronizar-ides.py          # regenera y reparte
  python3 scripts/puente/sincronizar-ides.py --solo   # solo regenera el documento
"""
import json, os, subprocess, sys, time, urllib.request

RAIZ = os.environ.get("STARSEED_ROOT") or "/Users/alex/Documents/starseed-os-main"
MANDO = os.environ.get("STARSEED_MANDO_URL") or "http://127.0.0.1:9002"
OLAS = os.path.join(RAIZ, "starseed_memory_root", "olas")
DOC = os.path.join(RAIZ, "PUENTE-DE-MANDO.md")


def regla_reconstruir():
    """La regla que impide que un IDE levante su propio Genesis (2026-10-30).

    El 29-10 se cayó toda la tarde: `.next` sin BUILD_ID y dos `next build` a mano
    murieron. Genesis se compila fuera; aquí solo se dice cómo pedirlo.
    """
    return [
        "- **Genesis se compila fuera: nadie lanza `next build` ni `next dev` a mano.**",
        "  Ni en la Mac ni en el 9002, ni servidores propios en otro puerto. Si Genesis",
        "  no abre, mira `/tmp/starseed-reconstruir.log` y el estado con el MCP",
        "  `starseed-director`, y pide `reconstruir_mando.py --una-vez --ya` o la",
        "  compilación en el A1.",
    ]


def api(ruta):
    try:
        with urllib.request.urlopen("%s/api/mando/%s" % (MANDO, ruta), timeout=8) as r:
            return json.load(r)
    except Exception as e:
        return {"_error": str(e)}


def git(*a):
    try:
        return subprocess.run(["git", "-C", RAIZ] + list(a), capture_output=True,
                              text=True, timeout=20).stdout.strip()
    except Exception:
        return ""


def latido():
    mejor, mt = None, 0
    try:
        for f in os.listdir(OLAS):
            if f.startswith("latidos-cola-") and f.endswith(".json"):
                m = os.path.getmtime(os.path.join(OLAS, f))
                if m > mt: mejor, mt = f, m
    except Exception:
        pass
    if not mejor: return {}, 0
    try:
        with open(os.path.join(OLAS, mejor), encoding="utf-8") as f:
            return json.load(f), mt
    except Exception:
        return {}, mt


def documento():
    e = api("estado")
    lat, mt = latido()
    ahora = time.time()
    vivo = "_error" not in e
    c = (e.get("cuentas") or {}) if vivo else {}
    u = (c.get("ultimas") or {}) if vivo else {}
    L = []
    A = L.append
    A("# Genesis · contexto compartido de los cuatro entornos")
    A("")
    A("> Generado por `scripts/puente/sincronizar-ides.py` el %s desde Genesis vivo."
      % time.strftime("%Y-%m-%d %H:%M:%S"))
    A("> **No lo edites a mano: se regenera.** Lo permanente va en `metagenesis.md` y en `AGENTS.md`.")
    A("")
    A("Este archivo es el primer mensaje del chat principal en **Claude (Cowork)**, **Codex**,")
    A("**Hermes** y **Antigravity IDE**. Los cuatro miran el mismo Genesis y dan órdenes por el")
    A("mismo canal, así que ninguno necesita que otro le resuma nada.")
    A("")
    A("## Estado ahora mismo")
    A("")
    if vivo:
        A("| | |")
        A("|---|---|")
        A("| Genesis | **encendido** en %s/mando |" % MANDO)
        A("| Ola arriba | %s |" % c.get("ola", "—"))
        A("| Agentes escribiendo | **%d** |" % len(e.get("latidos") or []))
        A("| En esta ola | integradas %s · en curso %s · esperando aprobación %s · pendientes %s |"
          % (c.get("integradas"), c.get("enCurso"), c.get("esperandoAprobacion"), c.get("pendientes")))
        A("| Últimas %s olas | en curso %s · pendientes %s · integradas %s |"
          % (u.get("olas"), u.get("enCurso"), u.get("pendientes"), u.get("integradas")))
    else:
        A("Genesis está **apagado**. Levántalo con `bash scripts/puente/arrancar-mando.sh`")
        A("y vuelve a ejecutar este script; sin él los cuatro entornos van a ciegas.")
    A("| HEAD | `%s` |" % git("log", "--oneline", "-1")[:90])
    A("| Sin publicar | %s commits |" % git("rev-list", "--count", "origin/main..main"))
    sucio = git("status", "--porcelain")
    A("| Árbol | %s |" % ("limpio" if not sucio else "%d archivos sin commitear" % len(sucio.splitlines())))
    A("")
    tareas = (lat.get("tareas") or {})
    if tareas:
        A("## Quién escribe ahora (latido de `%s`, hace %ds)"
          % (lat.get("cola", "?"), int(ahora - mt)))
        A("")
        A("| tarea | fase | modelo | lleva | quieto | bytes |")
        A("|---|---|---|---|---|---|")
        for tid, v in sorted(tareas.items(), key=lambda x: -(x[1].get("avance") or 0)):
            A("| `%s` | %s | %s | %.0f min | %.0f s | %d |" % (
                tid, v.get("fase", ""), (v.get("modelo") or "")[:34],
                (ahora - v.get("desde", ahora)) / 60, ahora - v.get("avance", ahora), v.get("bytes", 0)))
        A("")
        # (SUP1219B) Antes aconsejaba soltar la que llevara 300 s quieta: Hermes lo hizo 107 veces en una noche.
        A("**Estar quieta no es estar colgada:** un escritor gratuito puede pensar 5-15 min sin escribir un byte.")
        A("El orquestador ya corta él solo la que se cuelga y pasa al siguiente escritor: no la sueltes a mano.")
        A("")
    A("## Cómo dirige cada IDE (idéntico en los cuatro)")
    A("")
    A("```")
    A("starseed-puente estado                # foto viva")
    A("starseed-puente agentes               # quién escribe y desde hace cuánto")
    A("starseed-puente aprobar  <id> [...]   # desbloquea la puerta humana")
    A("starseed-puente soltar   <id> [...]   # la quita de su escritor (una viva, no: ya lo hace el orquestador)")
    A("starseed-puente reasignar <id> <modelo>")
    A("starseed-puente puertas               # tsc · vitest · build · sin publicar")
    A("```")
    A("")
    A("Las órdenes se escriben en `starseed_memory_root/olas/control-<cola>.json`, que el")
    A("vigilante del orquestador lee **cada 20 s**. Da igual quién la escriba: es el mismo canal.")
    A("")
    A("## Reglas que valen para los cuatro")
    A("")
    A("- **Un solo orquestador** (`starseed-enjambre.py`) con N trabajadores. Tres procesos a la")
    A("  vez = tres `tsc` simultáneos = la Mac de rodillas. Los AGENTES sí se multiplican: cuantos")
    A("  más, mejor, mientras cada uno trabaje en su propio worktree.")
    A("- **Nunca `next build` con el enjambre vivo.** La Mac es de 8 GB.")
    L.extend(regla_reconstruir())
    A("- Tres puertas antes de publicar: `tsc --noEmit`, `vitest run`, `next build` completo.")
    A("- **Nada está hecho hasta que se ve en Genesis de la Mac.**")
    A("- Claves solo en archivos de entorno (`~/.hermes/.env`, `~/.starseed/env`). En el repo,")
    A("  en documentos y en los latidos, solo NOMBRES de variable. En `opencode.json`, `{env:VAR}`.")
    A("- Nunca `amend`, `rebase` ni `force-push` para cambiar autoría.")
    A("- Cada tarea escribe un módulo puro NUEVO y pequeño; el cableado va aparte.")
    A("- Los `id` de tarea son únicos en todo el histórico **y** entre los archivos de cola vivos.")
    A("")
    A("## Dónde está cada cosa")
    A("")
    A("| | |")
    A("|---|---|")
    A("| Repo | `%s` |" % RAIZ)
    A("| Rumbo y reglas permanentes | `metagenesis.md` (Claude) · `AGENTS.md` (Codex, Antigravity) · `gemini.md` |")
    A("| Estado del enjambre | `starseed_memory_root/olas/` — **no se versiona**, muere con la máquina |")
    A("| Orquestador | `scripts/enjambre/starseed-enjambre.py`, instalado en `~/.local/bin/` |")
    A("| Genesis | `%s/mando` — local, `/api/mando/*` devuelve 404 en producción |" % MANDO)
    A("| Publicado | https://starseed-os.vercel.app |")
    A("")
    # (2026-09-16) Hasta hoy este documento contaba el ESTADO pero no el MÉTODO, así que
    # cada IDE se inventaba el suyo: uno «arreglaba» una prueba moviéndola hasta que le
    # diera la razón al fallo, otro integraba una función que nadie llamaba. El relevo
    # lleva las reglas aprendidas, y por eso viaja aquí entero.
    A(_relevo())
    return "\n".join(L) + "\n"


RELEVO = os.path.join(RAIZ, "memory", "workflow-actual.md")


def _relevo():
    """El método de trabajo vigente, tal cual. Si falta, se dice; no se inventa."""
    try:
        with open(RELEVO, encoding="utf-8") as f:
            return f.read().strip()
    except Exception:
        return ("## Workflow\n\nFalta `memory/workflow-actual.md`. Sin él, este documento "
                "solo cuenta el estado y cada entorno se inventa el método. Escríbelo.")


# GEN1114C (2026-11-13) Chats de Genesis: un nombre y un id por chat en todos los medios (contrato
# astraura-chats-identidad-firma.md §2.5 y §7.4). Se LEE el registro de la Mac (~/.starseed/genesis-chats/canon.json,
# lo escribe solo genesis_canon.py); si aún no existe, la semilla en memoria (chats.json + CANALES), sin escribir nada.
def seccion_chats_genesis(base=None):
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import genesis_canon as G
        import genesis_canon_logica as GL
        base = base or G.base_dir()
        canon, _avisos = G.leer_canon_sin_copias(base)
        if canon is None or not canon.get("chats"):
            canon = G.semilla_desde_disco(G.RAIZ)
        return GL.seccion_punteros(canon)
    except (Exception, SystemExit) as e:  # noqa: BLE001 — un fallo aquí nunca deja a los IDE sin puntero
        return "## Chats de Genesis\n\n(no se pudo leer el registro: %s)\n" % type(e).__name__
# /GEN1114C


def repartir(texto):
    destinos = []
    # Codex y Antigravity leen AGENTS.md del repo; Hermes y Claude tienen los suyos.
    # A cada IDE le dejamos un PUNTERO, no una copia: una sola verdad.
    puntero = ("# Genesis · StarSeed\n\n"
               "El contexto y el estado vivos están en un solo sitio, y se regeneran solos:\n\n"
               "    %s\n\n"
               "Ábrelo al empezar cualquier chat. Para refrescarlo:\n\n"
               "    python3 %s/scripts/puente/sincronizar-ides.py\n\n"
               "Para ver y dirigir el enjambre desde esta terminal:\n\n"
               "    starseed-puente estado\n"
               "    starseed-puente agentes\n"
               "    starseed-puente aprobar <id>\n" % (DOC, RAIZ))
    # La misma regla en el puntero para que ningún IDE tenga que abrir el documento
    # antes de lanzar un build a mano: el 29-10 lo hicieron dos veces y las dos murió.
    puntero += "\n## Regla de compilación\n\n" + "\n".join(regla_reconstruir()) + "\n"
    # GEN1114C (2026-11-13) La misma sección «Chats de Genesis» (nombre · id de los 13 chats) en todos los punteros.
    puntero += "\n" + seccion_chats_genesis()
    # /GEN1114C
    # (2026-09-16) Alex pidió que TODOS los IDE lleven el mismo workflow, no solo estos
    # tres: Cursor y VS Code/Copilot leen sus propios archivos, y si no se los dejamos
    # aquí trabajan a ciegas sobre el mismo repo. El puntero es el mismo para todos:
    # una sola verdad, y cada IDE sabe dónde está.
    for ruta in (os.path.expanduser("~/.codex/AGENTS.md"),
                 os.path.expanduser("~/.hermes/PUENTE-DE-MANDO.md"),
                 os.path.expanduser("~/.gemini/antigravity/PUENTE-DE-MANDO.md"),
                 os.path.expanduser("~/.cursor/rules/puente-de-mando.mdc"),
                 os.path.join(RAIZ, ".github", "copilot-instructions.md"),
                 os.path.join(RAIZ, ".cursor", "rules", "puente-de-mando.mdc")):
        try:
            os.makedirs(os.path.dirname(ruta), exist_ok=True)
            with open(ruta, "w", encoding="utf-8") as f:
                f.write(puntero)
            destinos.append(ruta)
        except Exception as e:
            destinos.append("%s  (FALLÓ: %s)" % (ruta, e))
    return destinos


if __name__ == "__main__":
    texto = documento()
    with open(DOC, "w", encoding="utf-8") as f:
        f.write(texto)
    print("Escrito %s (%d líneas)" % (DOC, len(texto.splitlines())))
    if "--solo" not in sys.argv:
        for d in repartir(texto):
            print("  puntero →", d)
