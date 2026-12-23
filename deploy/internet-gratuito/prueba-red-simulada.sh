#!/usr/bin/env bash
# Prueba de extremo a extremo del Wi-Fi gratuito (INT1222) con espacios de red de Linux: un internet de mentira, una red de
# casa, dos nodos unidos por la malla (el B sin internet propio) y dos aparatos sin StarSeed OS. Ejecuta los mismos
# `nodo-linux.sh --servir` y `portal.mjs` que un nodo real; lo único que falta es la radio (hostapd), que aquí es un cable.
#   sudo bash prueba-red-simulada.sh [navegar|reparto|limitada|telefono|caminar]   (sin nada, todas; necesita ip, nft, tc, dnsmasq, busybox, curl, ping, node y python3)
set -uo pipefail
PARTE="${1:-todo}"
AQUI="$(cd "$(dirname "$0")" && pwd)"
T="$(mktemp -d)"
P=ssg$$
FALLOS=0
PIDS=()
en() { local n="$1"; shift; ip netns exec "$P$n" "$@"; }
bien() { printf 'ok    %s\n' "$1"; }
mal() { printf 'FALLO %s\n' "$1"; FALLOS=$((FALLOS + 1)); }
es() { if [ "$2" = "$3" ]; then bien "$1"; else mal "$1 · esperaba «$2», salió «$3»"; fi; }
hasta() { local s="$1" i; shift; for ((i = 0; i < s * 4; i++)); do "$@" && return 0; sleep 0.25; done; return 1; }
fin() {
  local p n
  for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null; done
  sleep 1
  for n in inet casa a b c mallas aire c1 c2 tel movil isp; do for p in $(ip netns pids "$P$n" 2>/dev/null); do kill -9 "$p" 2>/dev/null; done; done
  wait 2>/dev/null
  for n in inet casa a b c mallas aire c1 c2 tel movil isp; do ip netns del "$P$n" 2>/dev/null; rm -rf "/etc/netns/$P$n"; done
  if [ "$FALLOS" -gt 0 ]; then echo "--- nodo A"; tail -25 "$T/a.log"; echo "--- nodo B"; tail -25 "$T/b.log"; [ ! -f "$T/c.log" ] || { echo "--- nodo C"; tail -25 "$T/c.log"; }; fi
  rm -rf "$T"
}
trap fin EXIT

for n in inet casa a b aire c1 c2; do ip netns add "$P$n"; en "$n" ip link set lo up; done
cable() { ip link add "x$1$$" type veth peer name "y$1$$"; ip link set "x$1$$" netns "$P$2" name "$3"; ip link set "y$1$$" netns "$P$4" name "$5"; en "$2" ip link set "$3" up; en "$4" ip link set "$5" up; }
cable 1 inet lan a wan; cable 2 inet lan2 casa eth; cable 3 a mesh b mesh; cable 4 aire ra a radio; cable 5 aire rb b radio; cable 6 aire p1 c1 wifi; cable 7 aire p2 c2 wifi

# Internet y la red de casa (192.168.50.0/24) con una impresora que un invitado no debe alcanzar.
en inet ip link add puente address 02:00:00:00:50:01 type bridge; en inet ip link set lan master puente; en inet ip link set lan2 master puente; en inet ip link set puente up
en inet ip addr add 192.168.50.1/24 dev puente; en inet ip addr add 45.0.0.10/32 dev lo; en inet ip addr add 45.0.0.20/32 dev lo
en casa ip addr add 192.168.50.9/24 dev eth; en casa ip route add default via 192.168.50.1
en a ip addr add 192.168.50.2/24 dev wan; en a ip route add default via 192.168.50.1
en a ip addr add 10.84.0.1/24 dev mesh; en b ip addr add 10.84.0.2/24 dev mesh
for n in a b; do mkdir -p "/etc/netns/$P$n"; echo "nameserver 45.0.0.10" >"/etc/netns/$P$n/resolv.conf"; done
for n in c1 c2; do mkdir -p "/etc/netns/$P$n"; echo "nameserver 10.83.0.1" >"/etc/netns/$P$n/resolv.conf"; done
en inet dnsmasq --keep-in-foreground --conf-file=/dev/null --pid-file="$T/d.pid" --no-resolv --no-hosts --address=/ejemplo.prueba/45.0.0.10 --address=/jardin.prueba/45.0.0.20 >/dev/null 2>&1 & PIDS+=($!)
mkdir "$T/www"; echo hola >"$T/www/index.html"; head -c 3000000 /dev/zero >"$T/www/grande"; head -c 9000000 /dev/zero >"$T/www/enorme"; echo ventana >"$T/www/internet"
for ip in 45.0.0.10:80 45.0.0.10:8080 45.0.0.10:25 45.0.0.20:443; do en inet python3 -m http.server -d "$T/www" -b "${ip%:*}" "${ip#*:}" >/dev/null 2>&1 & PIDS+=($!); done
en casa python3 -m http.server -d "$T/www" 80 >/dev/null 2>&1 & PIDS+=($!)

# El aire: cada antena es un tramo aparte; cambiar de nodo es cambiar de tramo.
for x in a b; do en aire ip link add "br$x" type bridge; en aire ip link set "r$x" master "br$x"; en aire ip link set "br$x" up; done
a_nodo() { if [ "$2" = - ]; then en aire ip link set "$1" nomaster; else en aire ip link set "$1" master "br$2"; en aire ip link set "$1" type bridge_slave isolated on; fi; }

