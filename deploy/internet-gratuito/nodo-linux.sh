#!/usr/bin/env bash
# Wi-Fi gratuito de la malla en un nodo Linux (INT1222) · contrato: architecture/internet-gratuito-malla-1222.md
#   nodo-linux.sh --estado                      mira y no cambia nada
#   sudo nodo-linux.sh --activar --auto [...]   elige la antena, y la cambia sola si conectas un cable u otra antena
#   sudo nodo-linux.sh --activar --radio wlan1 [--capacidad KBPS] [--malla IFAZ] [--limitada KBPS:MB_DIA] [--canal N] [--pais ES]
#   sudo nodo-linux.sh --activar --cable eth1 [...]   la antena es un router cualquiera en modo punto de acceso, sin clave
#       [--telefono-wifi]   el internet llega por un teléfono con cable USB: vale solo mientras esté en el Wi-Fi de casa
#       [--minutos N]       se apaga solo a los N minutos y no vuelve al reiniciar
#   sudo nodo-linux.sh --desactivar             lo deja como estaba
#   sudo nodo-linux.sh --puertos                solo deja pasar a las demás neuronas por el cortafuegos (también lo hace --activar)
#   nodo-linux.sh --servir CONFIG.json          lo que ejecuta el servicio (primer plano)
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICIO=starseed-internet-gratuito
CONF=/etc/starseed/internet-gratuito.json
DESTINO=/opt/starseed/internet-gratuito
CASA=/var/lib/starseed/router-de-casa
PUERTOS=/etc/starseed/puertos-neuronas # existe si los abrió este guion
SSID="StarSeed Internet Libre"
# Iguales en TODOS los nodos: para el aparato, cambiar de nodo es seguir en la misma red.
PUERTA=10.83.0.1
MAC_PUERTA=02:53:53:83:00:01
RED=10.83.0.0/16
JARDIN=starseed-os.vercel.app,nxstilnyidvkqeosofuh.supabase.co # lo mismo que `jardin` en portal.mjs

decir() { printf '%s\n' "$*"; }
morir() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
tiene() { command -v "$1" >/dev/null 2>&1; }
leer() { node -e 'const c=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const v=process.argv[2].split(".").reduce((o,k)=>o?.[k],c);process.stdout.write(v==null?"":String(v))' "$1" "$2"; }
faltan() { local f=() x; for x in ip nft tc dnsmasq node iw hostapd; do tiene "$x" || f+=("$x"); done; echo "${f[*]:-}"; }
salida_actual() { ip -4 route show default 2>/dev/null | sed -n '1s/.* dev \([^ ]*\).*/\1/p'; }

# El servicio y sudo no ven el Node instalado en la carpeta de una persona.
con_node() {
  [ ! -x "$AQUI/node" ] || PATH="$AQUI:$PATH"
  tiene node && return
  local casa n; casa="$(getent passwd "${SUDO_USER:-$(id -un)}" | cut -d: -f6)"
  for n in "$casa"/.local/*/bin/node "$casa"/.local/bin/node "$casa"/.nvm/versions/node/*/bin/node; do
    [ ! -x "$n" ] || { PATH="$PATH:$(dirname "$n")"; return; }
  done
}

# INT1222-L · Por aquí se encuentran (47070/udp) y se hablan (47071/tcp) las neuronas de la misma red. Con ufw o firewalld
# puestos, a este nodo no le llega nadie. Solo se abre a direcciones de red local.
LOCALES="10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 169.254.0.0/16"
cortafuegos() {
  if tiene ufw && grep -qi '^ENABLED=yes' /etc/ufw/ufw.conf 2>/dev/null; then echo ufw
  elif tiene firewall-cmd && firewall-cmd --state >/dev/null 2>&1; then echo firewalld; fi
}
puertos() { # abrir | cerrar
  local que="$1" cual r p
  [ "$que" = abrir ] || [ -f "$PUERTOS" ] || return 0
  if [ "$que" = abrir ]; then cual="$(cortafuegos)"; [ -n "$cual" ] || return 0; else cual="$(cat "$PUERTOS")"; fi
  for r in $LOCALES; do for p in 47070/udp 47071/tcp; do
    if [ "$cual" = ufw ]; then
      if [ "$que" = abrir ]; then ufw allow from "$r" to any port "${p%/*}" proto "${p#*/}" comment 'StarSeed OS' >/dev/null
      else ufw delete allow from "$r" to any port "${p%/*}" proto "${p#*/}" >/dev/null || true; fi
    else
      p="rule family=ipv4 source address=$r port port=${p%/*} protocol=${p#*/} accept"
      if [ "$que" = abrir ]; then firewall-cmd -q --permanent --add-rich-rule="$p"; else firewall-cmd -q --permanent --remove-rich-rule="$p" || true; fi
    fi
  done; done
  [ "$cual" = ufw ] || firewall-cmd -q --reload
  if [ "$que" = abrir ]; then mkdir -p /etc/starseed; echo "$cual" >"$PUERTOS"; decir "Las demás neuronas de la red local ya pueden entrar ($cual)."; else rm -f "$PUERTOS"; fi
}

