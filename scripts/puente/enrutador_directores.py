#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Autoenrutamiento inteligente de directores de MetaGenesis (ENR1209A).

Evalúa créditos reales y vigencia de medidores (Claude, Antigravity/Gemini,
ChatGPT/Codex, Hermes, Flota gratuita y Cloudroom), cambia proactivamente al
alcanzar el umbral preventivo (90 %) antes de agotar al 100 %, selecciona para
la Dirección Presidente el modelo más capaz con mayor ventana de contexto,
programa revisiones cuando vence un reinicio de créditos y anuncia los cambios
en el canal de dirección.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import nivelador_claude

UMBRAL_PREVENTIVO_PCT = 90.0
UMBRAL_AGOTADO_PCT = 99.0

STARSEED_DIR = Path.home() / ".starseed"
ESTADO_ENRUTAMIENTO = STARSEED_DIR / "enrutamiento-directores-estado.json"
RESTAURACIONES_REVISADAS = STARSEED_DIR / "restauraciones-revisadas.json"

#: (nivel_capacidad, ventana_contexto_tokens, etiqueta_humana, modelo_defecto)
PERFILES_PROVEEDOR: dict[str, tuple[int, int, str, str]] = {
    "agy": (10, 1_000_000, "Gemini 4 (Antigravity)", "agy/gemini-4"),
    "claude": (10, 200_000, "Claude Opus 5.5", "claude-mac/claude-opus-5-5"),
    "chatgpt": (9, 272_000, "ChatGPT · GPT-5-Codex", "codex/gpt-5-codex"),
    "hermes": (8, 256_000, "Hermes (NIM / OpenRouter gratis)", "hermes/minimax-m3.1-flash"),
    "flota-gratis": (7, 1_000_000, "Flota HTTP gratuita", "flota-gratis/auto"),
}


def _fecha(valor: Any) -> datetime | None:
    if not isinstance(valor, str) or not valor.strip():
        return None
    txt = valor.strip().replace("Z", "+00:00")
    if " " in txt and "T" not in txt and len(txt) >= 19:
        txt = txt.replace(" ", "T", 1)
    try:
        dt = datetime.fromisoformat(txt)
    except ValueError:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=datetime.now().astimezone().tzinfo)
    return dt


def _epoch(valor: Any) -> float | None:
    dt = _fecha(valor)
    return dt.timestamp() if dt else None


def _iso(ts: float | None) -> str | None:
    if ts is None:
        return None
    return datetime.fromtimestamp(ts, tz=timezone.utc).astimezone().isoformat()


def _leer_json(ruta: Path) -> Any:
    try:
        return json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def leer_fuentes_locales(base_dir: Path | None = None) -> dict[str, Any]:
    """Lee las fuentes reales de créditos y salud desde ~/.starseed."""
    d = base_dir or STARSEED_DIR
    return {
        "medidores": _leer_json(d / "medidores-credito.json"),
        "limites_claude": _leer_json(d / "limites-claude.json"),
        "credito_claude_nube": _leer_json(d / "credito-claude-nube.json"),
        "salud": _leer_json(d / "salud-proveedores.json"),
        "pasarelas": _leer_json(d / "pasarelas-informe.json"),
    }