conf() { # nodo ip-malla total invitado instalado extra
  printf '{"radio":"radio","sinRadio":true,"malla":{"interfaz":"mesh","ip":"%s"},"totalKbps":%s,"kbpsInvitado":%s,"kbpsInstalado":%s,"cicloMs":500,"graciaMs":4000,"web":"http://jardin.prueba:443/","jardin":["jardin.prueba"],"usoEn":"%s"%s}' "$2" "$3" "$4" "$5" "$T/uso-$1.json" "$6" >"$T/$1.json"
}
declare -A NODO
encender() { ip netns exec "$P$1" bash "$AQUI/nodo-linux.sh" --servir "$T/$1.json" >>"$T/$1.log" 2>&1 & NODO[$1]=$!; PIDS+=($!); }
conf a 10.84.0.1 12000 4000 8000 ""; conf b 10.84.0.2 12000 4000 8000 ""
encender a; encender b
listo() { en "$1" curl -s -o /dev/null -m1 http://10.83.0.1:8380/; }
hasta 10 listo a || mal "el nodo A no arranca"; hasta 10 listo b || mal "el nodo B no arranca"
hasta 10 bash -c "ip netns exec ${P}b ip route show table 1083 | grep -q 10.84.0.1" && bien "B, sin internet, encuentra a A solo y sale por él" || mal "B no encuentra a A"

cat >"$T/dhcp.sh" <<'S'
[ "$1" = bound ] || [ "$1" = renew ] || exit 0
ip addr flush dev "$interface"; ip addr add "$ip/16" dev "$interface"; ip route replace default via "$router"
S
chmod +x "$T/dhcp.sh"
dhcp() { en "$1" ip addr flush dev wifi; en "$1" busybox udhcpc -i wifi -n -q -t 5 -T 1 -s "$T/dhcp.sh" >/dev/null 2>&1; en "$1" ip -4 -o addr show wifi | sed -n 's/.*inet \([0-9.]*\).*/\1/p'; }
codigo() { local n="$1"; shift; en "$n" curl -s -o /dev/null -m 2 -w '%{http_code}' "$@"; }
aceptar() { codigo "$1" -d condiciones=si http://10.83.0.1/aceptar; }

kbps() { en "$1" curl -s -o /dev/null -m 25 -w '%{speed_download}' "${2:-http://ejemplo.prueba:8080/grande}" | awk '{printf "%d", $1*8/1000}'; }

if [ "$PARTE" = todo ] || [ "$PARTE" = navegar ]; then
echo "— un aparato sin StarSeed OS llega al nodo A"
a_nodo p1 a; IP1="$(dhcp c1)"
case "$IP1" in 10.83.*) bien "recibe dirección ($IP1)" ;; *) mal "sin dirección" ;; esac
es "su sistema pide la página de prueba y se le manda a la ventana" "302 http://10.83.0.1/" "$(en c1 curl -s -o /dev/null -m4 -w '%{http_code} %{redirect_url}' http://ejemplo.prueba/generate_204)"
en c1 curl -s http://10.83.0.1/ >"$T/v.html"
if grep -q "abrir StarSeed OS" "$T/v.html" && grep -q "Iniciar sesión" "$T/v.html" && grep -q "Instalar StarSeed OS" "$T/v.html" && grep -q "Conectarme gratis" "$T/v.html"; then bien "la ventana ofrece abrir, entrar, instalar o seguir gratis"; else mal "faltan opciones en la ventana"; fi
grep -q 'aria-label="Símbolo de StarSeed"' "$T/v.html" && grep -q 'internet?guia=1#ficha=' "$T/v.html" && bien "lleva el símbolo y el botón de la guía" || mal "falta el símbolo o la guía"
ficha() { en "$1" curl -s http://10.83.0.1/ | grep -o 'location.replace("[^"]*' | sed -n 's/.*jardin.prueba:443\/internet#ficha=\([^&]*\)&kbps=4000$/\1/p'; }
F="$(ficha c1)"; [ "${#F}" -eq 32 ] && bien "salta a la ventana de la web con un permiso para este aparato" || mal "no salta a la ventana de la web («$F»)"
volver() { en "$1" curl -s -o /dev/null -m4 -w '%{http_code} %{redirect_url}' "http://10.83.0.1/aceptar?condiciones=si&ficha=$2${3:-}"; }
es "un permiso inventado no abre internet" "403 " "$(volver c1 AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA)"
es "el suyo, desde la guía, lo abre y sigue a instalar" "303 http://10.83.0.1/?ir=instalar" "$(volver c1 "$F" "&ir=instalar")"
es "con eso ya navega" 200 "$(codigo c1 http://ejemplo.prueba:8080/)"
codigo c1 -X POST http://10.83.0.1/salir >/dev/null
es "y ese permiso no vale dos veces" "403 " "$(volver c1 "$F")"
es "sin aceptar no hay internet" 000 "$(codigo c1 http://ejemplo.prueba:8080/)"
es "sin aceptar sí se abre StarSeed para instalar o entrar" 200 "$(codigo c1 http://jardin.prueba:443/)"
es "aceptar sin marcar las condiciones no vale" 400 "$(codigo c1 -d x=1 http://10.83.0.1/aceptar)"
es "acepta" 303 "$(aceptar c1)"
en c1 curl -s http://10.83.0.1/ | grep -q "window.close()" && bien "al terminar, la ventana se cierra sola" || mal "la ventana no se cierra"
es "la prueba de su sistema ya pasa, que es lo que cierra la ventana" 200 "$(codigo c1 http://ejemplo.prueba/index.html)"
es "ya navega" 200 "$(codigo c1 http://ejemplo.prueba/)"
es "su sistema sabe que ya no hay ventana (RFC 8908)" '{"captive":false,"user-portal-url":"http://10.83.0.1/","starseed":"invitado"}' "$(en c1 curl -s http://10.83.0.1/api/captivo)"

echo "— lo que no debe alcanzar"
es "la red de casa" 000 "$(codigo c1 http://192.168.50.9/)"
es "la red interna de la malla" 000 "$(codigo c1 http://10.84.0.1:8381/llego)"
es "correo saliente (puerto 25)" 000 "$(codigo c1 http://45.0.0.10:25/)"
en a python3 -m http.server 22 >/dev/null 2>&1 & PIDS+=($!)
sleep 0.5; es "los servicios del nodo (puerto 22)" 000 "$(codigo c1 http://10.83.0.1:22/)"
a_nodo p2 a; IP2="$(dhcp c2)"
en c2 python3 -m http.server 80 >/dev/null 2>&1 & PIDS+=($!)
sleep 0.5; es "otro invitado" 000 "$(codigo c1 "http://$IP2:80/")"
es "el segundo aparato necesita su propia aceptación" 302 "$(codigo c2 http://ejemplo.prueba/)"

echo "— velocidad (la media incluye un segundo de arranque libre)"
v="$(kbps c1)"; if [ "$v" -gt 2000 ] && [ "$v" -lt 5600 ]; then bien "invitado con tope de 4.000 kb/s: $v kb/s"; else mal "invitado con tope de 4.000 kb/s: $v kb/s"; fi

echo "— aparato con StarSeed OS: firma y entra sin ventana, con prioridad"
cat >"$T/firma.mjs" <<'J'
import { generateKeyPairSync, sign } from "node:crypto";
const android = process.argv[2] === "android"; // P-256: Android no trae Ed25519 hasta la versión 13
const { publicKey, privateKey } = android ? generateKeyPairSync("ec", { namedCurve: "prime256v1" }) : generateKeyPairSync("ed25519");
const r = await (await fetch("http://10.83.0.1/instalado/reto")).json();
const msg = process.argv[2] === "mal" ? "otra cosa" : `starseed-internet-gratuito|${r.reto}|${r.mac}`;
const cuerpo = JSON.stringify({ reto: r.reto, clave: publicKey.export({ type: "spki", format: "der" }).toString("base64"), firma: sign(android ? "sha256" : null, Buffer.from(msg), privateKey).toString("base64") });
const uno = await fetch("http://10.83.0.1/instalado", { method: "POST", body: cuerpo });
const dos = await fetch("http://10.83.0.1/instalado", { method: "POST", body: cuerpo });
console.log(uno.status, dos.status);
J
es "firma falsa rechazada" "403 403" "$(en c2 node "$T/firma.mjs" mal)"
es "firma buena aceptada, y el mismo reto no vale dos veces" "200 403" "$(en c2 node "$T/firma.mjs")"
es "también con la clave que usa Android" "200 403" "$(en c2 node "$T/firma.mjs" android)"
en c2 curl -s -o /dev/null -X POST http://10.83.0.1/salir
es "al salir se queda sin paso" 302 "$(codigo c2 http://ejemplo.prueba/)"
APP="$AQUI/../../native/servidor-local/puerta.cjs"
if [ -f "$APP" ]; then
  es "la app de verdad entra sola" "dentro" "$(en c2 node -e 'require(process.argv[1]).entrarWifiGratuito().then(console.log)' "$APP")"
  es "y desde ahí navega" 200 "$(codigo c2 http://ejemplo.prueba/)"
  es "fuera de ese Wi-Fi no pregunta a nadie" "fuera" "$(en casa node -e 'require(process.argv[1]).entrarWifiGratuito().then(console.log)' "$APP")"
else
  en c2 node "$T/firma.mjs" >/dev/null
fi
v="$(kbps c2 http://ejemplo.prueba:8080/enorme)"; if [ "$v" -gt 5600 ] && [ "$v" -lt 9600 ]; then bien "instalado con tope de 8.000 kb/s: $v kb/s"; else mal "instalado con tope de 8.000 kb/s: $v kb/s"; fi

echo "— cambia de nodo sin enterarse"
a_nodo p1 b; en c1 ip neigh flush dev wifi
hasta 6 bash -c "[ \"\$(ip netns exec ${P}c1 curl -s -o /dev/null -m1 -w '%{http_code}' http://ejemplo.prueba:8080/)\" = 200 ]" && bien "sigue navegando en B, sin ventana y sin tocar nada" || mal "al pasar a B se corta"
es "B, que no tiene internet, se la da a través de A" 200 "$(codigo c1 http://ejemplo.prueba/)"
es "B le daría la misma dirección" "$IP1" "$(dhcp c1)"

echo "— se desconecta y vuelve"
a_nodo p1 -; sleep 12; a_nodo p1 b; dhcp c1 >/dev/null
es "la ventana se abre otra vez" 302 "$(codigo c1 http://ejemplo.prueba/)"
es "vuelve a aceptar" 303 "$(aceptar c1)"
fi

if [ "$PARTE" = todo ] || [ "$PARTE" = reparto ]; then
echo "— se reparte por aparato, no por conexión (INT1222-T)"
cat >"$T/carga.py" <<'PY'
# servir IP PUERTO · bajar|subir IP PUERTO CONEXIONES SEGUNDOS [KBPS] → kb/s entre todas, sin contar los dos primeros segundos
import socket, sys, threading, time
que, ip, puerto = sys.argv[1], sys.argv[2], int(sys.argv[3])
TROZO = b"x" * 4096
def vaciar(s, cuando=lambda n: None):
    try:
        while d := s.recv(4096): cuando(len(d))
    except OSError: pass
def llenar(s, hasta=9e9, cuando=lambda n: None):
    try:
        while time.time() < hasta: cuando(s.send(TROZO))
    except OSError: pass
if que == "servir":
    e = socket.create_server((ip, puerto), backlog=64)
    while True:
        s, _ = e.accept()
        threading.Thread(target=lambda s=s: (llenar if s.recv(1) == b"b" else vaciar)(s), daemon=True).start()
n, seg, tope = int(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6]) if len(sys.argv) > 6 else 0
t0, total = time.time(), [0]
def cuenta(k):
    if time.time() - t0 > 2: total[0] += k
    if tope: time.sleep(k * 8 / 1000 / tope)
