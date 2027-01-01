#!/bin/sh
# Camino hacia un nodo que vive en otra red (RED0101A). Lo usa ssh como ProxyCommand: primero la red local y,
# si no contesta, el túnel que el propio nodo mantiene abierto hacia el A1. Uso: via-nodo.sh <host> <puerto> <puerto en el A1>
set -u
HOST="$1"; PUERTO="$2"; REMOTO="$3"; PUENTE="${STARSEED_PUENTE:-starseed-a1}"
LIMITE="-w 2"; [ "$(uname -s)" = Darwin ] && LIMITE="-G 2"   # en macOS, -w no acota la conexión
# -4: el nombre .local resuelve antes a una IPv6 de enlace local que no contesta (DIR1125O).
# shellcheck disable=SC2086
if nc -4 -z $LIMITE "$HOST" "$PUERTO" >/dev/null 2>&1; then exec nc -4 "$HOST" "$PUERTO"; fi
# Con la red lenta 6 s no bastan y se daría por caído al A1 (LIM0101B).
exec ssh -o BatchMode=yes -o ConnectTimeout=20 -o ConnectionAttempts=4 -W "127.0.0.1:$REMOTO" "$PUENTE"
