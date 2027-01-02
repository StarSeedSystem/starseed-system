#!/usr/bin/env bash
# Wi-Fi gratuito de la malla en un nodo Linux (INT1222) · contrato: architecture/internet-gratuito-malla-1222.md
#   nodo-linux.sh --estado                      mira y no cambia nada
#   nodo-linux.sh --datos                       lo mismo para la app: una línea clave=valor por dato
#   sudo nodo-linux.sh --activar --auto [...]   elige la antena, y la cambia sola si conectas un cable u otra antena
#   sudo nodo-linux.sh --activar --radio wlan1 [--capacidad KBPS] [--malla IFAZ] [--limitada KBPS:MB_DIA] [--canal N] [--pais ES]
#   sudo nodo-linux.sh --activar --cable eth1 [...]   la antena es un router cualquiera en modo punto de acceso, sin clave
#       [--telefono-wifi]   el internet llega por un teléfono con cable USB: vale solo mientras esté en el Wi-Fi de casa
#       [--telefono-bluetooth MAC]   lo mismo sin cable, con un teléfono ya vinculado (mira --vincular)
#       [--minutos N]       se apaga solo a los N minutos y no vuelve al reiniciar
#       [--instalar]        instala los programas que falten con el gestor de paquetes del sistema
#   sudo nodo-linux.sh --desactivar             lo deja como estaba
#   sudo nodo-linux.sh --puertos                solo deja pasar a las demás neuronas por el cortafuegos (también lo hace --activar)
#   nodo-linux.sh --vincular                    vincula por Bluetooth el teléfono que tenga abiertos sus ajustes de Bluetooth
#   nodo-linux.sh --servir CONFIG.json          lo que ejecuta el servicio (primer plano)
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICIO=starseed-internet-gratuito
CONF=/etc/starseed/internet-gratuito.json
DESTINO=/opt/starseed/internet-gratuito
CASA=/var/lib/starseed/router-de-casa
TELEFONO=starseed-telefono # la conexión de NetworkManager con el teléfono vinculado
PUERTOS=/etc/starseed/puertos-neuronas # existe si los abrió este guion
SSID="StarSeed Internet Libre"
# Iguales en TODOS los nodos: para el aparato, cambiar de nodo es seguir en la misma red.
PUERTA=10.83.0.1
MAC_PUERTA=02:53:53:83:00:01
RED=10.83.0.0/16
MODULOS="portal sesiones direcciones itinerancia pagina simbolo antenas reparto ritmo enlace nombres"
JARDIN=starseed-os.vercel.app,nxstilnyidvkqeosofuh.supabase.co # lo mismo que `jardin` en portal.mjs

decir() { printf '%s\n' "$*"; }
morir() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
tiene() { command -v "$1" >/dev/null 2>&1; }
# En un nodo sin memoria, arrancar Node cuesta segundos: `servir` lee toda la configuración de una vez y aquí se busca en ella.
PLANA=""
aplanar() { node -e 'const f=(o,p)=>Object.entries(o).flatMap(([k,v])=>v&&typeof v=="object"&&!Array.isArray(v)?f(v,p+k+"."):v==null?[]:[p+k+"="+v]);console.log(f(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")),"").join("\n"))' "$1"; }
leer() { if [ -n "$PLANA" ]; then sed -n "s/^${2//./\\.}=//p" <<<"$PLANA"; return; fi; node -e 'const c=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"));const v=process.argv[2].split(".").reduce((o,k)=>o?.[k],c);process.stdout.write(v==null?"":String(v))' "$1" "$2"; }
faltan() { local f=() x; for x in ip nft tc dnsmasq node iw hostapd; do tiene "$x" || f+=("$x"); done; echo "${f[*]:-}"; }
salida_actual() { ip -4 route show default 2>/dev/null | sed -n '1s/.* dev \([^ ]*\).*/\1/p'; }