def uno():
    s = socket.create_connection((ip, puerto), 5); s.settimeout(3)
    if que == "subir": s.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF, 16384)
    s.send(b"b" if que == "bajar" else b"s")
    threading.Timer(t0 + seg - time.time(), lambda: s.shutdown(socket.SHUT_RDWR)).start()
    if que == "bajar": vaciar(s, cuenta)
    else: llenar(s, t0 + seg, cuenta)
h = [threading.Thread(target=uno) for _ in range(n)]
for x in h: x.start()
for x in h: x.join()
print(round(total[0] * 8 / 1000 / (seg - 2)))
PY
carga() { local n="$1"; shift; en "$n" python3 "$T/carga.py" "$@"; }
carga inet servir 45.0.0.10 9000 2>"$T/servir.log" & PIDS+=($!)
entre() { if [ "$2" -ge "$3" ] && [ "$2" -le "$4" ]; then bien "$1: $2"; else mal "$1: $2 (esperaba entre $3 y $4)"; fi; }
kill "${NODO[a]}"; wait "${NODO[a]}" 2>/dev/null
conf a 10.84.0.1 4000 4000 8000 ',"sonda":["45.0.0.10"]'; encender a; hasta 10 listo a
a_nodo p1 a; a_nodo p2 a; sleep 1; dhcp c1 >/dev/null; dhcp c2 >/dev/null; es "aceptan los dos" "303 303" "$(aceptar c1) $(aceptar c2)"
dos() { # bajar|subir conexiones-del-segundo
  carga c1 "$1" 45.0.0.10 9000 8 12 >"$T/r1" & local x=$!; carga c2 "$1" 45.0.0.10 9000 "${2:-1}" 12 >"$T/r2"; wait $x; R1="$(cat "$T/r1")"; R2="$(cat "$T/r2")"; echo "      el primero: $R1 kb/s · el segundo: $R2 kb/s"
}
dos bajar; entre "bajando, quien abre una recibe lo mismo que quien abre ocho (% de lo suyo)" $((100 * R2 / (R1 + R2))) 42 58
entre "y entre los dos no pasan de lo ofrecido (4.000 kb/s)" $((R1 + R2)) 3000 4400
dos subir; entre "subiendo también (% de lo suyo)" $((100 * R2 / (R1 + R2))) 40 60
entre "sin pasar de lo ofrecido" $((R1 + R2)) 2800 4400
entre "si el otro no usa lo suyo, uno solo lo aprovecha" "$(carga c2 bajar 45.0.0.10 9000 1 8)" 3000 4400
es "uno instala StarSeed OS después de aceptar en la ventana, y la app firma" dentro "$(en c2 node -e 'require(process.argv[1]).entrarWifiGratuito().then(console.log)' "$AQUI/../../native/servidor-local/puerta.cjs")"
dos bajar 8; entre "y recibe el doble que el que no (% de lo suyo)" $((100 * R2 / (R1 + R2))) 58 74