estado() {
  local f; f="$(faltan)"
  decir "Programas que faltan: ${f:-ninguno}"
  ! tiene node || node "$AQUI/antenas.mjs" --estado
  if tiene systemctl && systemctl is-active --quiet "$SERVICIO" 2>/dev/null; then decir "Wi-Fi gratuito: ENCENDIDO"; else decir "Wi-Fi gratuito: apagado"; fi
  local cf; cf="$(cortafuegos)"
  [ -z "$cf" ] || [ -f "$PUERTOS" ] || decir "El cortafuegos ($cf) está puesto y puede dejar fuera a las demás neuronas. Para dejarlas pasar: sudo nodo-linux.sh --puertos"
}

plan() { node "$AQUI/antenas.mjs" --plan "$1"; } # config
con_n() { iw phy "phy$(iw dev "$1" info 2>/dev/null | sed -n 's/.*wiphy //p')" info 2>/dev/null | grep -qE '^[[:space:]]*HT20(/HT40)?$'; } # ¿es Wi-Fi 4 o más?
soltar_antena() { ! tiene nmcli || nmcli device set "$1" managed "$2" >/dev/null 2>&1 || true; }

reglas() { # interfaz malla puerto kbpsInvitado kbpsInstalado
  local g="$1" m="$2" p="$3" bi=$(( $4 * 1000 / 8 )) bs=$(( $5 * 1000 / 8 ))
  cat <<NFT
table inet starseed_gratis
delete table inet starseed_gratis
table inet starseed_gratis {
  counter compartido { }
  set aceptados { type ether_addr . ipv4_addr; size 4096; }
  set instalados { type ether_addr . ipv4_addr; size 4096; }
  set ip_instalados { type ipv4_addr; flags dynamic,timeout; timeout 2m; size 4096; }
  set nodos { type ipv4_addr; size 256; }
  set jardin { type ipv4_addr; flags timeout; timeout 1h; size 256; }
  set cedidos { type ipv4_addr; size 4096; }
  set flujos { type ipv4_addr . inet_proto . inet_service . ipv4_addr . inet_service; flags dynamic,timeout; timeout 10m; size 16384; }
  map ancla { type ipv4_addr . inet_proto . inet_service . ipv4_addr . inet_service : mark; flags timeout; timeout 15m; size 16384; }
  set caidas { type mark; size 256; }
  map aviso_de { type inet_service : ipv4_addr; flags timeout; timeout 5s; size 256; }
  map aviso_puerto { type inet_service : inet_service; flags timeout; timeout 5s; size 256; }
  set echados { type ipv4_addr; flags timeout; timeout 10m; size 4096; }
  set baja { type ipv4_addr; flags dynamic,timeout; timeout 1m; size 4096; }
  set sube { type ipv4_addr; flags dynamic,timeout; timeout 1m; size 4096; }
  set baja_i { type ipv4_addr; flags dynamic,timeout; timeout 1m; size 4096; }
  set sube_i { type ipv4_addr; flags dynamic,timeout; timeout 1m; size 4096; }
  set privadas { type ipv4_addr; flags interval; elements = { 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16, 172.16.0.0/12, 192.168.0.0/16, 224.0.0.0/3 } }

  chain subida { }

  # Caminar entre nodos (INT1222-H, itinerancia.mjs): lo que ya estaba abierto sigue saliendo por el nodo donde empezó.
  chain marcar {
    type filter hook prerouting priority mangle; policy accept;
    # En una descarga habla primero el otro lado: sin reconocerlo aquí, el aparato no contestaría nunca y se quedaría parada.
    iifname "${m:-sin-malla}" ct state new meta l4proto { tcp, udp } ct mark set ip daddr . meta l4proto . th dport . ip saddr . th sport map @ancla
    iifname != "$g" return
    ct mark & 0xffffff00 == 0x5300 meta mark set ct mark return
    meta l4proto { tcp, udp } meta mark set ip saddr . meta l4proto . th sport . ip daddr . th dport map @ancla ct mark set meta mark
  }
  chain anotar {
    ct state established meta mark & 0xffffff00 != 0x5300 meta l4proto { tcp, udp } update @flujos { ip saddr . meta l4proto . th sport . ip daddr . th dport }
  }
  # Aviso a quien solo recibe de un nodo que cayó: sale de aquí como si lo dijera el otro lado, y su respuesta ya encuentra el corte.
  chain sin_seguir {
    type filter hook output priority raw; policy accept;
    oifname "$g" tcp sport @aviso_de notrack
  }
  chain disfrazar {
    type filter hook output priority mangle; policy accept;
    oifname != "$g" return
    ip saddr set tcp sport map @aviso_de tcp sport set tcp sport map @aviso_puerto
  }

  chain prerouting {
    type nat hook prerouting priority dstnat - 5; policy accept;
    iifname != "$g" return
    ip daddr $PUERTA tcp dport 80 redirect to :$p
    meta l4proto { tcp, udp } th dport 53 redirect to :53
    ether saddr . ip saddr @aceptados return
    tcp dport 80 tcp flags & (syn | ack) == syn redirect to :$p
  }
  chain entrada {
    type filter hook input priority filter - 5; policy accept;
    iifname != "$g" return
    ct state established,related accept
    udp dport { 53, 67 } accept
    tcp dport { 53, $p } accept
    icmp type echo-request limit rate 20/second accept
    drop
  }
  chain paso {
    type filter hook forward priority filter - 5; policy accept;
    iifname "$g" oifname "$g" drop
    meta mark @caidas meta l4proto tcp reject with tcp reset
    meta mark @caidas reject
    iifname "$g" jump de_invitados
    oifname "$g" jump a_invitados
    iifname "${m:-sin-malla}" jump de_nodos
    oifname "${m:-sin-malla}" ct state established,related counter name compartido accept
  }
  chain vetos {
    meta nfproto ipv6 drop
    ip daddr @privadas drop
    tcp dport { 23, 25, 135, 137-139, 445, 465, 587, 3389 } drop
    udp dport { 135, 137-139, 445 } drop
  }
  chain de_invitados {
    jump vetos
    ether saddr . ip saddr @instalados update @ip_instalados { ip saddr } update @sube_i { ip saddr limit rate over $bs bytes/second burst 65536 bytes } drop
    ether saddr . ip saddr @instalados jump subida
${m:+    ether saddr . ip saddr @instalados jump anotar}
    ether saddr . ip saddr @instalados counter name compartido accept
    ether saddr . ip saddr @aceptados update @sube { ip saddr limit rate over $bi bytes/second burst 65536 bytes } drop
    ether saddr . ip saddr @aceptados jump subida
${m:+    ether saddr . ip saddr @aceptados jump anotar}
    ether saddr . ip saddr @aceptados counter name compartido accept
    # Lo que viene a medias de otro nodo se calla un instante: un «no» aquí cortaría lo que ya tenía abierto.
    ct state new meta l4proto tcp tcp flags & (syn | ack) != syn drop
    ip daddr @jardin tcp dport 443 counter name compartido accept
    ip saddr != @echados meta l4proto tcp tcp flags & (syn | ack) != syn drop
    meta l4proto tcp reject with tcp reset
    drop
  }
  chain a_invitados {
    ct state != { established, related } ct mark & 0xffffff00 != 0x5300 drop
    ip daddr @ip_instalados update @baja_i { ip daddr limit rate over $bs bytes/second burst 65536 bytes } drop
    ip daddr != @ip_instalados update @baja { ip daddr limit rate over $bi bytes/second burst 65536 bytes } drop
    ip daddr @ip_instalados meta priority set 1:10
    ip daddr != @ip_instalados meta priority set 1:20
    counter name compartido accept
  }
  chain de_cedidos {
    jump subida
    jump anotar
    counter name compartido accept
  }
  chain de_nodos {
    ip saddr @cedidos ct state established jump de_cedidos
    ip saddr != @nodos drop
    jump vetos
    jump subida
    counter name compartido accept
  }
  chain postrouting {
    type nat hook postrouting priority srcnat - 5; policy accept;
    ct mark & 0xffffff00 == 0x5300 return
    ip saddr $RED oifname != "$g" masquerade
    ${m:+iifname "$m" oifname != "$m" masquerade}
  }
}
NFT
}