# Sin sudo, Debian no busca en sbin y `--estado` diría que falta todo.
PATH="$PATH:/usr/sbin:/sbin"
# El servicio y sudo no ven el Node instalado en la carpeta de una persona.
con_node() {
  [ ! -x "$AQUI/node" ] || PATH="$AQUI:$PATH"
  tiene node && return
  local casa n; casa="$(getent passwd "${SUDO_USER:-${PKEXEC_UID:-$(id -un)}}" | cut -d: -f6)"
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
# INT1222-V · Lo que enseña la app en «Permisos de tu neurona» (wifi_gratis.rs). Sin sudo y sin cambiar nada.
datos() {
  local x bt=no dia=si conf="" usa=""
  ! tiene bluetoothctl || [ -z "$(ls /sys/class/bluetooth 2>/dev/null)" ] || ! systemctl is-active --quiet bluetooth 2>/dev/null || bt=si
  for x in $MODULOS; do cmp -s "$AQUI/$x.mjs" "$DESTINO/$x.mjs" || dia=no; done
  cmp -s "$AQUI/nodo-linux.sh" "$DESTINO/nodo-linux.sh" || dia=no
  if [ -r "$CONF" ]; then conf="$CONF"; usa="$(sed -n 's/^ *"bluetooth": "\(.*\)".*/\1/p' "$CONF")"; fi
  decir "faltan=$(faltan)"
  decir "bluetooth=$bt"
  decir "telefono=${usa:-$([ "$bt" = no ] || telefonos Paired | head -n1)}"
  decir "usa_telefono=$([ -z "$usa" ] && echo no || echo si)"
  decir "al_dia=$dia"
  decir "encendido=$(if systemctl is-active --quiet "$SERVICIO" 2>/dev/null; then echo si; else echo no; fi)"
  ! tiene node || decir "plan=$(plan "$conf")"
}
# Solo con --instalar. La app ya ha dicho qué se instala antes de pedir la contraseña.
instalar() {
  decir "Instalo lo que falta: $1"
  if tiene apt-get; then
    local p="hostapd dnsmasq-base nftables iproute2 iw"
    export DEBIAN_FRONTEND=noninteractive
    # shellcheck disable=SC2086  # son varios paquetes
    apt-get install -y --no-install-recommends $p >&2 || { apt-get update >&2 && apt-get install -y --no-install-recommends $p >&2; } || true
  elif tiene dnf; then dnf install -y hostapd dnsmasq nftables iproute-tc iw >&2 || true
  elif tiene pacman; then pacman -S --noconfirm --needed hostapd dnsmasq nftables iproute2 iw >&2 || true
  fi
}
con_n() { iw phy "phy$(iw dev "$1" info 2>/dev/null | sed -n 's/.*wiphy //p')" info 2>/dev/null | grep -qE '^[[:space:]]*HT20(/HT40)?$'; } # ¿es Wi-Fi 4 o más?
# INT1222-T · El teléfono por Bluetooth entra siempre detrás del Wi-Fi de casa (métrica 900): el nodo no lo usa hasta que su
# antena deja el Wi-Fi para emitir, y eso solo pasa si el teléfono está en ese mismo Wi-Fi.
tel_puesto() { LC_ALL=C nmcli -t -f GENERAL.STATE connection show "$TELEFONO" 2>/dev/null | grep -q ':activated$'; }
tel_subir() {
  local d
  tel_puesto || nmcli -w 30 connection up "$TELEFONO" >/dev/null 2>&1 || return 0
  # Con el filtro estricto (ufw lo pone) se tirarían las respuestas de la comprobación: el Wi-Fi de casa aún va por delante.
  for d in /sys/class/net/*; do ! grep -qs '^DEVTYPE=bluetooth$' "$d/uevent" || echo 2 >"/proc/sys/net/ipv4/conf/${d##*/}/rp_filter"; done
}
tel_bajar() { nmcli connection down "$TELEFONO" >/dev/null 2>&1 || true; }
telefonos() { # Paired | (nada: todos los que se ven)
  local m
  for m in $(bluetoothctl devices ${1:+"$1"} 2>/dev/null | sed -n 's/^Device \([0-9A-F:]*\) .*/\1/p'); do
    ! bluetoothctl info "$m" 2>/dev/null | grep -q 'Icon: phone' || echo "$m"
  done
}
# Se puede empezar desde los dos lados: el nodo busca el teléfono y a la vez se deja ver, porque muchos Android solo se
# dejan encontrar en «Vincular dispositivo nuevo», y ahí es más fácil tocar el nombre del nodo. Todo va en UNA sesión de
# bluetoothctl: con dos, la confirmación podía llegarle a otra o al aviso del escritorio (blueman), que nadie está mirando.
# Si no sale a la primera se repite sola; la última vez, comparando un código. Deja su registro para saber qué falló.
vincular() {
  tiene bluetoothctl || morir "falta bluetoothctl. En Debian/Ubuntu: sudo apt install bluez"
  local m="" visto="" fin i lista yo reg cola sesion desde=0 marca=0 intentos=0 fallo="" orden vueltas=${VINCULAR_S:-180}
  dato() { bluetoothctl info "$1" 2>/dev/null | sed -n "s/^[[:space:]]*$2: //p" | head -n1; }
  m="$(telefonos Paired | head -n1)"
  if [ -z "$m" ]; then
    yo="$(bluetoothctl show 2>/dev/null | sed -n 's/^[[:space:]]*Name: //p' | head -n1)"
    reg="${XDG_STATE_HOME:-$HOME/.local/state}/starseed"; mkdir -p "$reg"; reg="$reg/vincular.log"; : >"$reg"
    cola="$(mktemp -d)"; mkfifo "$cola/f"
    bluetoothctl --agent NoInputNoOutput <"$cola/f" >"$reg" 2>&1 & sesion=$!
    exec 9>"$cola/f"; rm -r "$cola"
    # Antes de «Agent registered» no acepta órdenes sobre quién confirma, y entonces confirma el escritorio (blueman).
    for ((i = 0; i < 10; i++)); do ! grep -aq 'Agent registered' "$reg" || break; sleep 1; done
    printf '%s\n' "power on" default-agent "pairable on" "discoverable on" "menu scan" "transport bredr" back "scan on" >&9
    decir "En el teléfono abre «Vincular dispositivo nuevo» y toca «${yo:-este nodo}» en cuanto salga. Yo también lo busco…"
    for ((i = 0; i < vueltas; i++)); do
      sleep 1; kill -0 "$sesion" 2>/dev/null || break
      ! tail -c 200 "$reg" | grep -aq '(yes/no)' || echo yes >&9
      m="$(telefonos Paired | head -n1)"; [ -z "$m" ] || break
      if [ -z "$visto" ]; then
        lista="$(telefonos)"; [ -n "$lista" ] || continue
        num_tel=$(wc -l <<<"$lista")
        if [ "$num_tel" -gt 1 ] && ! [ -t 0 ]; then
          # Sin terminal interactiva y varios teléfonos: requerir STARSEED_TELEFONO
          if [ -n "${STARSEED_TELEFONO:-}" ]; then
            # Buscar por MAC exacta o por nombre
            elegido=""
            while read -r mac; do
              nombre=$(dato "$mac" Name)
              if [ "$mac" = "$STARSEED_TELEFONO" ] || [ "$nombre" = "$STARSEED_TELEFONO" ]; then
                elegido="$mac"
                break
              fi
            done <<<"$lista"
            [ -n "$elegido" ] || morir "STARSEED_TELEFONO='$STARSEED_TELEFONO' no coincide con ningún teléfono visible: $(while read -r mac; do echo -n "$(dato "$mac" Name) ($mac) "; done <<<"$lista")"
            visto="$elegido"
          else
            # Mostrar la lista y pedir que se indique uno
            decir "Veo varios teléfonos y no hay terminal interactiva para elegir:"
            while read -r mac; do
              decir "  $(dato "$mac" Name) ($mac)"
            done <<<"$lista"
            morir "Indica cuál vincular con la variable STARSEED_TELEFONO (nombre o dirección MAC exacta)."
          fi
        else
          visto="$(head -n1 <<<"$lista")"
          if [ "$num_tel" -gt 1 ] && [ -t 0 ]; then
            decir "Veo varios teléfonos. ¿Cuál es el tuyo?"
            fin=0; while read -r mac; do fin=$((fin + 1)); decir "  $fin. $(dato "$mac" Name)"; done <<<"$lista"
            read -r -p "  Número: " fin; [[ "$fin" =~ ^[0-9]+$ ]] || fin=1
            visto="$(sed -n "${fin}p" <<<"$lista")"
          fi
        fi
        decir "Veo «$(dato "$visto" Name)». Acepta «Vincular» en el teléfono cuando te pregunte."
        echo "scan off" >&9; desde=$((i + 5)); continue # unos segundos por si ya lo está pidiendo el teléfono
      fi
      if [ "$marca" -gt 0 ]; then # hay una petición nuestra en marcha
        fallo="$(tail -c "+$marca" "$reg" | sed -n 's/.*Failed to pair: \([A-Za-z.]*\).*/\1/p' | tail -n1)"
        [ -n "$fallo" ] || [ $((i - desde)) -ge 45 ] || continue
        marca=0; desde=$((i + 5)); [ "$intentos" -lt 3 ] || break
        decir "No ha salido (${fallo:-sin respuesta del teléfono}). Lo intento otra vez: acepta en el teléfono."
        if [ "$intentos" -ge 2 ]; then
          for orden in "agent off" "agent KeyboardDisplay" default-agent; do echo "$orden" >&9; sleep 1; done
        fi
      elif [ "$i" -ge "$desde" ]; then
        if [ "$(dato "$visto" Connected)" = yes ] && [ "$i" -lt $((desde + 20)) ]; then continue; fi # lo pide el teléfono
        intentos=$((intentos + 1)); marca=$(($(stat -c %s "$reg") + 1)); desde=$i; echo "pair $visto" >&9
      fi
    done
    printf '%s\n' "scan off" "discoverable off" quit >&9; exec 9>&-; sleep 1; kill "$sesion" 2>/dev/null || true
    [ -n "$m$visto" ] || morir "no veo ningún teléfono. Abre en él «Vincular dispositivo nuevo» y deja esa pantalla abierta."
    [ -n "$m" ] || morir "no se pudo vincular (${fallo:-sin respuesta del teléfono}). Si «${yo:-este nodo}» ya sale en la lista de Bluetooth del teléfono, tócalo, elige «Olvidar» o «Desvincular» y repite."
  fi
  bluetoothctl trust "$m" >/dev/null 2>&1 || true
  decir "Teléfono vinculado: $m"
  decir "Déjalo a uno o dos metros de este nodo: de lejos pasa muy poco internet."
}
# Lo que suben los invitados pasa por aquí para poder repartirlo igual que lo que bajan. Sin `ifb` quedan los topes de nftables.
# Se desvía en la antena y no en el puente: con Docker en el nodo (br_netfilter), en el puente se pierde el seguimiento de la conexión.
# `tbf` aquí no frena nada: parte los paquetes que el núcleo junta de 64 KB en 64 KB, que falsean los turnos entre aparatos.
cola() {
  tc qdisc del dev "$1" root 2>/dev/null || true
  if tc qdisc add dev "$1" root handle 2: tbf rate 1gbit burst 2000 limit 100000 2>/dev/null; then tc qdisc add dev "$1" parent 2:1 handle 1: htb default 2
  else tc qdisc add dev "$1" root handle 1: htb default 2; fi
}
colas() { # interfaz antena
  cola "$1"
  ip link del ssg-sube 2>/dev/null || true
  if ip link add ssg-sube type ifb 2>/dev/null; then
    ip link set ssg-sube up
    cola ssg-sube
    tc qdisc del dev "$2" ingress 2>/dev/null || true
    tc qdisc add dev "$2" handle ffff: ingress
    tc filter add dev "$2" parent ffff: protocol ip u32 match u32 0 0 action mirred egress redirect dev ssg-sube 2>/dev/null || ip link del ssg-sube
  fi
}
soltar_antena() { ! tiene nmcli || nmcli device set "$1" managed "$2" >/dev/null 2>&1 || true; }

