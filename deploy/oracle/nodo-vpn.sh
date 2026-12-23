#!/usr/bin/env bash
# VPN1223E · Un nodo StarSeed (Linux) que ofrece una salida VPN opcional. Contrato: architecture/vpn-y-malla-1223.md.
#
#   sudo nodo-vpn.sh instalar              una vez; repetirlo pone al día las reglas y conserva las altas
#   sudo nodo-vpn.sh alta <nombre> <host>  escribe por la salida la configuración de ESA neurona (una por aparato)
#   sudo nodo-vpn.sh baja <nombre>
#   sudo nodo-vpn.sh estado
#
# La clave de cada neurona se enseña una vez y no se guarda aquí. No se anota qué visita nadie.
# Quien entra por la VPN sale a internet y a nada más: ni a la red del nodo, ni a sus servicios internos, ni a los datos
# de la máquina en la nube (169.254.169.254), ni a otras neuronas, ni a enviar correo (puerto 25).
set -euo pipefail
IF=starseed-vpn
RED=10.84.0
PUERTO=${STARSEED_VPN_PUERTO:-51820}
TOPE=${STARSEED_VPN_TOPE:-200mbit}
D=/etc/wireguard
CONF=$D/$IF.conf
PRIVADAS="0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 198.18.0.0/15 224.0.0.0/3"
umask 077
[ "$(id -u)" = 0 ] || { echo "Ejecútalo con sudo." >&2; exit 1; }

nombre_valido() { [[ "$1" =~ ^[a-z0-9-]{1,30}$ ]] || { echo "El nombre lleva solo minúsculas, números y guiones." >&2; exit 1; }; }

quitar_reglas() {
  while iptables -D INPUT -p udp --dport "$PUERTO" -j ACCEPT 2>/dev/null; do :; done
  while iptables -D INPUT -i $IF -j REJECT 2>/dev/null; do :; done
  while iptables -D FORWARD -i $IF -j STARSEED-VPN 2>/dev/null; do :; done
  while iptables -D FORWARD -o $IF -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT 2>/dev/null; do :; done
  while iptables -t nat -D POSTROUTING -s $RED.0/24 ! -o $IF -j MASQUERADE 2>/dev/null; do :; done
  iptables -F STARSEED-VPN 2>/dev/null || true
  iptables -X STARSEED-VPN 2>/dev/null || true
}
poner_reglas() {
  quitar_reglas
  sysctl -qw net.ipv4.ip_forward=1
  iptables -N STARSEED-VPN
  for r in $PRIVADAS; do iptables -A STARSEED-VPN -d "$r" -j REJECT; done
  iptables -A STARSEED-VPN -p tcp --dport 25 -j REJECT
  iptables -A STARSEED-VPN -s $RED.0/24 -j ACCEPT
  iptables -A STARSEED-VPN -j DROP
  iptables -I INPUT -p udp --dport "$PUERTO" -j ACCEPT
  iptables -I INPUT -i $IF -j REJECT
  iptables -I FORWARD -i $IF -j STARSEED-VPN
  iptables -I FORWARD -o $IF -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT
  iptables -t nat -A POSTROUTING -s $RED.0/24 ! -o $IF -j MASQUERADE
  # Lo que baja por la VPN no puede quedarse con toda la línea del nodo.
  tc qdisc replace dev $IF root tbf rate "$TOPE" burst 256k latency 50ms || true
}

case "${1:-}" in
  reglas) poner_reglas ;;
  sin-reglas) quitar_reglas ;;
  instalar)
    command -v wg-quick >/dev/null || { apt-get update -q; NEEDRESTART_MODE=l DEBIAN_FRONTEND=noninteractive apt-get install -yq --no-install-recommends wireguard-tools iptables; }
    [ "$(readlink -f "$0")" = /usr/local/sbin/nodo-vpn.sh ] || install -m 755 "$0" /usr/local/sbin/nodo-vpn.sh
    mkdir -p $D
    if [ ! -e $CONF ]; then
      cat > $CONF <<FIN
[Interface]
Address = $RED.1/24
ListenPort = $PUERTO
PrivateKey = $(wg genkey)
MTU = 1420
PostUp = STARSEED_VPN_PUERTO=$PUERTO STARSEED_VPN_TOPE=$TOPE /usr/local/sbin/nodo-vpn.sh reglas
PostDown = STARSEED_VPN_PUERTO=$PUERTO /usr/local/sbin/nodo-vpn.sh sin-reglas
FIN
    fi
    systemctl enable -q wg-quick@$IF
    systemctl restart wg-quick@$IF
    echo "Listo: este nodo ofrece VPN en el puerto UDP $PUERTO." ;;
  alta)
    n=${2:-}; host=${3:-}; nombre_valido "$n"
    [ -n "$host" ] || { echo "Falta la dirección pública del nodo." >&2; exit 1; }
    exec 9>$D/$IF.cerrojo; flock 9
    if grep -qx "# neurona: $n" $CONF; then echo "Ya hay una neurona «$n». Dale de baja antes." >&2; exit 1; fi
    ip=""
    for i in $(seq 2 254); do grep -qF "AllowedIPs = $RED.$i/32" $CONF || { ip=$RED.$i; break; }; done
    [ -n "$ip" ] || { echo "No quedan sitios libres." >&2; exit 1; }
    priv=$(wg genkey); pub=$(wg pubkey <<<"$priv"); comp=$(wg genpsk)
    printf '\n# neurona: %s\n[Peer]\nPublicKey = %s\nPresharedKey = %s\nAllowedIPs = %s/32\n# fin: %s\n' "$n" "$pub" "$comp" "$ip" "$n" >> $CONF
    wg syncconf $IF <(wg-quick strip $IF)
    cat <<FIN
[Interface]
PrivateKey = $priv
Address = $ip/32
DNS = 1.1.1.1, 9.9.9.9
MTU = 1420

[Peer]
PublicKey = $(wg show $IF public-key)
PresharedKey = $comp
Endpoint = $host:$PUERTO
AllowedIPs = 0.0.0.0/0
PersistentKeepalive = 25
FIN
    ;;
  baja)
    n=${2:-}; nombre_valido "$n"
    exec 9>$D/$IF.cerrojo; flock 9
    grep -qx "# neurona: $n" $CONF || { echo "No hay ninguna neurona «$n»." >&2; exit 1; }
    sed -i "/^# neurona: $n\$/,/^# fin: $n\$/d" $CONF
    wg syncconf $IF <(wg-quick strip $IF)
    echo "«$n» ya no puede entrar." ;;
  estado)
    systemctl is-active wg-quick@$IF || true
    grep '^# neurona: ' $CONF 2>/dev/null | sed 's/^# neurona: /· /' || true
    # Sin claves ni direcciones de quien entra: cuándo fue el último saludo y cuánto ha pasado.
    wg show $IF dump 2>/dev/null | awk 'NR>1 { printf "%s · último saludo %s · subido %.1f MB · bajado %.1f MB\n", $4, ($5 ? strftime("%F %T", $5) : "nunca"), $6/1e6, $7/1e6 }' ;;
  *) sed -n '2,8p' "$0"; exit 1 ;;
esac
