#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Escribe y carga los plists de launchd de Genesis. Lo llama instalar-servicios.sh.

Dos reglas que costaron caras y por eso están aquí y no en la memoria de nadie:

1. launchd NO usa el PATH para encontrar el ejecutable. Ruta absoluta siempre.
2. El «Acceso total al disco» de macOS se concede POR BINARIO. En esta Mac lo tiene
   /opt/homebrew/bin/python3 y no lo tienen /bin/zsh ni /bin/bash, así que cualquier
   servicio cuyo programa sea un shell y lea algo de ~/Documents muere con «can't
   open input file» (127) o «cannot execute» (126) aunque el archivo esté ahí y sea
   ejecutable. Esos van envueltos en lanzador-tcc.py, que los corre como hijos de
   python3 y así heredan el permiso. Lee la cabecera de ese archivo si dudas.

  python3 instalar-servicios.py <raiz-del-repo> <ruta-python3>
  STARSEED_SOLO=voz-rt python3 instalar-servicios.py   # solo esos (coma), sin tocar el resto
"""

import os, re, shutil, subprocess, sys

# Los argumentos de línea solo cuentan al ejecutarlo como guion: las pruebas
# importan el módulo (se instala al importarse) y su sys.argv no es de aquí.
_ARGV = sys.argv if __name__ == "__main__" else []
RAIZ = os.environ.get("STARSEED_RAIZ", _ARGV[1] if len(_ARGV) > 1 else "/Users/alex/Documents/starseed-os-main")
PY3 = os.environ.get("STARSEED_PY3", _ARGV[2] if len(_ARGV) > 2 else "/opt/homebrew/bin/python3")
HOME = os.path.expanduser("~")
AG = os.path.join(HOME, "Library", "LaunchAgents")
P = lambda n: os.path.join(RAIZ, "scripts", "puente", n)
LANZ = [PY3, P("lanzador-tcc.py")]

# (2026-10-31, Ola 1018H · HFR1018P) Servicio de vídeo de la neurona (127.0.0.1:4490). Solo se
# arranca donde haya Node 22, FFmpeg y un navegador headless declarado en el `entorno` del
# servicio; en la Mac, además, nunca con menos de 2 GB de disco libre (vista previa sí, render no).
NODE = os.environ.get("STARSEED_NODE") or "/opt/homebrew/bin/node"
SERVIDOR_HYPERFRAMES = os.path.join(RAIZ, "servicios", "hyperframes", "src", "servidor.mjs")
ENTORNO_HYPERFRAMES = os.path.join(RAIZ, "servicios", "hyperframes", "entorno")
NODE_MINIMO = 22
DISCO_MINIMO_GB = 2
ES_MAC = sys.platform == "darwin"

# (2026-10-28, Ola 1016M · VGM1016E) El vigía de modelos es de UN disparo al día y nunca
# debe repetir la pasada. `vigia_modelos.py` guarda la última en ~/.starseed/vigia-modelos.json;
# aquí se comprueba antes de arrancarlo con la misma regla del §6 (> 20 h, que es cuando el líder
# de MetaGenesis considera que toca). Si el A1 ya pasó hoy o el líder lo lanzó antes, sale en 0.
GUION_VIGIA = "\n".join([
    "import sys",
    "sys.path.insert(0, %r)" % os.path.join(RAIZ, "scripts", "puente"),
    "import vigia_modelos as v",
    "s = v._leer_json(v.RUTA_ESTADO, {})",
    "if not v.toca_pasada(s):",
    "    print('vigia-modelos: la última pasada tiene menos de 20 h; no repito')",
    "    raise SystemExit(0)",
    "r = v.main()",
    "raise SystemExit(0 if not isinstance(r, int) else int(r))",
])

# (2026-10-07) Este guion INSTALA al importarse. Una prueba que lo cargó bajo
# `python -m unittest discover -s scripts/puente` le pasó «discover» como RAIZ y «-s» como
# PY3, y dejó en ~/Library/LaunchAgents un com.starseed.produccion con ProgramArguments
# ["-s", "discover/…"] (exit 78: el director de producción nunca corrió). Con argumentos que
# no son una raíz y un python reales, no se toca nada.
# La guarda solo vale ejecutándolo como guion: al importarse (pruebas) _ARGV ya es [] y la
# RAIZ por defecto es correcta; aquel sys.exit salía también en las pruebas y la entrada
# «produccion» nunca llegaba a existir (PRD1005J).
if __name__ == "__main__" and not (os.path.isabs(RAIZ) and os.path.isdir(os.path.join(RAIZ, "scripts", "puente")) and os.path.isabs(PY3)):
    sys.exit("instalar-servicios: RAIZ (%r) o PY3 (%r) no son rutas válidas; no instalo nada." % (RAIZ, PY3))

# nombre -> (orden, log, vive_siempre)
#   vive_siempre=False -> KeepAlive sólo si sale con error (guiones de un disparo)
SERVICIOS = {
    "vigilante": (
        [PY3, P("vigilante-enjambre.py")],
        "/tmp/starseed-vigilante.log",
        True,
    ),
    "director": (
        [PY3, P("director-orquestacion.py")],
        "/tmp/starseed-director.log",
        True,
    ),
    "guardia": ([PY3, P("guardia-memoria.py")], "/tmp/starseed-guardia.log", True),
    # (2026-09-22) Tokens/s de Genesis. No pregunta a ninguna API ni toca ningún proceso:
    # lee cada 5 s los contadores que YA están escritos en disco y guarda las diferencias.
    "tokens": (
        [PY3, "-u", P("tokens_por_segundo.py")],
        "/tmp/starseed-tokens.log",
        True,
    ),
    "eco": (
        [PY3, P("eco-enjambre.py"), "/tmp/enjambre.log"],
        "/tmp/starseed-eco.log",
        True,
    ),
    # ecoides (eco-a-ides.py) RETIRADO el 2026-09-13 por orden de Alex: empujaba un
    # resumen del canal a la sesión de Codex cada 120 s con `codex queue`, y eso
    # agotaba los créditos de ChatGPT. El canal se lee cuando se quiere
    # (`starseed-puente escuchar`); nadie lo empuja solo a un chat de pago.
    # El de Telegram ya funcionaba así: el shell sólo carga las claves de ~/.hermes/.env
    # (fuera de ~/Documents, sin TCC de por medio) y se convierte en python3 con exec.
    "telegram": (
        [
            "/bin/zsh",
            "-c",
            'set -a; [ -f "$HOME/.hermes/.env" ] && source "$HOME/.hermes/.env"; '
            # (2026-09-22) `-u`: sin él Python bufferea stdout y el log del puente
            # se quedaba en 0 bytes durante DÍAS aunque el proceso estuviera vivo.
            # Un servicio que no puede contar lo que hace no se puede diagnosticar:
            # me costó media hora saber si reenviaba o no.
            "set +a; exec %s -u %s" % (PY3, P("telegram-puente.py")),
        ],
        "/tmp/starseed-telegram.log",
        True,
    ),
    # Genesis lo supervisa launchd en primer plano: nada de doble fork. Así hay un pid
    # de verdad, KeepAlive lo revive solo, y no queda huérfano si se reinicia el MCP.
    # (2026-09-16) El servidor de Genesis corría SIN NINGUNA clave de proveedor en su
    # entorno: `listarModelos()` daba «sin clave» para todo y el asistente técnico no
    # tenía a quién preguntar. Se cargan como en el servicio de Telegram: el shell lee
    # ~/.hermes/.env y ~/.starseed/env y se convierte en el lanzador con exec.
    # (2026-11-05) Alex aprobó 3 GB para Genesis: con el techo de Node en la Mac de 8 GB (~2 GB) `next start`
    # caía «JavaScript heap out of memory» (6 veces ese día) y launchd lo revivía con la pantalla caída.
    "mando": (
        [
            "/bin/zsh",
            "-c",
            'set -a; [ -f "$HOME/.hermes/.env" ] && source "$HOME/.hermes/.env"; '
            '[ -f "$HOME/.starseed/env" ] && source "$HOME/.starseed/env"; set +a; '
            "exec %s --cwd %s --env STARSEED_MANDO=1 --env STARSEED_LOCAL=1 --env NODE_OPTIONS=--max-old-space-size=3072 "
            "-- /opt/homebrew/bin/npx next start -p 9002" % (" ".join(LANZ), RAIZ),
        ],
        "/tmp/starseed-mando.log",
        True,
    ),
    # (2026-09-22) Genesis se sirve con `next start`, o sea de un build compilado: editar
    # `src/` no cambiaba NADA de lo que se ve hasta que alguien corría `next build`. De ahí
    # los «todo sigue igual» de Alex delante de arreglos que ya estaban en el disco. Esto
    # compila solo cuando las fuentes de la pantalla cambian, con el turno de la máquina
    # (para no pelear RAM con los agentes) y reinicia Genesis al acabar.
    "reconstruir": (
        [PY3, P("reconstruir_mando.py")],
        "/tmp/starseed-reconstruir.log",
        True,
    ),
    # (2026-09-22) Alex: «todos los medidores y todos los procesos activos deben ser
    # analizados por los directores verificadores en todo el tiempo y solucionar cualquier
    # situación automáticamente». Los directores que había vigilaban cada uno su parcela;
    # ninguno miraba el TABLERO. Esa noche el orquestador estuvo 123 minutos parado en una
    # puerta de aprobación y los medidores lo enseñaban sin que nadie los leyera.
    "vigia": ([PY3, P("vigia_medidores.py")], "/tmp/starseed-vigia.log", True),
    # (2026-10-07) Director de producción y publicación: con el interruptor «Autopublicación»
    # de Genesis encendido, lleva main a producción tras análisis, pruebas, CI y verificación
    # (`autopublicar.py`, una pasada cada 5 min). Apagado, solo informa.
    "produccion": ([PY3, P("autopublicar.py"), "--bucle"], "/tmp/starseed-produccion.log", True),
    # PRB1111W (2026-11-12) Director de pruebas: sigue cada versión `0.5.1-prueba.N` hasta que está publicada, la anuncia una vez y
    # atiende las peticiones de Genesis (compilar, cancelar, reintentar, republicar, pedir arreglo, abrir la app). Una pasada por
    # minuto en un proceso nuevo; sin peticiones ni compilación en marcha no hace ninguna llamada de red. Pausa:
    # `director_pruebas.py pausar "motivo"`. Contrato: architecture/centro-versiones-1105.md §11.
    "pruebas": ([PY3, P("director_pruebas.py"), "--bucle"], "/tmp/starseed-pruebas.log", True),
    # (2026-10-10) Revisor automático de bloqueadas (OPB1011, `architecture/ninguna-tarea-se-desperdicia.md`):
    # cada 5 min transforma cada tarea quieta —reordena, reintenta sin gastar intento lo que falló
    # por el medio, reescribe con el contexto de hoy, divide, fusiona, cierra lo que main ya tiene— y
    # solo pregunta a Alex lo que es suyo. Un solo revisor por máquina (flock).
    "revisor": ([PY3, "-u", P("revisor_bloqueadas.py"), "--bucle"], "/tmp/starseed-revisor-bloqueadas.log", True),
    # (2026-10-08) Director de diseño (Ola 1005D, DIS1005E): brief al entrar cada
    # tarea de interfaz, verificación al integrar y aprendizaje, con informe horario
    # al Chat Director. Envuelto en lanzador-tcc.py como el resto de directores.
    "diseno": (
        LANZ + ["--", PY3, P("director-diseno.py")],
        "/tmp/starseed-diseno.log",
        True,
    ),
    # (2026-10-05) Pantalla siempre encendida (Ola 1005P, PA1005C): mantiene un
    # `caffeinate -dim` ligado a su propio proceso y declara al usuario activo cada 50 s,
    # según ~/.starseed/pantalla.json (encendida por defecto). Genesis lo lee con
    # `launchctl list com.starseed.pantalla` (pantalla-config.ts). Instalado a mano esa
    # noche y vivo; aquí queda para que una reinstalación lo vuelva a poner.
    "pantalla": ([PY3, P("mantener_pantalla.py")], "/tmp/starseed-pantalla.log", True),
    # (2026-10-04) Chat Director (Ola 1004): el cartero lee chat.jsonl y entrega
    # cada mensaje a los canales pedidos (claude-mac, hermes, telegram, chatgpt,
    # bandejas). `director_chat.py` tacha las claves antes de escribir.
    "cartero": ([PY3, P("cartero_director.py")], "/tmp/starseed-cartero.log", True),
    # (2026-09-22) Voz en tiempo real de Astraura (Supertonic 3, 127.0.0.1:4460): la voz de
    # las conversaciones, 4 veces más rápida que el tiempo real en esta Mac, con una voz fija.
    # Corre en su propio entorno (~/.starseed/astraura-voice/rt-venv) y lleva la concesión de
    # conversación que da prioridad a la voz y a BitNet sobre el enjambre.
    "voz-rt": (
        LANZ
        + [
            "--",
            os.path.join(
                HOME, ".starseed", "astraura-voice", "rt-venv", "bin", "python"
            ),
            "-u",
            os.path.join(RAIZ, "native", "astraura-voice", "conversacion", "voz_rt.py"),
        ],
        "/tmp/starseed-voz-rt.log",
        True,
    ),
    "laya": (
        LANZ
        + [
            "--",
            "/opt/homebrew/bin/node",
            os.path.join(RAIZ, "native", "laya", "servidor-laya.mjs"),
        ],
        "/tmp/starseed-laya.log",
        True,
    ),
    "hyperframes": (
        LANZ + ["--", NODE, SERVIDOR_HYPERFRAMES],
        "/tmp/starseed-hyperframes.log",
        True,
    ),
    "flujos": (
        [PY3, P("flujos/servicio.py")],
        "/tmp/starseed-flujos.log",
        True,
    ),
    # (2026-10-10) MetaGenesis desde cualquier neurona: puerta solo /api/mando en :9012 +
    # túnel de cloudflared + URL y latido en la tabla `metagenesis_motor` (solo miembros).
    # python3 directo (tiene el permiso de disco). SOP: architecture/metagenesis-remoto-tunel.md
    "tunel-metagenesis": (
        [PY3, "-u", P("tunel_metagenesis.py")],
        "/tmp/starseed-tunel-metagenesis.log",
        True,
    ),
    # (2026-10-28, Ola 1016M · VGM1016E) Vigía de modelos y versiones: una pasada al día
    # (04:10 en la Mac; el A1 tiene su propio timer a las 04:20). Sustituye al viejo
    # `explorador_modelos.py` (pedía los 10 de más «me gusta» de siempre) y recorre todas
    # las áreas de config/vigia-areas.json. python3 absoluto + lanzador-tcc.py como los
    # demás; el guion comprueba el estado antes de repetir la pasada (§6).
    "vigia-modelos": (
        [PY3, P("vigia_modelos.py")],
        "/tmp/starseed-vigia-modelos.log",
        True,
    ),
    "explorador-imagenes": (
        [PY3, P("imagenes/explorador_modelos.py")],
        "/tmp/starseed-explorador-imagenes.log",
        True,
    ),
}

# GEN1113B (2026-11-13) Chats de Genesis en Astraura: espejo del chat de dirección hacia la puerta de datos del A1
# y las entradas escritas desde la web (architecture/astraura-chats-genesis.md §5.2). Solo se instala si se nombra
# (STARSEED_SOLO=genesis-chats) o si la ficha de la Mac ya está en ~/.starseed/env: lo enciende la dirección cuando
# Alex lo aprueba, nunca una reinstalación general. python3 directo (tiene el permiso de disco).
def _ficha_genesis_mac():
    try:
        with open(os.path.join(HOME, ".starseed", "env"), encoding="utf-8") as f:
            return any(l.strip().removeprefix("export ").strip().startswith("STARSEED_PUERTA_FICHA_GENESIS_MAC=") for l in f)
    except OSError:
        return False


if "genesis-chats" in {n.strip() for n in os.environ.get("STARSEED_SOLO", "").split(",")} or _ficha_genesis_mac():
    SERVICIOS["genesis-chats"] = ([PY3, "-u", P("genesis_chats_puerta.py")], "/tmp/starseed-genesis-chats.log", True)
# /GEN1113B

# GEN1114C (2026-11-13) Túneles de Cloudflare hacia la Mac: SOLO si se piden expresamente.
# Alex apagó `com.starseed.mando.tunel` esa noche y una reinstalación general lo volvía a cargar (hecho de
# operaciones 2; contrato astraura-chats-identidad-firma.md §3.11.11, D17): por esos túneles se llega a la Mac sin
# la firma de un aparato. Pedirlo: STARSEED_SOLO lo nombra (`mando-tunel`) o STARSEED_TUNEL_MANDO=1. Sin pedirlo,
# no se carga, y si ya está cargado se dice sin tocarlo. (GEN1114INT: `tunel-metagenesis` NO entra en esta regla
# por decisión de Alex; ver el bloque GEN1114INT de abajo.)
TUNELES_A_LA_MAC = {
    "mando-tunel": ("com.starseed.mando.tunel", "STARSEED_TUNEL_MANDO"),
    "tunel-metagenesis": ("com.starseed.tunel-metagenesis", "STARSEED_TUNEL_METAGENESIS"),
}


def tunel_pedido(nombre, entorno=None):
    """¿Se pidió expresamente instalar ese túnel? Solo por nombre en STARSEED_SOLO o con su variable a 1."""
    entorno = os.environ if entorno is None else entorno
    solo = {n.strip() for n in entorno.get("STARSEED_SOLO", "").split(",") if n.strip()}
    return nombre in solo or entorno.get(TUNELES_A_LA_MAC[nombre][1], "").strip() == "1"


def avisar_tunel_cargado(nombre):
    """Solo mira (`launchctl list <etiqueta>`): si está cargado lo dice; no lo descarga ni lo toca."""
    etiqueta = TUNELES_A_LA_MAC[nombre][0]
    try:
        cargado = subprocess.run(["launchctl", "list", etiqueta], capture_output=True).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False
    if cargado:
        print("  %-10s AVISO · sigue cargado en launchd y este instalador no lo toca. Para apagarlo: "
              "launchctl unload ~/Library/LaunchAgents/%s.plist" % (nombre, etiqueta))
    return cargado


# GEN1114INT (2026-11-13) DECISIÓN DE ALEX: `tunel-metagenesis` SIGUE ENCENDIDO por ahora (es como usa la sala de
# control desde otros aparatos hasta que la escritura firmada lo sustituya). Una ejecución normal lo instala y lo
# carga, como antes de GEN1114C. Riesgo que queda (contrato §3.11.11 y §14.6): por ese túnel se llega a /api/mando de
# la Mac sin la firma de un aparato. Para dejarlo fuera de una ejecución: STARSEED_TUNEL_METAGENESIS=0.
# Solo el túnel viejo (`com.starseed.mando.tunel`) sigue apagado salvo que se pida.
def tunel_metagenesis_excluido(entorno=None):
    entorno = os.environ if entorno is None else entorno
    return entorno.get("STARSEED_TUNEL_METAGENESIS", "").strip() == "0"


if tunel_metagenesis_excluido():
    SERVICIOS.pop("tunel-metagenesis")
# /GEN1114INT
# /GEN1114C

PLANTILLA = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>%(etiqueta)s</string>
  <key>ProgramArguments</key><array>
%(args)s
  </array>
  <key>RunAtLoad</key><true/>
  %(vivo)s
  <key>ThrottleInterval</key><integer>30</integer>
  <key>WorkingDirectory</key><string>%(raiz)s</string>
  <key>StandardOutPath</key><string>%(log)s</string>
  <key>StandardErrorPath</key><string>%(log)s</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>%(home)s/.local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>STARSEED_ROOT</key><string>%(raiz)s</string>
  </dict>
</dict></plist>
"""

