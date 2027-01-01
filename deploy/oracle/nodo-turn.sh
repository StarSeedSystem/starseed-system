#!/usr/bin/env bash
# PUE0101B · Un nodo StarSeed (Debian o Ubuntu) que hace de puente para llamadas, vídeo y control remoto cuando dos
# aparatos no logran conectarse directamente. Contrato: architecture/puentes-entre-neuronas-0101.md §4.
#
#   sudo nodo-turn.sh instalar <ip-pública>   una vez; repetirlo pone al día la configuración y conserva el secreto
#   sudo nodo-turn.sh secreto                 lo escribe por la salida: solo para pasarlo por una tubería, nunca a un chat
#   sudo nodo-turn.sh estado
#   sudo nodo-turn.sh quitar                  lo apaga y cierra los puertos del sistema
#   nodo-turn.sh config <ip-pública> <ip-local>   enseña la configuración, sin el secreto
#
# Puertos: 3478 (UDP y TCP) y 49160-49200 (UDP). En la nube hay que abrirlos también en el grupo de red.
# Lo que pasa va cifrado entre los dos aparatos (DTLS): el nodo no lo puede leer, y no anota quién se conecta.
# Solo lleva datos a direcciones de internet: nunca a la red del nodo, a sus servicios ni a los datos de la máquina en la
# nube (169.254.169.254).
set -euo pipefail
PUERTO=3478
DESDE=49160
HASTA=49200
CONF=/etc/turnserver.conf
USUARIO=turnserver
CADENA=STARSEED-TURN
PRIVADAS="0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.168.0.0/16 198.18.0.0/15 224.0.0.0/3"
RANGOS="0.0.0.0-0.255.255.255 10.0.0.0-10.255.255.255 100.64.0.0-100.127.255.255 127.0.0.0-127.255.255.255 169.254.0.0-169.254.255.255 172.16.0.0-172.31.255.255 192.0.0.0-192.0.0.255 192.168.0.0-192.168.255.255 198.18.0.0-198.19.255.255 224.0.0.0-255.255.255.255"

es_ip() { [[ "${1:-}" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || { echo "Falta una dirección IPv4 válida." >&2; exit 1; }; }
ip_local() { ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p'; }

# La línea del A1 da unos 50 Mb/s: 30 como mucho para el puente y 4 por aparato (en coturn, bytes por segundo).
config() {
  cat <<FIN
# Generado por deploy/oracle/nodo-turn.sh. Contiene el secreto: solo lo leen root y coturn.
listening-ip=$2
relay-ip=$2
external-ip=$1/$2
listening-port=$PUERTO
min-port=$DESDE
max-port=$HASTA
realm=starseed
use-auth-secret
static-auth-secret=$3
fingerprint
stale-nonce=600
no-tls
no-dtls
no-cli
no-tcp-relay
no-multicast-peers
user-quota=12
total-quota=40
max-bps=500000
bps-capacity=3750000
log-file=stdout
FIN
  for r in $RANGOS; do echo "denied-peer-ip=$r"; done
  # Dos aparatos que usan este mismo puente se hablan por la dirección del nodo; el cortafuegos deja solo esos puertos.
  echo "allowed-peer-ip=$2"
}

quitar_reglas() {
  for p in "udp $PUERTO" "tcp $PUERTO" "udp $DESDE:$HASTA"; do
    while iptables -D INPUT -p ${p% *} --dport ${p#* } -j ACCEPT 2>/dev/null; do :; done
  done
  while iptables -D OUTPUT -m owner --uid-owner $USUARIO -j $CADENA 2>/dev/null; do :; done
  iptables -F $CADENA 2>/dev/null || true
  iptables -X $CADENA 2>/dev/null || true
}
poner_reglas() {
  local yo; yo=$(sed -n 's/^relay-ip=//p' $CONF)
  quitar_reglas
  sysctl -qw net.ipv4.ip_local_reserved_ports=$DESDE-$HASTA
  iptables -N $CADENA
  iptables -A $CADENA -d "$yo" -p udp --dport $DESDE:$HASTA -j RETURN
  for r in $PRIVADAS; do iptables -A $CADENA -d "$r" -j REJECT; done
  iptables -I OUTPUT -m owner --uid-owner $USUARIO -j $CADENA
  for p in "udp $PUERTO" "tcp $PUERTO" "udp $DESDE:$HASTA"; do
    iptables -I INPUT -p ${p% *} --dport ${p#* } -j ACCEPT
  done
}

if [ "${1:-}" = config ]; then
  es_ip "${2:-}"; es_ip "${3:-}"; config "$2" "$3" "(oculto)"; exit 0
fi
case "${1:-}" in instalar|secreto|estado|quitar|reglas|sin-reglas) ;; *) sed -n '2,15p' "$0"; exit 1 ;; esac
[ "$(id -u)" = 0 ] || { echo "Ejecútalo con sudo." >&2; exit 1; }
case "$1" in
  reglas) poner_reglas ;;
  sin-reglas) quitar_reglas ;;
  instalar)
    es_ip "${2:-}"; yo=$(ip_local); es_ip "$yo"
    if ! command -v turnserver >/dev/null; then
      # Que no arranque con la configuración de fábrica: se enciende abajo, ya cerrado.
      systemctl mask -q coturn
      apt-get update -q
      NEEDRESTART_MODE=l DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends coturn
      systemctl unmask -q coturn
    fi
    [ "$(readlink -f "$0")" = /usr/local/sbin/nodo-turn.sh ] || install -m 755 "$0" /usr/local/sbin/nodo-turn.sh
    secreto=$(sed -n 's/^static-auth-secret=//p' $CONF 2>/dev/null | head -n 1)
    [ -n "$secreto" ] || secreto=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
    t=$(mktemp /etc/.turnserver.XXXXXX)
    config "$2" "$yo" "$secreto" > "$t"
    chown root:$USUARIO "$t"; chmod 640 "$t"; mv "$t" $CONF
    install -d /etc/systemd/system/coturn.service.d
    cat > /etc/systemd/system/coturn.service.d/starseed.conf <<'FIN'
[Service]
ExecStartPre=+/usr/local/sbin/nodo-turn.sh reglas
ExecStopPost=+/usr/local/sbin/nodo-turn.sh sin-reglas
# Sus avisos llevan direcciones de quien se conecta: no se guardan.
StandardOutput=null
NoNewPrivileges=yes
MemoryMax=512M
FIN
    systemctl daemon-reload
    systemctl enable -q coturn
    systemctl restart coturn
    echo "Listo: puente en el puerto $PUERTO." ;;
  secreto) sed -n 's/^static-auth-secret=//p' $CONF | head -n 1 | tr -d '\n' ;;
  estado)
    systemctl is-active coturn || true
    ss -H -lntu | awk -v p=":$PUERTO" 'index($5, p) { print "· escucha " $1 " " p }' | sort -u
    echo "· puertos de paso en uso: $(ss -H -lnu | awk '{ n = split($5, a, ":"); if (a[n] >= '$DESDE' && a[n] <= '$HASTA') c++ } END { print c + 0 }')" ;;
  quitar) systemctl disable -q --now coturn; quitar_reglas; echo "Apagado. Cierra también los puertos en el grupo de red de la nube." ;;
esac
