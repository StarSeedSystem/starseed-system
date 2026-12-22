#!/bin/sh
# encendido-linux.sh — que este nodo Linux vuelva solo tras un corte de luz (ENC1222A).
#
#   --activar     enciende el equipo al volver la corriente, entra en la sesión y abre StarSeed OS a la vista
#   --desactivar  deshace SOLO lo que puso este guion
#   --estado      enseña lo último que se midió (no necesita administrador)
#
# Lo lanza la app con pkexec (o la persona con sudo): el diálogo del sistema es el permiso. Idempotente.
# Contrato: architecture/encendido-tras-corte.md
#
# La placa: en los PC, «encender al volver la corriente» es una opción de la BIOS y desde Linux no se puede cambiar.
# En los Mac con Intel no hay BIOS: macOS cambia un bit del chipset (AFTERG3_EN, bit 0 de GEN_PMCON_3, registro 0xA4
# del puente LPC 00:1f.0; 0 = encender). Aquí se hace lo mismo, solo en chipsets comprobados y solo ese bit.
#
# STARSEED_RAIZ (solo pruebas): carpeta que hace de «/». pkexec y sudo limpian el entorno.

set -eu

RAIZ="${STARSEED_RAIZ:-}"
UNIDAD="$RAIZ/etc/systemd/system/starseed-encendido.service"
AYUDA="$RAIZ/usr/local/lib/starseed/encendido-placa.sh"
ESTADO_DIR="$RAIZ/var/lib/starseed-encendido"
ESTADO="$ESTADO_DIR/estado"
GRUB_EXTRA="$RAIZ/etc/default/grub.d/99-starseed-encendido.cfg"
LIGHTDM_EXTRA="$RAIZ/etc/lightdm/lightdm.conf.d/60-starseed-encendido.conf"
SDDM_EXTRA="$RAIZ/etc/sddm.conf.d/60-starseed-encendido.conf"

ACCION="${1:-}"
case "$ACCION" in
    --estado)
        if [ -r "$ESTADO" ]; then cat "$ESTADO"; else echo "activo=no"; fi
        exit 0
        ;;
    --activar | --desactivar) ;;
    *)
        echo "Uso: $0 --activar | --desactivar | --estado" >&2
        exit 2
        ;;
esac

if [ -z "$RAIZ" ] && [ "$(id -u)" != 0 ]; then
    echo "Hace falta permiso de administrador (sudo)." >&2
    exit 1
fi
UID_PERSONA=${PKEXEC_UID:-${SUDO_UID:-}}
if [ -z "$UID_PERSONA" ] || [ "$UID_PERSONA" = 0 ]; then
    echo "No sé qué persona lo pide (falta PKEXEC_UID o SUDO_UID)." >&2
    exit 1
fi
PERSONA=$(getent passwd "$UID_PERSONA" | cut -d: -f1)
CASA="$RAIZ$(getent passwd "$UID_PERSONA" | cut -d: -f6)"
[ -n "$PERSONA" ] || { echo "La cuenta $UID_PERSONA no existe en este equipo." >&2; exit 1; }
AUTO="$CASA/.config/autostart/StarSeed OS.desktop"

# Lo que cae en la carpeta de la persona lo escribe la persona, nunca root (nadie puede desviarlo con un enlace).
como_persona() {
    if [ "$(id -u)" = 0 ] && [ "$UID_PERSONA" != 0 ]; then runuser -u "$PERSONA" -- "$@"; else "$@"; fi
}
sistema() { [ -n "$RAIZ" ] || "$@" >/dev/null 2>&1 || true; }

