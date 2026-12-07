#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Archivar y podar worktrees de tareas TERMINADAS que git no deja quitar (2026-10-20).

POR QUÉ. Medido el 2026-10-19 18:14 (hora de la Mac): 2,2 GB libres en disco (99 %),
71 worktrees en `~/Documents/starseed-wt/` (9,6 GB). La higiene horaria
(`higiene_worktrees.py`) elige 26 de tareas ya en `commit`/`sustituida`, pero los 26
tienen cambios sin guardar y git se niega a quitarlos sin `--force` (bien: así nadie
pierde trabajo). Resultado: 4,78 GB que no se liberan nunca.

QUÉ HACE. Para cada uno de esos worktrees guarda TODO lo que tiene sin guardar (cambios
y archivos nuevos; lo ignorado por .gitignore, como `.next`, no) en una rama local nueva
`archivo-wt/<tarea>` y comprueba que el worktree queda limpio. Con `--aplicar`, después
llama a la poda de siempre (`higiene_worktrees.podar`, sin `--force`). Nada se pierde:
`git switch archivo-wt/<tarea>` lo recupera entero. Las ramas `archivo-wt/*` no se
publican.

  python3 scripts/puente/archivar_worktrees.py            # solo cuenta (no toca nada)
  python3 scripts/puente/archivar_worktrees.py --aplicar  # archiva y poda
