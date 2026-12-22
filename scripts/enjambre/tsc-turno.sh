#!/usr/bin/env bash
# tsc-turno.sh — un solo `tsc` a la vez en TODA la máquina (2026-09-07, Ola 261).
#
# Por qué existe (verificado 2026-09-06, contenedor 2 CPU / 7 GB): tres tsc simultáneos
# (la puerta del orquestador + uno por agente que corría `npx tsc` por su cuenta) pusieron
# la máquina a 6,4 GB y load 21, con los logs congelados 15 min. Los agentes ya no ejecutan
# `npx tsc` suelto: pasan por este script, que comparte el MISMO cerrojo-directorio
# (~/.starseed/cerrojos/pesado.lock) que usa el orquestador.
#
# Diseño seguro (fallos del intento anterior, rama rechazada ola/P6):
#   (a) `set -e` mataba el script si tsc fallaba y el cerrojo quedaba para siempre;
#       aquí NO hay -e: se captura rc=$? y el cerrojo se libera SIEMPRE con `trap`.
#   (b) la caché usaba `git ls-files` (solo archivos rastreados) y un archivo nuevo sin
#       `git add` daba un falso «sin cambios»; ahora se usa `-co` (incluye sin rastrear).
#
# Portable a macOS bash 3.2: sin mapfile, sin ${var,,}, sin declare -A.
set -uo pipefail

CERROJOS="$HOME/.starseed/cerrojos"
LOCK="$CERROJOS/pesado.lock"
ESPERA_S=${STARSEED_TSC_ESPERA_S:-5}
MAX_ESPERA_S=${STARSEED_TSC_MAX_ESPERA_S:-1200}      # 20 min esperando el turno; luego se cede, nunca se fuerza
MAX_EDAD_CERROJO_S=1800 # 30 min: un cerrojo más viejo cuenta como huérfano
RC=0

# Node que pide el repo (2026-09-14). `engines` dice 22.x y `.nvmrc` dice 22, pero el primer
# `node` del PATH de esta Mac es v20.17 y los shells no interactivos no cargan nvm. jsdom y su
# cadena de CSS exigen >= 20.19: con 20.17 el entorno de pruebas muere al montarse y `vitest`
# resume «passed» saliendo con código 1. No se clava versión: se coge la más alta instalada de
# la serie de .nvmrc, y si no hay ninguna se sigue con el PATH de siempre.
_raiz_repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
_serie="$(cat "$_raiz_repo/.nvmrc" 2>/dev/null | tr -d 'v \n' | cut -d. -f1)"
[ -n "$_serie" ] || _serie=22
for _v in $(ls -1 "$HOME/.nvm/versions/node" 2>/dev/null | grep "^v$_serie\." | sort -t. -k1,1V -k2,2n -k3,3n -r); do
    if [ -x "$HOME/.nvm/versions/node/$_v/bin/node" ]; then
        export PATH="$HOME/.nvm/versions/node/$_v/bin:$PATH"
        break
    fi
done

mkdir -p "$CERROJOS"

# (RON1112C) Ronda de aparatos: mientras haya una, NO empieza ningún tsc (el que ya corre sigue). `ronda.py activa`:
# código 0 = hay ronda (esperar), 1 = no hay; sin python3 o sin ronda.py se deja pasar. Esperarla no gasta el plazo
# de MAX_ESPERA_S ni el de MAX_TSC_S: ambos empiezan cuando por fin hay turno y no hay ronda.
RONDA_PY=""
for _c in "${STARSEED_RONDA_PY:-}" "$_raiz_repo/scripts/puente/ronda.py" "$HOME/Documents/starseed-os-main/scripts/puente/ronda.py"; do
    if [ -n "$_c" ] && [ -f "$_c" ]; then RONDA_PY="$_c"; break; fi
done
_ronda_activa() {
    [ -n "$RONDA_PY" ] || return 1
    python3 "$RONDA_PY" activa >/dev/null 2>&1
}

# md5sum solo existe en Linux; en macOS hay `md5 -q` con el mismo resultado.
_hasher() {
    if command -v md5sum >/dev/null 2>&1; then md5sum; else md5 -q; fi
}

# Extrae la primera columna (el hash) tanto de `md5sum` («hash  fichero») como de `md5 -q`.
_primer_campo() { cut -d' ' -f1; }