echo "— lo que el nodo da por la app sale de lo mismo"
en a python3 "$T/carga.py" servir 192.168.50.2 47071 & PIDS+=($!); sleep 0.5
carga casa bajar 192.168.50.2 47071 1 14 2500 >"$T/app" & x=$!; sleep 3
v="$(carga c1 bajar 45.0.0.10 9000 4 10)"; wait $x
entre "con otra neurona usando $(cat "$T/app") kb/s, queda el resto" "$v" 700 2100

echo "— primero la casa"
kill "${NODO[a]}"; wait "${NODO[a]}" 2>/dev/null
conf a 10.84.0.1 8000 8000 8000 ',"sonda":["45.0.0.10"]'; encender a; hasta 10 listo a; sleep 1; dhcp c1 >/dev/null; aceptar c1 >/dev/null
en inet tc qdisc replace dev puente root handle 1: htb default 1; en inet tc class add dev puente parent 1: classid 1:1 htb rate 10mbit; en inet tc qdisc add dev puente parent 1:1 pfifo limit 200 # la línea: 10 Mb/s
sleep 12; carga c1 bajar 45.0.0.10 9000 4 40 >/dev/null & x=$!; sleep 6
carga casa bajar 45.0.0.10 9000 2 20 >"$T/casa" & y=$!; sleep 8
bytes() { en a cat /sys/class/net/ss-gratis/statistics/tx_bytes; }
b0="$(bytes)"; sleep 10; b1="$(bytes)"; wait $y
entre "alguien de casa descarga y se lleva casi toda la línea de 10.000 kb/s" "$(cat "$T/casa")" 6500 10000
entre "mientras, el Wi-Fi gratuito baja solo" $(((b1 - b0) * 8 / 10000)) 300 2600
sleep 8; b0="$(bytes)"; sleep 4; b1="$(bytes)"; wait $x
entre "y al terminar vuelve a subir" $(((b1 - b0) * 8 / 4000)) 5000 8800
en inet tc qdisc del dev puente root
kill "${NODO[a]}"; wait "${NODO[a]}" 2>/dev/null
if en a ip link show ssg-sube >/dev/null 2>&1; then mal "al parar deja restos"; else bien "al parar no deja restos en el nodo"; fi
conf a 10.84.0.1 12000 4000 8000 ""; encender a; hasta 10 listo a
fi