def _evaluar_claude(med: dict, lim: dict, nube: dict, cli_ok: bool, ahora: float) -> dict[str, Any]:
    if not cli_ok:
        return {"disponible": False, "estado": "apagado", "usado_pct": None,
                "reinicia": None, "ventana": None, "motivo": "CLI claude no instalada"}

    nivel = nivelador_claude.ajustes()
    if nivel and not nivel["activo"]:
        return {"disponible": False, "estado": "apagado", "usado_pct": None,
                "reinicia": None, "ventana": None, "motivo": "Claude apagado en el nivelador de potencia"}
    preventivo = nivel["preventivo"] if nivel else UMBRAL_PREVENTIVO_PCT
    candidatos_v: list[tuple[str, float, float | None, bool]] = []
    for w in med.get("ventanas") or []:
        if not isinstance(w, dict) or not isinstance(w.get("usado_pct"), (int, float)):
            continue
        rts = _epoch(w.get("reinicia"))
        vigente = bool(rts and rts > ahora)
        candidatos_v.append((str(w.get("id") or "semana"), float(w["usado_pct"]), rts, vigente))

    lecturas = lim.get("lecturas") if isinstance(lim.get("lecturas"), list) else []
    ult = lecturas[-1] if lecturas else {}
    t_ult = _epoch(ult.get("t"))
    fresca_lim = t_ult is not None and (ahora - t_ult) <= 120 * 60
    for campo, eid in (("sesion", "sesion"), ("semana", "semana"), ("modelo", "semana-fable")):
        pct = ult.get(f"{campo}_pct")
        rts = _epoch(ult.get(f"{campo}_reinicio"))
        if isinstance(pct, (int, float)):
            candidatos_v.append((eid, float(pct), rts, bool(rts and rts > ahora)))

    nube_sem = nube.get("semanal") if isinstance(nube.get("semanal"), dict) else {}
    nube_rts = _epoch(nube_sem.get("reinicio"))
    nube_agotado = (
        isinstance(nube.get("restante_usd"), (int, float))
        and float(nube["restante_usd"]) <= 0
        and isinstance(nube_sem.get("fable"), (int, float))
        and float(nube_sem["fable"]) >= 9
        and nube_rts is not None
        and nube_rts > ahora
    )

    vigentes = [c for c in candidatos_v if c[3]]
    peor = max(vigentes, key=lambda x: x[1]) if vigentes else (
        max(candidatos_v, key=lambda x: x[1]) if candidatos_v else None
    )
    med_invalido = med.get("ok") is False or med.get("obsoleto") is True

    reinicia_ts = peor[2] if (peor and peor[2] and peor[2] > ahora) else (
        nube_rts if nube_rts and nube_rts > ahora else None
    )
    reinicia_iso = _iso(reinicia_ts)

    if peor and peor[3] and peor[1] >= UMBRAL_AGOTADO_PCT:
        return {"disponible": False, "estado": "agotado", "usado_pct": round(peor[1], 1),
                "reinicia": reinicia_iso, "ventana": peor[0],
                "motivo": f"Crédito semanal agotado ({peor[0]} al {peor[1]:.0f} %)"}

    if nube_agotado:
        return {"disponible": False, "estado": "agotado", "usado_pct": 100.0,
                "reinicia": _iso(nube_rts), "ventana": "semana-fable",
                "motivo": "Crédito nube $0 y cupo semanal agotado"}

    if peor and peor[3] and peor[1] >= preventivo:
        return {"disponible": False, "estado": "preventivo", "usado_pct": round(peor[1], 1),
                "reinicia": reinicia_iso, "ventana": peor[0],
                "motivo": f"Autoenrutamiento preventivo ({peor[0]} al {peor[1]:.0f} % ≥ {preventivo:.0f} %)"}

    if med_invalido and not fresca_lim:
        pct_cong = peor[1] if peor else 100.0
        vent_cong = peor[0] if peor else "semana"
        return {"disponible": False, "estado": "agotado", "usado_pct": round(pct_cong, 1),
                "reinicia": reinicia_iso, "ventana": vent_cong,
                "motivo": f"Lectura de Claude obsoleta/fallida ({med.get('error') or 'sin sesión verificada'})"}

    pct_actual = round(peor[1], 1) if peor and peor[3] else 0.0
    return {"disponible": True, "estado": "listo", "usado_pct": pct_actual,
            "reinicia": reinicia_iso, "ventana": peor[0] if peor else "sesion",
            "motivo": f"Cupo disponible ({pct_actual:.0f} %)"}