# Limpieza de huérfanos: si el cerrojo existe pero su dueño ya no vive (`kill -0` falla)
# o tiene más de 30 min, se elimina anotando el motivo. Sin esto, un tsc matado a la
# fuerza deja el cerrojo puesto y TODAS las olas se quedan esperando eternamente.
_limpiar_huerfano() {
    [ -d "$LOCK" ] || return 0
    local pid ep ahora motivo=""
    pid=$(cut -d' ' -f1 "$LOCK/dueno" 2>/dev/null)
    ep=$(cut -d' ' -f2 "$LOCK/dueno" 2>/dev/null)
    ahora=$(date +%s)
    case "${pid:-x}" in
        ''|*[!0-9]*) motivo="dueño ilegible" ;;
        *)
            if ! kill -0 "$pid" 2>/dev/null; then
                motivo="dueño muerto (pid $pid)"
            elif [ -n "${ep:-}" ] && [ $(( ahora - ep )) -gt $MAX_EDAD_CERROJO_S ]; then
                motivo="más de 30 min de antigüedad (pid $pid)"
            fi ;;
    esac
    if [ -n "$motivo" ]; then
        echo "cerrojo huérfano eliminado: $motivo" >&2
        rm -rf "$LOCK"
    fi
}

# Adquirir el turno: mkdir es la única operación atómica de «uno gana» que sirve igual
# en Linux y en macOS. Si el archivo `dueno` no se llegó a escribir (crash entre mkdir y
# la escritura), la propia limpieza de huérfanos lo recoge en la siguiente vuelta.
# (2026-10-11) Sin agente que lea el resultado: el shell que nos lanzó quedó huérfano (su
# padre es init/launchd) porque el agente murió o lo cortaron. Medido: un tsc-turno de un
# agente muerto esperó 20 min, «forzó el turno» y compiló a la vez que la puerta del
# orquestador → dos tsc de ~3,5 GB en la Mac de 8 GB y el gobernador bajó un trabajador.
_sin_quien_espere() {
    [ "${PPID:-1}" = "1" ] && return 1   # lanzado directamente por launchd/systemd: sí espera alguien
    # (SUP0411G, 2026-11-04) $PPID es el padre de cuando arrancamos: bash no lo cambia si ese padre
    # muere y nos adopta init (o un subreaper). Si el padre de AHORA ya no es aquel, quien nos lanzó
    # murió y nadie leerá el resultado. Medido el 04-11: el orquestador cortó a un agente colgado, el
    # shell de su herramienta murió con él y su tsc siguió 23 min con 3,6 GB, la Mac a carga 120.
    local padre_ahora
    padre_ahora=$(ps -o ppid= -p "$$" 2>/dev/null | tr -d ' ')
    [ -n "$padre_ahora" ] && [ "$padre_ahora" != "$PPID" ] && return 0
    [ "$(ps -o ppid= -p "$PPID" 2>/dev/null | tr -d ' ')" = "1" ] || return 1
    # (SUP0111J) Solo cuenta un SHELL envoltorio adoptado por init (el `zsh -c '… | tail -40'` de la
    # herramienta del agente): un pytest, un orquestador o un guion lanzados con nohup también tienen
    # ppid 1 y sí leen el resultado (medido: el pytest de scripts/enjambre lanzado con nohup).
    local nombre
    nombre=$(ps -o comm= -p "$PPID" 2>/dev/null | tr -d ' ')
    case "${nombre##*/}" in
        sh|-sh|bash|-bash|zsh|-zsh|dash|-dash|ksh|-ksh) return 0 ;;
        *) return 1 ;;
    esac
}

# 75 = EX_TEMPFAIL: «no compilé», que no es ni verde ni rojo.
_no_compilo() {
    echo "tsc-turno: NO compilé — $1. La puerta del orquestador corre tsc al terminar tu escritura; sigue sin él." >&2
    exit 75
}

_tomar_cerrojo() {
    local t0
    # Compatibilidad: versiones viejas del orquestador usaban un ARCHIVO pesado.lock
    # (flock); un archivo aquí rompería mkdir para siempre, así que se descarta.
    [ -f "$LOCK" ] && rm -f "$LOCK"
    t0=$(date +%s)
    while :; do
        if _ronda_activa; then
            _sin_quien_espere && _no_compilo "el agente que me pidió compilar ya no existe"
            if [ -z "${_aviso_ronda:-}" ]; then
                echo "tsc-turno: espero, hay una ronda de aparatos activa (no empieza nada pesado)" >&2
                _aviso_ronda=1
            fi
            t0=$(date +%s)
            sleep 20
            continue
        fi
        _limpiar_huerfano
        if mkdir "$LOCK" 2>/dev/null; then
            printf '%s %s\n' "$$" "$(date +%s)" > "$LOCK/dueno"
            return 0
        fi
        _sin_quien_espere && _no_compilo "el agente que me pidió compilar ya no existe"
        # (2026-10-11) Antes, a los 20 min se FORZABA el turno borrando el cerrojo de un dueño
        # VIVO (la puerta del orquestador compilando): dos tsc a la vez. Un dueño muerto o un
        # cerrojo de más de 30 min ya los recoge `_limpiar_huerfano`; con un dueño vivo, se cede.
        if [ $(( $(date +%s) - t0 )) -ge $MAX_ESPERA_S ]; then
            _no_compilo "$(( MAX_ESPERA_S / 60 )) min sin turno: la Mac está compilando otra cosa"
        fi
        sleep "$ESPERA_S"
    done
}

