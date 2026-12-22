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

vivo() { curl -fs --max-time 2 http://127.0.0.1:4480/salud >/dev/null; }

encender() {
  if [[ "${SISTEMA}" == Darwin ]]; then
    mkdir -p "$(dirname "${PLIST_DST}")"
    sed "s|__REPO__|${REPO_ROOT}|g" "${PLIST_SRC}" > "${PLIST_DST}"
    launchctl print "gui/$(id -u)/${LABEL}" >/dev/null 2>&1 || launchctl bootstrap "gui/$(id -u)" "${PLIST_DST}"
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
    echo "servidor-ia activo en 127.0.0.1:4480"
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
