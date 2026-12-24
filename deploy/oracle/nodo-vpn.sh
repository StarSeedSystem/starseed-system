#!/usr/bin/env bash
# VPN1223E · Un nodo StarSeed (Linux) que ofrece una salida VPN opcional. Contrato: architecture/vpn-y-malla-1223.md.
#
#   sudo nodo-vpn.sh instalar              una vez; repetirlo pone al día las reglas y conserva las altas
#   sudo nodo-vpn.sh alta <nombre> <host>  escribe por la salida la configuración de ESA neurona (una por aparato)
#   sudo nodo-vpn.sh baja <nombre>
#   sudo nodo-vpn.sh estado
#   sudo nodo-vpn.sh topes                 vuelve a poner los topes de velocidad sin cortar a nadie
#   sudo nodo-vpn.sh sincronizar           lo llama solo el nodo: aplica lo aprobado en Señales › VPN (servicios/salida-vpn)
#
# La clave de cada neurona se enseña una vez y no se guarda aquí. No se anota qué visita nadie.
# Quien entra por la VPN sale a internet y a nada más: ni a la red del nodo, ni a sus servicios internos, ni a los datos
# de la máquina en la nube (169.254.169.254), ni a otras neuronas, ni a enviar correo (puerto 25).
set -euo pipefail
IF=starseed-vpn
RED=10.84.0
PUERTO=${STARSEED_VPN_PUERTO:-51820}
# La línea real del A1 da unos 50 Mb/s (medido el 24-12, 8 descargas a la vez): por encima, el tope no protege al nodo.
TOPE=${STARSEED_VPN_TOPE:-40mbit}
TOPE_INVITADOS=${STARSEED_VPN_TOPE_INVITADOS:-30mbit}
# Altas a mano en .0, personas invitadas en .1 y aparatos propios añadidos desde la app en .2.
TODAS=$RED.0/22
INVITADOS=10.84.1.0/24
ALTAS=/var/lib/starseed/salida-vpn/altas.txt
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
  # La /24 es de la primera versión.
  for r in $TODAS $RED.0/24; do while iptables -t nat -D POSTROUTING -s "$r" ! -o $IF -j MASQUERADE 2>/dev/null; do :; done; done
  iptables -F STARSEED-VPN 2>/dev/null || true
  iptables -X STARSEED-VPN 2>/dev/null || true
}
poner_reglas() {
  quitar_reglas
  sysctl -qw net.ipv4.ip_forward=1
  iptables -N STARSEED-VPN
  for r in $PRIVADAS; do iptables -A STARSEED-VPN -d "$r" -j REJECT; done
  iptables -A STARSEED-VPN -p tcp --dport 25 -j REJECT
  iptables -A STARSEED-VPN -s $TODAS -j ACCEPT
  iptables -A STARSEED-VPN -j DROP
  iptables -I INPUT -p udp --dport "$PUERTO" -j ACCEPT
  iptables -I INPUT -i $IF -j REJECT
  iptables -I FORWARD -i $IF -j STARSEED-VPN
  iptables -I FORWARD -o $IF -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT
  iptables -t nat -A POSTROUTING -s $TODAS ! -o $IF -j MASQUERADE
  ip route replace $TODAS dev $IF
  topes || echo "Aviso: este sistema no deja poner topes de velocidad." >&2
}
# La VPN no puede quedarse con toda la línea del nodo, y las personas invitadas ceden ante las neuronas propias.
# Las garantías de las dos clases suman menos que el tope: en htb, si suman más, el total lo sobrepasa.
topes() {
  tc qdisc del dev $IF root 2>/dev/null || true
  tc qdisc del dev $IF ingress 2>/dev/null || true
  tc qdisc add dev $IF root handle 1: htb default 10 &&
  tc class add dev $IF parent 1: classid 1:1 htb rate "$TOPE" &&
  tc class add dev $IF parent 1:1 classid 1:10 htb rate 1mbit ceil "$TOPE" prio 0 &&
  tc class add dev $IF parent 1:1 classid 1:20 htb rate 10mbit ceil "$TOPE_INVITADOS" prio 1 &&
  tc qdisc add dev $IF parent 1:10 fq_codel && tc qdisc add dev $IF parent 1:20 fq_codel &&
  tc filter add dev $IF parent 1: protocol ip u32 match ip dst $INVITADOS flowid 1:20 &&
  tc qdisc add dev $IF handle ffff: ingress &&
  tc filter add dev $IF parent ffff: protocol ip prio 1 u32 match ip src $INVITADOS police rate "$TOPE_INVITADOS" burst 1m conform-exceed drop/continue flowid :1 &&
  tc filter add dev $IF parent ffff: protocol ip prio 2 u32 match u32 0 0 police rate "$TOPE" burst 1m drop flowid :1
}