# Liberación segura: solo se borra el directorio si el `dueno` registrado es ESTE pid —
# si nuestro turno expiró y otro ya ganó el cerrojo, no se lo quitamos.
_liberar() {
    local pid
    pid=$(cut -d' ' -f1 "$LOCK/dueno" 2>/dev/null || true)
    if [ "${pid:-}" = "$$" ]; then rm -rf "$LOCK"; fi
}
# (SUP0111J, 2026-11-01) El tsc que lanzamos no vive más que su turno ni sin quien lo espere.
# Medido el 31-10 en la Mac de 8 GB: el agente que lanzó un tsc-turno a las 20:41 murió, su shell
# quedó adoptado por launchd y el tsc siguió 3 h (4,6 GB, casi todo en swap). A los 30 min su
# cerrojo ya contaba como huérfano y la puerta del orquestador compiló a la vez: dos tsc, 10 GB
# de swap y Genesis sin contestar. Ahora tsc corre en segundo plano y se vigila cada segundo: si
# pasa del plazo (el de un cerrojo huérfano) o ya nadie leerá el resultado, se corta su árbol
# (npx → node tsc) y se sale con 75 («no compilé»), sin tocar la caché.
MAX_TSC_S=${STARSEED_TSC_MAX_S:-$MAX_EDAD_CERROJO_S}
VIGILA_S=${STARSEED_TSC_VIGILA_S:-10}   # cada cuánto se mira si queda quién espere (usa `ps`)
case "$MAX_TSC_S" in ''|*[!0-9]*) MAX_TSC_S=$MAX_EDAD_CERROJO_S ;; esac
case "$VIGILA_S" in ''|*[!0-9]*|0) VIGILA_S=10 ;; esac
TSC_PID=""

# Los pids del árbol de $1, él incluido, hijos antes que padres.
_arbol() {
    local p
    for p in $(pgrep -P "$1" 2>/dev/null); do _arbol "$p"; done
    echo "$1"
}

_parar_tsc() {
    [ -n "${TSC_PID:-}" ] || return 0
    local pids p i=0
    pids=$(_arbol "$TSC_PID")
    for p in $pids; do kill -TERM "$p" 2>/dev/null; done
    while kill -0 "$TSC_PID" 2>/dev/null && [ $i -lt 10 ]; do sleep 1; i=$((i + 1)); done
    for p in $pids; do kill -0 "$p" 2>/dev/null && kill -KILL "$p" 2>/dev/null; done
    wait "$TSC_PID" 2>/dev/null
    TSC_PID=""
}

trap '_parar_tsc; _liberar' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Hash de cambios: contenido de todos los .ts/.tsx/tsconfig, rastreados O NO (`-co`),
# para que un archivo nuevo sin `git add` también invalide la caché en verde.
_hash_cambios() {
    # xargs no hereda funciones del shell: se resuelve el binario concreto primero.
    local cmd qf
    if command -v md5sum >/dev/null 2>&1; then cmd="md5sum"; qf=""; else cmd="md5"; qf="-q"; fi
    git ls-files -z -co --exclude-standard -- '*.ts' '*.tsx' 'tsconfig*.json' 2>/dev/null \
        | xargs -0 "$cmd" $qf 2>/dev/null | "$cmd" $qf | cut -d' ' -f1
}

# Fichero de caché POR REPO, fuera del árbol (nada de tocar .gitignore).
_cache_repo() {
    printf '%s/tsc-cache-%s' "$CERROJOS" "$(printf '%s' "$PWD" | _hasher | _primer_campo)"
}

_tomar_cerrojo

CACHE="$(_cache_repo)"
HASH_AHORA="$(_hash_cambios)"
CACHE_HASH=""
CACHE_RC=""
if [ -f "$CACHE" ]; then
    CACHE_HASH=$(sed -n '1p' "$CACHE" 2>/dev/null || true)
    CACHE_RC=$(sed -n '2p' "$CACHE" 2>/dev/null || true)
fi