esc = lambda t: t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


# (DIR1212R) macOS avisa «“python3” can run in the background» CADA VEZ que un servicio se vuelve a
# registrar (unload + load). Este instalador reescribía y recargaba el plist aunque no hubiera cambiado,
# y los directores lo llaman para revivir servicios: el 12-12 salieron decenas de avisos en una tarde.
# Ahora un plist que no cambió y cuyo servicio sigue cargado se reinicia con `kickstart -k`, que no lo
# vuelve a registrar; solo se hace unload + load si el plist cambió o el servicio no está cargado.
HUELLAS_SERVICIOS = os.path.join(os.path.expanduser("~"), ".starseed", "servicios-huellas.json")


def _huella_plist(ruta):
    import hashlib
    try:
        with open(ruta, "rb") as f:
            return hashlib.sha256(f.read()).hexdigest()
    except OSError:
        return ""


def _huellas_guardadas():
    import json
    try:
        with open(HUELLAS_SERVICIOS, encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _guardar_huella(etiqueta, huella):
    import json
    d = _huellas_guardadas()
    d[etiqueta] = huella
    try:
        os.makedirs(os.path.dirname(HUELLAS_SERVICIOS), exist_ok=True)
        tmp = "%s.%d.tmp" % (HUELLAS_SERVICIOS, os.getpid())
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        os.replace(tmp, HUELLAS_SERVICIOS)
    except OSError:
        pass


def hay_que_registrar(huella, guardada, cargado):
    """PURA. True si toca unload + load (plist nuevo o cambiado, o servicio sin cargar)."""
    return not (cargado and huella and huella == guardada)


def _cargar(etiqueta, ruta):
    """plutil + carga de un plist ya escrito, con su línea de estado. Sin registrar de nuevo si no cambió."""
    ok = subprocess.run(["plutil", "-lint", ruta], capture_output=True).returncode == 0
    huella = _huella_plist(ruta)
    destino = "gui/%d/%s" % (os.getuid(), etiqueta)
    cargado = subprocess.run(["launchctl", "print", destino], capture_output=True).returncode == 0
    if not hay_que_registrar(huella, _huellas_guardadas().get(etiqueta), cargado):
        r = subprocess.run(["launchctl", "kickstart", "-k", destino], capture_output=True, text=True)
        print("  %-10s plist %s · %s" % (etiqueta.split(".")[-1], "ok" if ok else "INVÁLIDO",
              "reiniciado sin registrar de nuevo" if r.returncode == 0 else (r.stderr.strip()[:50] or "error")))
        return
    subprocess.run(["launchctl", "unload", ruta], capture_output=True)
    r = subprocess.run(["launchctl", "load", ruta], capture_output=True, text=True)
    if r.returncode == 0:
        _guardar_huella(etiqueta, huella)
    print(
        "  %-10s plist %s · %s"
        % (
            etiqueta.split(".")[-1],
            "ok" if ok else "INVÁLIDO",
            "cargado" if r.returncode == 0 else (r.stderr.strip()[:50] or "error"),
        )
    )


# (MAC0101A, 01-01-2027) Arranque escalonado: tras encender, la Mac de 8 GB arrancaba de golpe ~40 servicios y se
# ahogaba (carga > 300, tres reinicios solos). Los que no hacen falta en el primer minuto esperan su ranura
# (60 s + 20 s × ranura desde el encendido) con `arranque_escalonado.py`, que luego hace exec del programa.
# Sin ranura arrancan ya: la guardia de memoria, Genesis (mando), el vigilante y el túnel de MetaGenesis.
# `STARSEED_ESCALON=0` en el entorno del servicio, o quitar la etiqueta de aquí, lo desactiva.
ESCALON = {
    "com.starseed.telegram": 0, "com.starseed.tokens": 1, "com.starseed.eco": 1, "com.starseed.director": 2,
    "com.starseed.cartero": 3, "com.starseed.freellmapi": 3, "com.starseed.revisor": 4, "com.starseed.vigia": 5,
    "com.starseed.flujos": 6, "com.starseed.astraura.tunnel": 6, "com.starseed.pantalla": 7,
    "com.starseed.laya": 8, "com.starseed.voz-rt": 9, "com.starseed.diseno": 10, "com.starseed.pruebas": 11,
    "com.starseed.produccion": 12, "com.starseed.reconstruir": 13, "com.starseed.hyperframes": 14,
}


def con_escalon(etiqueta, orden):
    """La orden con el envoltorio de arranque escalonado delante, si la etiqueta tiene ranura."""
    if etiqueta not in ESCALON:
        return list(orden)
    return [PY3, P("arranque_escalonado.py"), str(ESCALON[etiqueta]), "--"] + list(orden)


def instalar(etiqueta, orden, log, siempre):
    orden = con_escalon(etiqueta, orden)
    ruta = os.path.join(AG, etiqueta + ".plist")
    texto = PLANTILLA % {
        "etiqueta": etiqueta,
        "raiz": RAIZ,
        "log": log,
        "home": HOME,
        "args": "\n".join("    <string>%s</string>" % esc(a) for a in orden),
        "vivo": "<key>KeepAlive</key><true/>"
        if siempre
        else "<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>",
    }
    try:
        with open(ruta) as f:
            igual = f.read() == texto
    except OSError:
        igual = False
    if not igual:  # (DIR1212R) no se reescribe un plist idéntico: macOS lo tomaría por un servicio nuevo
        with open(ruta, "w") as f:
            f.write(texto)
    _cargar(etiqueta, ruta)


# (2026-10-24, Ola 1024I · IMG1024E; era IMN1021Eb, que el enjambre nunca terminó) Servicios que corren
# CADA N segundos (StartInterval, sin KeepAlive), escritos aquí mismo con las rutas de esta instalación.
#   «autodesarrollo»: el director de autodesarrollo (`director_autodesarrollo.py ciclo`, contrato
#   architecture/imaginacion-autodesarrollo.md §5 y Ola 1024I) cada 15 min: imagina cuando toca, recoge las
#   propuestas libres de los agentes, aplica el automático (alta y crítica nunca solas) y encarga las
#   reimaginaciones. Su propio cerrojo evita dos ciclos a la vez.
#   · lanzador-tcc.py de padre y python3 por ruta absoluta (las dos reglas de la cabecera).
#   · ProcessType «Standard» y no «Background»: lo que lanza (la imaginación diaria, `suenos.py lanzar` y el
#     orquestador que este arranca) hereda el papel del servicio, y en Background macOS le ahoga CPU y disco
#     (el oído pasó de 15 s a 186 s así). AbandonProcessGroup: al acabar cada ciclo, launchd no mata lo lanzado.
# nombre -> (orden, log, cada_s, ProcessType)
CADA = {
    "autodesarrollo": (
        LANZ + ["--", PY3, "-u", P("director_autodesarrollo.py"), "ciclo"],
        "/tmp/starseed-autodesarrollo.log",
        900,
        "Standard",
    ),
    #   «usb-viva» (USV1223A, architecture/usb-viva.md): al conectar cualquier disco y cada 30 min pone al día los
    #   respaldos de la USB StarSeed Viva. Sin ella conectada sale en un segundo. Solo: STARSEED_SOLO=usb-viva.
    "usb-viva": (
        LANZ + ["--", PY3, "-u", P("usb_viva.py"), "pasada"],
        "/tmp/starseed-usb-viva.log",
        1800,
        "Standard",
    ),
}
#: De los anteriores, los que además arrancan en cuanto se conecta un disco (StartOnMount de launchd).
AL_CONECTAR = {"usb-viva"}

PLANTILLA_CADA = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>%(etiqueta)s</string>
  <key>ProgramArguments</key><array>
%(args)s
  </array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>%(cada)d</integer>%(al_conectar)s
  <key>ProcessType</key><string>%(tipo)s</string>
  <key>AbandonProcessGroup</key><true/>
  <key>WorkingDirectory</key><string>%(raiz)s</string>
  <key>StandardOutPath</key><string>%(log)s</string>
  <key>StandardErrorPath</key><string>%(log)s</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>%(home)s/.local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>STARSEED_ROOT</key><string>%(raiz)s</string>
  </dict>
</dict></plist>
"""


def instalar_cada(etiqueta, orden, log, cada_s, tipo):
    ruta = os.path.join(AG, etiqueta + ".plist")
    with open(ruta, "w") as f:
        f.write(
            PLANTILLA_CADA
            % {
                "etiqueta": etiqueta,
                "raiz": RAIZ,
                "log": log,
                "home": HOME,
                "cada": int(cada_s),
                "tipo": tipo,
                "al_conectar": "\n  <key>StartOnMount</key><true/>" if etiqueta.split(".")[-1] in AL_CONECTAR else "",
                "args": "\n".join("    <string>%s</string>" % esc(a) for a in orden),
            }
        )
    _cargar(etiqueta, ruta)


# (2026-10-28, Ola 1016M · VGM1016E) Servicios de CALENDARIO: hora fija al día, no cada N s.
# Sin RunAtLoad ni KeepAlive a propósito: reinstalar el servicio no dispara una pasada extra,
# y el propio guion se niega a repetir si la última tiene menos de 20 h. Las claves `Hour` y
# `Minute` son hora local de la Mac, como el resto de StartCalendarInterval de launchd.
# nombre -> {"Hour": h, "Minute": m}
CALENDARIO = {"vigia-modelos": {"Hour": 4, "Minute": 10}, "explorador-imagenes": {"Hour": 3, "Minute": 0}}

PLANTILLA_CALENDARIO = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>%(etiqueta)s</string>
  <key>ProgramArguments</key><array>
%(args)s
  </array>
  <key>StartCalendarInterval</key><dict>
    <key>Hour</key><integer>%(hora)d</integer>
    <key>Minute</key><integer>%(minuto)d</integer>
  </dict>
  <key>ProcessType</key><string>Standard</string>
  <key>AbandonProcessGroup</key><true/>
  <key>WorkingDirectory</key><string>%(raiz)s</string>
  <key>StandardOutPath</key><string>%(log)s</string>
  <key>StandardErrorPath</key><string>%(log)s</string>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>%(home)s/.local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>STARSEED_ROOT</key><string>%(raiz)s</string>
  </dict>
</dict></plist>
"""


def instalar_calendario(etiqueta, orden, log, cuando):
    """Escribe el plist de un servicio diario con StartCalendarInterval y lo carga."""
    ruta = os.path.join(AG, etiqueta + ".plist")
    with open(ruta, "w") as f:
        f.write(
            PLANTILLA_CALENDARIO
            % {
                "etiqueta": etiqueta,
                "raiz": RAIZ,
                "log": log,
                "home": HOME,
                "hora": int(cuando["Hour"]),
                "minuto": int(cuando["Minute"]),
                "args": "\n".join("    <string>%s</string>" % esc(a) for a in orden),
            }
        )
    _cargar(etiqueta, ruta)


# (2026-10-22) Servicios PERIÓDICOS (StartInterval, no KeepAlive): su plist vive en el repo con
# las rutas de la Mac de Alex y aquí solo se cambian por las de esta instalación.
#   «alta-nube» (Ola 1022C, ALT1022Ac): cada 15 min trae lo que dejaron las sesiones de Claude en
#   la nube y lanza otras con el crédito de sesiones en la nube (`alta-capacidad-nube.py ciclo`).
#   «medidores» (DIR1111N): cada 10 min recoge los medidores de crédito y, con ellos, la lectura de límites de
#   Claude (`limites-claude.json`). Su plist estaba en el repo pero ningún instalador lo cargaba: el servicio
#   no existía en la Mac y la lectura se paró (última buena 2026-11-06). Solo: STARSEED_SOLO=medidores.
PERIODICOS = {"alta-nube": P("com.starseed.alta-nube.plist"),
              "medidores": P("com.starseed.medidores.plist"),
              "flujo": os.path.join(RAIZ, "deploy", "launchd", "com.starseed.flujo.plist")}

# GEN1114C (2026-11-13) Catálogo de chats de Genesis: `genesis_canon.py subir` cuando cambia canon.json (WatchPaths)
# y cada 10 min. Solo se instala si se nombra (STARSEED_SOLO=genesis-canon) o si Alex ya sembró el registro
# (`genesis_canon.py descubrir --aplicar`) y la ficha de la Mac está en ~/.starseed/env: nunca lo enciende sola
# una reinstalación general antes de eso. Deshacer: launchctl unload del plist.
if "genesis-canon" in {n.strip() for n in os.environ.get("STARSEED_SOLO", "").split(",")} or (
        os.path.exists(os.path.join(HOME, ".starseed", "genesis-chats", "canon.json")) and _ficha_genesis_mac()):
    PERIODICOS["genesis-canon"] = P("com.starseed.genesis-canon.plist")
# /GEN1114C


def adaptar_plist(texto):
    """Las rutas de la Mac de Alex → las de esta instalación (raíz, python3 y HOME)."""
    return (
        texto.replace("/Users/alex/Documents/starseed-os-main", RAIZ)
        .replace("/opt/homebrew/bin/python3", PY3)
        .replace("/Users/alex/", HOME.rstrip("/") + "/")
    )


def instalar_periodico(etiqueta, fuente):
    ruta = os.path.join(AG, etiqueta + ".plist")
    with open(fuente, encoding="utf-8") as f:
        texto = adaptar_plist(f.read())
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(texto)
    os.makedirs(os.path.join(HOME, ".starseed"), exist_ok=True)
    _cargar(etiqueta, ruta)


# (2026-10-24) Chatterbox TTS local (VOZ1024C dejó servidor.py en 127.0.0.1:4505;
# SGO1024E lo arranca como servicio launchd). MISMO patrón que los demás servicios de
# voz: lanzador-tcc.py como padre, ruta absoluta del intérprete, ProcessType
# Interactive. Sólo se instala si el paquete «chatterbox» ya está en algún intérprete
# conocido; si no, no se instala y lo dice. Nunca descarga pesos: servidor.py fuerza
# HF_HUB_OFFLINE=1 y el plist lo declara también. Con STARSEED_CHATTERBOX_PY se fija
# el intérprete a probar (instalación fuera de los sitios de costumbre).
PLANTILLA_CHATTERBOX = os.path.join(
    RAIZ, "native", "astraura-voice", "chatterbox", "com.starseed.chatterbox.plist"
)


def chatterbox_instalado_en(py):
    """¿Puede ese intérprete importar chatterbox? find_spec no ejecuta el paquete."""
    print("  chatterbox   probando %s" % py)
    return (
        subprocess.run(
            [
                py,
                "-c",
                "import importlib.util,sys;"
                "sys.exit(0 if importlib.util.find_spec('chatterbox') else 1)",
            ],
            capture_output=True,
        ).returncode
        == 0
    )


def interprete_chatterbox():
    """Primera ruta absoluta con el paquete, o None si no hay ninguna."""
    extra = os.environ.get("STARSEED_CHATTERBOX_PY", "")
    if extra:
        # El que dice quien instala manda, pero igual se comprueba que tenga el paquete.
        rutas = [extra]
    else:
        rutas = [
            os.path.join(HOME, ".starseed", "astraura-voice", nombre, "bin", "python")
            for nombre in ("chatterbox-venv", "rt-venv")
        ]
        if os.path.isabs(PY3) and os.path.exists(PY3):
            rutas.append(PY3)
    for py in rutas:
        if os.path.exists(py) and chatterbox_instalado_en(py):
            return py
    return None


def instalar_chatterbox():
    """Instala com.starseed.chatterbox sólo si el paquete chatterbox está: si no, lo dice."""
    interp = interprete_chatterbox()
    if interp is None:
        print(
            "  chatterbox   OMITIDO · el paquete chatterbox no está instalado: "
            "pip install chatterbox-tts (el servicio nunca descarga pesos)"
        )
        return
    if not os.path.exists(PLANTILLA_CHATTERBOX):
        print("  chatterbox   OMITIDO · falta la plantilla %s" % PLANTILLA_CHATTERBOX)
        return
    with open(PLANTILLA_CHATTERBOX, encoding="utf-8") as f:
        texto = (
            f.read()
            .replace("__RAIZ__", RAIZ)
            .replace("__PYTHON__", PY3)  # padre: lanzador-tcc.py hereda el TCC
            .replace("__INTERPRETE__", interp)
            .replace("__HOME__", HOME.rstrip("/"))
        )
    ruta = os.path.join(AG, "com.starseed.chatterbox.plist")
    with open(ruta, "w", encoding="utf-8") as f:
        f.write(texto)
    ok = subprocess.run(["plutil", "-lint", ruta], capture_output=True).returncode == 0
    subprocess.run(["launchctl", "unload", ruta], capture_output=True)
    r = subprocess.run(["launchctl", "load", ruta], capture_output=True, text=True)
    print(
        "  %-10s plist %s · %s (intérprete: %s)"
        % (
            "chatterbox",
            "ok" if ok else "INVÁLIDO",
            "cargado" if r.returncode == 0 else (r.stderr.strip()[:50] or "error"),
            interp,
        )
    )


# (2026-10-31) Comprobaciones PURAS del arranque de HyperFrames: la versión de Node, la
# presencia de FFmpeg, la variable del navegador y el disco se reciben ya leídos, para poder
# probarlas sin procesos, sin red y sin tocar el disco de verdad.
def version_node(salida):
    """(mayor, menor, parche) de «v22.23.3», o None si no se entiende."""
    m = re.match(r"\s*v?(\d+)\.(\d+)\.(\d+)", str(salida or ""))
    return tuple(int(x) for x in m.groups()) if m else None


def node_suficiente(salida, minimo=NODE_MINIMO):
    v = version_node(salida)
    return bool(v and v[0] >= minimo)


def variable_entorno(texto, nombre):
    """Valor de CLAVE=valor en un archivo `entorno`; ignora comentarios y quita comillas."""
    for linea in str(texto or "").splitlines():
        limpia = linea.strip()
        if not limpia or limpia.startswith("#") or "=" not in limpia:
            continue
        clave, valor = limpia.split("=", 1)
        if clave.strip().replace("export ", "", 1).strip() != nombre:
            continue
        valor = valor.strip()
        if len(valor) >= 2 and valor[0] == valor[-1] and valor[0] in "\"'":
            valor = valor[1:-1]
        if valor:
            return valor
    return None


def motivo_sin_hyperframes(salida_node, hay_ffmpeg, texto_entorno, disco_gb=None, es_mac=False):
    """Motivo para NO arrancar el servicio, o None si puede arrancar."""
    if not node_suficiente(salida_node):
        return "hace falta Node 22 o superior"
    if not hay_ffmpeg:
        return "falta ffmpeg en el PATH"
    if not variable_entorno(texto_entorno, "HYPERFRAMES_BROWSER_PATH"):
        return "el archivo entorno no trae HYPERFRAMES_BROWSER_PATH (navegador headless)"
    if es_mac and disco_gb is not None and disco_gb < DISCO_MINIMO_GB:
        return "quedan menos de 2 GB libres en disco: la vista previa sí, el render no"
    return None


def _salida_node(node=None):
    try:
        r = subprocess.run([node or NODE, "-v"], capture_output=True, text=True, timeout=15)
        return r.stdout if r.returncode == 0 else ""
    except (OSError, subprocess.SubprocessError):
        return ""


def _hay_ffmpeg():
    return shutil.which("ffmpeg") is not None


def _texto_entorno(ruta=None):
    try:
        with open(ruta or ENTORNO_HYPERFRAMES, encoding="utf-8") as f:
            return f.read()
    except OSError:
        return ""


def _disco_libre_gb(ruta=None):
    try:
        return shutil.disk_usage(ruta or RAIZ).free / (1024 ** 3)
    except OSError:
        return None


def instalar_hyperframes():
    """Instala el servicio si esta neurona puede; si no, lo dice y no deja nada cargado."""
    texto = _texto_entorno()
    if not variable_entorno(texto, "HYPERFRAMES_BROWSER_PATH"):
        print("  hyperframes  OMITIDO · el archivo entorno no trae HYPERFRAMES_BROWSER_PATH (navegador headless)")
        return False
    motivo = motivo_sin_hyperframes(
        _salida_node(), _hay_ffmpeg(), texto, _disco_libre_gb(), ES_MAC
    )
    if motivo:
        print("  hyperframes  OMITIDO · %s" % motivo)
        return False
    orden, log, siempre = SERVICIOS["hyperframes"]
    instalar("com.starseed.hyperframes", orden, log, siempre)
    return True


# Reinstalar TODOS reinicia Genesis y los directores; con STARSEED_SOLO se toca solo lo nombrado.
SOLO = {n.strip() for n in os.environ.get("STARSEED_SOLO", "").split(",") if n.strip()}
if "chatterbox" in SOLO:
    instalar_chatterbox()
for nombre, (orden, log, siempre) in SERVICIOS.items():
    if SOLO and nombre not in SOLO:
        continue
    if nombre == "hyperframes":
        instalar_hyperframes()
        continue
    if nombre in CALENDARIO:
        instalar_calendario("com.starseed." + nombre, orden, log, CALENDARIO[nombre])
        continue
    instalar("com.starseed." + nombre, orden, log, siempre)
for nombre, fuente in PERIODICOS.items():
    if (SOLO and nombre not in SOLO) or not os.path.exists(fuente):
        continue
    instalar_periodico("com.starseed." + nombre, fuente)
for nombre, (orden, log, cada_s, tipo) in CADA.items():
    if SOLO and nombre not in SOLO:
        continue
    instalar_cada("com.starseed." + nombre, orden, log, cada_s, tipo)

# GEN1114C (2026-11-13) El túnel de Genesis (era incondicional más abajo; hecho de operaciones 2). Mismo guion y
# mismo plist que antes, pero solo con STARSEED_SOLO=mando-tunel o STARSEED_TUNEL_MANDO=1. En una ejecución normal
# no se carga; si lo encuentra cargado, lo dice y no lo toca (igual para tunel-metagenesis).
# (2026-09-17) Hacia :9002; su guion vuelve enseguida si ya hay túnel vivo; launchd lo relanza cada 5 min y, si la
# URL cambia, tunel-mando.sh la guarda en ~/.starseed/tunel-mando.json (nunca en el repo).
TUNEL_MANDO = P("tunel-mando.sh")
if tunel_pedido("mando-tunel"):
    if os.path.exists(TUNEL_MANDO):
        instalar(
            "com.starseed.mando.tunel",
            LANZ + ["--", "/bin/bash", TUNEL_MANDO],
            os.path.expanduser("~/.starseed/tunel-mando.log"),
            True,
        )
    else:
        print("  mando-tunel OMITIDO · falta %s" % TUNEL_MANDO)
elif not SOLO:
    print("  mando-tunel OMITIDO · solo se instala si se pide (STARSEED_SOLO=mando-tunel o STARSEED_TUNEL_MANDO=1)")
    avisar_tunel_cargado("mando-tunel")
if not SOLO and tunel_metagenesis_excluido():          # GEN1114INT: solo si se excluye a mano
    print("  tunel-metagenesis OMITIDO · STARSEED_TUNEL_METAGENESIS=0 (por defecto se instala: decisión de Alex)")
    avisar_tunel_cargado("tunel-metagenesis")
# /GEN1114C
if SOLO:
    sys.exit(0)

# El túnel de Astraura vive en otra carpeta y con su propio bash: mismo TCC, mismo
# envoltorio. Sólo se toca si el guion sigue estando donde dice su plist.
TUNEL = "/Users/alex/Documents/IA 1.58 bit/tunnel_monitor.sh"
if os.path.exists(TUNEL):
    instalar(
        "com.starseed.astraura.tunnel",
        LANZ + ["--", "/bin/bash", TUNEL],
        "/tmp/astraura_tunnel.log",
        True,
    )

# GEN1114C: el túnel de Genesis (com.starseed.mando.tunel) ya no se instala aquí sin pedirlo; ver el bloque
# GEN1114C de arriba, antes de `if SOLO`.

# (2026-09-19) FreeLLMAPI: pasarela unificada OpenAI-compatible en :3001 que
# reparte entre los proveedores gratuitos con las claves que ya tenemos. Pedida
# por Alex para «todos los IDE y Genesis». Las claves se le pasan en
# memoria al arrancar (freellmapi-lanzar.sh), nunca en un archivo nuevo.
FREELLMAPI = os.path.expanduser("~/.starseed/herramientas/freellmapi-lanzar.sh")
if os.path.exists(FREELLMAPI):
    instalar(
        "com.starseed.freellmapi",
        LANZ + ["--", "/bin/bash", FREELLMAPI],
        os.path.expanduser("~/.starseed/freellmapi.log"),
        True,
    )

print(
    "\nlaunchd los mantiene vivos aunque se reinicie el MCP, se cierre la terminal o se"
)
print("apague la Mac. Vuelve a ejecutar esto cada vez que toques un guion del puente.")
