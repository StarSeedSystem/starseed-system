#!/bin/zsh
# Espejo seguro Maggabox ↔ Drive (DRV1212A)
# Un solo sentido por capa o bisync con --drive-skip-gdocs.
# Pre-chequeo dedupe --dry-run; para si hay duplicados.
# Sin cron: la dirección lo programa cuando Maggasukha lo apruebe.

set -euo pipefail
LOG="${HOME}/.starseed/espejo-drive.log"
RCLONE_CONF="${HOME}/.config/rclone/rclone.conf"
mkdir -p "${HOME}/.starseed"

log() { print -r -- "[$(date -u +'%Y-%m-%dT%H:%M:%SZ')] $*" | tee -a "$LOG"; }

command -v rclone >/dev/null 2>&1 || { log "ERROR: rclone no instalado"; exit 1; }
[[ -f "$RCLONE_CONF" ]] || { log "ERROR: sin config rclone en $RCLONE_CONF"; exit 1; }

OPTS_COMMON=(--drive-skip-gdocs --config "$RCLONE_CONF" --checksum --create-empty-src-dirs
             --max-transfer 10G --transfers 4 --checkers 8 --retries 3 --low-level-retries 10 --progress)

# Capas: "nombre sentido ruta_mb ruta_drive"
# sentido: mb2drive | drive2mb | bisync
CAPAS=(
  "produccion-starseed mb2drive capas_privadas/maggasukha/produccion-starseed 'Pláticas y videos/Producción StarSeed'"
  "contactos-difusion drive2mb capas_privadas/maggasukha/contactos-difusion 'Contactos y difusión'"
  "audiovisual-diseno mb2drive capas_privadas/maggasukha/audiovisual-diseno 'Pláticas y videos/Audiovisual y diseño'"
  "general bisync capas_privadas/maggasukha/general 'General StarSeed'"
)

log "=== Pre-chequeo deduplicación ==="
for e in "${CAPAS[@]}"; do
  set -- ${(z)e}
  nombre=$1 sentido=$2 ruta_mb=$3 ruta_drive=$4
  remoto="gdrive:${ruta_drive}"
  log "Chequeando $nombre ($remoto)..."
  if ! rclone dedupe --dry-run "$remoto" "${OPTS_COMMON[@]}" 2>>"$LOG"; then
    case $? in
      1) log "❌ DUPLICADOS en $nombre. Abortando. Usa: rclone dedupe --interactive $remoto --drive-skip-gdocs"; exit 2;;
      *) log "ERROR dedupe en $nombre (código $?). Abortando."; exit 1;;
    esac
  fi
  log "✅ $nombre limpio"
done
log "=== Pre-chequeo OK ==="

for e in "${CAPAS[@]}"; do
  set -- ${(z)e}
  nombre=$1 sentido=$2 ruta_mb=$3 ruta_drive=$4
  origen="maggabox:${ruta_mb}" destino="gdrive:${ruta_drive}"
  log "=== Espejo $nombre ($sentido) ==="
  case $sentido in
    mb2drive)  rclone sync "$origen" "$destino" "${OPTS_COMMON[@]}" 2>>"$LOG" ;;
    drive2mb)  rclone sync "$destino" "$origen" "${OPTS_COMMON[@]}" 2>>"$LOG" ;;
    bisync)    rclone bisync "$origen" "$destino" "${OPTS_COMMON[@]}" --conflict-resolve newer --check-access --max-lock 10m 2>>"$LOG" ;;
    *) log "ERROR: sentido '$sentido' desconocido"; exit 1 ;;
  esac
  (( $? == 0 )) || { log "❌ Falló $nombre"; exit 1; }
  log "✅ $nombre completado"
done

log "=== Espejo completo: todas las capas OK ==="
exit 0