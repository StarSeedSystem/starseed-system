#!/usr/bin/env bash
# Instala o actualiza el nodo StarSeed en un Linux con systemd y Docker. Se puede repetir: no toca lo que guardan las
# personas ni apaga sus contenedores. Uso (como root): bash instalar.sh /ruta/del/paquete
# Antes tiene que existir /etc/starseed/nodo-starseed.env (lo escribe scripts/puente/nodo_starseed.py).
# Quitarlo todo menos los datos: bash instalar.sh quitar
set -euo pipefail

BASE=/var/lib/starseed/nodo-starseed
# Carpeta propia: /opt/starseed/nodo es del medio A1 y preparar-a1.sh la sustituye entera.
DEST=/opt/starseed/nodo-starseed
ENVF=/etc/starseed/nodo-starseed.env
U=starseed-nodo
MONTAJE='var-lib-starseed-nodo\x2dstarseed-disco.mount'
SERVICIOS="starseed-nodo starseed-nodo-ejecutor"
paso() { echo "[$(date -u +%T)] $*"; }

if [ "${1:-}" = quitar ]; then
  systemctl disable --now $SERVICIOS 2>/dev/null || true
  docker ps -aq --filter label=starseed.nodo=1 | xargs -r docker rm -f >/dev/null
  docker network rm starseed-nodos starseed-nodos-int 2>/dev/null || true
  for p in ssnodos0 ssnodos1; do
    iptables -D DOCKER-USER -i $p -j STARSEED-NODOS 2>/dev/null || true
    iptables -D INPUT -i $p -j STARSEED-NODOS-IN 2>/dev/null || true
  done
  for c in STARSEED-NODOS STARSEED-NODOS-IN; do iptables -F $c 2>/dev/null || true; iptables -X $c 2>/dev/null || true; done
  curl -s -X DELETE http://localhost:2019/id/starseed-nodo >/dev/null || true
  rm -f /etc/systemd/system/starseed-nodo.service /etc/systemd/system/starseed-nodo-ejecutor.service
  systemctl daemon-reload
  paso "quitado; los datos siguen en $BASE"
  exit 0
fi

PAQ="$1"
[ -f "$ENVF" ] || { echo "falta $ENVF"; exit 3; }
valor() { sed -n "s/^$1=//p" "$ENVF" | tail -1; }
NODE=$(command -v node || true); [ -x /usr/local/bin/node ] && NODE=/usr/local/bin/node
[ -n "$NODE" ] && "$NODE" -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=13)?0:1)' || { echo "hace falta node >= 22.13"; exit 3; }
for x in docker mkfs.xfs xfs_quota iptables; do command -v $x >/dev/null || { echo "falta $x"; exit 3; }; done
docker info --format '{{.CgroupDriver}}' | grep -qx systemd || { echo "Docker tiene que usar cgroups de systemd"; exit 3; }

paso "usuario y carpetas"
getent group $U >/dev/null || groupadd -r $U
id $U >/dev/null 2>&1 || useradd -r -g $U -d /nonexistent -s /usr/sbin/nologin $U
install -d -m 755 $BASE
install -d -o $U -g $U -m 700 $BASE/estado
chown root:$U "$ENVF"; chmod 640 "$ENVF"
grep -E '^NODO_(VCPU|RAM_MB|DISCO_MB|RUNTIME)=' "$ENVF" > /etc/starseed/nodo-ejecutor.env; chmod 600 /etc/starseed/nodo-ejecutor.env

if [ ! -f $BASE/disco.img ]; then
  # 1 GB más de lo que se ofrece: lo que ocupa el propio sistema de archivos.
  MB=$(( $(valor NODO_DISCO_MB) + 1024 ))
  LIBRE=$(df -Pm $BASE | awk 'NR==2{print $4}')
  RESERVA=$(valor NODO_RESERVA_DISCO_MB); RESERVA=${RESERVA:-10240}
  [ $((LIBRE - MB)) -ge "$RESERVA" ] || { echo "el disco del nodo se quedaría con menos de $RESERVA MB libres"; exit 3; }
  paso "disco propio de $MB MB"
  fallocate -l ${MB}M $BASE/disco.img.nuevo; chmod 600 $BASE/disco.img.nuevo
  mkfs.xfs -q $BASE/disco.img.nuevo
  mv $BASE/disco.img.nuevo $BASE/disco.img
fi
install -m 644 "$PAQ/nodo-starseed/deploy/disco.mount" "/etc/systemd/system/$MONTAJE"
systemctl daemon-reload
mkdir -p $BASE/disco
systemctl enable --now "$MONTAJE" >/dev/null 2>&1
mountpoint -q $BASE/disco || { echo "no se montó el disco del nodo"; exit 4; }
touch $BASE/disco/.disco-starseed
install -d -o $U -g $U -m 700 $BASE/disco/almacen

paso "código"
rm -rf $DEST.nuevo; mkdir -p $DEST.nuevo; cp -r "$PAQ"/. $DEST.nuevo/
chown -R root:root $DEST.nuevo; chmod -R a+rX $DEST.nuevo
rm -rf $DEST.viejo; [ -d $DEST ] && mv $DEST $DEST.viejo; mv $DEST.nuevo $DEST

paso "imágenes"
HUELLA=$(cd $DEST/imagen && find . -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -c1-16)
if [ "$(docker image inspect -f '{{index .Config.Labels "starseed.huella"}}' starseed/neurona:1 2>/dev/null || true)" != "$HUELLA" ]; then
  nice -n 15 docker build -q --label starseed.huella=$HUELLA -t starseed/neurona:1 $DEST/imagen
fi
docker image inspect caddy:2-alpine >/dev/null 2>&1 || docker pull -q caddy:2-alpine

paso "servicios"
CPU=$(awk "BEGIN{print int($(valor NODO_VCPU)*100)}")
RAM=$(( $(valor NODO_RAM_MB) + 128 ))
sed "s/@CPU@/$CPU/; s/@RAM@/$RAM/" $DEST/nodo-starseed/deploy/starseed-nodos.slice > /etc/systemd/system/starseed-nodos.slice
for s in $SERVICIOS; do sed "s#@NODE@#$NODE#" $DEST/nodo-starseed/deploy/$s.service > /etc/systemd/system/$s.service; done
systemctl daemon-reload
systemctl enable starseed-nodo-ejecutor starseed-nodo >/dev/null 2>&1
systemctl restart starseed-nodo-ejecutor
systemctl restart starseed-nodo
for i in $(seq 1 20); do
  curl -fsS "http://127.0.0.1:$(valor NODO_PUERTO)/salud" >/dev/null 2>&1 && [ -S /run/starseed-nodo/ejecutor.sock ] && { paso "nodo sano"; exit 0; }
  sleep 1
done
journalctl -u starseed-nodo -u starseed-nodo-ejecutor -n 20 --no-pager -o cat
exit 4