def _evaluar_codex(med: dict, salud: dict, cli_ok: bool, ahora: float) -> dict[str, Any]:
    if not cli_ok:
        return {"disponible": False, "estado": "apagado", "usado_pct": None,
                "reinicia": None, "ventana": None, "motivo": "CLI codex no instalada"}

    extras = med.get("extras") if isinstance(med.get("extras"), dict) else {}
    bloqueado = str(extras.get("bloqueado") or "")
    s_codex = salud.get("codex") if isinstance(salud.get("codex"), dict) else {}
    sin_cupo_ts = _epoch(s_codex.get("sin_cupo_hasta"))

    vigentes: list[tuple[str, float, float | None]] = []
    for w in med.get("ventanas") or []:
        if not isinstance(w, dict) or not isinstance(w.get("usado_pct"), (int, float)):
            continue
        rts = _epoch(w.get("reinicia"))
        if rts is None or rts > ahora:
            vigentes.append((str(w.get("id") or "cuota"), float(w["usado_pct"]), rts))

    peor = max(vigentes, key=lambda x: x[1]) if vigentes else None
    reinicia_ts = peor[2] if (peor and peor[2] and peor[2] > ahora) else (
        sin_cupo_ts if sin_cupo_ts and sin_cupo_ts > ahora else None
    )
    reinicia_iso = _iso(reinicia_ts)

    if bloqueado == "rate_limit_reached" or (sin_cupo_ts and sin_cupo_ts > ahora) or (peor and peor[1] >= UMBRAL_AGOTADO_PCT):
        pct = peor[1] if peor else 100.0
        return {"disponible": False, "estado": "agotado", "usado_pct": round(pct, 1),
                "reinicia": reinicia_iso, "ventana": peor[0] if peor else "codex",
                "motivo": f"Cupo de ChatGPT/Codex agotado ({pct:.0f} % · {bloqueado or 'sin cupo'})"}

    if peor and peor[1] >= UMBRAL_PREVENTIVO_PCT:
        return {"disponible": False, "estado": "preventivo", "usado_pct": round(peor[1], 1),
                "reinicia": reinicia_iso, "ventana": peor[0],
                "motivo": f"Autoenrutamiento preventivo ({peor[0]} al {peor[1]:.0f} % ≥ 90 %)"}

    pct_ok = round(peor[1], 1) if peor else 0.0
    return {"disponible": True, "estado": "listo", "usado_pct": pct_ok,
            "reinicia": reinicia_iso, "ventana": peor[0] if peor else "codex",
            "motivo": f"Codex disponible ({pct_ok:.0f} %)"}


def _contexto_flota(pasarelas: dict) -> tuple[int, str, int]:
    vivos = [p for p in (pasarelas.get("pasarelas") or []) if isinstance(p, dict) and p.get("estado") == "escribe"]
    mejor_mod, mejor_ctx = "auto", 256_000
    for p in vivos:
        mod = str(p.get("modelo") or "auto")
        clave = str(p.get("clave") or "")
        ctx = 1_000_000 if clave == "google" or "gemini" in mod.lower() else 256_000
        if ctx >= mejor_ctx:
            mejor_ctx, mejor_mod = ctx, f"{clave}/{mod}" if clave else mod
    return len(vivos), mejor_mod, mejor_ctx