if [ "$PARTE" = todo ] || [ "$PARTE" = limitada ]; then
[ "$PARTE" = todo ] || { a_nodo p1 b; dhcp c1 >/dev/null; es "un aparato navega en B a través de A" "303 200" "$(aceptar c1) $(codigo c1 http://ejemplo.prueba:8080/)"; }

echo "— el nodo A pasa a datos limitados"
kill "${NODO[a]}"; wait "${NODO[a]}" 2>/dev/null
if en a nft list tables | grep -q starseed_gratis || en a ip link show ss-gratis >/dev/null 2>&1; then mal "al parar deja restos"; else bien "al parar no deja restos en el nodo"; fi
conf a 10.84.0.1 12000 4000 8000 ',"limitadas":["wan"]'; encender a; hasta 10 listo a
a_nodo p2 a; sleep 1; dhcp c2 >/dev/null
es "sin permiso escrito no acepta a nadie" 503 "$(aceptar c2)"
en c2 curl -s http://10.83.0.1/ | grep -q "datos móviles limitados" && bien "y la ventana dice por qué" || mal "la ventana no dice por qué"
sleep 3; es "tampoco se lo presta a B" 000 "$(codigo c1 http://ejemplo.prueba:8080/)"

kill "${NODO[a]}"; wait "${NODO[a]}" 2>/dev/null
conf a 10.84.0.1 12000 4000 8000 ',"limitadas":["wan"],"limitada":{"kbps":2000,"mbDia":2}'; encender a; hasta 10 listo a
sleep 1; dhcp c2 >/dev/null
es "con límite escrito a mano, sí" 303 "$(aceptar c2)"
v="$(kbps c2)"; if [ "$v" -gt 300 ] && [ "$v" -lt 2700 ]; then bien "a la velocidad escrita (2.000 kb/s): $v kb/s"; else mal "a la velocidad escrita (2.000 kb/s): $v kb/s"; fi
sleep 2; es "y al pasar de los 2 MB del día se corta" 503 "$(aceptar c2)"
kill "${NODO[a]}"; wait "${NODO[a]}" 2>/dev/null; encender a; hasta 10 listo a; sleep 1.5; dhcp c2 >/dev/null
es "reiniciar el nodo no devuelve el tope del día" 503 "$(aceptar c2)"

kill "${NODO[a]}"; wait "${NODO[a]}" 2>/dev/null # INT1222-P · un NetworkManager de mentira
mkdir "$T/nm"; printf '#!/bin/sh\nread -r d <"%s"; [ "$d" = calla ] && exit 8; echo "$d"\n' "$T/nm/dice" >"$T/nm/nmcli"; chmod +x "$T/nm/nmcli"; echo "yes (guessed)" >"$T/nm/dice"
conf a 10.84.0.1 12000 4000 8000 ""; PATH="$T/nm:$PATH" encender a; hasta 10 listo a; sleep 1; dhcp c2 >/dev/null
es "si lo dice el sistema tampoco presta" 503 "$(aceptar c2)"
echo calla >"$T/nm/dice"; sleep 2; es "y si el sistema deja de contestar sigue sin prestar" 503 "$(aceptar c2)"
echo no >"$T/nm/dice"; sleep 2; es "cuando dice que ya no hay límite, presta" 303 "$(aceptar c2)"
fi

