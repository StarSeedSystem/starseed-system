#!/usr/bin/env bash
# Un nodo Linux de casa se puede manejar desde cualquier red, sin abrir puertos en su router (RED0101A).
#
# El nodo abre y mantiene una conexión de SALIDA hacia el A1. Por ella, y solo desde dentro del A1, se llega a su ssh.
# Se lanza en la Mac mientras el nodo sea alcanzable. Repetirlo no duplica nada.
#
#   bash deploy/nodo/entrar-desde-cualquier-red.sh starseed-maggabox starseed-nodo-1.local 2223
#   … --quitar     deshace las tres partes
#
# En el A1: usuario `puente-nodos` sin consola, cuya llave solo sirve para escuchar en 127.0.0.1:<puerto>.
# En el nodo: llave propia y servicio de usuario `starseed-puente`. En la Mac: un bloque en ~/.ssh/config.
# Entrar al nodo sigue pidiendo la llave de siempre: el A1 solo pasa los datos, ya cifrados de extremo a extremo.
set -euo pipefail
NODO="${1:?falta el equipo ssh del nodo}"; NOMBRE="${2:?falta el nombre del nodo en su red}"; PUERTO="${3:?falta el puerto en el A1}"
QUITAR="${4:-}"; A1="${STARSEED_PUENTE:-starseed-a1}"; AQUI="$(cd "$(dirname "$0")" && pwd)"
[[ $PUERTO =~ ^22[0-9]{2}$ ]] || { echo "El puerto debe estar entre 2200 y 2299." >&2; exit 2; }
[[ $NODO =~ ^[A-Za-z0-9._-]+$ && $NOMBRE =~ ^[A-Za-z0-9._-]+$ ]] || { echo "Nombre de nodo no válido." >&2; exit 2; }
CONF="$HOME/.ssh/config"; VIA="$HOME/.starseed/nodo/via-nodo.sh"; MARCA="# starseed-via $NOMBRE"

bloque_fuera() {  # quita nuestro bloque de ~/.ssh/config, sin tocar lo demás
  [ -f "$CONF" ] || return 0
  awk -v a="$MARCA" -v b="$MARCA fin" '$0==a{s=1} !s{print} $0==b{s=0}' "$CONF" > "$CONF.nuevo"
  chmod 600 "$CONF.nuevo"; mv "$CONF.nuevo" "$CONF"; }

if [ "$QUITAR" = --quitar ]; then
  ssh "$NODO" 'systemctl --user disable --now starseed-puente 2>/dev/null; rm -f ~/.config/systemd/user/starseed-puente.service ~/.ssh/starseed_puente ~/.ssh/starseed_puente.pub ~/.ssh/known_hosts_puente' || echo "El nodo no contesta: su parte queda sin quitar."
  ssh "$A1" "sudo sed -i '/ puente:$NODO\$/d' /etc/ssh/puente-nodos.llaves"
  bloque_fuera; echo "Quitado."; exit 0
fi

DIR_A1="$(ssh -G "$A1" | awk '$1=="hostname"{print $2}')"
echo "1/4 · llave propia del nodo"
LLAVE="$(ssh "$NODO" 'mkdir -p ~/.ssh && chmod 700 ~/.ssh && { [ -f ~/.ssh/starseed_puente ] || ssh-keygen -q -t ed25519 -N "" -C puente -f ~/.ssh/starseed_puente; } && cut -d" " -f1,2 ~/.ssh/starseed_puente.pub')"
[[ $LLAVE =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+$ ]] || { echo "El nodo no dio una llave válida." >&2; exit 1; }

