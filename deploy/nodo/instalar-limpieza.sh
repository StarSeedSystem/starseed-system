#!/bin/bash
# Instala en un nodo Linux la limpieza automática de disco (LIM0101A). Se puede repetir: deja lo mismo.
# Desde la raíz del repositorio en la Mac:
#   bash deploy/nodo/instalar-limpieza.sh <equipo ssh>        (starseed-a1, starseed-maggabox)
# No enciende el resumen y borrado del historial: eso lo decide Maggasukha en /etc/starseed/limpieza.json.
set -euo pipefail
EQUIPO="${1:?falta el equipo: starseed-a1 o starseed-maggabox}"
RAIZ="$(cd "$(dirname "$0")/../.." && pwd)"
# Todos los pasos van por una sola conexión: con la red lenta, abrir cada una tarda casi un minuto.
ssh() { command ssh -o ControlMaster=auto -o ControlPath="$HOME/.ssh/starseed-%C" -o ControlPersist=120 "$@"; }
TMP=".starseed-limpieza-instalar"
ssh -o ConnectTimeout=90 "$EQUIPO" "umask 077; mkdir -p $TMP && cat > $TMP/limpieza_nodo.py" < "$RAIZ/scripts/puente/limpieza_nodo.py"
ssh -o ConnectTimeout=90 "$EQUIPO" "cat > $TMP/instalar.sh" <<'NODO'
set -euo pipefail
mkdir -p /opt/starseed/limpieza /etc/starseed
install -m 644 "$(dirname "$0")/limpieza_nodo.py" /opt/starseed/limpieza/limpieza_nodo.py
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
# En los nodos que piden contraseña de administrador (la Maggabox), la pregunta el propio nodo en esta ventana.
TTY=-T; ssh -o ConnectTimeout=90 "$EQUIPO" 'sudo -n true' 2>/dev/null || TTY=-t
ssh $TTY -o ConnectTimeout=90 "$EQUIPO" "sudo bash $TMP/instalar.sh; r=\$?; rm -rf $TMP; exit \$r"