# ── La sesión entra sola ────────────────────────────────────────────────────
gestor() {
    d=$(cat "$RAIZ/etc/X11/default-display-manager" 2>/dev/null || true)
    [ -n "$d" ] || d=$(readlink "$RAIZ/etc/systemd/system/display-manager.service" 2>/dev/null || true)
    case "$d" in
        *lightdm*) echo lightdm ;;
        *gdm*) echo gdm ;;
        *sddm*) echo sddm ;;
        *) echo otro ;;
    esac
}
archivo_gdm() {
    for f in "$RAIZ/etc/gdm3/daemon.conf" "$RAIZ/etc/gdm3/custom.conf" "$RAIZ/etc/gdm/custom.conf"; do
        [ -f "$f" ] && { echo "$f"; return 0; }
    done
    return 1
}
quitar_bloque_gdm() {
    f=$(archivo_gdm) || return 0
    grep -q '^# starseed-encendido:inicio' "$f" || return 0
    sed -i '/^# starseed-encendido:inicio/,/^# starseed-encendido:fin/d' "$f"
}
sesion_sola() {
    case "$(gestor)" in
        lightdm)
            if grep -rhsE '^[[:space:]]*autologin-user=.+' "$RAIZ/etc/lightdm/lightdm.conf" "$RAIZ/etc/lightdm/lightdm.conf.d" | grep -q .; then
                echo si; return
            fi
            mkdir -p "$(dirname "$LIGHTDM_EXTRA")"
            printf '[Seat:*]\nautologin-user=%s\nautologin-user-timeout=0\n' "$PERSONA" >"$LIGHTDM_EXTRA"
            sistema groupadd -f autologin
            sistema usermod -aG autologin "$PERSONA"
            echo si
            ;;
        gdm)
            f=$(archivo_gdm) || { echo no; return; }
            if grep -qE '^[[:space:]]*AutomaticLoginEnable[[:space:]]*=' "$f"; then
                # Hay una elección de la persona: se respeta.
                if grep -qiE '^[[:space:]]*AutomaticLoginEnable[[:space:]]*=[[:space:]]*true' "$f"; then echo si; else echo no; fi
                return
            fi
            grep -q '^\[daemon\]' "$f" || printf '\n[daemon]\n' >>"$f"
            sed -i "/^\[daemon\]/a # starseed-encendido:inicio\nAutomaticLoginEnable=true\nAutomaticLogin=$PERSONA\n# starseed-encendido:fin" "$f"
            echo si
            ;;
        sddm)
            if grep -rhsE '^[[:space:]]*User=.+' "$RAIZ/etc/sddm.conf" "$RAIZ/etc/sddm.conf.d" | grep -q .; then echo si; return; fi
            s=$(sed -n 's/^Session=//p' "$RAIZ/var/lib/sddm/state.conf" 2>/dev/null | head -n 1)
            [ -n "$s" ] || { echo no; return; }
            mkdir -p "$(dirname "$SDDM_EXTRA")"
            printf '[Autologin]\nUser=%s\nSession=%s\n' "$PERSONA" "$(basename "$s")" >"$SDDM_EXTRA"
            echo si
            ;;
        *) echo no ;;
    esac
}

# ── StarSeed OS a la vista ──────────────────────────────────────────────────
abrir_a_la_vista() {
    if [ -f "$AUTO" ]; then
        como_persona sed -i '/^Exec=/s/ --segundo-plano//' "$AUTO"
        echo si
    elif [ -x "$CASA/StarSeed/StarSeed-OS.AppImage" ]; then
        como_persona mkdir -p "$(dirname "$AUTO")"
        printf '[Desktop Entry]\nType=Application\nVersion=1.0\nName=StarSeed OS\nExec=%s\nTerminal=false\n' \
            "$CASA/StarSeed/StarSeed-OS.AppImage" | como_persona tee "$AUTO" >/dev/null
        echo si
    else
        echo no
    fi
}

if [ "$ACCION" = "--desactivar" ]; then
    # Primero la placa: devuelve «quedarse apagado» si la habíamos cambiado.
    [ -x "$AYUDA" ] && "$AYUDA" apagado || true
    sistema systemctl disable starseed-encendido.service
    rm -f "$UNIDAD" "$AYUDA" "$LIGHTDM_EXTRA" "$SDDM_EXTRA"
    quitar_bloque_gdm
    if [ -f "$GRUB_EXTRA" ]; then rm -f "$GRUB_EXTRA"; sistema update-grub; fi
    if [ -f "$AUTO" ] && ! grep -q '^Exec=.*--segundo-plano' "$AUTO"; then
        como_persona sed -i '/^Exec=/s/$/ --segundo-plano/' "$AUTO"
    fi
    mkdir -p "$ESTADO_DIR"
    echo "activo=no" >"$ESTADO"
    chmod 644 "$ESTADO"
    sistema systemctl daemon-reload
    echo "Encendido solo: apagado."
    exit 0
fi

# ── La placa ────────────────────────────────────────────────────────────────
if [ -z "$RAIZ" ] && ! command -v setpci >/dev/null 2>&1 && command -v apt-get >/dev/null 2>&1; then
    DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends pciutils >/dev/null 2>&1 || true