# Deja en marcha exactamente lo aprobado. La lista la escribe un proceso sin permisos: aquí se comprueba entera otra vez.
sincronizar() {
  ip link show $IF >/dev/null 2>&1 || return 0
  local t ip pub comp hasta x ahora; ahora=$(date +%s)
  declare -A quiero=() tengo=() usada=()
  if [ -f $ALTAS ]; then
    while read -r ip pub comp hasta x; do
      [[ "$ip" =~ ^10\.84\.[12]\.([2-9]|[1-9][0-9]|1[0-9][0-9]|2[0-4][0-9]|25[0-4])$ && "$pub" =~ ^[A-Za-z0-9+/]{43}=$ && "$comp" =~ ^[A-Za-z0-9+/]{43}=$ && "$hasta" =~ ^[0-9]{1,11}$ && -z "$x" ]] || continue
      [ "$hasta" = 0 ] || [ "$hasta" -gt "$ahora" ] || continue
      [ -z "${usada[$ip]:-}" ] || continue
      if grep -qF "PublicKey = $pub" $CONF; then continue; fi
      usada[$ip]=1; quiero[$pub]="$comp $ip/32"
    done < <(head -n 100 $ALTAS)
  fi
  while IFS=$'\t' read -r pub comp x ip x; do
    [[ "$ip" =~ ^10\.84\.[12]\. || "$ip" = "(none)" ]] || continue
    if [ -n "${quiero[$pub]:-}" ]; then tengo[$pub]="$comp $ip"; else wg set $IF peer "$pub" remove; fi
  done < <(wg show $IF dump | tail -n +2)
  for pub in "${!quiero[@]}"; do
    [ "${quiero[$pub]}" != "${tengo[$pub]:-}" ] || continue
    wg set $IF peer "$pub" preshared-key <(echo "${quiero[$pub]% *}") allowed-ips "${quiero[$pub]#* }"
  done
  # Para la pantalla: último saludo y cuánto ha pasado. Ni direcciones ni sitios.
  install -d -m 755 /run/starseed-vpn
  t=$(mktemp /run/starseed-vpn/.XXXXXX)
  wg show $IF dump | awk -F'\t' 'NR>1 && $4 ~ /^10\.84\.[12]\./ { print $1, $5, $6, $7 }' > "$t"
  chmod 644 "$t"; mv "$t" /run/starseed-vpn/uso.txt
  wg show $IF public-key > /run/starseed-vpn/publica; chmod 644 /run/starseed-vpn/publica
}

case "${1:-}" in
  reglas) poner_reglas; sincronizar ;;
  sincronizar) exec 9>$D/$IF.cerrojo; flock 9; sincronizar ;;
  sin-reglas) quitar_reglas ;;
  topes) topes ;;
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
    sincronizar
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
    sincronizar
    echo "«$n» ya no puede entrar." ;;
  estado)
    systemctl is-active wg-quick@$IF || true
    grep '^# neurona: ' $CONF 2>/dev/null | sed 's/^# neurona: /· /' || true
    # Sin claves ni direcciones de quien entra: cuándo fue el último saludo y cuánto ha pasado.
    wg show $IF dump 2>/dev/null | awk 'NR>1 { printf "%s · último saludo %s · subido %.1f MB · bajado %.1f MB\n", $4, ($5 ? strftime("%F %T", $5) : "nunca"), $6/1e6, $7/1e6 }' ;;
  *) sed -n '2,10p' "$0"; exit 1 ;;
esac
