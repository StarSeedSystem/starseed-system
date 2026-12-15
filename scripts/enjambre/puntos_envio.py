"""Envío de puntos de control al origen (COL1214A): planificación pura + envío inyectable.
Contrato: architecture/colmena-relevo-contenedores.md §3, §7 (COL1012E).
"""

import re
import time
from typing import Any, Callable, Dict, List, Optional

# ──────────────────────────────────────────────────────────────────────────────
# Planificación pura
# ──────────────────────────────────────────────────────────────────────────────

def plan_envio(
    puntos: Dict[str, Any],
    tids: Optional[List[str]] = None,
    ahora: Optional[float] = None,
    max_edad_s: int = 7 * 86400,
) -> List[Dict[str, str]]:
    """Devuelve `[{"tid","rama","sha"}]` ordenado por tid.

    - Solo entradas con `rama` y `sha` textos no vacíos.
    - Si `tids` no es None, filtra por ellos.
    - Descarta las que tengan `t` numérico y `ahora - t > max_edad_s`.
    - Ignora entradas mal formadas sin lanzar.
    """
    if ahora is None:
        ahora = time.time()

    tid_set = set(tids) if tids is not None else None
    salida: List[Dict[str, str]] = []

    for tid, entrada in (puntos or {}).items():
        if not isinstance(entrada, dict):
            continue
        rama = entrada.get("rama")
        sha = entrada.get("sha")
        if not isinstance(rama, str) or not rama:
            continue
        if not isinstance(sha, str) or not sha:
            continue
        if tid_set is not None and tid not in tid_set:
            continue
        t = entrada.get("t")
        if isinstance(t, (int, float)) and not isinstance(t, bool):
            if ahora - float(t) > max_edad_s:
                continue
        salida.append({"tid": str(tid), "rama": rama, "sha": sha})

    salida.sort(key=lambda x: x["tid"])
    return salida


def ramas_validas(plan: List[Dict[str, str]]) -> List[Dict[str, str]]:
    """Descarta ramas con espacios, `..`, que empiecen por `-` o caracteres fuera de `[A-Za-z0-9._/-]`.
    Sha debe ser hexadecimal de 7 a 64 caracteres.
    """
    patron_rama = re.compile(r"^[A-Za-z0-9._/-]+$")
    patron_sha = re.compile(r"^[0-9a-f]{7,64}$", re.IGNORECASE)
    validos: List[Dict[str, str]] = []

    for item in plan:
        rama = item.get("rama", "")
        sha = item.get("sha", "")
        if " " in rama or ".." in rama or rama.startswith("-"):
            continue
        if not patron_rama.fullmatch(rama):
            continue
        if not patron_sha.fullmatch(sha):
            continue
        validos.append(item)

    return validos


# ──────────────────────────────────────────────────────────────────────────────
# Envío inyectable (no lanza, usa `sh` inyectable)
# ──────────────────────────────────────────────────────────────────────────────

def enviar(
    puntos: Dict[str, Any],
    sh: Callable[[List[str]], tuple[int, str]],
    remoto: str = "origin",
    tids: Optional[List[str]] = None,
    ahora: Optional[float] = None,
) -> Dict[str, Any]:
    """Para cada elemento válido llama `sh(["git","push",remoto,f"{sha}:refs/heads/{rama}"])`.

    `sh` devuelve `(rc, salida)`. Nunca lanza.
    Devuelve `{"enviados":[tid...],"fallidos":[{"tid","motivo"}],"omitidos":n}`.
    Motivo recortado a 120 caracteres.
    """
    plan = plan_envio(puntos, tids=tids, ahora=ahora)
    validos = ramas_validas(plan)

    validos_set = {item["tid"] for item in validos}
    omitidos = len(plan) - len(validos)

    enviados: List[str] = []
    fallidos: List[Dict[str, str]] = []

    for item in validos:
        tid = item["tid"]
        rama = item["rama"]
        sha = item["sha"]
        args = ["git", "push", remoto, f"{sha}:refs/heads/{rama}"]
        try:
            rc, salida = sh(args)
        except Exception as e:
            rc, salida = 1, f"{type(e).__name__}: {e}"

        if rc == 0:
            enviados.append(tid)
        else:
            motivo = str(salida or f"rc={rc}")[:120]
            fallidos.append({"tid": tid, "motivo": motivo})

    return {"enviados": enviados, "fallidos": fallidos, "omitidos": omitidos}
