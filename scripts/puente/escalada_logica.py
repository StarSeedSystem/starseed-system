#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Escalera de reintentos para tareas estancadas: lógica pura sin I/O.

Módulo puro (sin red, sin disco, sin procesos) para decidir el siguiente
paso cuando una tarea cae en un estado recuperable. La escalera sube desde
reintentos gratis (libre) a modelos de pago (haiku, sonnet) con topes diarios.

Regla del área (memoria §0): flota gratuita → si no lo logra, modelos más
potentes hasta llegar a los de pago; nunca agotar cupos; nunca quedarse con
0 en curso habiendo pendientes.
"""

from datetime import datetime

# Estados que se pueden reintentar automáticamente
ESTADOS_RECUPERABLES = {"sin_cambios", "fallo", "fallo_tsc", "fallo_tests", "conflicto", "interrumpida"}

#: (2026-10-10) Un fallo del MEDIO (cerrojo de git huérfano, worktree o tsc que no terminan con la
#: Mac sin memoria, red, cupos) no dice nada de la tarea: reintentarla no sube la escalera. Medido
#: ese día: PM1010F0A/F0B/F2B/F0K —revisadas y listas— gastaron su intento por un `index.lock` del
#: reinicio, y GN1010B/D, AST1, GN1010C, OC1010C y ACT5 por tsc/worktree sin memoria. Tope para no
#: dar vueltas para siempre: pasados estos reintentos «gratis», vuelve a contar.
TOPE_REINTENTOS_MEDIO = 6


#: (SUP1206D) «Ningún proveedor respondió» = ningún escritor tenía cupo: ningún modelo llegó a leer la tarea.
#: Reabrirla al momento la hacía caer otra vez a los diez segundos, quemaba los seis reintentos del medio en media
#: hora y después contaba como intento suyo: el 06-12 VID1205A iba por el 7 de 8 («requiere una persona» al
#: siguiente) sin que nadie la hubiera intentado. Ahora espera y nunca sube la escalera.
NOTA_SIN_PROVEEDOR = "ningún proveedor respondió"
ESPERA_SIN_PROVEEDOR_S = 60 * 60
_FORMATO_T = "%Y-%m-%d %H:%M:%S"


def cayo_sin_proveedor(entrada):
    """PURA: ¿la tarea cayó porque ningún escritor tenía cupo? (nota del orquestador, sin reescribir)."""
    return str((entrada or {}).get("nota") or "").startswith(NOTA_SIN_PROVEEDOR)


def espera_a_un_proveedor(entrada, ahora):
    """PURA: ¿cayó por falta de escritores hace menos de una hora? Entonces aún no se reabre. Sin hora clara, False."""
    if not cayo_sin_proveedor(entrada):
        return False
    try:
        hace = datetime.strptime(str(ahora), _FORMATO_T) - datetime.strptime(str(entrada.get("t")), _FORMATO_T)
    except (TypeError, ValueError):
        return False
    return 0 <= hace.total_seconds() < ESPERA_SIN_PROVEEDOR_S


def es_fallo_del_medio(entrada):
    """¿La nota de esta entrada dice que falló el MEDIO y no la tarea? (misma regla que el revisor)."""
    try:
        import revisor_bloqueadas_logica as _rb
    except Exception:  # sin el módulo, como antes: todo cuenta
        return False
    nota = str((entrada or {}).get("nota") or "")
    if nota.startswith("director: ") or nota.startswith("revisor: "):
        return False  # la nota ya la reescribió la escalera: la causa real se perdió, cuenta
    return _rb.es_del_medio(_rb.clase_de_fallo(nota))


# Escalera de modelos: cada intento sube un nivel
# n=0 (intento original de la cola) es nivel 0 "libre"
# n=1 primer reintento automático es nivel 1 "libre" (segunda vez gratis)
# n=2 es haiku, n=3 haiku, n=4 sonnet, n>=5 bloqueante
NIVELES = ("libre", "libre", "haiku", "haiku", "sonnet")


#: El escritor capaz que no gasta créditos de API: Codex con la suscripción de ChatGPT de Alex.
MODELO_CODEX = "codex/gpt-5.6-sol"

#: (ESC1201E) El escritor gratuito por cuota: Antigravity (`agy`) con la sesión de Google de Alex.
#: Va DESPUÉS de los gratuitos y ANTES de Codex: hoy 10 tareas se rindieron sin probarlo.
MODELO_AGY = "agy/gemini-4-neon-medium"


#: (NIV1222A) El escritor de la suscripción de Claude; cuántos peldaños suma lo dice el nivelador de potencia.
MODELO_CLAUDE = "claude/opus"


def _insertar_tras_libres(base, bloque):
    """PURA: coloca `bloque` tras el último peldaño «libre» (o al principio si no hay ninguno)."""
    pos = 0
    for i, x in enumerate(base):
        if x == "libre":
            pos = i + 1
    return tuple(base[:pos]) + tuple(bloque) + tuple(base[pos:])


def niveles_de(config, codex_ok=False, agy_ok=False, claude_n=0):
    """Escalera efectiva. Manda config['escalada']['niveles']; si no, NIVELES.

    Regla del area (memoria): el trabajo lo hace la flota gratuita. Los
    niveles de pago solo se pisan si la persona los pone en la configuracion,
    y ademas requieren escalada.activa.

    (2026-10-09) Alex: «Fallidas sin resolver tampoco se han autoresuelto». CPA1007Kb falló
    las pruebas OCHO veces con la flota gratuita y la escalera acabó en «requiere una
    persona», con Codex —un escritor capaz que va por la suscripción de ChatGPT, no por
    créditos— libre y con cupo. Ahora, cuando Codex puede escribir, la escalera suma
    `escalada.codex` peldaños (2 por defecto; 0 los quita) DESPUÉS de los gratuitos y antes
    de rendirse. Si la configuración ya nombra «codex», manda la configuración.

    (ESC1201E) Igual con Antigravity (`agy`): suma `escalada.agy` peldaños (2 por defecto;
    0 los quita) DESPUÉS de los gratuitos y ANTES de codex, cuando `agy_ok`. Si la
    configuración ya nombra «agy», manda la configuración; si `agy_ok` es False se quitan.

    (NIV1222A) `claude_n` peldaños de Claude por suscripción, tras los gratuitos y Antigravity.
    """
    escalada = (config or {}).get("escalada", {}) or {}
    niveles = escalada.get("niveles")
    if isinstance(niveles, (list, tuple)) and niveles:
        base = tuple(str(x) for x in niveles)
    else:
        base = NIVELES

    # Antigravity (agy): peldaños gratuitos por cuota, tras los libres y antes de codex.
    if "agy" in base:
        ladder = base if agy_ok else tuple(x for x in base if x != "agy")
    else:
        n_agy = escalada.get("agy", 2)
        if agy_ok and isinstance(n_agy, int) and not isinstance(n_agy, bool) and n_agy > 0:
            ladder = _insertar_tras_libres(base, ("agy",) * n_agy)
        else:
            ladder = base

    if claude_n > 0:
        pos = max([i for i, x in enumerate(ladder) if x in ("libre", "agy")], default=-1) + 1
        ladder = tuple(ladder[:pos]) + ("claude",) * int(claude_n) + tuple(ladder[pos:])

    if "codex" in ladder:
        return ladder if codex_ok else tuple(x for x in ladder if x != "codex")
    n_codex = escalada.get("codex", 2)
    if codex_ok and isinstance(n_codex, int) and not isinstance(n_codex, bool) and n_codex > 0:
        return ladder + ("codex",) * n_codex
    return ladder


def reabrible(entrada, niveles):
    """¿Esta entrada puede seguir subiendo la escalera?

    Lo recuperable, siempre. Y además una «bloqueante» que puso la PROPIA escalera
    (nota «director: …») cuando ahora hay peldaños que entonces no había (Codex volvió a
    tener cupo, o se añadieron niveles): esa no la decidió una persona, la decidió la falta
    de escalones."""
    if not isinstance(entrada, dict):
        return False
    estado = entrada.get("estado")
    if estado in ESTADOS_RECUPERABLES:
        return True
    return (
        estado == "bloqueante"
        and str(entrada.get("nota") or "").startswith("director: ")
        and entrada.get("intentos_auto", 0) < len(niveles)
    )


def siguiente_paso(entrada, gasto, config, hoy, modelos_anthropic, ahora=None, codex_ok=False, agy_ok=False,
                   claude_n=0):
    """Calcula el siguiente paso para reintentar una tarea estancada.

    Args:
        entrada: dict del progreso.json de la tarea
        gasto: dict {fecha: 'YYYY-MM-DD', haiku: N, sonnet: N, ...}
        config: dict de config_director.cargar() con claves escalada.*
        hoy: str 'YYYY-MM-DD'
        modelos_anthropic: list de ids de modelos [haiku, sonnet, ...] para Anthropic
        ahora: str 'YYYY-MM-DD HH:MM:SS' (por defecto: se ignora y se genera si es None)
        codex_ok: bool, ¿puede Codex escribir ahora? (suscripción de ChatGPT)
        agy_ok: bool, ¿puede Antigravity (`agy`) escribir ahora? (cuota de Google)
        claude_n: int, peldaños de Claude por suscripción que permite el nivelador ahora

    Devuelve:
        dict con campos {estado, modelo, cuenta, motivo} — y `alta_capacidad: True`
        cuando la escalera se agota (marca para el carril de alta capacidad) —
        o None si el estado no es recuperable.

    El estado devuelto puede ser 'pendiente' (seguir reintentando) o
    'bloqueante' (requiere una persona).
    """
    niveles = niveles_de(config, codex_ok, agy_ok, claude_n)
    if not reabrible(entrada, niveles):
        return None

    if entrada.get("estado") != "bloqueante" and cayo_sin_proveedor(entrada):
        if espera_a_un_proveedor(entrada, ahora):
            return None
        return {
            "estado": "pendiente",
            "modelo": None,
            "cuenta": None,
            "no_cuenta": True,
            "sin_proveedor": True,
            "motivo": "ningún escritor tenía cupo: vuelve a la cola (no cuenta como intento)",
        }

    if (entrada.get("estado") != "bloqueante" and es_fallo_del_medio(entrada)
            and int(entrada.get("reintentos_medio") or 0) < TOPE_REINTENTOS_MEDIO):
        return {
            "estado": "pendiente",
            "modelo": None,
            "cuenta": None,
            "no_cuenta": True,
            "motivo": "fallo del medio (%s): reintento sin gastar intento %d/%d" % (
                str(entrada.get("nota") or "")[:60], int(entrada.get("reintentos_medio") or 0) + 1,
                TOPE_REINTENTOS_MEDIO),
        }

    n = entrada.get("intentos_auto", 0)
    if n >= len(niveles):
        resumen = ", ".join("%s×%d" % (x, niveles.count(x)) for x in sorted(set(niveles), key=niveles.index))
        return {
            "estado": "bloqueante",
            "modelo": None,
            "cuenta": None,
            "motivo": "escalada agotada tras %d intentos (%s): requiere una persona" % (n, resumen),
            # (2026-10-22) Marcada para el carril de alta capacidad de la orquestación §0:
            # el listador de candidatas la recoge y la atiende la persona o el cupo de Claude.
            "alta_capacidad": True,
        }

    nivel = niveles[n]

    # Nivel "libre": reintentar con el modelo original (None significa que lo elige el orquestador)
    if nivel == "libre":
        return {
            "estado": "pendiente",
            "modelo": None,
            "cuenta": None,
            "motivo": "reintento gratuito %d/%d" % (n + 1, niveles.count("libre")),
        }

    # Nivel "agy": escritor gratuito por cuota (Antigravity), antes de Codex.
    if nivel == "agy":
        k = niveles[: n + 1].count("agy")
        return {
            "estado": "pendiente",
            "modelo": MODELO_AGY,
            "cuenta": "agy",
            "motivo": "escalada a Antigravity %d/%d tras %d intentos gratuitos"
            % (k, niveles.count("agy"), niveles.count("libre")),
        }

    if nivel == "claude":
        k = niveles[: n + 1].count("claude")
        return {
            "estado": "pendiente",
            "modelo": MODELO_CLAUDE,
            "cuenta": "claude",
            "motivo": "escalada a Claude Opus (suscripción) %d/%d" % (k, niveles.count("claude")),
        }

    # Nivel "codex": escritor capaz por suscripción (sin créditos de API).
    if nivel == "codex":
        k = niveles[: n + 1].count("codex")
        return {
            "estado": "pendiente",
            "modelo": MODELO_CODEX,
            "cuenta": "codex",
            "motivo": "escalada a Codex (suscripción, sin créditos) %d/%d tras %d intentos gratuitos"
            % (k, niveles.count("codex"), niveles.count("libre")),
        }

    # Nivel "haiku" o "sonnet": escalada a pago
    if not config.get("escalada", {}).get("activa"):
        return {
            "estado": "bloqueante",
            "modelo": None,
            "cuenta": None,
            "motivo": "escalada desactivada: requiere una persona",
        }

    if not modelos_anthropic:
        return {
            "estado": "bloqueante",
            "modelo": None,
            "cuenta": None,
            "motivo": "sin proveedor anthropic: requiere una persona",
        }

    # Revisar cupos diarios
    gasto_hoy = gasto.get("fecha") == hoy and gasto or {"fecha": hoy, "haiku": 0, "sonnet": 0}
    tope_haiku = config.get("escalada", {}).get("tope_haiku_dia", 20)
    tope_sonnet = config.get("escalada", {}).get("tope_sonnet_dia", 5)

    haiku_gasto = gasto_hoy.get("haiku", 0)
    sonnet_gasto = gasto_hoy.get("sonnet", 0)

    # Si estamos en haiku y se alcanzó el cupo, intentar sonnet
    if nivel == "haiku":
        if haiku_gasto >= tope_haiku:
            # Intenta sonnet si lo hay
            if sonnet_gasto >= tope_sonnet:
                return {
                    "estado": "bloqueante",
                    "modelo": None,
                    "cuenta": None,
                    "motivo": "tope diario de escalada alcanzado (haiku %d/%d, sonnet %d/%d): requiere una persona o mañana"
                    % (haiku_gasto, tope_haiku, sonnet_gasto, tope_sonnet),
                }
            # Hay cupo en sonnet
            modelo = "anthropic/" + modelos_anthropic[1] if len(modelos_anthropic) > 1 else "anthropic/" + modelos_anthropic[0]
            return {
                "estado": "pendiente",
                "modelo": modelo,
                "cuenta": "sonnet",
                "motivo": "escalada a sonnet (intento %d)" % (n + 1),
            }
        # Hay cupo en haiku
        modelo = "anthropic/" + modelos_anthropic[0]
        return {
            "estado": "pendiente",
            "modelo": modelo,
            "cuenta": "haiku",
            "motivo": "escalada a haiku (intento %d)" % (n + 1),
        }

    # Nivel "sonnet"
    if nivel == "sonnet":
        if sonnet_gasto >= tope_sonnet:
            return {
                "estado": "bloqueante",
                "modelo": None,
                "cuenta": None,
                "motivo": "tope diario de sonnet alcanzado (%d/%d): requiere una persona o mañana"
                % (sonnet_gasto, tope_sonnet),
            }
        modelo = "anthropic/" + modelos_anthropic[1] if len(modelos_anthropic) > 1 else "anthropic/" + modelos_anthropic[0]
        return {
            "estado": "pendiente",
            "modelo": modelo,
            "cuenta": "sonnet",
            "motivo": "escalada a sonnet (intento %d)" % (n + 1),
        }

    return None


def aplicar(progreso, tid, paso, ahora):
    """Actualiza el progreso con el resultado de siguiente_paso.

    Args:
        progreso: dict original (no se muta)
        tid: id de la tarea
        paso: dict devuelto por siguiente_paso()
        ahora: str 'YYYY-MM-DD HH:MM:SS'

    Devuelve:
        dict nuevo (copia) con la entrada actualizada
    """
    p = {k: dict(v) if isinstance(v, dict) else v for k, v in progreso.items()}
    entrada = p[tid]

    entrada["estado"] = paso["estado"]
    # (SUP1206D) Un apagón de cupos no es de la tarea: ni intento ni reintento del medio. Pero el vigilante reabre
    # una vez por peldaño y aquí no sube ninguno: el peldaño es la hora de ESTA caída (`clave_reapertura`).
    caida = entrada.pop("caida", None)
    if paso.get("sin_proveedor"):
        entrada["caida"] = entrada.get("t") or caida
    elif paso.get("no_cuenta"):
        entrada["reintentos_medio"] = int(entrada.get("reintentos_medio") or 0) + 1
    else:
        entrada["intentos_auto"] = entrada.get("intentos_auto", 0) + 1
    entrada["nota"] = "director: " + paso["motivo"]
    entrada["t"] = ahora

    # (2026-10-22) El carril de alta capacidad viaja con la tarea: si el paso lo trae, se
    # copia a la entrada de progreso.json; si el paso es «pendiente» (la escalera volvió
    # a tener peldaño), se quita para que vuelva a subir la escalera como las demás.
    if paso.get("alta_capacidad"):
        entrada["alta_capacidad"] = paso["alta_capacidad"]
    if paso["estado"] == "pendiente":
        entrada.pop("alta_capacidad", None)

    if paso["modelo"] is not None:
        entrada["modelo_siguiente"] = paso["modelo"]
    elif "modelo_siguiente" in entrada:
        del entrada["modelo_siguiente"]

    # Si es bloqueante, no incrementar intentos_auto
    if paso["estado"] == "bloqueante":
        entrada["intentos_auto"] -= 1

    return p


def contar_gasto(gasto, paso, hoy):
    """Actualiza el gasto de la cuenta según el paso.

    Args:
        gasto: dict {fecha: 'YYYY-MM-DD', haiku: N, sonnet: N, ...}
        paso: dict devuelto por siguiente_paso()
        hoy: str 'YYYY-MM-DD'

    Devuelve:
        dict nuevo con el gasto actualizado
    """
    if gasto.get("fecha") != hoy:
        g = {"fecha": hoy, "haiku": 0, "sonnet": 0}
    else:
        g = {k: v for k, v in gasto.items()}

    if paso.get("cuenta"):
        g[paso["cuenta"]] = g.get(paso["cuenta"], 0) + 1

    return g


def en_asuntos(tid, asuntos):
    """Reutiliza vigilante_logica.id_en_asuntos para no duplicar lógica."""
    import re
    patron = re.compile(r"(?<![A-Za-z0-9])%s(?![A-Za-z0-9])" % re.escape(tid))
    return any(patron.search(asunto) for asunto in asuntos)