if [ "$PARTE" = todo ] || [ "$PARTE" = telefono ]; then
echo "— a A le llega internet por un teléfono con cable (INT1222-S)"
kill "${NODO[a]}" 2>/dev/null; wait "${NODO[a]}" 2>/dev/null; en a ip link set wan down
# teléfono → router de casa → proveedor → internet. El router de la red móvil tiene la MISMA dirección que el de casa.
for n in tel movil isp; do ip netns add "$P$n"; en "$n" ip link set lo up; done
cable t1 a usbx tel cable; cable t2 tel wifi casa tel; cable t3 tel datos movil lan; cable t4 casa sale isp casa; cable t5 movil sale isp movil; cable t6 isp fuera inet isp
par() { en "$1" ip addr add "$2" dev "$3"; }
par a 10.9.0.2/24 usbx; par tel 10.9.0.1/24 cable; par tel 192.168.60.7/24 wifi; par casa 192.168.60.1/24 tel; par tel 192.168.60.7/24 datos; par movil 192.168.60.1/24 lan
par casa 10.4.96.2/24 sale; par isp 10.4.96.1/24 casa; par movil 100.64.0.2/24 sale; par isp 100.64.0.1/24 movil; par isp 45.1.0.1/24 fuera; par inet 45.1.0.2/24 isp; par inet 1.1.1.1/32 lo; par inet 9.9.9.9/32 lo
en a ip route replace default via 10.9.0.1; en casa ip route replace default via 10.4.96.1; en movil ip route replace default via 100.64.0.1; en isp ip route replace default via 45.1.0.2
for x in tel casa movil isp; do
  en "$x" sh -c 'echo 1 >/proc/sys/net/ipv4/ip_forward; echo 0 >/proc/sys/net/ipv4/icmp_ratelimit; for f in /proc/sys/net/ipv4/conf/*/rp_filter; do echo 0 >"$f"; done'
  en "$x" nft 'add table ip s; add chain ip s p { type nat hook postrouting priority 100; }; add rule ip s p masquerade'
done
por() { en tel ip route replace default via 192.168.60.1 dev "$1"; en tel sh -c 'echo 1 >/proc/sys/net/ipv4/route/flush'; en tel ip neigh flush all; } # wifi | datos
plan() { en a node "$AQUI/antenas.mjs" --plan "$T/a.json" | cut -d'|' -f1; }
por wifi
CASA="$(en tel node -e 'import(process.argv[2]).then((m) => m.aprenderCasa("wifi", "192.168.60.1")).then(console.log)' - "$AQUI/antenas.mjs")"
es "desde el Wi-Fi de casa se aprende su camino" "192.168.60.1 10.4.96.1" "$CASA"
conf a 10.84.0.1 12000 4000 8000 ',"telefonos":["usbx"]'; encender a; hasta 10 listo a; a_nodo p2 a; sleep 1; dhcp c2 >/dev/null
es "sin permiso escrito, un teléfono no se comparte ni por Wi-Fi" "503 esperar" "$(aceptar c2) $(plan)"
kill "${NODO[a]}"; wait "${NODO[a]}" 2>/dev/null
conf a 10.84.0.1 12000 4000 8000 ",\"telefonos\":[\"usbx\"],\"telefonoWifi\":\"$CASA\""; encender a; hasta 10 listo a; sleep 1; dhcp c2 >/dev/null
es "con permiso y en el Wi-Fi de casa, sí" 303 "$(aceptar c2)"
es "y se navega por él" 200 "$(codigo c2 http://ejemplo.prueba:8080/)"
en tel iptables -t mangle -A PREROUTING -i cable -j TTL --ttl-inc 1 2>/dev/null && { es "también si el teléfono no cuenta como salto" esperar "$(plan)"; en tel iptables -t mangle -F PREROUTING; }
en casa iptables -A FORWARD -m statistic --mode random --probability 0.3 -j DROP; en casa iptables -A OUTPUT -p icmp -m statistic --mode random --probability 0.3 -j DROP
n0="$(grep -c "en pausa" "$T/a.log")"; sleep 15; es "con la señal mala, tres de cada diez perdidos, no se asusta" "$n0" "$(grep -c "en pausa" "$T/a.log")"
en casa iptables -F
por datos; t0=$(date +%s%N)
hasta 12 bash -c "ip netns exec ${P}c2 curl -s -m2 http://10.83.0.1/ | grep -q 'ha salido del Wi-Fi'" && bien "al pasar a datos móviles deja de compartir ($((($(date +%s%N) - t0) / 1000000)) ms), y la ventana dice por qué" || mal "sigue compartiendo con los datos del teléfono"
es "lo que estaba abierto también se corta" 000 "$(codigo c2 http://ejemplo.prueba:8080/)"
es "aunque el router móvil tenga la misma dirección que el de casa, el nodo suelta el teléfono" datos "$(plan)"
por wifi; hasta 12 bash -c "[ \"\$(ip netns exec ${P}c2 curl -s -o /dev/null -m2 -w '%{http_code}' http://ejemplo.prueba:8080/)\" = 200 ]" && bien "de vuelta en el Wi-Fi, sigue solo" || mal "no vuelve al volver al Wi-Fi"
echo "— el teléfono, por Bluetooth: poca capacidad y respuestas que se pierden (INT1222-U)"
kill "${NODO[a]}"; wait "${NODO[a]}" 2>/dev/null
conf a 10.84.0.1 1200 1200 1200 ",\"telefonos\":[\"usbx\"],\"comoBluetooth\":\"usbx\",\"telefonoWifi\":\"$CASA\",\"dudaMs\":10000"; encender a; hasta 10 listo a; a_nodo p1 a; sleep 1; dhcp c2 >/dev/null; dhcp c1 >/dev/null
en c1 curl -s -m5 http://10.83.0.1/ >"$T/ventana"; if grep -q "es lento" "$T/ventana" && ! grep -q "location.replace" "$T/ventana"; then bien "la ventana se abre desde el propio nodo, sin esperar a la de la web"; else mal "la ventana manda a la web por un enlace lento"; fi
es "un aparato entra" 303 "$(aceptar c2)"
# La radio: 300 kb/s por sentido y una fila larga, que es lo que atasca. En la Maggabox pasaban de 130 a 290.
en tel tc qdisc add dev cable root tbf rate 300kbit burst 3000 limit 100000; en a tc qdisc add dev usbx root tbf rate 300kbit burst 3000 limit 100000
n0="$(grep -c "en pausa" "$T/a.log")"
for x in 1 2 3; do en a curl -s -o /dev/null -m 40 http://45.0.0.10:8080/enorme & PIDS+=($!); done # lo que hace el propio nodo
sleep 12; en c2 curl -s -o /dev/null -m 25 -w '%{speed_download}' http://ejemplo.prueba:8080/enorme >"$T/r1" & x=$!
sleep 10; t="$(en c2 curl -s -o /dev/null -m 9 -w '%{http_code} %{time_total}' http://ejemplo.prueba:8080/)"; wait $x
case "$t" in "200 "[0-3].*) bien "con el nodo descargando y el aparato también, una página pequeña abre en ${t#* } s" ;; *) mal "con el enlace lleno, una página pequeña: $t" ;; esac
v="$(awk '{printf "%d", $1*8/1000}' "$T/r1")"; if [ "$v" -ge 35 ]; then bien "al aparato le llega su parte: $v kb/s"; else mal "al aparato solo le llegan $v kb/s"; fi
es "y en todo ese rato no se corta" "$n0" "$(grep -c "en pausa" "$T/a.log")"
en a tc qdisc del dev usbx root; en tel tc qdisc del dev cable root; sleep 3
for x in tel casa isp; do en "$x" iptables -A OUTPUT -p icmp --icmp-type time-exceeded -j DROP; done
sleep 4; es "si las comprobaciones callan un momento, sigue" "200 $n0" "$(codigo c2 http://ejemplo.prueba:8080/) $(grep -c "en pausa" "$T/a.log")"
hasta 20 bash -c "ip netns exec ${P}c2 curl -s -m2 http://10.83.0.1/ | grep -q 'no contesta bien'" && bien "si siguen calladas deja de compartir, y lo dice sin culpar a los datos móviles" || mal "sigue compartiendo sin saber por dónde sale"
es "eso no basta para soltar el teléfono" esperar "$(plan)"
for x in tel casa isp; do en "$x" iptables -F OUTPUT; done
hasta 15 bash -c "[ \"\$(ip netns exec ${P}c2 curl -s -o /dev/null -m2 -w '%{http_code}' http://ejemplo.prueba:8080/)\" = 200 ]" && bien "al volver a contestar sigue solo, sin aceptar otra vez" || mal "no vuelve"
en tel ip link set wifi down
es "sin internet en el nodo, a quien llega se le abre la ventana igual" "302 http://10.83.0.1/" "$(en c1 curl -s -o /dev/null -m5 -w '%{http_code} %{redirect_url}' http://ejemplo.prueba/generate_204)"
hasta 25 bash -c "ip netns exec ${P}c1 curl -s -m2 http://10.83.0.1/ | grep -q 'en pausa'" && bien "y le dice que espere, en vez de «sin internet»" || mal "no avisa de la pausa"
en tel ip link set wifi up; en tel ip route replace default via 192.168.60.1 dev wifi
hasta 20 bash -c "[ \"\$(ip netns exec ${P}c2 curl -s -o /dev/null -m2 -w '%{http_code}' http://ejemplo.prueba:8080/)\" = 200 ]" && bien "y al volver el internet, vuelve" || mal "no vuelve con el internet"
kill "${NODO[a]}"; wait "${NODO[a]}" 2>/dev/null
if en a ip link show ssg-tel >/dev/null 2>&1 || en a tc qdisc show dev usbx | grep -q clsact; then mal "al parar deja restos en el teléfono"; else bien "al parar no deja restos en la conexión del teléfono"; fi
en a ip link set usbx down; en a ip link set wan up; en a ip route replace default via 192.168.50.1; en casa ip route replace default via 192.168.50.1
fi

