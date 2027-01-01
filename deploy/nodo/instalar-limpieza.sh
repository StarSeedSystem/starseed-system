#!/bin/bash
# Instala en un nodo Linux la limpieza automática de disco (LIM0101A). Se puede repetir: deja lo mismo.
# Desde la raíz del repositorio en la Mac:
#   bash deploy/nodo/instalar-limpieza.sh <equipo ssh>        (starseed-a1, starseed-maggabox)
# No enciende el resumen y borrado del historial: eso lo decide Maggasukha en /etc/starseed/limpieza.json.
set -euo pipefail
EQUIPO="${1:?falta el equipo: starseed-a1 o starseed-maggabox}"
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
ssh -o ConnectTimeout=15 "$EQUIPO" 'sudo mkdir -p /opt/starseed/limpieza /etc/starseed &&
  sudo tee /opt/starseed/limpieza/limpieza_nodo.py >/dev/null' < "$RAIZ/scripts/puente/limpieza_nodo.py"
ssh -o ConnectTimeout=15 "$EQUIPO" 'sudo bash -s' <<'NODO'
set -euo pipefail
cat > /etc/systemd/system/starseed-limpieza.service <<'U'
[Unit]
Description=StarSeed · limpieza del disco de este nodo (LIM0101A)

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 -I /opt/starseed/limpieza/limpieza_nodo.py
Nice=15
IOSchedulingClass=idle
MemoryMax=1G
TimeoutStartSec=30min
U
cat > /etc/systemd/system/starseed-limpieza.timer <<'U'
[Unit]
Description=StarSeed · limpieza del disco cada 30 minutos

[Timer]
OnBootSec=5min
OnCalendar=*:0/30
Persistent=true

[Install]
WantedBy=timers.target
U
systemctl daemon-reload
systemctl enable --now starseed-limpieza.timer
systemctl is-active starseed-limpieza.timer
NODO