def evaluar_proveedores(fuentes: dict[str, Any], cli_flags: dict[str, bool] | None = None,
                        ahora: float | None = None) -> dict[str, Any]:
    """PURA. Devuelve el estado completo de disponibilidad, capacidad y restauraciones."""
    ahora = datetime.now().timestamp() if ahora is None else float(ahora)
    cli_in = cli_flags or {}
    flags = {
        "claude": bool(cli_in.get("claude", True)),
        "chatgpt": bool(cli_in.get("chatgpt", cli_in.get("codex", True))),
        "agy": bool(cli_in.get("agy", True)),
        "hermes": bool(cli_in.get("hermes", True)),
    }
    meds = (fuentes.get("medidores") or {}).get("medidores") or {}
    lim = fuentes.get("limites_claude") or {}
    nube = fuentes.get("credito_claude_nube") or {}
    salud = fuentes.get("salud") or {}
    pasarelas = fuentes.get("pasarelas") or {}

    vivos_flota, mod_flota, ctx_flota = _contexto_flota(pasarelas)
    estado = {
        "claude": {**(_evaluar_claude(meds.get("claude") or {}, lim, nube, flags["claude"], ahora)),
                   "capacidad": PERFILES_PROVEEDOR["claude"][0],
                   "ventana_ctx": PERFILES_PROVEEDOR["claude"][1],
                   "modelo": PERFILES_PROVEEDOR["claude"][3]},
        "chatgpt": {**(_evaluar_codex(meds.get("codex") or {}, salud, flags["chatgpt"], ahora)),
                    "capacidad": PERFILES_PROVEEDOR["chatgpt"][0],
                    "ventana_ctx": PERFILES_PROVEEDOR["chatgpt"][1],
                    "modelo": PERFILES_PROVEEDOR["chatgpt"][3]},
        "agy": {"disponible": flags["agy"], "estado": "listo" if flags["agy"] else "apagado",
                "usado_pct": None, "reinicia": None, "ventana": "oauth-antigravity",
                "motivo": "Sesión Google Antigravity operativa (1M ctx)" if flags["agy"] else "CLI agy no instalada",
                "capacidad": PERFILES_PROVEEDOR["agy"][0],
                "ventana_ctx": PERFILES_PROVEEDOR["agy"][1],
                "modelo": PERFILES_PROVEEDOR["agy"][3]},
        "hermes": {"disponible": flags["hermes"], "estado": "listo" if flags["hermes"] else "apagado",
                   "usado_pct": 0.0, "reinicia": None, "ventana": "gratis",
                   "motivo": "Enrutado por proveedores gratuitos vivos",
                   "capacidad": PERFILES_PROVEEDOR["hermes"][0],
                   "ventana_ctx": PERFILES_PROVEEDOR["hermes"][1],
                   "modelo": PERFILES_PROVEEDOR["hermes"][3]},
        "flota-gratis": {"disponible": vivos_flota > 0,
                         "estado": "listo" if vivos_flota > 0 else "agotado",
                         "usado_pct": 0.0, "reinicia": None, "ventana": "pasarelas-http",
                         "motivo": f"{vivos_flota} pasarela(s) HTTP activas" if vivos_flota else "Sin pasarelas HTTP activas",
                         "capacidad": PERFILES_PROVEEDOR["flota-gratis"][0],
                         "ventana_ctx": ctx_flota,
                         "modelo": mod_flota},
    }
    return {"ahora": ahora, "proveedores": estado}


def elegir_candidatos_presidente(evaluacion: dict[str, Any], orden_base: tuple[str, ...] = ("agy", "claude", "chatgpt", "hermes"),
                                 priorizar_capacidad: bool = True) -> tuple[list[str], list[tuple[str, str]]]:
    """PURA. Ordena los proveedores listos por (capacidad, ventana_contexto) para Dirección Presidente."""
    provs = evaluacion.get("proveedores") or {}
    listos, descartes = [], []
    for p in orden_base:
        info = provs.get(p) or {}
        if not info.get("disponible"):
            descartes.append((p, str(info.get("motivo") or "no disponible")))
            continue
        listos.append((p, info))

    if priorizar_capacidad:
        pos = {p: i for i, p in enumerate(orden_base)}
        listos.sort(key=lambda par: (
            -int(par[1].get("capacidad") or 0),
            -int(par[1].get("ventana_ctx") or 0),
            pos.get(par[0], 99),
        ))
    return [p for p, _ in listos], descartes


