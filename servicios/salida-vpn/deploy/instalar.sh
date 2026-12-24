#!/usr/bin/env bash
# Instala o pone al día las invitaciones de la VPN. Antes: `nodo-vpn.sh instalar`. Uso, desde la raíz del repo o del paquete:
#   sudo VPN_DUENO=<cuenta> VPN_NOMBRE="StarSeed A1 · México" bash servicios/salida-vpn/deploy/instalar.sh
set -euo pipefail
A=$(cd "$(dirname "$0")/../.." && pwd)
D=/opt/starseed/salida-vpn
ENVF=/etc/starseed/salida-vpn.env
rm -rf $D.nuevo; mkdir -p $D.nuevo/puerta-datos/src $D.nuevo/salida-vpn
cp -r "$A"/salida-vpn/{package.json,src,bin} $D.nuevo/salida-vpn/
cp "$A"/puerta-datos/package.json $D.nuevo/puerta-datos/
cp "$A"/puerta-datos/src/{jwt,caddy,config}.mjs $D.nuevo/puerta-datos/src/
chown -R root:root $D.nuevo; chmod -R u=rwX,go=rX $D.nuevo
rm -rf $D; mv $D.nuevo $D
install -d -o starseed -g starseed -m 700 /var/lib/starseed/salida-vpn
if [ ! -e $ENVF ]; then
  : "${VPN_DUENO:?falta la cuenta que lleva el nodo}"
  { grep '^SUPABASE_URL=' /etc/starseed/puerta-datos.env; echo "VPN_DUENO=$VPN_DUENO"; echo "VPN_NOMBRE=\"${VPN_NOMBRE:-Nodo StarSeed}\""; } > $ENVF
  chown root:starseed $ENVF; chmod 640 $ENVF
fi
cp "$A"/salida-vpn/deploy/starseed-*.{service,path,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q starseed-salida-vpn starseed-vpn-altas.path starseed-vpn-altas.timer
systemctl restart starseed-salida-vpn starseed-vpn-altas.path starseed-vpn-altas.timer
systemctl start starseed-vpn-altas.service
for _ in $(seq 20); do curl -fsS -m 2 http://127.0.0.1:8793/vpn/salud && echo && exit 0; sleep 0.5; done
echo "No contesta: journalctl -u starseed-salida-vpn" >&2; exit 1