echo "2/4 · puerta en el A1"
ssh -T "$A1" "sudo bash -s -- '$LLAVE' '$PUERTO' '$NODO'" <<'A1'
set -euo pipefail
id puente-nodos >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin puente-nodos
L=/etc/ssh/puente-nodos.llaves; C=/etc/ssh/sshd_config.d/60-puente-nodos.conf
touch "$L"; chmod 644 "$L"
if grep -F "127.0.0.1:$2\"" "$L" | grep -qv " puente:$3\$"; then echo "El puerto $2 ya es de otro nodo." >&2; exit 1; fi
sed -i "/ puente:$3\$/d" "$L"
echo "restrict,port-forwarding,permitlisten=\"127.0.0.1:$2\" $1 puente:$3" >> "$L"
ANTES="$(cat "$C" 2>/dev/null || true)"
cat > "$C" <<'S'
# StarSeed · nodos que abren su propio camino hasta aquí (RED0101A). Sin consola, sin órdenes y sin salida a otros sitios.
Match User puente-nodos
    AuthorizedKeysFile /etc/ssh/puente-nodos.llaves
    AuthenticationMethods publickey
    AllowTcpForwarding remote
    GatewayPorts no
    PermitTTY no
    X11Forwarding no
    AllowAgentForwarding no
    ForceCommand /usr/sbin/nologin
    ClientAliveInterval 30
    ClientAliveCountMax 3
Match all
S
if ! "$(command -v sshd || echo /usr/sbin/sshd)" -t; then
  if [ -n "$ANTES" ]; then printf '%s\n' "$ANTES" > "$C"; else rm -f "$C"; fi
  echo "La configuración no vale: la dejo como estaba." >&2; exit 1
fi
systemctl reload ssh 2>/dev/null || systemctl reload sshd
A1

echo "3/4 · servicio en el nodo"
HUELLAS="$(ssh-keygen -F "$DIR_A1" | grep -v '^#' | awk '{print $2" "$3}')"
[ -n "$HUELLAS" ] || { echo "No tengo la huella del A1: entra una vez con «ssh $A1»." >&2; exit 1; }
printf '%s\n' "$HUELLAS" | sed "s/^/$DIR_A1 /" | ssh "$NODO" 'cat > ~/.ssh/known_hosts_puente'
ssh "$NODO" 'mkdir -p ~/.config/systemd/user && cat > ~/.config/systemd/user/starseed-puente.service' <<U
[Unit]
Description=StarSeed · camino de este nodo hasta el A1, para entrar desde cualquier red (RED0101A)
StartLimitIntervalSec=0

[Service]
ExecStart=/usr/bin/ssh -F /dev/null -N -T -i %h/.ssh/starseed_puente -o IdentitiesOnly=yes -o BatchMode=yes -o UserKnownHostsFile=%h/.ssh/known_hosts_puente -o StrictHostKeyChecking=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o ConnectTimeout=15 -R 127.0.0.1:$PUERTO:127.0.0.1:22 puente-nodos@$DIR_A1
Restart=always
RestartSec=20

[Install]
WantedBy=default.target
U
ssh "$NODO" 'loginctl enable-linger 2>/dev/null || echo "  aviso: el camino se abrirá al iniciar sesión, no antes"; systemctl --user daemon-reload && systemctl --user enable starseed-puente && systemctl --user restart starseed-puente'

echo "4/4 · esta Mac"
mkdir -p "$(dirname "$VIA")"; install -m 755 "$AQUI/via-nodo.sh" "$VIA"; touch "$CONF"; cp -p "$CONF" "$CONF.antes-via"
bloque_fuera
# Al principio del archivo: ssh se queda con el primer valor que encuentra.
{ printf '%s\nMatch originalhost %s,%s\n    ProxyCommand %s %%h %%p %s\nMatch all\n%s fin\n' "$MARCA" "$NODO" "$NOMBRE" "$VIA" "$PUERTO" "$MARCA"; cat "$CONF"; } > "$CONF.nuevo"
chmod 600 "$CONF.nuevo"; mv "$CONF.nuevo" "$CONF"

for _ in 1 2 3 4 5 6; do
  if ssh -o ProxyCommand="ssh -o BatchMode=yes -W 127.0.0.1:$PUERTO $A1" "$NODO" true 2>/dev/null; then echo "Listo: se entra a $NODO por el A1, desde cualquier red."; exit 0; fi
  sleep 5
done
echo "El camino por el A1 aún no contesta. En el nodo: journalctl --user -u starseed-puente" >&2; exit 1