"""
import datetime, fcntl, hashlib, json, os, re, shutil, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import higiene_worktrees as H  # noqa: E402

RAIZ = os.environ.get("STARSEED_ROOT") or os.path.expanduser("~/Documents/starseed-os-main")
WT = os.environ.get("STARSEED_WT") or os.path.join(os.path.dirname(RAIZ), "starseed-wt")
AUTOR = ["-c", "user.name=Maggasukha Bordón Garrigós", "-c", "user.email=alexbordongarrigos@gmail.com"]
CUARENTENA = os.path.expanduser("~/.starseed/cuarentena")
#: (SUP1207B) Lo que Python regenera solo no es trabajo de nadie. Lo ignora el .gitignore del repo, pero un worktree que
#: se quedó a medio quitar puede no tenerlo: a SIN1114Ac-d1-d3b solo le quedaban tres `__pycache__` y por ellos, cada
#: minuto, se creaba otra rama de archivo vacía (681 en 13 h) y nunca se podaba.
EXCLUIDOS = "__pycache__/\n*.pyc\n"
RUTA_EXCLUIDOS = os.path.expanduser("~/.starseed/archivar-worktrees.excluidos")


def _excluidos():
    """El archivo para `-c core.excludesFile=`, que vale igual para `status`, `add` y `worktree remove` (sin --force)."""
    try:
        with open(RUTA_EXCLUIDOS, encoding="utf-8") as f:
            if f.read() == EXCLUIDOS:
                return RUTA_EXCLUIDOS
    except OSError:
        pass
    try:
        os.makedirs(os.path.dirname(RUTA_EXCLUIDOS), exist_ok=True)
        tmp = "%s.%d" % (RUTA_EXCLUIDOS, os.getpid())
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(EXCLUIDOS)
        os.replace(tmp, RUTA_EXCLUIDOS)
        return RUTA_EXCLUIDOS
    except OSError:
        return os.devnull


def git(ruta, *args, timeout=60):
    r = subprocess.run(["git", "-C", ruta] + AUTOR + ["-c", "core.excludesFile=" + _excluidos()] + list(args),
                       capture_output=True, text=True, timeout=timeout)
    return r.returncode, (r.stdout or "") + (r.stderr or "")


def sucio(ruta):
    """Cuántas entradas tiene `git status --porcelain` (cambios y archivos nuevos)."""
    rc, out = git(ruta, "status", "--porcelain")
    return -1 if rc else len([l for l in out.splitlines() if l.strip()])


def nombre_rama(nombre, existentes, hoy):
    """PURA: `archivo-wt/<tarea>`; si ya existe, `archivo-wt/<tarea>-<hoy>[-n]`."""
    base = "archivo-wt/" + nombre
    if base not in existentes:
        return base
    cand, n = "%s-%s" % (base, hoy), 2
    while cand in existentes:
        cand, n = "%s-%s-%d" % (base, hoy, n), n + 1
    return cand


def a_medias(ruta):
    """PURA de solo-lectura: (tipo, sha) si hay un cherry-pick o un revert a medias, si no None.

    (SUP0811J, 08-11) El integrador hace `cherry-pick -n` de VARIOS commits: git guarda lo que falta
    en `sequencer/` y, con --no-commit, NO escribe CHERRY_PICK_HEAD. `switch` se niega igual
    («cannot switch branch while cherry-picking»), así que el estado del secuenciador también cuenta;
    el tipo y el sha salen de la primera línea de `sequencer/todo` (la orden que quedó a medias)."""
    for tipo, ref in (("cherry-pick", "CHERRY_PICK_HEAD"), ("revert", "REVERT_HEAD")):
        rc, out = git(ruta, "rev-parse", "-q", "--verify", ref)
        if rc == 0 and out.strip():
            return tipo, out.strip()
    rc, out = git(ruta, "rev-parse", "--git-path", "sequencer")
    sec = out.strip().splitlines()[0].strip() if rc == 0 and out.strip() else ""  # stdout va delante
    if not sec:
        return None
    sec = sec if os.path.isabs(sec) else os.path.join(ruta, sec)
    if not os.path.isdir(sec):
        return None
    tipo, sha = "cherry-pick", "?"
    try:
        with open(os.path.join(sec, "todo"), encoding="utf-8", errors="replace") as f:
            for linea in f:
                partes = linea.split()
                if len(partes) >= 2 and not partes[0].startswith("#"):
                    tipo = "revert" if partes[0] == "revert" else "cherry-pick"
                    sha = partes[1]
                    break
    except OSError:
        pass
    return tipo, sha


def _sin_lo_grande(ruta):
    """GUA1113A: lo que pasa del tope por archivo o es salida de build NO entra en la rama de archivo.
    Sale del índice pero sigue en el disco, así que `sucio()` lo sigue contando y el worktree NO se
    poda: nada se pierde, lo decide una persona. Si el módulo falta, no hace nada."""
    try:
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "enjambre"))
        import guardia_disco as GD

        def _sh(cmd, cwd=None, timeout=120, env=None, **_):
            rc, out = git(cwd or ruta, *cmd[1:], timeout=timeout)
            return rc, out

        GD.filtrar_indice(_sh, ruta, tid=os.path.basename(ruta))
    except Exception:
        pass


def archivar(ruta, nombre, hoy):
    """Guarda lo sin guardar en una rama nueva. Devuelve (ok, rama o motivo).

    (SUP1207B) La rama se crea DESPUÉS de preparar el índice y solo si hay algo que guardar; si el commit falla, el
    worktree vuelve a su rama y la nueva (vacía) se retira. Antes cada intento fallido dejaba una rama más."""
    _, ramas = git(ruta, "for-each-ref", "--format=%(refname:short)", "refs/heads/archivo-wt/")
    rama = nombre_rama(nombre, set(ramas.split()), hoy)
    medias = a_medias(ruta)
    mensaje = "archivo-wt: trabajo sin integrar de %s, guardado antes de podar (%s)" % (nombre, hoy)
    pasos = []
    if medias:
        pasos.append([medias[0], "--quit"])  # deja el árbol y el índice como estaban, conflictos incluidos
        mensaje += " · estaba a mitad del %s de %s" % medias
    pasos.append(["add", "-A"])  # los archivos en conflicto se guardan tal cual, con sus marcas
    for paso in pasos:
        rc, out = git(ruta, *paso, timeout=300)
        if rc:
            return False, "%s: %s" % (paso[0], out.strip()[:160])
    _sin_lo_grande(ruta)  # GUA1113A
    if git(ruta, "diff", "--cached", "--quiet")[0] == 0:
        return sucio(ruta) == 0, "nada que guardar: lo que le queda es demasiado grande o salida de compilación"
    _, previa = git(ruta, "symbolic-ref", "-q", "--short", "HEAD")
    for paso in (["switch", "-q", "-c", rama], ["commit", "-q", "--no-verify", "-m", mensaje]):
        rc, out = git(ruta, *paso, timeout=300)
        if rc:
            if paso[0] == "commit":
                git(ruta, "switch", "-q", *([previa.strip()] if previa.strip() else ["--detach"]))
                git(ruta, "branch", "-q", "-d", rama)  # -d: solo se quita si no tiene nada propio
            return False, "%s: %s" % (paso[0], out.strip()[:160])
    return (sucio(ruta) == 0), rama


def tamano_mb(ruta):
    try:
        out = subprocess.run(["du", "-sk", ruta], capture_output=True, text=True, timeout=60).stdout
        return int(out.split()[0]) // 1024
    except (OSError, ValueError, IndexError, subprocess.TimeoutExpired):
        return 0


#: (SUP1206B) Enlaces que el orquestador pone al crear cada worktree: apuntan a main, no son trabajo de nadie.
ENLACES_DE_WORKTREE = frozenset({"node_modules", ".env.local"})


def solo_mensajes(entradas, tiene_git, enlaces=()):
    """PURA (SUP1130B): carpeta sin .git cuyo único contenido es el mensaje del director.

    `.DS_Store` no cuenta. Una carpeta vacía, con `.git` o con cualquier otro archivo da False.
    (SUP1206B) Tampoco cuentan los ENLACES simbólicos `node_modules` y `.env.local` (`enlaces`: los nombres que
    lo son): VID1205B-d2-d1b se quedó con los dos y el mensaje, nadie la apartaba y el orquestador lo decía
    cada 3 s (igual que GEN1201W-d1b el 05-12: 10 398 líneas en 4 h). Un `node_modules` de verdad sí cuenta."""
    if tiene_git:
        return False
    sobran = {".DS_Store"} | (set(enlaces) & ENLACES_DE_WORKTREE)
    limpias = sorted(e for e in entradas if e not in sobran)
    return limpias == ["MENSAJES-DEL-DIRECTOR.md"]


def _sha256(ruta):
    h = hashlib.sha256()
    with open(ruta, "rb") as f:
        for bloque in iter(lambda: f.read(65536), b""):
            h.update(bloque)
    return h.hexdigest()


def apartar_solo_mensajes(ruta, tarea, hoy, destino_base=None):
    """(SUP1130B) Copia y verifica el mensaje, y SOLO entonces mueve la carpeta a cuarentena.

    Destino: `<destino_base>/<hoy>-wt-sin-git/<tarea>` (o `<tarea>-2`, `<tarea>-3`… si ya existe).
    Nunca borra: si la copia no coincide o hay error de E/S, devuelve None y la original se queda."""
    base = destino_base or CUARENTENA
    raiz_destino = os.path.join(base, "%s-wt-sin-git" % hoy)
    destino = os.path.join(raiz_destino, tarea)
    n = 2
    while os.path.exists(destino):
        destino = os.path.join(raiz_destino, "%s-%d" % (tarea, n))
        n += 1
    origen = os.path.join(ruta, "MENSAJES-DEL-DIRECTOR.md")
    copia = os.path.join(destino, "copia", "MENSAJES-DEL-DIRECTOR.md")
    try:
        os.makedirs(os.path.dirname(copia))
        shutil.copy2(origen, copia)
        sha = _sha256(origen)
        if _sha256(copia) != sha:
            return None
        shutil.move(ruta, os.path.join(destino, "carpeta-original"))
        with open(os.path.join(destino, "MANIFIESTO.json"), "w", encoding="utf-8") as f:
            json.dump({"origen": ruta, "sha256": sha, "cuando": hoy,
                       "motivo": "carpeta sin .git con solo MENSAJES-DEL-DIRECTOR.md"},
                      f, ensure_ascii=False, indent=2)
    except OSError:
        return None
    return destino


#: (DIR1126F, 26-11) Estados en los que ningún agente de ESTA Mac usa ya el worktree: la tarea
#: vuelve a crear el suyo si la retoma, y su rama `ola/<tarea>` no se toca. Medido el 26-11: cada
#: intento fallido vuelve a «pendiente» y el orquestador conserva su worktree (~170 MB,
#: `limpiar_worktree` está en contención), así que 30 intentos rápidos llenaron el disco y la
#: guardia de 10 GB paró el enjambre dos veces en la tarde.
ESTADOS_LIBERABLES = {"pendiente", "reasignada", "rechazada", "integrada", "commit", "sustituida"}


def liberables(progreso, nombres, lineas_ps, vivas, edades, min_edad_s=600):
    """PURA: worktrees que se pueden archivar y podar sin quitarle nada a nadie.

    Fuera: los que empiezan por `_`/`.`, los que laten (`vivas`), los que no están en un estado
    liberable, los más nuevos que `min_edad_s` (un arranque en curso aún no ha latido) y los
    que algún proceso nombra."""
    salen = []
    for nombre in sorted(nombres):
        if not nombre or nombre[0] in "_." or nombre in vivas:
            continue
        entrada = progreso.get(nombre)
        if not isinstance(entrada, dict) or entrada.get("estado") not in ESTADOS_LIBERABLES:
            continue
        if edades.get(nombre, 0) < min_edad_s:
            continue
        patron = re.compile(r"starseed-wt/" + re.escape(nombre) + r"(?:$|[^A-Za-z0-9_-])")
        if any(patron.search(l or "") for l in lineas_ps):
            continue
        salen.append(nombre)
    return salen


def exceso_no_activas(progreso, nombres, lineas_ps, vivas, edades, trabajadores, min_edad_s=60):
    """PURA (ENJ1126B): nunca más de (trabajadores + 2) worktrees de tareas no activas.

    «No activa» = liberable (ver `liberables`). Si hay más que el tope, devuelve los más viejos
    que sobran (primero el más antiguo); si no, []."""
    libres = liberables(progreso, nombres, lineas_ps, vivas, edades, min_edad_s)
    sobran = len(libres) - (max(0, int(trabajadores)) + 2)
    if sobran <= 0:
        return []
    libres.sort(key=lambda n: (-edades.get(n, 0), n))
    return libres[:sobran]


def _tomar_cerrojo(cerrojo, espera_s):
    """Cerrojo del integrador: `espera_s=None` espera sin límite; si no, hasta ese plazo. → ¿lo tomó?"""
    import time

    if espera_s is None:
        fcntl.flock(cerrojo, fcntl.LOCK_EX)
        return True
    limite = time.time() + espera_s
    while True:
        try:
            fcntl.flock(cerrojo, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except OSError:
            if time.time() >= limite:
                return False
            time.sleep(1)


def liberar_no_vivas(min_edad_s=600, decir=print, solo=None, trabajadores=None, espera_s=None):
    """(DIR1126F) Archiva lo sin guardar en `archivo-wt/<tarea>` y poda los worktrees liberables.

    ENJ1126B: `solo` limita a esas tareas (el intento que acaba de fallar); `trabajadores`
    aplica el tope (trabajadores + 2) y libera solo lo que sobra; `espera_s` acota la espera
    del cerrojo del integrador (None = sin límite, como antes)."""
    import time

    olas = os.path.join(RAIZ, "starseed_memory_root", "olas")
    progreso = H._leer_progreso(os.path.join(olas, "progreso.json"))
    nombres = [d for d in os.listdir(WT) if os.path.isdir(os.path.join(WT, d))
               and not os.path.islink(os.path.join(WT, d))]
    ahora = time.time()
    edades = {}
    for d in nombres:
        try:
            edades[d] = ahora - os.path.getmtime(os.path.join(WT, d))
        except OSError:
            edades[d] = 0
    if solo is not None:
        nombres = [n for n in nombres if n in solo]
    args = (progreso, nombres, H._procesos(), H.tareas_que_laten(olas), edades)
    if trabajadores is not None:
        elegidos = exceso_no_activas(*args, trabajadores, min_edad_s)
    else:
        elegidos = liberables(*args, min_edad_s)
    if not elegidos:
        return []
    hoy = datetime.date.today().isoformat()
    hechos, podados = [], []
    os.makedirs(os.path.dirname(H.CERROJO), exist_ok=True)
    with open(H.CERROJO, "w") as cerrojo:
        if not _tomar_cerrojo(cerrojo, espera_s):  # el integrador sigue con main: otra vez será
            return []
        for n in elegidos:
            ruta = os.path.join(WT, n)
            if not os.path.exists(os.path.join(ruta, ".git")):
                entradas = os.listdir(ruta)
                enlaces = [e for e in entradas if os.path.islink(os.path.join(ruta, e))]
                if solo_mensajes(entradas, False, enlaces):
                    destino = apartar_solo_mensajes(ruta, n, hoy)
                    if destino:
                        podados.append(n)
                        decir("apartada %s (sin .git, solo MENSAJES-DEL-DIRECTOR.md) → %s"
                              % (n, destino))
                    else:
                        decir("SE QUEDA   %s (no pude apartarla)" % n)
                else:
                    decir("SE QUEDA   %s (sin .git y con más archivos: no es un worktree)" % n)
                continue
            if sucio(ruta) > 0:
                ok, rama = archivar(ruta, n, hoy)
                if not ok:
                    decir("SE QUEDA   %s (%s)" % (n, rama))
                    continue
                hechos.append({"tarea": n, "rama": rama, "fecha": hoy})
            rc, out = git(RAIZ, "worktree", "remove", ruta, timeout=600)
            if rc == 0:
                podados.append(n)
            else:
                decir("no podado %s: %s" % (n, out.strip()[:120]))
    if hechos:
        with open(os.path.join(olas, "archivo-worktrees.jsonl"), "a", encoding="utf-8") as f:
            for h in hechos:
                f.write(json.dumps(h, ensure_ascii=False) + "\n")
    return podados


def main(argv):
    aplicar = "--aplicar" in argv
    elegidos = H.podar(RAIZ, WT, simular=True, decir=False)
    sucios = [n for n in elegidos if sucio(os.path.join(WT, n)) > 0]
    mb = sum(tamano_mb(os.path.join(WT, n)) for n in elegidos)
    print("terminadas: %d · con cambios sin guardar: %d · ocupan %.2f GB"
          % (len(elegidos), len(sucios), mb / 1024.0))
    if not aplicar:
        print("(solo cuenta; para archivar y podar: --aplicar)")
        return 0
    hoy = datetime.date.today().isoformat()
    hechos = []
    os.makedirs(os.path.dirname(H.CERROJO), exist_ok=True)
    with open(H.CERROJO, "w") as cerrojo:
        fcntl.flock(cerrojo, fcntl.LOCK_EX)  # espera a que el integrador suelte main
        for n in sucios:
            ok, rama = archivar(os.path.join(WT, n), n, hoy)
            print(("archivado  %s → %s" if ok else "SE QUEDA   %s (%s)") % (n, rama))
            if ok:
                hechos.append({"tarea": n, "rama": rama})
    reg = os.path.join(RAIZ, "starseed_memory_root", "olas", "archivo-worktrees.jsonl")
    with open(reg, "a", encoding="utf-8") as f:
        for h in hechos:
            f.write(json.dumps(dict(h, fecha=hoy), ensure_ascii=False) + "\n")
    quitados = H.podar(RAIZ, WT, decir=False)
    print("podados: %d · archivados: %d" % (len(quitados or []), len(hechos)))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