servir() {
  local c="$1" radio malla ipmalla puerto ki ks g=ss-gratis tmp pids=() adelante
  radio="$(leer "$c" radio)"; malla="$(leer "$c" malla.interfaz)"; ipmalla="$(leer "$c" malla.ip)"
  puerto="$(leer "$c" puerto)"; puerto="${puerto:-8380}"
  ki="$(leer "$c" kbpsInvitado)"; ki="${ki:-4000}"; ks="$(leer "$c" kbpsInstalado)"; ks="${ks:-$((ki * 2))}"
  local auto modo="" propia="" elegido=""; auto="$(leer "$c" auto)"
  if [ "$auto" = true ]; then
    local antes="" motivo canal_plan
    while :; do
      elegido="$(plan "$c")"; IFS='|' read -r modo radio canal_plan motivo <<<"$elegido"
      [ "$motivo" = "$antes" ] || { decir "$motivo"; antes="$motivo"; }
      # Con el teléfono suelto, tampoco el propio nodo gasta sus datos. Vuelve al quitar y poner el cable.
      [ "$modo" != datos ] || ! tiene nmcli || nmcli device disconnect "$radio" >/dev/null 2>&1 || true
      [ "$modo" = esperar ] || [ "$modo" = datos ] || break
      sleep 20
    done
  fi
  [ -n "$radio" ] || morir "falta «radio» en $c"
  tmp="$(mktemp -d /run/starseed-gratis.XXXXXX)"
  adelante="$(cat /proc/sys/net/ipv4/ip_forward)"
  local filtro=""; [ -z "$malla" ] || filtro="$(cat "/proc/sys/net/ipv4/conf/$malla/rp_filter")"

  # shellcheck disable=SC2317  # la llama el trap
  limpiar() {
    trap - EXIT INT TERM
    # Hasta que no se van del todo, sus puertos siguen ocupados para quien arranque después.
    [ "${#pids[@]}" -eq 0 ] || { kill "${pids[@]}" 2>/dev/null; wait "${pids[@]}" 2>/dev/null; } || true
    nft delete table inet starseed_gratis 2>/dev/null || true
    if tiene iptables; then
      while iptables -D INPUT -i "$g" -j ACCEPT 2>/dev/null; do :; done
      while iptables -D FORWARD -i "$g" -j ACCEPT 2>/dev/null; do :; done
      while iptables -D FORWARD -o "$g" -j ACCEPT 2>/dev/null; do :; done
    fi
    ip rule del iif "$g" lookup 1083 2>/dev/null || true
    while ip rule del pref 10830 2>/dev/null; do :; done
    ip route flush table all proto 183 2>/dev/null || true
    [ -z "$filtro" ] || echo "$filtro" >"/proc/sys/net/ipv4/conf/$malla/rp_filter"
    ip route flush table 1083 2>/dev/null || true
    ip route del default metric 9000 2>/dev/null || true
    ip link del "$g" 2>/dev/null || true
    [ -z "$propia" ] || iw dev "$propia" del 2>/dev/null || true
    # En automático la antena vuelve al sistema: si se fue el cable, recupera el Wi-Fi de siempre.
    [ "$modo" != libre ] || soltar_antena "$radio" yes
    echo "$adelante" >/proc/sys/net/ipv4/ip_forward
    rm -rf "$tmp"
  }
  trap limpiar EXIT
  trap 'exit 0' INT TERM

  if [ "$modo" = libre ]; then
    soltar_antena "$radio" no
  elif [ "$modo" = misma ]; then # una segunda interfaz sobre la misma antena, en el canal del router
    iw dev ssg0 del 2>/dev/null || true
    iw dev "$radio" interface add ssg0 type __ap addr "$(sed 's/^../06/' "/sys/class/net/$radio/address")"
    propia=ssg0; radio=ssg0; soltar_antena ssg0 no
  fi

  ip link del "$g" 2>/dev/null || true
  ip link add "$g" address "$MAC_PUERTA" type bridge
  [ ! -e "/proc/sys/net/ipv6/conf/$g/disable_ipv6" ] || echo 1 >"/proc/sys/net/ipv6/conf/$g/disable_ipv6"
  ip addr add "$PUERTA/16" dev "$g"
  ip link set "$g" up
  # Las reglas entran ANTES de abrir el paso y de que nadie pueda asociarse.
  reglas "$g" "$malla" "$puerto" "$ki" "$ks" | nft -f -
  tc qdisc replace dev "$g" root handle 1: htb default 20
  if tiene iptables; then # ufw y Docker cierran por defecto; lo nuestro lo filtra la tabla de arriba
    iptables -I INPUT -i "$g" -j ACCEPT; iptables -I FORWARD -i "$g" -j ACCEPT; iptables -I FORWARD -o "$g" -j ACCEPT
  fi
  ip rule add iif "$g" lookup 1083 2>/dev/null || true
  echo 1 >/proc/sys/net/ipv4/ip_forward
  # Por la malla vuelven respuestas de internet que salieron por otro nodo: con el filtro estricto se tirarían.
  [ -z "$malla" ] || echo 2 >"/proc/sys/net/ipv4/conf/$malla/rp_filter"

  local api; api="$(leer "$c" apiHttps)"
  # Lo que se abre antes de aceptar: dnsmasq apunta justo las direcciones que da a cada aparato. Si no sabe, lo hace el portal.
  local jardin=() h; h="$(leer "$c" jardin)"; h="${h:-$JARDIN}"
  if dnsmasq --version | grep -qw nftset && ! dnsmasq --version | grep -q no-nftset; then
    for h in ${h//,/ }; do jardin+=("--nftset=/$h/4#inet#starseed_gratis#jardin"); done
  fi
  # Sin dhcp-sequential-ip, dnsmasq elige la IP por la MAC: el mismo aparato recibe la misma en todos los nodos.
  : >"$tmp/reservas" # la rellena el portal con lo que cuentan los demás nodos
  dnsmasq --keep-in-foreground --conf-file=/dev/null --pid-file="$tmp/dnsmasq.pid" --user=root \
    --interface="$g" --bind-interfaces --except-interface=lo --no-hosts --cache-size=1000 \
    --dhcp-range=10.83.1.0,10.83.254.255,255.255.0.0,1h --dhcp-authoritative --dhcp-leasefile="$tmp/leases" --dhcp-hostsfile="$tmp/reservas" \
    --dhcp-option=option:router,"$PUERTA" --dhcp-option=option:dns-server,"$PUERTA" \
    --stop-dns-rebind --rebind-localhost-ok ${jardin[@]+"${jardin[@]}"} ${api:+--dhcp-option=114,"$api"} &
  pids+=($!)

  if [ "$(leer "$c" sinRadio)" = true ]; then
    ip link set "$radio" master "$g"; ip link set "$radio" type bridge_slave isolated on; ip link set "$radio" up
  else
    local canal pais; canal="${canal_plan:-$(leer "$c" canal)}"; pais="$(leer "$c" pais)"
    cat >"$tmp/hostapd.conf" <<HOST
interface=$radio
bridge=$g
driver=nl80211
ssid=$SSID
hw_mode=$( [ "${canal:-6}" -gt 14 ] && echo a || echo g )
channel=${canal:-6}
ieee80211n=$(con_n "$radio" && echo 1 || echo 0)
wmm_enabled=1
ap_isolate=1
max_num_sta=60
auth_algs=1
wpa=0
${pais:+country_code=$pais
ieee80211d=1}
HOST
    hostapd "$tmp/hostapd.conf" &
    pids+=($!)
  fi
  SG_TMP="$tmp" SG_RADIO="$radio" node "$AQUI/portal.mjs" "$c" &
  pids+=($!)
  decir "Wi-Fi gratuito en marcha por $radio${ipmalla:+ · malla $malla $ipmalla}"
  if [ "$auto" = true ]; then
    ( distintos=0 # tres miradas seguidas distintas: un parpadeo no apaga la red
      while sleep 20; do
        ahora="$(plan "$c")"
        case "$ahora" in "$elegido") distintos=0 ;; datos\|*) distintos=3 ;; *) distintos=$((distintos + 1)) ;; esac
        [ "$distintos" -lt 3 ] || { decir "cambió la conexión o la antena: se elige otra vez"; exit 0; }
      done ) &
    pids+=($!)
  fi
  # Si cae una pieza se quita todo: systemd lo vuelve a levantar entero.
  wait -n "${pids[@]}" || true
  decir "una pieza se paró: se quita todo"
  exit 1
}