if [ "$PARTE" = todo ] || [ "$PARTE" = caminar ]; then
echo "— camina por tres nodos, cada uno con su propio internet, sin cortar nada (INT1222-H)"
for n in a b; do kill "${NODO[$n]}" 2>/dev/null; wait "${NODO[$n]}" 2>/dev/null; en "$n" ip link set mesh down; done
for n in c mallas; do ip netns add "$P$n"; en "$n" ip link set lo up; done
en mallas ip link add malla type bridge; en mallas ip link set malla up
cable 8 inet lan3 b wan; cable 9 inet lan4 c wan; cable c aire rc c radio
i=0; for n in a b c; do
  i=$((i + 1)); en "$n" ip link del mesh 2>/dev/null; cable "d$i" mallas "m$i" "$n" mesh; en mallas ip link set "m$i" master malla
  en "$n" ip addr add "10.84.0.$i/24" dev mesh
done
for l in lan3 lan4; do en inet ip link set "$l" master puente; done
en b ip addr add 192.168.50.3/24 dev wan; en c ip addr add 192.168.50.4/24 dev wan
for n in b c; do en "$n" ip route replace default via 192.168.50.1; done
mkdir -p "/etc/netns/${P}c"; echo "nameserver 45.0.0.10" >"/etc/netns/${P}c/resolv.conf"
en aire ip link add brc type bridge; en aire ip link set rc master brc; en aire ip link set brc up
i=0; for n in a b c; do i=$((i + 1)); conf "$n" "10.84.0.$i" 12000 4000 8000 ',"graciaMs":60000'; encender "$n"; done
for n in a b c; do hasta 10 listo "$n" || mal "el nodo $n no arranca"; done
sleep 2