fi
mkdir -p "$(dirname "$AYUDA")" "$(dirname "$UNIDAD")" "$ESTADO_DIR"
cat >"$AYUDA" <<'PLACA'
#!/bin/sh
# Bit «encender al volver la corriente» de los Mac Intel comprobados. Imprime: encendera | firmware | sin-comprobar | fallo
# Uso: encendido-placa.sh [encendido|apagado]. Lo instala encendido-linux.sh de StarSeed OS.
SYS="${STARSEED_RAIZ:-}/sys"
fabricante=$(cat "$SYS/class/dmi/id/sys_vendor" 2>/dev/null)
puente="$SYS/bus/pci/devices/0000:00:1f.0"
id="$(cat "$puente/vendor" 2>/dev/null):$(cat "$puente/device" 2>/dev/null)"
case "$fabricante" in
    Apple*) ;;
    *) echo firmware; exit 0 ;;
esac
# 1c49 = HM65 (Mac mini 2011) · 1e57 = HM77 (Mac mini 2012)
case "$id" in
    0x8086:0x1c49 | 0x8086:0x1e57) ;;
    *) echo sin-comprobar; exit 0 ;;
esac
valor=00
[ "${1:-encendido}" = apagado ] && valor=01
# valor:máscara → solo se toca el bit 0; el resto del registro queda como estaba.
setpci -s 00:1f.0 "a4.b=$valor:01" || { echo fallo; exit 1; }
leido=$(setpci -s 00:1f.0 a4.b) || { echo fallo; exit 1; }
[ $((0x$leido & 1)) -eq $((0x$valor)) ] || { echo fallo; exit 1; }
[ "$valor" = 00 ] && echo encendera || echo apagado
PLACA
chmod 755 "$AYUDA"
PLACA=$("$AYUDA" encendido 2>/dev/null || true)
[ -n "$PLACA" ] || PLACA=fallo

# Se repite en cada arranque y al apagar: si el firmware lo cambia, vuelve a quedar puesto.
cat >"$UNIDAD" <<UNIT
[Unit]
Description=StarSeed OS · encender el equipo al volver la corriente

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/lib/starseed/encendido-placa.sh encendido
ExecStop=/usr/local/lib/starseed/encendido-placa.sh encendido

[Install]
WantedBy=multi-user.target
UNIT
chmod 644 "$UNIDAD"
sistema systemctl daemon-reload
sistema systemctl enable --now starseed-encendido.service

# ── El arranque no se queda esperando a nadie tras un apagado brusco ────────
if [ -d "$RAIZ/etc/default" ] && [ -f "$RAIZ/etc/default/grub" ]; then
    mkdir -p "$(dirname "$GRUB_EXTRA")"
    cat >"$GRUB_EXTRA" <<'GRUB'
# StarSeed OS (ENC1222A): repara el disco solo y no espera en el menú tras un corte de luz.
GRUB_CMDLINE_LINUX="$GRUB_CMDLINE_LINUX fsck.repair=yes"
GRUB_RECORDFAIL_TIMEOUT=5
GRUB
    sistema update-grub
fi

SESION=$(sesion_sola)
APP=$(abrir_a_la_vista)
{
    echo "activo=si"
    echo "placa=$PLACA"
    echo "sesion=$SESION"
    echo "app=$APP"
} >"$ESTADO"
chmod 644 "$ESTADO"

case "$PLACA" in
    encendera) echo "[1/3] Placa: se encenderá sola al volver la corriente." ;;
    firmware) echo "[1/3] Placa: actívalo en la BIOS (Restore on AC Power Loss → Power On)." ;;
    sin-comprobar) echo "[1/3] Placa: este modelo de Mac no está comprobado; no se ha tocado nada en ella." ;;
    *) echo "[1/3] Placa: NO se pudo cambiar." ;;
esac
[ "$SESION" = si ] && echo "[2/3] La sesión de $PERSONA entra sola." || echo "[2/3] La sesión NO entra sola: actívalo en los ajustes de usuarios."
[ "$APP" = si ] && echo "[3/3] StarSeed OS se abre a la vista al entrar." || echo "[3/3] StarSeed OS no está en el arranque: actívalo en Permisos › Arranque."
[ "$PLACA" != fallo ]