activar() {
  local radio="" cable="" auto="" cap=20000 malla="" limitada="" canal=6 pais="" telefono="" casa="" minutos=0
  while [ $# -gt 0 ]; do
    case "$1" in --auto) auto=1; shift; continue ;; --telefono-wifi) telefono=1; shift; continue ;; esac
    [ $# -ge 2 ] || morir "falta el valor de $1"
    case "$1" in
      --radio) radio="$2" ;; --cable) cable="$2" ;; --capacidad) cap="$2" ;; --malla) malla="$2" ;; --limitada) limitada="$2" ;; --canal) canal="$2" ;; --pais) pais="$2" ;; --minutos) minutos="$2" ;;
      *) morir "no conozco $1" ;;
    esac
    shift 2
  done
  [ "$(id -u)" = 0 ] || morir "hace falta sudo"
  [[ "$cap" =~ ^[0-9]+$ && "$canal" =~ ^[0-9]+$ && "$minutos" =~ ^[0-9]+$ ]] || morir "--capacidad, --canal y --minutos son números"
  [[ -z "$limitada" || "$limitada" =~ ^[1-9][0-9]*:[1-9][0-9]*$ ]] || morir "--limitada va como KBPS:MB_DIA, por ejemplo 1000:200"
  local f; f="$(faltan)"
  [ -z "$cable" ] || f="$(for x in $f; do [ "$x" = hostapd ] || [ "$x" = iw ] || printf '%s ' "$x"; done)"
  [ -z "$f" ] || morir "faltan programas: $f. En Debian/Ubuntu: sudo apt install hostapd dnsmasq-base nftables iproute2 iw"
  if [ -n "$cable" ]; then
    [ -z "$radio" ] || morir "elige --radio o --cable"
    [ -e "/sys/class/net/$cable" ] && [ ! -e "/sys/class/net/$cable/wireless" ] || morir "$cable no es una conexión de cable"
    [ "$cable" != "$malla" ] || morir "el mismo cable no puede ser la malla y la antena"
    radio="$cable"
  fi
  if [ -n "$auto" ]; then
    [ -z "$radio" ] || morir "--auto elige la antena: no la indiques"
  else
    [ -n "$cable" ] || [ -e "/sys/class/net/$radio/wireless" ] || morir "indica la antena con --radio, o usa --auto (mira --estado)"
    [ "$radio" != "$(salida_actual)" ] || morir "$radio es la conexión a internet de este nodo. Usa --auto: emite con ella solo si puede hacer las dos cosas."
  fi
  local ipm=""
  [ -z "$malla" ] || { ipm="$(ip -4 -o addr show dev "$malla" 2>/dev/null | sed -n '1s/.*inet \([0-9.]*\).*/\1/p')"; [ -n "$ipm" ] || morir "$malla no tiene dirección IPv4"; }
  if [ -n "$telefono" ]; then
    casa="$(node "$AQUI/antenas.mjs" --router-de-casa)"; casa="${casa:-$(cat "$CASA" 2>/dev/null || true)}"
    [ -n "$casa" ] || morir "no se reconoce el camino de tu Wi-Fi, así que no se puede saber si el teléfono usa Wi-Fi o datos móviles. Conecta este nodo al Wi-Fi de casa y repite."
  fi
  mkdir -p "$DESTINO" /etc/starseed /var/lib/starseed
  [ -z "$casa" ] || echo "$casa" >"$CASA"
  install -m 755 "$AQUI/nodo-linux.sh" "$DESTINO/"; install -m 644 "$AQUI"/{portal,sesiones,direcciones,itinerancia,pagina,simbolo,antenas}.mjs "$DESTINO/"
  # El servicio es de root: su Node no puede ser uno que una persona sin permisos pueda cambiar.
  case "$(readlink -f "$(command -v node)")" in /usr/*) ;; *) install -m 755 "$(readlink -f "$(command -v node)")" "$DESTINO/node" ;; esac
  # Mitad para el nodo y mitad para la malla, sobre el 60 % de la capacidad (contrato §2).
  RADIO="$radio" CABLE="$cable" AUTO="$auto" TOTAL=$(( cap * 6 / 10 / 2 )) MALLA="$malla" IPM="$ipm" LIM="$limitada" CANAL="$canal" PAIS="$pais" CASA="$casa" node -e '
    const e=process.env,[k,m]=e.LIM.split(":").map(Number),t=+e.TOTAL;
    process.stdout.write(JSON.stringify({auto:!!e.AUTO,radio:e.RADIO,sinRadio:!!e.CABLE,canal:+e.CANAL,pais:e.PAIS||null,totalKbps:t,kbpsInvitado:Math.min(4000,t),kbpsInstalado:Math.min(8000,t),malla:e.MALLA?{interfaz:e.MALLA,ip:e.IPM}:null,limitada:e.LIM?{kbps:k,mbDia:m}:null,telefonoWifi:e.CASA||null},null,2)+"\n")' >"$CONF"
  [ -n "$auto" ] || soltar_antena "$radio" no
  cat >"/etc/systemd/system/$SERVICIO.service" <<UNIT
[Unit]
Description=Wi-Fi gratuito de la malla StarSeed
After=network-online.target
Wants=network-online.target
[Service]
ExecStart=$DESTINO/nodo-linux.sh --servir $CONF
Restart=always
RestartSec=10
[Install]
WantedBy=multi-user.target
UNIT
  puertos abrir
  systemctl daemon-reload
  systemctl stop "$SERVICIO-fin.timer" 2>/dev/null || true
  if [ "$minutos" -gt 0 ]; then
    systemctl disable "$SERVICIO" 2>/dev/null || true
    systemd-run --quiet --collect --unit="$SERVICIO-fin" --on-active="${minutos}min" "$DESTINO/nodo-linux.sh" --desactivar
  else systemctl enable "$SERVICIO"; fi
  systemctl restart "$SERVICIO"
  sleep 4
  systemctl is-active --quiet "$SERVICIO" || morir "no arrancó: journalctl -u $SERVICIO -n 40"
  if [ -z "$auto" ]; then decir "Encendido. Busca «$SSID» en cualquier aparato."; else decir "Encendido en automático. $(plan "$CONF" | cut -d'|' -f4)"; fi
}

desactivar() {
  [ "$(id -u)" = 0 ] || morir "hace falta sudo"
  local radio=""; [ ! -f "$CONF" ] || radio="$(leer "$CONF" radio)"
  systemctl stop "$SERVICIO-fin.timer" 2>/dev/null || true
  systemctl disable --now "$SERVICIO" 2>/dev/null || true
  rm -f "/etc/systemd/system/$SERVICIO.service" "$CONF"
  systemctl daemon-reload
  puertos cerrar
  [ -z "$radio" ] || soltar_antena "$radio" yes
  decir "Apagado. Todo queda como estaba."
}

con_node
case "${1:---estado}" in
  --estado) estado ;;
  --activar) shift; activar "$@" ;;
  --desactivar) desactivar ;;
  --puertos) [ "$(id -u)" = 0 ] || morir "hace falta sudo"; [ -n "$(cortafuegos)" ] || decir "No hay cortafuegos que abrir."; puertos abrir ;;
  --servir) servir "${2:-$CONF}" ;;
  *) sed -n '2,12p' "$0"; exit 2 ;;
esac