cat >"$T/llamada.py" <<'PY'
# Una llamada: 50 paquetes por segundo por UDP que el otro lado devuelve con la dirección que ve.
import socket, sys, threading, time
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
if sys.argv[1] == "servir":
    s.bind(("45.0.0.10", 5004))
    while True:
        d, de = s.recvfrom(2000); s.sendto(d + b"|" + ("%s:%d" % de).encode(), de)
s.connect(("45.0.0.10", 5004)); s.settimeout(0.2)
vistas, llega, n, fin = set(), [], 0, time.time() + float(sys.argv[2])
def leer():
    while time.time() < fin + 0.5:
        try: vistas.add(s.recv(2000).split(b"|")[1]); llega.append(time.time())
        except OSError: pass
h = threading.Thread(target=leer); h.start()
while time.time() < fin:
    try: s.send(b"voz" * 50)
    except OSError: pass
    n += 1; time.sleep(0.02)
h.join()
hueco = max((b - a for a, b in zip(llega, llega[1:])), default=99)
print(len(vistas), round(100 * (n - len(llega)) / n), round(hueco * 1000), round((fin - llega[-1]) * 1000) if llega else 99999)
PY
en inet python3 "$T/llamada.py" servir & PIDS+=($!)
ir_a() { a_nodo p1 "$1"; en c1 ping -c1 -W1 10.83.0.1 >/dev/null 2>&1; } # al cambiar de antena, el sistema comprueba su router

a_nodo p1 a; IP1="$(dhcp c1)"; es "acepta en el nodo A" 303 "$(aceptar c1)"
sleep 1
en c1 python3 "$T/llamada.py" llamar 21 >"$T/llamada" & L=$!
en c1 curl -s -o "$T/bajada" -m 40 -w '%{http_code} %{size_download}' http://ejemplo.prueba:8080/enorme >"$T/curl" & D=$!
sleep 3; ir_a b; sleep 4; es "en B estrena conexión por el internet de B" 200 "$(codigo c1 http://ejemplo.prueba:8080/)"
ir_a c; sleep 4; ir_a a; sleep 4; ir_a b
wait $L; wait $D
read -r vistas perdido hueco cola <"$T/llamada"
es "la descarga abierta en A termina entera tras pasar por B, C, A y B" "200 9000000" "$(cat "$T/curl")"
es "para quien está al otro lado de la llamada, la dirección no cambió" 1 "$vistas"
if [ "$perdido" -le 8 ] && [ "$hueco" -le 1000 ] && [ "$cola" -le 500 ]; then bien "la llamada sigue: $perdido % perdido en cuatro cambios, corte más largo $hueco ms"; else mal "la llamada: $perdido % perdido, corte más largo $hueco ms, últimos $cola ms en silencio"; fi
es "y conserva su dirección" "$IP1" "$(dhcp c1)"

echo "— el nodo donde empezó se apaga"
ir_a a; sleep 1
en c1 curl -s -o /dev/null -m 30 -w '%{http_code} %{time_total}' http://ejemplo.prueba:8080/enorme >"$T/curl" & D=$!
sleep 2; ir_a b; sleep 2; kill -9 "${NODO[a]}" 2>/dev/null; en a ip link set mesh down; t0=$(date +%s)
wait $D; t=$(($(date +%s) - t0)); if [ "$t" -le 8 ]; then bien "lo que salía por él se corta pronto para que la aplicación lo reabra ($t s)"; else mal "tarda $t s en saber que se cortó"; fi
es "y lo nuevo sale por B" 200 "$(codigo c1 http://ejemplo.prueba:8080/)"

echo "— dos aparatos a los que les tocaría la misma dirección"
OTRA="$(python3 - "$IP1" <<'PY'
# dnsmasq reparte por un cálculo sobre la dirección física: se busca otra que caiga en la misma.
import sys
a = [int(x) for x in sys.argv[1].split(".")]; n = (254 - 1) * 256 + 256
def pos(m):
    j = 0
    for b in m: j = (b + (j << 6) + (j << 16) - j) & 0xffffffff
    return j % n
q = (a[2] - 1) * 256 + a[3]
for i in range(1 << 24):
    m = [2, 7, 9, i >> 16 & 255, i >> 8 & 255, i & 255]
    if pos(m) == q: print(":".join("%02x" % b for b in m)); break
PY
)"
a_nodo p2 c; en c2 ip link set wifi down; en c2 ip link set wifi address "$OTRA"; en c2 ip link set wifi up; sleep 1
IP2="$(dhcp c2)"
case "$IP2" in "$IP1") mal "los dos tienen $IP1" ;; 10.83.*) bien "el segundo, en otro nodo, recibe otra ($IP1 y $IP2)" ;; *) mal "el segundo no recibe dirección" ;; esac
kill "${NODO[b]}"; wait "${NODO[b]}" 2>/dev/null
if en b ip rule | grep -q 10830 || en b ip route show table all proto 183 | grep -q . || en b nft list tables | grep -q starseed_gratis; then mal "al parar deja restos"; else bien "al parar no deja restos en el nodo"; fi
fi

if [ "$FALLOS" -eq 0 ]; then echo "TODO BIEN"; else echo "$FALLOS fallos"; exit 1; fi
