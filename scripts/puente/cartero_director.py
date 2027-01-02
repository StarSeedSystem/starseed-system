#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Cartero del Chat Director de Genesis: entrega mensajes a los canales.

Cada 5 s revisa `director_chat.leer()` y atiende las entregas pendientes:
claude-mac y chatgpt ejecutan la orden local, telegram solo envía (no
responde) y los canales de bandeja (antigravity, ide, terminal) no reciben
nada: su copia ya está en `bandeja/<canal>.jsonl`.

(2026-10-04, Alex: «debe contestarla cualquier modelo seleccionado del director
inmediatamente sin esperar nada programado».) claude-cowork contesta AL MOMENTO
con el mismo motor que claude-mac: Claude Code de esta Mac, Opus 5.5 con la
suscripción de Alex, solo lectura del repo y el mismo tope diario. Su copia en
`bandeja/claude-cowork.jsonl` se queda: la sesión de Cowork la retoma en su revisión.
Con `--una-vez` hace una pasada y sale; con `--uso` publica el informe.
"""

import contextlib
import json
import os
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import contactos_canal  # noqa: E402
import repos_nuevos  # noqa: E402
import sintesis_canales_enlace  # noqa: E402
import director_chat
import director_presidente  # DIR1111G
import fichas_canales  # DIR1121: la ficha única de cada canal
import motores_director
import presidente_config
import sincronizador_direccion

RAIZ = Path(__file__).resolve().parent.parent.parent
CANALES_ACTIVOS = ("claude-mac", "claude-cowork", "hermes", "chatgpt", "telegram",
                   "director-presidente")  # DIR1111G
PAUSA_SEGUNDOS = 5
INFORME_CADA_SEGUNDOS = 3 * 3600
TOPE_OPUS = int(os.environ.get("STARSEED_DIRECTOR_TOPE_OPUS", "40"))
TOPE_CONTEXTO_PRESIDENTE = 16000
AVISO_SALDO = (
    "La cuenta de Claude Code de la Mac no tiene saldo: inicia sesión con "
    "tu suscripción (claude → /login)"
)


def _ruta_estado(raiz=None):
    base = Path(raiz) if raiz else director_chat._directorio()
    return base / "cartero-estado.json"


def cargar_estado(raiz=None):
    ruta = _ruta_estado(raiz)
    try:
        estado = json.loads(ruta.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        estado = {}
    estado.setdefault("atendidos", [])
    estado.setdefault("sesion_claude", None)
    estado.setdefault("ultimo_informe", 0.0)
    estado.setdefault("opus_fecha", "")
    estado.setdefault("opus_hoy", 0)
    estado.setdefault("hermes_pausas", {})  # HER1111K: sesiones de Hermes en pausa ya avisadas
    estado.setdefault("hermes_descartes", {})  # SES1121B: turnos perdidos descartados solos
    estado.setdefault("hermes_pasarela_hasta", 0.0)  # SES1121B: no insistir a la pasarela antes de
    estado.setdefault("hermes_ultimo_turno", {})  # SES1121B: qué turno se entregó por última vez
    return estado


def guardar_estado(estado, raiz=None):
    estado["atendidos"] = estado["atendidos"][-400:]
    ruta = _ruta_estado(raiz)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    # RES0101A: de una pieza. Leído a medias, el cartero creería no haber atendido nada.
    tmp = ruta.with_name("%s.%d.tmp" % (ruta.name, os.getpid()))
    tmp.write_text(json.dumps(estado, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(tmp, ruta)


# ── ACC1121 · recarga sola, como `director-nube.py` ────────────────────────────────
# El cartero vive horas en el mismo proceso y Python guarda cada `import` para siempre: los
# permisos nuevos del presidente no valían hasta reiniciarlo a mano. Entre pasadas mira si
# cambió el código que ya cargó y, si cambió y no hay una entrega lenta en vuelo, se vuelve a
# ejecutar (mismo PID para launchd, mismo python con su permiso de disco).
def huellas_del_puente(modulos=None, directorio=None) -> dict:
    """{archivo: (mtime, tamaño)} de los módulos de `scripts/puente/` que este proceso ya cargó."""
    directorio = directorio or os.path.dirname(os.path.abspath(__file__))
    salida = {}
    for m in list((modulos if modulos is not None else sys.modules).values()):
        ruta = getattr(m, "__file__", None) or ""
        if not ruta.endswith(".py") or os.path.dirname(os.path.abspath(ruta)) != directorio:
            continue
        try:
            st = os.stat(ruta)
        except OSError:
            continue
        salida[os.path.abspath(ruta)] = (int(st.st_mtime), st.st_size)
    return salida


def codigo_cambiado(antes: dict, ahora: dict) -> list:
    """PURA. Los archivos ya cargados cuyo contenido cambió en disco (o desaparecieron)."""
    return sorted(r for r, h in (antes or {}).items() if (ahora or {}).get(r) != h)


def debe_recargar(cambiados, en_vuelo=False) -> bool:
    """PURA. Recarga solo si cambió el código y no hay una entrega lenta en vuelo.

    Recargar con un proveedor a mitad de turno mataría la respuesta; se espera a que el carril
    quede vacío y se reintenta en la pasada siguiente (las huellas viejas se conservan).
    """
    return bool(cambiados) and not en_vuelo


def que_hacer(registros, estado):
    """Decide qué entregas atender: [(id_mensaje, canal), ...] (pura).

    Solo canales activos (las bandejas no se ejecutan), solo la última
    entrega en «pendiente» (o sin entrega aún) y sin repetir lo ya
    atendido en el estado del cartero.
    """
    ultimas = {}
    for r in registros:
        if r.get("tipo") == "entrega":
            ultimas[(r.get("de_id"), r.get("canal"))] = r.get("estado")
    atendidos = set(estado.get("atendidos") or [])
    pendientes = []
    vistos = set()
    for r in sorted(registros, key=director_chat._epoch_de):
        if r.get("tipo") == "entrega" or not r.get("canales"):
            continue
        for canal in r["canales"]:
            if canal not in CANALES_ACTIVOS:
                continue
            clave = (r["id"], canal)
            if clave in vistos:
                continue
            vistos.add(clave)
            if ultimas.get(clave, "pendiente") != "pendiente":
                continue
            if "%s|%s" % clave in atendidos:
                continue
            pendientes.append(clave)
    return pendientes


# DIR1212E ── Ningún mensaje de Maggasukha se queda sin respuesta porque el medio que eligió falla.
# Desde el 11-12 los mensajes del canal principal iban solo a «hermes» o a «claude-cowork»: la pasarela
# de Hermes contestaba «Gateway connection failed» y claude-cowork (que va por Hermes) se daba por
# atendido sin respuesta. El Director presidente (Hermes → Claude → agy → ChatGPT → ruta gratuita)
# nunca se enteraba. Ahora, si un mensaje no tiene respuesta y sus medios fallaron o pasan de
# RESCATE_ESPERA_S sin contestar, el presidente lo atiende con lo que haya disponible.
RESCATE_ESPERA_S = 10 * 60
RESCATE_VENTANA_S = 24 * 3600


def rescates_presidente(registros, estado, ahora=None, espera_s=RESCATE_ESPERA_S,
                        ventana_s=RESCATE_VENTANA_S):
    """[(id_mensaje, CANAL_PRESIDENTE)] de los mensajes de Maggasukha sin respuesta (pura)."""
    ahora = time.time() if ahora is None else ahora
    canal_pres = director_presidente.CANAL
    # `publicar` escribe la respuesta con `respondeA`; las pruebas viejas usan `responde_a`.
    respondidos = {r.get("responde_a") or r.get("respondeA") for r in registros
                   if r.get("responde_a") or r.get("respondeA")}
    ultimas = {}
    for r in registros:
        if r.get("tipo") == "entrega":
            ultimas[(r.get("de_id"), r.get("canal"))] = r.get("estado")
    atendidos = set(estado.get("atendidos") or [])
    rescates = []
    for r in registros:
        canales = r.get("canales")
        if r.get("rol") != "alex" or r.get("tipo") not in (None, "mensaje") or not canales:
            continue
        if not isinstance(canales, list) or canal_pres in canales or not r.get("id"):
            continue
        if r["id"] in respondidos or "%s|%s" % (r["id"], canal_pres) in atendidos:
            continue
        if ultimas.get((r["id"], canal_pres)) not in (None, "pendiente"):
            continue
        edad = ahora - director_chat._epoch_de(r) / 1000.0
        if edad > ventana_s:
            continue
        estados = [ultimas.get((r["id"], c)) for c in canales]
        todos_fallaron = bool(estados) and all(e == "fallo" for e in estados)
        if todos_fallaron or edad >= espera_s:
            rescates.append((r["id"], canal_pres))
    return rescates


def _hoy():
    return datetime.now(timezone.utc).astimezone().strftime("%Y-%m-%d")


def _opus_disponible(estado):
    if estado.get("opus_fecha") != _hoy():
        estado["opus_fecha"] = _hoy()
        estado["opus_hoy"] = 0
    return estado["opus_hoy"] < TOPE_OPUS


def _registrar_opus(estado):
    estado["opus_fecha"] = _hoy()
    estado["opus_hoy"] = estado.get("opus_hoy", 0) + 1


def armar_contexto(partes, tope):
    """PURA. Arma el contexto concatenando partes con sus topes, respetando el tope total.

    `partes`: lista de tuplas (titulo, texto, tope_parte).
    Cada parte se recorta a su tope_parte; si el total supera `tope`, se recorta
    por orden de prioridad (las primeras partes conservan su tope, las últimas
    ceden espacio).
    """
    if tope <= 0 or not partes:
        return ""

    # Filtrar partes vacías y recortar cada una a su tope
    partes_validas = []
    for titulo, texto, tope_parte in partes:
        if not texto:
            continue
        recortado = texto[:tope_parte]
        partes_validas.append((titulo, recortado))

    if not partes_validas:
        return ""

    # Calcular longitud de cada parte con su cabecera y separador "\n\n"
    separador = "\n\n"
    longitudes = []
    for titulo, texto in partes_validas:
        cabecera = f"=== {titulo} ===\n"
        longitudes.append(len(cabecera) + len(texto))

    total = sum(longitudes) + len(separador) * (len(partes_validas) - 1)
    if total <= tope:
        # Todo cabe
        return separador.join(f"=== {titulo} ===\n{texto}" for titulo, texto in partes_validas)

    # No cabe: recortar desde el final manteniendo prioridad
    resultado = []
    restante = tope
    for i, (titulo, texto) in enumerate(partes_validas):
        cabecera = f"=== {titulo} ===\n"
        largo_cabecera = len(cabecera)
        # Espacio para separador si no es la última
        sep_si_hay_mas = len(separador) if i < len(partes_validas) - 1 else 0
        # Las partes siguientes necesitan al menos su cabecera + separador
        min_siguientes = sum(
            len(f"=== {t} ===\n") + len(separador) for t, _ in partes_validas[i + 1:]
        )
        if restante <= largo_cabecera + sep_si_hay_mas:
            break
        disponible = restante - largo_cabecera - sep_si_hay_mas - min_siguientes
        if disponible <= 0:
            break
        trozo = texto[:max(0, disponible)]
        resultado.append(cabecera + trozo)
        restante -= largo_cabecera + len(trozo) + sep_si_hay_mas
        if restante <= 0:
            break

    return separador.join(resultado)


#: ACC1121 · a partir de aquí un dato del contexto es VIEJO y se dice en su cabecera.
TOPE_VIEJO_MIN = 30


def edad_min(escrito_en, ahora=None) -> int:
    """PURA. Minutos transcurridos desde `escrito_en` (nunca negativos)."""
    ahora = time.time() if ahora is None else float(ahora)
    return max(0, int((ahora - float(escrito_en)) // 60))


def titulo_contexto(titulo, escrito_en=None, ahora=None, tope_viejo_min=TOPE_VIEJO_MIN) -> str:
    """PURA (ACC1121). Cabecera de una parte del contexto con su hora y su edad.

    `escrito_en=None` es un dato VIVO: se comprobó en el momento. Un dato de más de
    `tope_viejo_min` minutos se marca VIEJO para que la dirección no lo cite como actual.
    """
    if escrito_en is None:
        return "%s · ahora" % titulo
    mins = edad_min(escrito_en, ahora)
    hora = datetime.fromtimestamp(float(escrito_en)).astimezone().strftime("%Y-%m-%d %H:%M")
    if mins > tope_viejo_min:
        return "%s · %s (VIEJO: hace %d min)" % (titulo, hora, mins)
    return "%s · %s (hace %d min)" % (titulo, hora, mins)


def _contexto(raiz=None, ahora=None, estado=None):
    """Contexto del Director presidente: cada dato con su hora y lo vivo comprobado ahora.

    (ACC1121) Antes el presidente afirmó «el CLI de Claude sigue sin sesión, lo dice el relevo
    de las 15:44» mientras respondía CON Claude: el relevo viajaba sin hora. Ahora cada parte
    lleva la hora de su archivo, lo de más de 30 min se marca VIEJO, y sesión, cola y capacidad
    se leen en el momento (nunca de un archivo que pueda estar caducado).
    """
    ahora = time.time() if ahora is None else float(ahora)
    partes = []

    def añadir(titulo, ruta_rel, tope_parte, desde_el_final=False, ultimas_lineas=0):
        texto, escrito_en = _leer_archivo_con_fecha(ruta_rel, raiz)
        if not texto:
            return
        marca = titulo_contexto(titulo, escrito_en, ahora)
        presupuesto = max(0, tope_parte - len(marca) - 1)
        if desde_el_final and len(texto) > presupuesto:
            texto = texto[-presupuesto:]
        if ultimas_lineas:
            texto = "\n".join(texto.splitlines()[-ultimas_lineas:])
        partes.append((titulo, marca + "\n" + texto, tope_parte))

    añadir("RELEVO", "starseed_memory_root/relevo/relevo.md", 4000)
    añadir("PLAN ACTIVO", "starseed_memory_root/pruebas/plan-activo.md", 4000)
    añadir("REGISTRO PRUEBAS", "starseed_memory_root/pruebas/registro-pruebas.md", 4000,
           desde_el_final=True)
    añadir("ÚLTIMAS 20 LÍNEAS REGISTRO", "starseed_memory_root/pruebas/registro.jsonl", 2000,
           ultimas_lineas=20)
    añadir("PUENTE DE MANDO", "PUENTE-DE-MANDO.md", 4000)
    añadir("ORQUESTACIÓN ECONÓMICA", "memory/orquestacion-economica.md", 4000)
    # (DIR1121) La ficha única del canal, la MISMA que reciben Hermes, Antigravity, Codex,
    # Claude, Telegram, Astraura y el panel de MetaGenesis. El presidente no tiene copia.
    partes.append((
        "FICHA DEL CANAL",
        titulo_contexto("FICHA DEL CANAL", None, ahora) + "\n"
        + fichas_canales.texto_ficha("principal"),
        3000,
    ))
    # Lo VIVO no se lee de un archivo del proyecto: se comprueba ahora.
    partes.append(("SESIÓN DE DIRECCIÓN",
                   titulo_contexto("SESIÓN DE DIRECCIÓN", None, ahora) + "\n" + _sesion_viva(), 600))
    partes.append(("COLA DEL PRESIDENTE",
                   titulo_contexto("COLA DEL PRESIDENTE", None, ahora) + "\n" + _cola_viva(estado), 800))
    partes.append(("CAPACIDAD",
                   titulo_contexto("CAPACIDAD", None, ahora) + "\n" + _capacidad_viva(), 600))
    return armar_contexto(partes, TOPE_CONTEXTO_PRESIDENTE)


def _leer_archivo_con_fecha(ruta_rel, raiz=None):
    """Lee un archivo y devuelve (texto, mtime) o ('', None) si no existe."""
    base = Path(raiz) if raiz else RAIZ
    ruta = base / ruta_rel
    try:
        texto = ruta.read_text(encoding="utf-8")
        return texto, ruta.stat().st_mtime
    except OSError:
        return "", None


def _leer_archivo(ruta_rel, raiz=None):
    """Lee un archivo completo; devuelve '' si no existe."""
    texto, _ = _leer_archivo_con_fecha(ruta_rel, raiz)
    return texto


def _leer_archivo_final(ruta_rel, tope_parte, raiz=None):
    """Lee un archivo y si es más largo que tope_parte devuelve su final (últimos tope_parte chars)."""
    texto = _leer_archivo(ruta_rel, raiz)
    return texto[-tope_parte:] if len(texto) > tope_parte else texto


def _ultimas_lineas_registro(raiz=None):
    """Devuelve las últimas 20 líneas de registro.jsonl o '' si no existe."""
    texto = _leer_archivo("starseed_memory_root/pruebas/registro.jsonl", raiz)
    return "\n".join(texto.splitlines()[-20:]) if texto else ""


def _sesion_viva() -> str:
    """La sesión de dirección tal como está AHORA (motor y sesión), no lo que diga un relevo."""
    try:
        datos = motores_director.direccion_motor()
        return "Motor: %s · sesión: %s" % (
            datos.get("motor") or "claude", datos.get("sesion") or "ninguna (se abrirá una)")
    except Exception:  # noqa: BLE001 — el contexto nunca rompe una entrega
        return "Motor: sin datos"


def _cola_viva(estado) -> str:
    """La cola del presidente tal como está AHORA en el estado del cartero."""
    cola = ((estado or {}).get("presidente") or {}).get("cola") or {}
    if not cola:
        return "Cola del presidente: vacía"
    ahora = time.time()
    lineas = []
    for idm, dato in list(cola.items())[:8]:
        proximo = float((dato or {}).get("proximo") or 0)
        lineas.append("%s · reintento en %ds · %s" % (
            idm, max(0, int(proximo - ahora)), (dato or {}).get("detalle") or "en cola"))
    return "Cola del presidente: %d pendiente(s)\n%s" % (len(cola), "\n".join(lineas))


def _capacidad_viva() -> str:
    """La capacidad medida AHORA por el gobernador (trabajadores y RAM libre)."""
    datos = _cargar_json("~/.starseed/gobernador.json")
    if not datos:
        return "Capacidad: sin lectura del gobernador"
    partes = ["%s=%s" % (c, datos[c]) for c in
              ("tope_trabajadores", "maximo_hardware", "ram_libre_mb", "actualizado") if c in datos]
    return "Capacidad: " + (", ".join(partes) or "sin datos")


def _fallo(mensaje, canal, detalle, raiz=None):
    director_chat.entrega(mensaje["id"], canal, "fallo", detalle=detalle, raiz=raiz)
    director_chat.publicar(
        "No pude entregar en %s: %s" % (canal, detalle),
        de="cartero",
        rol="sistema",
        tipo="aviso",
        canal="mando",
        raiz=raiz,
    )


def _publicar_respuesta(mensaje, canal, texto, modelo, uso, raiz=None):
    director_chat.publicar(
        texto,
        de=canal,
        rol="director",
        tipo="respuesta",
        canal=canal,
        modelo=modelo,
        responde_a=mensaje["id"],
        uso=uso,
        raiz=raiz,
    )
    director_chat.entrega(mensaje["id"], canal, "respondido", raiz=raiz)


def _pasarela_en_espera(estado):
    """SES1121B. ¿Toca esperar antes de volver a llamar a Hermes tras agotar los reintentos cortos?"""
    return time.time() < float((estado or {}).get("hermes_pasarela_hasta") or 0)


def _anotar_descarte(estado, sesion, raiz=None):
    """SES1121B. Deja dicho UNA vez que se descartó solo un turno perdido de solo lectura."""
    if not sesion:
        return False
    vistos = (estado or {}).setdefault("hermes_descartes", {})
    if vistos.get(sesion):
        return False
    vistos[sesion] = time.time()
    director_chat.publicar(
        "Turno perdido de la sesión de Hermes (%s) descartado solo: era de solo lectura "
        "(un resumen periódico) y la pausa vino de un reinicio de la pasarela. La sesión "
        "sigue con su contexto; no se le pide nada a Maggasukha." % sesion,
        de="cartero",
        rol="sistema",
        tipo="aviso",
        canal="mando",
        raiz=raiz,
    )
    return True


def _entregar_claude_mac(mensaje, estado, modelo_pedido, raiz=None, canal="claude-mac"):
    if not _opus_disponible(estado):
        _fallo(
            mensaje,
            canal,
            "Tope de Opus del día (%d) alcanzado" % TOPE_OPUS,
            raiz=raiz,
        )
        return
    modelo = modelo_pedido.split("/", 1)[-1] or motores_director.MODELO_DIRECTOR
    historial = [
        r
        for r in director_chat.leer(limite=50, raiz=raiz)
        if isinstance(r.get("rol"), str)
    ]
    prompt = motores_director.prompt_director(
        mensaje.get("texto", ""), historial, _contexto(estado=estado)
    )
    inicio = time.time()
    rc, salida = motores_director.correr(
        motores_director.orden_claude(prompt, modelo, estado.get("sesion_claude"),
                                      canal="principal"),
        env=motores_director.entorno_sin_claves_api(os.environ),
        cwd=str(RAIZ),
        segundos=600,
    )
    segundos = round(time.time() - inicio, 1)
    if "Credit balance is too low" in salida:
        _fallo(mensaje, canal, AVISO_SALDO, raiz=raiz)
        return
    lectura = motores_director.leer_claude(salida)
    if lectura.get("sesion"):
        estado["sesion_claude"] = lectura["sesion"]
    if rc != 0 and not lectura.get("texto"):
        detalle = (lectura.get("error") or salida or "sin salida")[:300]
        _fallo(mensaje, canal, director_chat.tachar(detalle), raiz=raiz)
        return
    _registrar_opus(estado)
    uso = {
        "tokensEntrada": lectura["tokens_entrada"],
        "tokensSalida": lectura["tokens_salida"],
        "segundos": segundos,
        "coste": lectura["coste"],
    }
    if canal != "claude-mac":
        # La dirección (claude-cowork) contesta con este mismo motor: se dice por dónde fue.
        uso["via"] = "claude-code-mac"
    _publicar_respuesta(
        mensaje, canal, lectura["texto"], "%s/%s" % (canal, modelo), uso, raiz
    )


def _entregar_hermes(mensaje, modelo_pedido, raiz=None, estado=None):
    modelo = modelo_pedido.split("/", 1)[-1] if "/" in modelo_pedido else None
    estado = estado if estado is not None else {}
    sesion = motores_director.direccion_motor().get("sesion")
    inicio = time.time()
    ultimo = {"reinicio": False, "intentos": 0}

    # DIR1212M: rastrear fallos consecutivos de pasarela con sesión en pausa > 1 h
    # DIR1214B: pausa_larga solo es verdadera si además hay turnos perdidos (unknown) en Hermes
    FALLOS_PASARELA_UMBRAL = 2
    PAUSA_UMBRAL_S = 3600  # 1 hora
    fallos_pasarela = int(estado.get("hermes_fallos_pasarela_consecutivos") or 0)
    pausa_info = estado.get("hermes_pausas", {}).get(sesion) if sesion else None
    pausa_desde = float(pausa_info.get("desde")) if pausa_info else 0
    pausa_larga_raw = sesion and pausa_desde and (time.time() - pausa_desde) > PAUSA_UMBRAL_S

    # DIR1214B: consultar turnos perdidos en Hermes para confirmar pausa real
    if sesion and pausa_larga_raw:
        turnos_perdidos = motores_director.turnos_perdidos_hermes(sesion)
        if turnos_perdidos is None:
            # Error o sin base de datos: NO se fuerza sesión nueva
            pausa_larga = False
        elif turnos_perdidos == 0:
            # No hay turnos perdidos: borrar la anotación vieja y no forzar sesión nueva
            if sesion in estado.get("hermes_pausas", {}):
                del estado["hermes_pausas"][sesion]
            pausa_larga = False
        else:
            # Hay turnos perdidos: la pausa es real
            pausa_larga = True
    else:
        pausa_larga = pausa_larga_raw

    def _es_fallo_pasarela(salida_texto, rc_val):
        """Detecta fallo de pasarela: 'Gateway connection failed' + 'an earlier delivery is still running'."""
        if not salida_texto:
            return False
        bajo = salida_texto.lower()
        return ("gateway connection failed" in bajo and "earlier delivery is still running" in bajo) \
            or rc_val == 75  # código de salida de gateway reiniciándose

    def _guardar_nueva_sesion(nueva_sesion):
        """Guarda la nueva sesión de dirección en motores_director (direccion-motor.json)."""
        try:
            ruta = motores_director.DIRECCION
            Path(ruta).parent.mkdir(parents=True, exist_ok=True)
            datos = {"motor": "hermes", "sesion": nueva_sesion}
            Path(ruta).write_text(json.dumps(datos, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception:  # noqa: BLE001 — el guardado nunca rompe la entrega
            pass

    def _avisar_sesion_nueva_chat_director(sesion_pausada, nueva_sesion):
        """Avisa UNA vez en el Chat Director (canal mando) sobre la sesión nueva."""
        clave_aviso = f"hermes_sesion_nueva_{sesion_pausada}"
        if estado.get(clave_aviso):
            return  # ya avisado para esta sesión pausada
        director_chat.publicar(
            "Sesión de dirección de Hermes renovada: la sesión pausada %s (en pausa > 1 h) "
            "acumuló 2 fallos de pasarela seguidos. Genesis abre la nueva sesión %s y sigue "
            "contestando desde ella." % (sesion_pausada, nueva_sesion),
            de="cartero",
            rol="sistema",
            tipo="aviso",
            canal="mando",
            raiz=raiz,
        )
        estado[clave_aviso] = time.time()

    def ejecutar_crudo(prompt, ses):
        with tempfile.NamedTemporaryFile(
            mode="r", suffix=".json", delete=False, encoding="utf-8"
        ) as f:
            archivo_uso = f.name
        # DIR1111N: la sesión nueva (la de dirección está en pausa) no pasa de dos minutos.
        segundos = motores_director.SEGUNDOS_SESION_FRESCA if (ses is None and sesion) else 600
        try:
            rc, salida = motores_director.correr(
                motores_director.orden_hermes(prompt, modelo, archivo_uso, ses,
                                              con_permisos=True, canal="principal"),
                segundos=segundos,
            )
            try:
                datos = json.loads(Path(archivo_uso).read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                datos = {}
        finally:
            try:
                os.unlink(archivo_uso)
            except OSError:
                pass
        return rc, salida, datos

    def ejecutar(prompt, ses):
        # SES1121B: si la pasarela se reinicia, se reintenta la MISMA sesión con esperas cortas.
        r = motores_director.hermes_con_reinicio(ejecutar_crudo, prompt, ses)
        ultimo["reinicio"], ultimo["intentos"] = r["reinicio"], r["intentos"]
        return r["rc"], r["salida"], r["uso"]

    def prompt_fresco():
        # HER1111K: una sesión nueva no recuerda el hilo; lleva el mismo contexto que el presidente.
        registros = director_chat.leer(limite=200, raiz=raiz)
        return director_presidente.prompt_sesion_fresca(
            mensaje.get("texto", ""),
            director_presidente.hilo_direccion(registros, mensaje.get("id")),
            _contexto(estado=estado),
            rol_texto="Eres Hermes, una de las direcciones de Genesis (StarSeed OS). Responde en "
                      "español, claro y breve.",
        )

    def resolver(pausa):
        # SES1121B: solo se descarta solo si la pausa vino de un reinicio y el turno era de lectura.
        registros = director_chat.leer(limite=200, raiz=raiz)
        solo_lectura = motores_director.turno_hermes_solo_lectura(pausa.get("sesion"))
        if solo_lectura is None:
            solo_lectura = motores_director.turno_perdido_solo_lectura(
                registros, mensaje.get("id"), estado.get("hermes_ultimo_turno")
            )
        decision = motores_director.decidir_pausa(pausa, solo_lectura)
        if decision["accion"] != "descartar":
            return False
        return motores_director.descartar_sesion_hermes(pausa.get("sesion"))

    # DIR1212M: si hay 2 fallos consecutivos de pasarela + sesión en pausa > 1 h,
    # forzar sesión nueva llamando a Hermes SIN --resume
    if fallos_pasarela >= FALLOS_PASARELA_UMBRAL and pausa_larga and sesion:
        # Llamar a Hermes sin sesión para crear una nueva
        rc_nueva, salida_nueva, datos_nueva = ejecutar_crudo(prompt_fresco(), None)
        if rc_nueva == 0 and salida_nueva.strip() and not motores_director.es_fallo_hermes(salida_nueva):
            # Extraer session_id de la respuesta (archivo de uso o stdout JSON)
            nueva_sesion = None
            try:
                if isinstance(datos_nueva, dict):
                    nueva_sesion = datos_nueva.get("session_id")
            except Exception:  # noqa: BLE001
                pass
            if not nueva_sesion:
                # Fallback: extraer del stdout JSON
                try:
                    salida_json = json.loads(salida_nueva.strip())
                    if isinstance(salida_json, dict):
                        nueva_sesion = salida_json.get("session_id")
                except (json.JSONDecodeError, AttributeError):
                    pass
            if nueva_sesion:
                _guardar_nueva_sesion(nueva_sesion)
                _avisar_sesion_nueva_chat_director(sesion, nueva_sesion)
                # Resetear contador de fallos
                estado["hermes_fallos_pasarela_consecutivos"] = 0
                # Continuar con la nueva sesión
                sesion = nueva_sesion
                fallos_pasarela = 0
            else:
                # No se pudo obtener session_id, tratar como fallo
                estado["hermes_fallos_pasarela_consecutivos"] = fallos_pasarela + 1

    res = motores_director.hermes_con_pausa(
        ejecutar, mensaje.get("texto", ""), prompt_fresco, sesion, resolver=resolver
    )
    rc, salida, datos_uso = res["rc"], res["salida"] or "", res["uso"] or {}
    pausa = res["pausa"]

    # DIR1212M: detectar fallo de pasarela y actualizar contador
    fallo_pasarela_ahora = _es_fallo_pasarela(salida, rc) or ultimo["reinicio"]
    if fallo_pasarela_ahora:
        estado["hermes_fallos_pasarela_consecutivos"] = fallos_pasarela + 1
    else:
        estado["hermes_fallos_pasarela_consecutivos"] = 0

    if res.get("descartada"):
        if res.get("recuperada"):
            _anotar_descarte(estado, (pausa or {}).get("sesion"), raiz)
        else:
            director_presidente.avisar_pausa_hermes(estado, pausa, raiz=raiz)
    elif pausa:
        director_presidente.avisar_pausa_hermes(estado, pausa, raiz=raiz)
    # La pasarela reiniciándose no es un fallo: el mensaje queda pendiente y se reintenta.
    if ultimo["reinicio"]:
        estado["hermes_pasarela_hasta"] = (
            time.time() + motores_director.ESPERA_ENTRE_PASADAS_PASARELA_S
        )
        estado["hermes_ultimo_turno"] = {
            "id": mensaje["id"],
            "solo_lectura": motores_director.es_turno_solo_lectura(mensaje),
        }
        return "espera"
    # Un aviso de pausa o el fallo de la cadena de Hermes nunca se publican como respuesta.
    if (pausa and not res["fresca"] and not res.get("recuperada")) or rc != 0 \
            or not salida.strip() or motores_director.es_fallo_hermes(salida):
        detalle = (
            "la sesión de dirección de Hermes está en pausa y la sesión nueva tampoco contestó"
            if pausa
            else (salida or "sin salida (rc=%s)" % rc)[:300]
        )
        _fallo(mensaje, "hermes", director_chat.tachar(detalle), raiz=raiz)
        return "ok"
    estado["hermes_ultimo_turno"] = {
        "id": mensaje["id"],
        "solo_lectura": motores_director.es_turno_solo_lectura(mensaje),
    }
    if sesion and not pausa:
        director_presidente.hermes_reabierta(estado, sesion, raiz=raiz)
    director_presidente.despertar_cola(estado)  # DIR1111N: Hermes contesta; la cola del presidente se reintenta ya
    uso = {
        "tokensEntrada": datos_uso.get("input_tokens", 0),
        "tokensSalida": datos_uso.get("output_tokens", 0),
        "segundos": round(time.time() - inicio, 1),
        "coste": datos_uso.get("cost_usd", 0.0),
    }
    texto = salida.strip()
    if res["fresca"]:
        sesion_pausada = (pausa or {}).get("sesion")
        nota = director_presidente.descripcion_sesion_nueva(sesion_pausada)
        uso["via"] = "hermes-sesion-nueva"
        texto = "(%s.)\n\n%s" % (nota[0].upper() + nota[1:], texto)
    _publicar_respuesta(mensaje, "hermes", texto, modelo_pedido, uso, raiz)
    return "ok"


def _entregar_chatgpt(mensaje, modelo_pedido, raiz=None):
    inicio = time.time()
    texto, motivo, uso = director_presidente._llamar_chatgpt(
        motores_director.prompt_con_ficha(
            "principal", motores_director.prompt_con_permisos(mensaje.get("texto", ""))
        ),
        motores_director.correr,
        segundos=600,
        modelo=modelo_pedido.split("/", 1)[-1],
    )
    if not texto:  # RES0101A: un error de Codex nunca se publica como respuesta
        _fallo(mensaje, "chatgpt", motivo[:300], raiz=raiz)
        return
    _publicar_respuesta(
        mensaje,
        "chatgpt",
        texto,
        uso["modelo"],
        {"segundos": round(time.time() - inicio, 1)},
        raiz,
    )


def _entregar_telegram(mensaje, raiz=None):
    texto = mensaje.get("texto", "")[:3500]
    rc, salida = motores_director.correr(
        ["hermes", "send", "-t", "telegram:Maggasukha", "-s", "Genesis", texto],
        segundos=motores_director.SEGUNDOS_AVISO_TELEGRAM,
    )
    if rc != 0:
        ok, detalle_tg = sincronizador_direccion.enviar_telegram_canal(
            "principal", texto, prefijo="MetaGenesis · Dirección"
        )
        if ok:
            director_chat.entrega(mensaje["id"], "telegram", "entregado", raiz=raiz)
            return
        detalle_final = "%s | %s" % (salida or ("rc=%s" % rc), detalle_tg) if detalle_tg else (salida or "sin salida")
        _fallo(
            mensaje,
            "telegram",
            director_chat.tachar(detalle_final[:300]),
            raiz=raiz,
        )
        return
    director_chat.entrega(mensaje["id"], "telegram", "entregado", raiz=raiz)


def atender(mensaje, canal, estado, raiz=None):
    # DIR1111G ── El Director presidente elige quién contesta (director_presidente.py). Si nadie
    # puede, el mensaje queda EN COLA y NO se anota como atendido: se reintenta solo.
    if canal == director_presidente.CANAL:
        try:
            cfg_pres = None
            if not director_chat.en_pruebas():
                # SES1121B: el orden por defecto es Hermes → Claude (Sonnet) → resto. Si Alex
                # cambió el orden en Ajustes, se respeta; solo se sustituye el de fábrica.
                cfg_pres, _ = presidente_config.cargar()
                cfg_pres = dict(cfg_pres)
                if list(cfg_pres.get("orden_proveedores") or []) == \
                        list(presidente_config.DEFAULTS["orden_proveedores"]):
                    cfg_pres["orden_proveedores"] = motores_director.orden_proveedores_presidente()
            r = director_presidente.atender(
                mensaje, estado, raiz=raiz, contexto=_contexto(estado=estado), tope_opus=TOPE_OPUS,
                sesion_hermes=motores_director.direccion_motor().get("sesion"),
                config=cfg_pres,
            )
        except Exception as e:  # noqa: BLE001 — un fallo propio queda en cola, nunca se tira
            cola = estado.setdefault("presidente", {}).setdefault("cola", {})
            detalle = "En cola: fallo del cartero (%s); se reintenta solo." % type(e).__name__
            if (cola.get(mensaje["id"]) or {}).get("detalle") != detalle:
                director_chat.entrega(mensaje["id"], canal, "pendiente", detalle=detalle, raiz=raiz)
            cola[mensaje["id"]] = {"proximo": time.time() + director_presidente.REINTENTO_COLA_S,
                                   "detalle": detalle}
            return
        if r == "respondido":
            estado["atendidos"].append("%s|%s" % (mensaje["id"], canal))
        return
    # /DIR1111G
    try:
        if canal in ("claude-mac", "claude-cowork") and motores_director.direccion_motor()["motor"] == "hermes":
            # (2026-10-29, DIR1029A) La dirección va por Hermes: contesta en su sesión de dirección.
            if _pasarela_en_espera(estado):
                return  # SES1121B: la pasarela se está reiniciando; se reintenta en otra pasada
            if _entregar_hermes(mensaje, "hermes/predeterminado", raiz=raiz, estado=estado) == "espera":
                return
        elif canal in ("claude-mac", "claude-cowork"):
            modelo = mensaje.get("modelo") or "%s/%s" % (
                canal,
                motores_director.modelo_presidente(
                    motores_director.es_decision(mensaje.get("texto", ""))
                ),
            )
            _entregar_claude_mac(mensaje, estado, modelo, raiz=raiz, canal=canal)
        elif canal == "hermes":
            if _pasarela_en_espera(estado):
                return  # SES1121B: no se insiste a una pasarela que aún se reinicia
            if _entregar_hermes(
                mensaje, mensaje.get("modelo") or "hermes/predeterminado", raiz=raiz, estado=estado
            ) == "espera":
                return
        elif canal == "chatgpt":
            _entregar_chatgpt(
                mensaje, mensaje.get("modelo") or "codex/gpt-5-codex", raiz=raiz
            )
        elif canal == "telegram":
            _entregar_telegram(mensaje, raiz=raiz)
        estado["atendidos"].append("%s|%s" % (mensaje["id"], canal))
    except OSError as e:
        _fallo(mensaje, canal, "no se pudo lanzar la orden: %s" % e, raiz=raiz)
        estado["atendidos"].append("%s|%s" % (mensaje["id"], canal))


def _cargar_json(ruta):
    """Lee un dict JSON de disco; cualquier fallo o forma rara devuelve {} (pura de lectura)."""
    try:
        datos = json.loads(Path(ruta).expanduser().read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    return datos if isinstance(datos, dict) else {}


def resumen_jev(datos):
    """Una línea legible del gasto de Jev (pura)."""
    if not isinstance(datos, dict):
        return "Jev: sin datos"
    try:
        llamadas = int(datos["llamadas"])
        coste = float(datos["coste_usd"])
        tope_dia = float(datos["tope_dia_usd"])
        mes = float(datos["mes_usd"])
        tope_mes = float(datos["tope_mes_usd"])
    except (KeyError, TypeError, ValueError):
        return "Jev: sin datos"
    return (
        "Jev: %d llamadas hoy · %.4f $ de %.4f $ del día "
        "(%.4f $ en el mes de %.4f $)" % (llamadas, coste, tope_dia, mes, tope_mes)
    )


def resumen_consumo(datos):
    """Una línea legible del consumo de Supabase (pura)."""
    sup = datos.get("supabase") if isinstance(datos, dict) else None
    if not isinstance(sup, dict) or not isinstance(sup.get("peticiones_hora"), int):
        return "Supabase: sin datos"
    linea = "Supabase: %d peticiones en la última hora" % sup["peticiones_hora"]
    top = sup.get("top")
    if isinstance(top, list) and top and isinstance(top[0], dict):
        ruta = top[0].get("ruta")
        n = top[0].get("n", top[0].get("veces"))
        if ruta and n is not None:
            linea += " (más pedida: %s ×%s)" % (ruta, n)
    return linea


def resumen_opus(datos):
    """Una línea legible del uso de Opus de los directores (pura)."""
    if not isinstance(datos, dict) or not datos:
        return "Opus de los directores: sin datos"
    partes = []
    if isinstance(datos.get("llamadas"), int):
        partes.append("%d llamadas" % datos["llamadas"])
    tokens = datos.get("tokens")
    if isinstance(tokens, dict):
        entrada = tokens.get("entrada")
        salida = tokens.get("salida")
        if isinstance(entrada, int) and isinstance(salida, int):
            partes.append("%d tokens de entrada y %d de salida" % (entrada, salida))
        elif isinstance(entrada, int):
            partes.append("%d tokens de entrada" % entrada)
    elif isinstance(datos.get("tokens_dia"), int):
        partes.append("%d tokens hoy" % datos["tokens_dia"])
    if not partes:
        return "Opus de los directores: sin datos"
    return "Opus de los directores: " + ", ".join(partes)


def texto_informe_uso(estado):
    partes = []
    jev = {}
    rc, salida = motores_director.correr(
        ["python3", "scripts/puente/decidir.py", "uso", "--json"],
        cwd=str(RAIZ),
        segundos=30,
    )
    if rc == 0 and salida.strip():
        try:
            datos_jev = json.loads(salida.strip())
        except json.JSONDecodeError:
            datos_jev = {}
        if isinstance(datos_jev, dict):
            jev = datos_jev
    partes.append(resumen_jev(jev))
    partes.append(resumen_consumo(_cargar_json("~/.starseed/consumo.json")))
    partes.append(resumen_opus(_cargar_json("~/.starseed/opus-director-uso.json")))
    partes.append("Opus del día: %d de %d" % (estado.get("opus_hoy", 0), TOPE_OPUS))
    motores = {}
    for r in director_chat.leer(limite=200):
        modelo = r.get("modelo")
        if modelo and r.get("rol") == "director":
            motores[modelo] = motores.get(modelo, 0) + 1
    lineas = ["%s: %d" % (m, n) for m, n in sorted(motores.items())]
    partes.append("Llamadas a motores hoy: " + (", ".join(lineas) or "ninguna"))
    # SES1121B: orden explícito, tabla medio × sesión y la carga que hay que quitarle a la Mac.
    partes.append(motores_director.texto_orden_motores())
    partes.append(motores_director.texto_tabla_medio_sesion())
    partes.extend(motores_director.recomendaciones_carga_mac())
    return "\n".join(p[:200] for p in partes)


def publicar_informe_uso(estado, raiz=None):
    director_chat.publicar(
        texto_informe_uso(estado),
        de="cartero",
        rol="sistema",
        tipo="uso",
        canal="mando",
        raiz=raiz,
    )
    estado["ultimo_informe"] = time.time()


# ── DIR1111N · las entregas rápidas nunca esperan a las lentas ───────────────────────
# El 2026-11-11 una sola llamada a Hermes (600 s) dejó 10 minutos sin salir un aviso a Telegram. Diseño:
#  · RÁPIDAS (no usan modelo: telegram) se atienden en el hilo principal en cada pasada, ANTES de lanzar
#    nada lento, y la pasada nunca espera a un proveedor.
#  · LENTAS (usan un proveedor) van a dos carriles de un hilo cada uno: el de la cola del Director
#    presidente (sus reintentos son lentos y fallidos por naturaleza) y el de las direcciones directas
#    (claude-mac, hermes, chatgpt), para que ni un reintento largo retrase un mensaje nuevo ni al revés.
#  · El estado (`cartero-estado.json`) lo escribe SOLO el hilo principal, bajo un cerrojo que el hilo
#    lento SUELTA mientras dura la llamada al proveedor (`motores_director.SOLTAR_DURANTE_LLAMADA`): el
#    principal solo espera a ediciones de milisegundos. El chat ya es de un solo escritor con flock.
# Por qué no «solo ordenar»: ordenar no ayuda a lo que llega MIENTRAS corre una llamada; y los topes
# de tiempo solos dejan hasta 2 minutos (o 6 con tres proveedores) de espera.
RAPIDOS = ("telegram",)
CARRIL_COLA = "presidente"
CARRIL_DIRECTO = "directo"
CARRIL_CANALES = "canales"  # RES0101B: General y Diseño no esperan detrás del Principal


class CerrojoEstado:
    """Cerrojo del estado del cartero que su dueño puede soltar durante una llamada bloqueante."""

    def __init__(self):
        self._lock = threading.Lock()
        self._dueno = None

    def __enter__(self):
        self._lock.acquire()
        self._dueno = threading.get_ident()
        return self

    def __exit__(self, *_):
        self._dueno = None
        self._lock.release()

    @contextlib.contextmanager
    def soltar(self):
        if self._dueno != threading.get_ident():
            yield
            return
        self._dueno = None
        self._lock.release()
        try:
            yield
        finally:
            self._lock.acquire()
            self._dueno = threading.get_ident()


CERROJO = CerrojoEstado()
motores_director.SOLTAR_DURANTE_LLAMADA = CERROJO.soltar


class Despachador:
    """Lanza las entregas lentas en hilos (uno por carril) y recuerda lo que va en vuelo."""

    def __init__(self):
        self.carriles = {c: ThreadPoolExecutor(max_workers=1, thread_name_prefix="cartero-" + c)
                         for c in (CARRIL_COLA, CARRIL_DIRECTO, CARRIL_CANALES)}
        self.en_vuelo = set()

    def lanzar(self, carril, clave, trabajo, estado_ref):
        if clave in self.en_vuelo:
            return False
        self.en_vuelo.add(clave)

        def tarea():
            try:
                with CERROJO:
                    if "%s|%s" % clave in (estado_ref.get("atendidos") or []):
                        return  # lo atendió otro hilo entre que se decidió y que le tocó
                    trabajo()
            except Exception as e:  # noqa: BLE001 — un fallo propio nunca mata el carril
                print("cartero: %s: %s" % (type(e).__name__, e), file=sys.stderr, flush=True)
            finally:
                with CERROJO:
                    self.en_vuelo.discard(clave)

        self.carriles[carril].submit(tarea)
        return True

    def esperar(self):
        """Para `--una-vez` y las pruebas: vuelve cuando los carriles están vacíos."""
        for c in self.carriles.values():
            c.submit(lambda: None).result()


def _carril(canal):
    return CARRIL_COLA if canal == director_presidente.CANAL else CARRIL_DIRECTO


def _consumir_bandera_reintento():
    """Si existe `~/.starseed/mando/reintentar-cola.flag`, la borra y devuelve True."""
    bandera = Path(os.path.expanduser("~/.starseed/mando/reintentar-cola.flag"))
    if not bandera.exists():
        return False
    try:
        bandera.unlink()
    except OSError:
        pass
    return True


def registros_de_la_pasada(raiz=None):
    """Los 200 últimos registros del chat + los mensajes de persona de las últimas 24 h con sus
    entregas y respuestas (DIR1212 AG3): un mensaje de Maggasukha no sale de la vista aunque los
    avisos de directores lo empujen fuera de los 200 últimos."""
    return director_chat.fusionar_registros(
        director_chat.leer(limite=200, raiz=raiz),
        director_chat.mensajes_persona_recientes(raiz=raiz))


def pasada(estado, raiz=None, despachador=None):
    """Una pasada. Sin `despachador` todo corre aquí (en orden: rápidas antes que lentas); con él, las
    lentas salen a sus carriles y la pasada no espera a ningún proveedor."""
    sincronizado_local = raiz is None and not director_chat.en_pruebas()
    if sincronizado_local:
        cfg_pres, _ = presidente_config.cargar()
        sesion_hermes = motores_director.direccion_motor().get("sesion")
    else:
        cfg_pres, sesion_hermes = None, None
    with CERROJO:
        if _consumir_bandera_reintento():
            director_presidente.despertar_cola(estado)
        if sincronizado_local:
            sincronizador_direccion.sincronizar_todos_los_canales(
                estado, cfg_pres, raiz=raiz
            )
            try:
                contactos_canal.latido(estado)  # CON1222I: Telegram del canal y su director
            except Exception as e:  # noqa: BLE001 — un fallo de este canal no para al cartero
                print("[cartero] contactos: %s" % type(e).__name__, flush=True)
            try:
                sintesis_canales_enlace.lanzar_si_toca()  # SIN1222: datos al motor del A1 y recados de vuelta
            except Exception as e:  # noqa: BLE001
                print("[cartero] síntesis: %s" % type(e).__name__, flush=True)
            try:
                repos_nuevos.lanzar_si_toca()  # REP0101: revisión diaria de la lista y alta de lo aprobado
            except Exception as e:  # noqa: BLE001
                print("[cartero] repositorios: %s" % type(e).__name__, flush=True)
        registros = registros_de_la_pasada(raiz=raiz)  # DIR1212 AG3: persona 24 h siempre a la vista
        if sincronizado_local:
            sincronizador_direccion.espejar_a_telegram_direccion(registros, estado, cfg_pres)
        por_id = {r["id"]: r for r in registros if r.get("id")}
        trabajos = []
        claves = que_hacer(registros, estado)
        claves += [c for c in rescates_presidente(registros, estado) if c not in claves]  # DIR1212E
        for id_mensaje, canal in claves:
            mensaje = por_id.get(id_mensaje)
            if mensaje:
                trabajos.append((mensaje, canal))
        # DIR1111G: lo que sigue en cola del presidente aunque ya no quepa en los 200 últimos registros.
        for mensaje in director_presidente.fuera_de_vista(estado, por_id.keys()):
            trabajos.append((mensaje, director_presidente.CANAL))
        trabajos.sort(key=lambda t: t[1] not in RAPIDOS)  # estable: las rápidas primero
    for mensaje, canal in trabajos:
        if canal in RAPIDOS or despachador is None:
            with CERROJO:
                atender(mensaje, canal, estado, raiz=raiz)
        else:
            despachador.lanzar(_carril(canal), (mensaje["id"], canal),
                               lambda m=mensaje, c=canal: atender(m, c, estado, raiz=raiz), estado)
    if sincronizado_local:
        import respuestas_canales  # noqa: PLC0415 — importa a los directores, que importan el chat

        for clave, contestar in respuestas_canales.trabajos(estado):  # RES0101B
            if despachador is not None:
                despachador.lanzar(CARRIL_CANALES, clave, contestar, estado)
            else:
                with CERROJO:
                    contestar()
    with CERROJO:
        if time.time() - estado.get("ultimo_informe", 0.0) >= INFORME_CADA_SEGUNDOS:
            publicar_informe_uso(estado, raiz=raiz)
        guardar_estado(estado, raiz=raiz)


def main(argv=None):
    import argparse

    p = argparse.ArgumentParser(
        prog="cartero_director",
        description="Cartero del Chat Director de Genesis",
    )
    p.add_argument(
        "--una-vez", action="store_true", help="hace una pasada de entregas y sale"
    )
    p.add_argument(
        "--uso", action="store_true", help="publica el informe de uso y sale"
    )
    args = p.parse_args(argv)
    estado = cargar_estado()
    if args.uso:
        publicar_informe_uso(estado)
        guardar_estado(estado)
        return 0
    if args.una_vez:
        pasada(estado)
        return 0
    despachador = Despachador()
    huellas = {}
    while True:
        pasada(estado, despachador=despachador)
        ahora = huellas_del_puente()
        cambiados = codigo_cambiado(huellas, ahora) if huellas else []
        if debe_recargar(cambiados, bool(despachador.en_vuelo)):
            print("[cartero] código nuevo en %s: me recargo" % ", ".join(
                os.path.basename(c) for c in cambiados[:6]), flush=True)
            os.execv(sys.executable, [sys.executable] + sys.argv)
        if not cambiados:
            huellas = {**ahora, **{r: h for r, h in huellas.items() if r not in ahora}}
        time.sleep(PAUSA_SEGUNDOS)


if __name__ == "__main__":
    sys.exit(main())
