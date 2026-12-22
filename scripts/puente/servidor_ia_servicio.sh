#!/usr/bin/env bash
# Enciende, apaga o mira el servidor propio de IA de este nodo (servicios/servidor-ia), en macOS y en Linux.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
LABEL="com.starseed.servidor-ia"
PLIST_SRC="${REPO_ROOT}/servicios/servidor-ia/launchd/${LABEL}.plist"
PLIST_DST="${HOME}/Library/LaunchAgents/${LABEL}.plist"
UNIDAD="starseed-servidor-ia.service"
SISTEMA="$(uname -s)"

uso() {
  echo "Uso: $0 encender|apagar|estado"
  exit 1
}

[[ $# -eq 1 ]] || uso

# En 4483 si otro programa tiene el 4480: por eso se mira quién contesta.
vivo() {
  local p
  for p in 4480 4483; do
    curl -fs --max-time 2 "http://127.0.0.1:${p}/salud" 2>/dev/null | grep -q '"servidor-ia"' && return 0
  done
  return 1
}

encender() {
  if [[ "${SISTEMA}" == Darwin ]]; then
    mkdir -p "$(dirname "${PLIST_DST}")"
    sed -e "s|__REPO__|${REPO_ROOT}|g" -e "s|__HOME__|${HOME}|g" "${PLIST_SRC}" > "${PLIST_DST}"
    # Siempre desde cero, para que tome la plantilla nueva.
    launchctl bootout "gui/$(id -u)/${LABEL}" 2>/dev/null || true
    # launchd tarda en soltar el anterior y mientras tanto rechaza el nuevo («Bootstrap failed: 5»).
    for _ in $(seq 15); do
      launchctl bootstrap "gui/$(id -u)" "${PLIST_DST}" 2>/dev/null && break
      sleep 2
    done
  else
    bash "${REPO_ROOT}/servicios/servidor-ia/systemd/instalar.sh" --encender >&2
  fi
  for _ in $(seq 20); do
    if vivo; then
      echo "servidor-ia encendido"
      return
    fi
    sleep 1
  done
  echo "servidor-ia no contesta todavía" >&2
  exit 1
}

apagar() {
  if [[ "${SISTEMA}" == Darwin ]]; then
    launchctl bootout "gui/$(id -u)/${LABEL}" 2>/dev/null || true
    rm -f "${PLIST_DST}"
  else
    systemctl --user disable --now "${UNIDAD}"
  fi
  echo "servidor-ia apagado"
}

estado() {
  if vivo; then
    echo "servidor-ia activo"
  else
    echo "servidor-ia no responde"
  fi
}

case "$1" in
  encender) encender ;;
  apagar) apagar ;;
  estado) estado ;;
  *) uso ;;
esac