reglas() { # interfaz malla puerto kbpsInvitado kbpsInstalado puertoNombres
  # El tope de cada aparato lo pone su cola (reparto.mjs). Estos van un 10 % por encima, por si una cola faltara.
  local g="$1" m="$2" p="$3" n="$6" bi=$(( $4 * 1100 / 8 )) bs=$(( $5 * 1100 / 8 ))
  cat <<NFT
table inet starseed_gratis
delete table inet starseed_gratis
table inet starseed_gratis {
  counter compartido { }
  counter app_baja { }
  counter app_sube { }
  counter nodos_baja { }
  counter nodos_sube { }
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
  chain bajada { }

  # Lo que este mismo nodo da a otras neuronas por la app (47071): sale de la misma conexión y se descuenta (ritmo.mjs).
  chain app_entra { type filter hook input priority filter - 6; policy accept; iifname != "lo" tcp dport 47071 counter name app_sube; }
  chain app_sale { type filter hook output priority filter; policy accept; oifname != "lo" tcp sport 47071 counter name app_baja; }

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
    # Quien no ha aceptado pregunta los nombres a nombres.mjs: siempre contesta, y sin respuesta no se abriría la ventana.
    ether saddr . ip saddr != @aceptados udp dport 53 redirect to :$n
    meta l4proto { tcp, udp } th dport 53 redirect to :53
    ether saddr . ip saddr @aceptados return
    tcp dport 80 tcp flags & (syn | ack) == syn redirect to :$p
  }
  chain entrada {
    type filter hook input priority filter - 5; policy accept;
    iifname != "$g" return
    ct state established,related accept
    udp dport { 53, 67, $n } accept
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
    oifname "${m:-sin-malla}" ct state established,related counter name nodos_baja jump bajada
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
    counter name compartido accept
  }
  chain de_cedidos {
    jump subida
    jump anotar
    counter name compartido accept
  }
  chain de_nodos {
    counter name nodos_sube
    ip saddr @cedidos ct state established jump de_cedidos
    ip saddr != @nodos drop
    jump vetos
    jump subida
    counter name compartido accept
  }
  chain postrouting {
    type nat hook postrouting priority srcnat - 5; policy accept;
    ct mark & 0xffffff00 == 0x5300 return
    # Salen siempre por estos puertos, que el sistema no usa para sí: así se les reconoce también a la vuelta (enlace.mjs).
    ip saddr $RED oifname != "$g" meta l4proto { tcp, udp } masquerade to :61440-65535
    ip saddr $RED oifname != "$g" masquerade
    ${m:+iifname "$m" oifname != "$m" masquerade}
  }
}
NFT
}

