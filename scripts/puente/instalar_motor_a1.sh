#!/usr/bin/env bash
# -*- coding: utf-8 -*-
# Instalador idempotente del motor de MetaGenesis en el A1 (MOT1205B).
# Crea la unidad systemd starseed-genesis.service que sirve next start en 127.0.0.1:9002.
# No compila: usa el build que dejó la reconstrucción (starseed-medio).
# --seco solo dice qué haría.

set -euo pipefail

SECO=false
for arg in "$@"; do
    case "$arg" in
        --seco) SECO=true ;;
        *) echo "Uso: $0 [--seco]" >&2; exit 1 ;;
    esac
done

REPO="/home/starseed/starseed-system"
UNIDAD="/etc/systemd/system/starseed-genesis.service"
BUILD_ID="$REPO/.next/BUILD_ID"
ENV_FILE="/home/starseed/.starseed/env"

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }

# Comprobar que existe el build
if [[ ! -f "$BUILD_ID" ]]; then
    log "No hay build de Genesis en $BUILD_ID (falta .next/BUILD_ID)."
    if $SECO; then
        echo "SECO: no instalaría la unidad (falta build)."
        exit 0
    fi
    exit 1
fi

# Comprobar memoria libre (mínimo 2 GB para next start)
LIBRE_GB=$(awk '/MemAvailable/ {printf "%.1f", $2/1024/1024}' /proc/meminfo)
LIBRE_GB_INT=${LIBRE_GB%.*}
if (( LIBRE_GB_INT < 2 )); then
    log "Memoria libre insuficiente: ${LIBRE_GB} GB (mínimo 2 GB)."
    if $SECO; then
        echo "SECO: no arrancaría (memoria libre ${LIBRE_GB} GB < 2 GB)."
        exit 0
    fi
    exit 1
fi

# Leer variables de entorno necesarias (solo nombres, nunca valores)
if [[ ! -f "$ENV_FILE" ]]; then
    log "Falta $ENV_FILE con las variables de entorno."
    if $SECO; then
        echo "SECO: no instalaría (falta $ENV_FILE)."
        exit 0
    fi
    exit 1
fi

# Generar la unidad systemd
UNIDAD_CONTENIDO=$(cat <<'EOF'
[Unit]
Description=StarSeed Genesis (MetaGenesis motor en el A1)
After=network.target starseed-medio.service
Requires=starseed-medio.service

[Service]
Type=simple
User=starseed
Group=starseed
WorkingDirectory=/home/starseed/starseed-system
EnvironmentFile=/home/starseed/.starseed/env
Environment=STARSEED_MEDIO=oracle
Environment=STARSEED_DONDE=oracle
Environment=NODE_OPTIONS=--max-old-space-size=2048
ExecStart=/home/starseed/.local/bin/next start -p 9002
Restart=on-failure
RestartSec=10
MemoryMax=3G
MemorySwapMax=1G
CPUQuota=150%
StandardOutput=append:/var/log/starseed/genesis.log
StandardError=append:/var/log/starseed/genesis.log

[Install]
WantedBy=multi-user.target
EOF
)

if $SECO; then
    log "SECO: escribiría $UNIDAD"
    log "SECO: recargaría systemd (daemon-reload)"
    log "SECO: habilitaría y arrancaría starseed-genesis.service"
    log "SECO: build encontrado en $BUILD_ID"
    log "SECO: memoria libre: ${LIBRE_GB} GB"
    exit 0
fi

# Escribir la unidad
sudo install -d -o root -g root -m 755 /etc/systemd/system
echo "$UNIDAD_CONTENIDO" | sudo tee "$UNIDAD" > /dev/null

# Crear directorio de logs
sudo install -d -o starseed -g starseed -m 755 /var/log/starseed

# Recargar systemd y arrancar
sudo systemctl daemon-reload
sudo systemctl enable --now starseed-genesis.service

log "Unidad starseed-genesis.service instalada y arrancada."
systemctl status starseed-genesis.service --no-pager || true