def proximas_restauraciones(evaluacion: dict[str, Any]) -> list[dict[str, Any]]:
    """PURA. Lista ordenada de créditos agotados/preventivos con fecha futura de restauración."""
    ahora = float(evaluacion.get("ahora") or datetime.now().timestamp())
    salida = []
    for pid, info in (evaluacion.get("proveedores") or {}).items():
        if info.get("estado") not in ("agotado", "preventivo"):
            continue
        rts = _epoch(info.get("reinicia"))
        if rts and rts > ahora:
            salida.append({
                "proveedor": pid,
                "ventana": info.get("ventana") or "cuota",
                "usado_pct": info.get("usado_pct") or 100.0,
                "reinicia": info["reinicia"],
                "minutos_restantes": max(1, int((rts - ahora) // 60)),
                "revision_programada": True,
            })
    salida.sort(key=lambda x: x["minutos_restantes"])
    return salida


def restauraciones_vencidas_sin_revisar(fuentes: dict[str, Any], revisadas: dict[str, Any] | None = None,
                                        ahora: float | None = None) -> list[dict[str, Any]]:
    """PURA. Medidores cuya fecha de reinicio ya venció y aún no pasan revisión de supervisores."""
    ahora = datetime.now().timestamp() if ahora is None else float(ahora)
    rev = revisadas or {}
    vencidas = []
    meds = (fuentes.get("medidores") or {}).get("medidores") or {}
    for pid, med in meds.items():
        if not isinstance(med, dict):
            continue
        for w in med.get("ventanas") or []:
            if not isinstance(w, dict):
                continue
            pct = w.get("usado_pct")
            rts = _epoch(w.get("reinicia"))
            if isinstance(pct, (int, float)) and pct >= UMBRAL_PREVENTIVO_PCT and rts and rts <= ahora:
                clave = f"{pid}:{w.get('id')}:{w.get('reinicia')}"
                if clave not in rev:
                    vencidas.append({"clave": clave, "proveedor": pid,
                                     "ventana": w.get("id"), "reinicia": w.get("reinicia")})
    # También considera el reinicio semanal de credito-claude-nube.json
    nube = fuentes.get("credito_claude_nube") or {}
    nube_rts = _epoch((nube.get("semanal") or {}).get("reinicio"))
    if nube_rts and nube_rts <= ahora:
        clave = f"claude:semana-nube:{(nube.get('semanal') or {}).get('reinicio')}"
        if clave not in rev:
            vencidas.append({"clave": clave, "proveedor": "claude",
                             "ventana": "semana-nube", "reinicia": (nube.get("semanal") or {}).get("reinicio")})
    return vencidas


def anunciar_cambio_ruta(director: str, proveedor: str, modelo: str, ventana_ctx: int,
                         motivo: str, ruta_estado: Path = ESTADO_ENRUTAMIENTO,
                         publicar: Any = None) -> bool:
    """Publica aviso en el canal solo cuando cambia el modelo activo de `director`."""
    try:
        estado = json.loads(ruta_estado.read_text(encoding="utf-8"))
        if not isinstance(estado, dict):
            estado = {}
    except (OSError, ValueError):
        estado = {}

    prev = estado.get(director) or {}
    if prev.get("modelo") == modelo and prev.get("proveedor") == proveedor:
        return False

    ctx_txt = f"{ventana_ctx // 1000}K" if ventana_ctx < 1_000_000 else f"{ventana_ctx // 1_000_000}M"
    texto = (f"Autoenrutamiento ({director}): activo `{modelo}` ({ctx_txt} ctx, vía `{proveedor}`). "
             f"Motivo: {motivo}.")
    estado[director] = {"proveedor": proveedor, "modelo": modelo, "ventana_ctx": ventana_ctx,
                        "motivo": motivo, "t": datetime.now(timezone.utc).isoformat()}
    try:
        ruta_estado.parent.mkdir(parents=True, exist_ok=True)
        tmp = Path(str(ruta_estado) + ".tmp")
        tmp.write_text(json.dumps(estado, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        os.replace(tmp, ruta_estado)
    except OSError:
        pass

    if publicar:
        publicar(texto)
    else:
        try:
            import director_chat  # noqa: PLC0415
            director_chat.publicar(texto, de="enrutador-metagenesis", rol="sistema",
                                   tipo="aviso", canal="director-presidente")
        except Exception:
            pass
    return True


def elegir_modelo_cloudroom_director(evaluacion: dict[str, Any]) -> tuple[str, str, str]:
    """PURA. Devuelve (provider, model, fallbacks) para `room-cli director` según créditos reales."""
    provs = evaluacion.get("proveedores") or {}
    cadenas: list[tuple[str, str]] = []
    if (provs.get("claude") or {}).get("disponible"):
        cadenas.append(("claude-code", "claude-opus-5-5"))
    if (provs.get("chatgpt") or {}).get("disponible"):
        cadenas.append(("codex", "gpt-5.6-luna"))
    cadenas.append(("opencode", "opencode/big-pickle"))
    primero = cadenas[0]
    fallbacks = ",".join(f"{p}:{m}" for p, m in cadenas[1:])
    return primero[0], primero[1], fallbacks

