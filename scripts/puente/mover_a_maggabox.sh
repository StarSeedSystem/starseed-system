#!/bin/bash
# Mueve carpetas de la Mac a la Maggabox con copia VERIFICADA antes de borrar nada (2026-12-03).
# Uso: mover_a_maggabox.sh <etiqueta> <ruta> [<ruta>...]
#   Copia cada ruta a ~/StarSeed-almacen/respaldos-mac/<etiqueta>/ de la Maggabox con rsync,
#   compara número de archivos y bytes en los dos lados y solo si coinciden borra la copia de la Mac.
# Nunca copia secretos: excluye .env*, *.pem, *key*, credentials/, .ssh/.
set -u
ETIQ="$1"; shift
KEY="$HOME/.ssh/starseed_nodo1"; KH="$HOME/.ssh/known_hosts_starseed_nodo"
HOST="maggasukha@starseed-nodo-1.local"
SSH="ssh -T -i $KEY -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o UserKnownHostsFile=$KH"
DEST="StarSeed-almacen/respaldos-mac/$ETIQ"
EXCL=(--exclude='.env*' --exclude='*.pem' --exclude='*key*' --exclude='credentials/' --exclude='.ssh/')
$SSH "$HOST" "mkdir -p '$DEST'" || { echo "✗ sin conexión con la Maggabox"; exit 1; }
for src in "$@"; do
  [ -e "$src" ] || { echo "· no existe: $src"; continue; }
  nombre="$(basename "$src")"
  rsync -a "${EXCL[@]}" -e "$SSH" "$src" "$HOST:$DEST/" || { echo "✗ rsync falló: $nombre (no borro nada)"; continue; }
  # Cuenta lo que debía viajar (mismas exclusiones que rsync, por componente) y lo que hay allí.
  read -r local_n local_b < <(python3 - "$src" <<'PY'
import fnmatch, os, stat, sys
raiz = sys.argv[1]
def fuera(c):
    return any(fnmatch.fnmatch(c, p) for p in ('.env*', '*.pem', '*key*')) or c in ('credentials', '.ssh')
n = b = 0
for d, dirs, files in os.walk(raiz):
    if any(fuera(x) for x in dirs + files):
        n = -1  # hay algo excluido (secreto o nombre parecido): no se puede borrar el original entero
        break
    for f in files:
        st = os.lstat(os.path.join(d, f))
        if stat.S_ISREG(st.st_mode):
            n += 1; b += st.st_size
print(n, b)
PY
)
  if [ "$local_n" = "-1" ]; then
    echo "✗ $nombre: tiene archivos excluidos (posibles secretos) → copiado sin ellos, NO borro el original"; continue
  fi
  remoto=$($SSH "$HOST" "cd '$DEST' && find '$nombre' -type f | wc -l && find '$nombre' -type f -printf '%s\n' | awk '{s+=\$1} END{print s+0}'" 2>/dev/null)
  remoto_n=$(echo "$remoto" | sed -n 1p); remoto_b=$(echo "$remoto" | sed -n 2p)
  if [ -n "$local_n" ] && [ "$local_n" = "$remoto_n" ] && [ "$local_b" = "$remoto_b" ]; then
    rm -rf "$src" && echo "✓ $nombre: $local_n archivos, $((local_b/1048576)) MB verificados en la Maggabox → borrado de la Mac"
  else
    echo "✗ $nombre: no coincide (Mac $local_n/$local_b, Maggabox $remoto_n/$remoto_b) → NO borro"
  fi
done