servir() {
  local c="$1" radio malla ipmalla puerto nombres ki ks g=ss-gratis tmp pids=() adelante
  PLANA="$(aplanar "$c")"
  radio="$(leer "$c" radio)"; malla="$(leer "$c" malla.interfaz)"; ipmalla="$(leer "$c" malla.ip)"
  puerto="$(leer "$c" puerto)"; puerto="${puerto:-8380}"; nombres="$(leer "$c" puertoNombres)"; nombres="${nombres:-8353}"
  ki="$(leer "$c" kbpsInvitado)"; ki="${ki:-4000}"; ks="$(leer "$c" kbpsInstalado)"; ks="${ks:-$((ki * 2))}"
  local auto modo="" propia="" elegido="" bt; auto="$(leer "$c" auto)"; bt="$(leer "$c" bluetooth)"
  if [ "$auto" = true ]; then
    local antes="" motivo canal_plan
    while :; do
      # Sin otra salida no se conecta: el nodo gastaría lo del teléfono antes de saber si son sus datos móviles.
      [ -z "$bt" ] || [ -z "$(salida_actual)" ] || tel_subir
      elegido="$(plan "$c")"; IFS='|' read -r modo radio canal_plan motivo <<<"$elegido"
      [ "$motivo" = "$antes" ] || { decir "$motivo"; antes="$motivo"; }
      # Con el teléfono suelto, tampoco el propio nodo gasta sus datos. Vuelve al quitar y poner el cable.
      [ "$modo" != datos ] || ! tiene nmcli || { tel_bajar; nmcli device disconnect "$radio" >/dev/null 2>&1 || true; }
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
    tc qdisc del dev "$radio" ingress 2>/dev/null || true
    ip link del ssg-sube 2>/dev/null || true
    # Antes el desvío que su destino: al revés, el teléfono se quedaría sin dejar pasar nada.
    [ ! -s "$tmp/enlace" ] || tc qdisc del dev "$(cat "$tmp/enlace")" clsact 2>/dev/null || true
    ip link del ssg-tel 2>/dev/null || true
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
    # Al soltarla se queda con la dirección y la ruta del Wi-Fi que acaba de dejar, y el nodo seguiría saliendo por ahí.
    ip addr flush dev "$radio" 2>/dev/null || true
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
  reglas "$g" "$malla" "$puerto" "$ki" "$ks" "$nombres" | nft -f -
  colas "$g" "$radio"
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
      # Por Bluetooth se corta y vuelve a menudo. La red sigue unos cinco minutos sin internet, con su ventana, mientras se
      # recupera: quitarla y ponerla cada vez se ve en los aparatos como una red que aparece y desaparece.
      aguanta=3; [ -z "$bt" ] || aguanta=12
      while sleep 20; do
        [ -z "$bt" ] || tel_subir
        ahora="$(plan "$c")" # sin el motivo: cambia al pasar de elegir el teléfono a salir ya por él
        case "$ahora" in "${elegido%|*}|"*) distintos=0 ;; datos\|*) [ -z "$bt" ] || tel_bajar; distintos=$aguanta ;; *) distintos=$((distintos + 1)) ;; esac
        [ "$distintos" -lt "$aguanta" ] || { decir "cambió la conexión o la antena: se elige otra vez (${ahora##*|})"; exit 0; }
      done ) &
    pids+=($!)
  fi
  # Si cae una pieza se quita todo: systemd lo vuelve a levantar entero.
  wait -n "${pids[@]}" || true
  decir "una pieza se paró: se quita todo"
  exit 1
}

