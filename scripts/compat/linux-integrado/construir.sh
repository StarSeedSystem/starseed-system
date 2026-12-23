#!/usr/bin/env bash
# Construye el Linux integrado de StarSeed OS (CMP1223A) y lo deja en public/otros-sistemas/.
# Necesita Docker, curl, make, gcc y las cabeceras de zlib. Tarda unos cinco minutos.
#   bash scripts/compat/linux-integrado/construir.sh [carpeta de trabajo]
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
SALIDA="$AQUI/../../../public/otros-sistemas"
TRABAJO="${1:-$(mktemp -d)}"
NUCLEO=6.12.50
SQUASHFS=4.6.1
V86=0.5.494
V86_FUENTE=master   # solo para las BIOS, que el paquete de npm no trae
COMPILADOR=tuxmake/i386_gcc-12
PYTHON=i386/python:3.14-alpine
mkdir -p "$TRABAJO"/{nucleo,obj,sq,v86,v86src,base,img} "$SALIDA"
cp -r "$AQUI/invitado" "$AQUI/nucleo.config" "$TRABAJO/"
cd "$TRABAJO"

bajar() { curl -fsSL "$1" | tar xz -C "$2" --strip-components=1; }
[ -f nucleo/Makefile ] || bajar "https://codeload.github.com/gregkh/linux/tar.gz/refs/tags/v$NUCLEO" nucleo
[ -d sq/squashfs-tools ] || bajar "https://codeload.github.com/plougher/squashfs-tools/tar.gz/refs/tags/$SQUASHFS" sq
[ -f v86/package.json ] || bajar "https://registry.npmjs.org/v86/-/v86-$V86.tgz" v86
[ -d v86src/bios ] || bajar "https://codeload.github.com/copy/v86/tar.gz/refs/heads/$V86_FUENTE" v86src

# 1 · Núcleo: lo mínimo (sin red, sin discos, sin USB) partiendo de tinyconfig.
docker run --rm -v "$PWD/nucleo:/src" -v "$PWD/obj:/obj" -v "$PWD:/w" "$COMPILADOR" bash -euc '
  cd /src; M="make ARCH=i386 O=/obj CROSS_COMPILE=i686-linux-gnu-"
  $M tinyconfig >/dev/null
  ./scripts/kconfig/merge_config.sh -m -O /obj /obj/.config /w/nucleo.config >/dev/null
  $M olddefconfig >/dev/null
  $M -j"$(nproc)" bzImage | tail -1'
cp obj/arch/x86/boot/bzImage img/nucleo.bin

# 2 · Sistema base (BusyBox y musl de Alpine) y Python, recortado y sin OpenSSL (no hay red dentro).
docker run --rm --platform linux/386 -v "$PWD/base:/o" "$PYTHON" sh -euc '
  cd /o; rm -rf r p
  mkdir -p r/bin r/lib r/etc r/proc r/sys r/dev r/tmp r/root r/host r/capas r/usr/bin r/usr/sbin r/sbin r/usr/lib r/usr/local/bin r/var
  cp -a /bin/busybox r/bin/; cp -a /lib/ld-musl* /lib/libc.musl* r/lib/
  mkdir -p p/usr/local/bin p/usr/local/lib p/usr/lib
  cp -a /usr/local/bin/python3* p/usr/local/bin/; rm -f p/usr/local/bin/*config*
  cp -a /usr/local/lib/libpython* /usr/local/lib/python3.14 p/usr/local/lib/
  cd p/usr/local/lib/python3.14
  rm -rf ensurepip idlelib tkinter turtle.py turtledemo site-packages test pydoc_data config-*
  rm -f lib-dynload/_test* lib-dynload/xx* lib-dynload/_tkinter* lib-dynload/_ssl.* lib-dynload/_hashlib.* lib-dynload/_gdbm.* lib-dynload/_dbm.*
  find . -name __pycache__ -prune -exec rm -rf {} +
  mkdir -p site-packages; cd /o
  find p -type f \( -name "*.so*" -o -name python3.14 \) | while read -r f; do ldd "$f" 2>/dev/null || true; done \
    | awk "/=>/{print \$3}" | sort -u | grep "^/usr/lib" | while read -r l; do cp -L "$l" "p$l"; done
  [ -e p/usr/lib/libsqlite3.so.0 ] || { echo "Faltan las bibliotecas de Python"; exit 1; }'
install -m644 invitado/profile base/r/etc/profile
echo 'root:x:0:0:root:/root:/bin/sh' > base/r/etc/passwd
echo 'root:x:0:' > base/r/etc/group
install -m755 invitado/init base/r/init
install -m755 invitado/abrir invitado/correr base/r/usr/bin/
install -m755 invitado/python3 base/r/usr/local/bin/python3
docker run --rm -v "$PWD:/w" "$COMPILADOR" bash -euo pipefail -c '
  cd /w/base/r && find . | LC_ALL=C sort | cpio -o -H newc --owner 0:0 --quiet | xz --check=crc32 --lzma2=dict=1MiB,preset=9 > /w/img/base.cpio.xz'
make -C sq/squashfs-tools GZIP_SUPPORT=1 XZ_SUPPORT=0 ZSTD_SUPPORT=0 XATTR_SUPPORT=0 mksquashfs >/dev/null
rm -f img/python.sqsh
sq/squashfs-tools/mksquashfs base/p img/python.sqsh -comp gzip -b 256K -all-root -noappend -no-progress -quiet

# 3 · Salida y manifiesto con las huellas (la página comprueba cada archivo antes de usarlo).
cp img/* v86/build/libv86.mjs v86/build/v86.wasm v86src/bios/seabios.bin v86src/bios/vgabios.bin "$SALIDA/"
cd "$SALIDA"
python3 - "$NUCLEO" "$V86" > manifiesto.json <<'P'
import hashlib, json, os, sys
nombres = ["libv86.mjs", "v86.wasm", "seabios.bin", "vgabios.bin", "nucleo.bin", "base.cpio.xz", "python.sqsh"]
archivos = {n: {"bytes": os.path.getsize(n), "sha256": hashlib.sha256(open(n, "rb").read()).hexdigest()} for n in nombres}
print(json.dumps({"nucleo": sys.argv[1], "v86": sys.argv[2], "archivos": archivos}, indent=2))
P
ls -la