if [ -n "$HASH_AHORA" ] && [ "$HASH_AHORA" = "${CACHE_HASH:-}" ] && [ "${CACHE_RC:-}" = "0" ]; then
    echo "tsc: sin cambios desde la última pasada en verde"
    exit 0
fi

# (SUP0711D, 2026-11-07) Sin sitio para la swap no se compila el proyecto entero. En la Mac de 8 GB
# cada tsc de agente sube a 4–4,7 GB y macOS crea archivos de swap de 1 GB en el disco del sistema:
# el 07-11 uno solo bajó el disco de 6,3 a 2,9 GB libres en tres minutos (17:37–17:40) y, por la
# mañana, con tres agentes, de 4,3 a 2,8 GB. Por debajo del mínimo no se compila: la puerta del
# orquestador (GitHub o el A1) corre tsc al terminar la escritura. 0 lo apaga; fuera de macOS no hay
# mínimo salvo que se pida (la swap de Linux no crece sobre el disco). Sin lectura del disco, se compila.
case "$(uname -s 2>/dev/null)" in Darwin) DISCO_MIN_DEF=5120 ;; *) DISCO_MIN_DEF=0 ;; esac
DISCO_MIN_MB=${STARSEED_TSC_DISCO_MIN_MB:-$DISCO_MIN_DEF}
case "$DISCO_MIN_MB" in ''|*[!0-9]*) DISCO_MIN_MB=$DISCO_MIN_DEF ;; esac
_disco_libre_mb() {
    df -Pk "${STARSEED_TSC_DISCO_RUTA:-$HOME}" 2>/dev/null | awk 'NR == 2 { print int($4 / 1024) }'
}
if [ "$DISCO_MIN_MB" -gt 0 ]; then
    LIBRE_MB=$(_disco_libre_mb)
    case "${LIBRE_MB:-x}" in
        ''|*[!0-9]*) ;;
        *)
            if [ "$LIBRE_MB" -lt "$DISCO_MIN_MB" ]; then
                _no_compilo "disco libre ${LIBRE_MB} MB (mínimo ${DISCO_MIN_MB} MB): un tsc del proyecto entero crea hasta 3 GB de swap"
            fi ;;
    esac
fi

# (NIV1222B, 2026-12-22) Sin memoria tampoco. El 21-12 a las 22:40, con la Mac en presión 2 y 13,6 de 14,3 GB de
# swap, un agente tomó su turno en regla y su tsc (3 GB) dejó Genesis sin contestar (más de 20 s por lectura).
# Con el núcleo en aviso (2) o crítico (4) no se compila: la puerta del orquestador lo hace en GitHub o en el A1.
# STARSEED_TSC_PRESION_MAX=0 lo apaga; sin lectura (Linux) se compila.
PRESION_MAX=${STARSEED_TSC_PRESION_MAX:-1}
case "$PRESION_MAX" in ''|*[!0-9]*) PRESION_MAX=1 ;; esac
if [ "$PRESION_MAX" -gt 0 ]; then
    PRESION=$(sysctl -n kern.memorystatus_vm_pressure_level 2>/dev/null)
    case "${PRESION:-x}" in
        ''|*[!0-9]*) ;;
        *)
            if [ "$PRESION" -gt "$PRESION_MAX" ]; then
                _no_compilo "memoria del equipo en aviso (presión $PRESION): un tsc del proyecto entero ocupa 3 GB o más"
            fi ;;
    esac
fi

echo "tsc-turno: turno tomado (pid $$), compilando…" >&2
NODE_OPTIONS=--max-old-space-size=6144 npx tsc --noEmit --skipLibCheck &
TSC_PID=$!
T0_TSC=$(date +%s)
VUELTAS=0
while kill -0 "$TSC_PID" 2>/dev/null; do
    if [ $(( $(date +%s) - T0_TSC )) -ge "$MAX_TSC_S" ]; then
        _parar_tsc
        _no_compilo "tsc pasó de $(( MAX_TSC_S / 60 )) min y su turno ya cuenta como huérfano (otro tsc entraría a la vez)"
    fi
    VUELTAS=$(( VUELTAS + 1 ))
    if [ $(( VUELTAS % VIGILA_S )) -eq 0 ] && _sin_quien_espere; then
        _parar_tsc
        _no_compilo "el agente que me pidió compilar ya no existe"
    fi
    sleep 1
done
wait "$TSC_PID"
RC=$?
TSC_PID=""
if [ -n "$HASH_AHORA" ]; then
    printf '%s\n%s\n' "$HASH_AHORA" "$RC" > "$CACHE"
fi
exit "$RC"