activar() {
  local radio="" cable="" auto="" cap=20000 malla="" limitada="" canal=6 pais="" telefono="" bt="" casa="" minutos=0 instalar=""
  while [ $# -gt 0 ]; do
    case "$1" in --auto) auto=1; shift; continue ;; --telefono-wifi) telefono=1; shift; continue ;; --instalar) instalar=1; shift; continue ;; esac
    [ $# -ge 2 ] || morir "falta el valor de $1"
    case "$1" in
      --radio) radio="$2" ;; --cable) cable="$2" ;; --capacidad) cap="$2" ;; --malla) malla="$2" ;; --limitada) limitada="$2" ;; --canal) canal="$2" ;; --pais) pais="$2" ;; --minutos) minutos="$2" ;;
      --telefono-bluetooth) bt="$2"; telefono=1 ;;
      *) morir "no conozco $1" ;;
    esac
    shift 2
  done
  [ "$(id -u)" = 0 ] || morir "hace falta sudo"
  [[ "$cap" =~ ^[0-9]+$ && "$canal" =~ ^[0-9]+$ && "$minutos" =~ ^[0-9]+$ ]] || morir "--capacidad, --canal y --minutos son números"
  [[ -z "$limitada" || "$limitada" =~ ^[1-9][0-9]*:[1-9][0-9]*$ ]] || morir "--limitada va como KBPS:MB_DIA, por ejemplo 1000:200"
  if [ -n "$bt" ]; then
    [ -n "$auto" ] || morir "--telefono-bluetooth va con --auto"
    [[ "$bt" =~ ^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$ ]] || morir "--telefono-bluetooth necesita la dirección que da --vincular"
    tiene nmcli || morir "para el teléfono por Bluetooth hace falta NetworkManager"
  fi
  local f; f="$(faltan)"
  [ -z "$instalar" ] || [ -z "$f" ] || { instalar "$f"; f="$(faltan)"; }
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
  if [ -n "$bt" ]; then
    nmcli connection delete "$TELEFONO" >/dev/null 2>&1 || true
    nmcli connection add type bluetooth con-name "$TELEFONO" ifname '*' autoconnect no addr "$bt" bt-type panu ipv4.route-metric 900 ipv6.method disabled >/dev/null || morir "NetworkManager no acepta el teléfono"
  fi
  mkdir -p "$DESTINO" /etc/starseed /var/lib/starseed
  [ -z "$casa" ] || echo "$casa" >"$CASA"
  install -m 755 "$AQUI/nodo-linux.sh" "$DESTINO/"; for f in $MODULOS; do install -m 644 "$AQUI/$f.mjs" "$DESTINO/"; done
  # El servicio es de root: su Node no puede ser uno que una persona sin permisos pueda cambiar.
  case "$(readlink -f "$(command -v node)")" in /usr/*) ;; *) install -m 755 "$(readlink -f "$(command -v node)")" "$DESTINO/node" ;; esac
  # Mitad para el nodo y mitad para la malla, sobre el 60 % de la capacidad (contrato §2).
  RADIO="$radio" CABLE="$cable" AUTO="$auto" TOTAL=$(( cap * 6 / 10 / 2 )) MALLA="$malla" IPM="$ipm" LIM="$limitada" CANAL="$canal" PAIS="$pais" CASA="$casa" BT="$bt" node -e '
    const e=process.env,[k,m]=e.LIM.split(":").map(Number),t=+e.TOTAL;
    process.stdout.write(JSON.stringify({auto:!!e.AUTO,radio:e.RADIO,sinRadio:!!e.CABLE,canal:+e.CANAL,pais:e.PAIS||null,totalKbps:t,kbpsInvitado:Math.min(4000,t),kbpsInstalado:Math.min(8000,t),malla:e.MALLA?{interfaz:e.MALLA,ip:e.IPM}:null,limitada:e.LIM?{kbps:k,mbDia:m}:null,telefonoWifi:e.CASA||null,bluetooth:e.BT||null},null,2)+"\n")' >"$CONF"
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
# Lo que hace es poco, pero tarde no sirve: en un nodo cargado, o sin memoria para todo, tiene que pasar delante.
Nice=-5
CPUWeight=1000
IOWeight=1000
MemoryMin=200M
MemorySwapMax=0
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
  ! tiene nmcli || nmcli connection delete "$TELEFONO" >/dev/null 2>&1 || true
  systemctl daemon-reload
  puertos cerrar
  [ -z "$radio" ] || soltar_antena "$radio" yes
  decir "Apagado. Todo queda como estaba."
}

con_node
case "${1:---estado}" in
  --estado) estado ;;
  --datos) datos ;;
  --activar) shift; activar "$@" ;;
  --desactivar) desactivar ;;
  --puertos) [ "$(id -u)" = 0 ] || morir "hace falta sudo"; [ -n "$(cortafuegos)" ] || decir "No hay cortafuegos que abrir."; puertos abrir ;;
  --vincular) vincular ;;
  --servir) servir "${2:-$CONF}" ;;
  *) sed -n '2,16p' "$0"; exit 2 ;;
esac
