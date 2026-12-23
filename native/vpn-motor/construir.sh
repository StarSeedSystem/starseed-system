#!/usr/bin/env bash
# VPN1223B · Construye native/servidor-local/vpn-motor.wasm. Pide rustup con el destino wasm32-wasip1, y clang (para ring).
# El .wasm va en el repositorio: la app y los nodos no compilan nada. Tras tocar src/, correr esto y subir el resultado.
set -euo pipefail
cd "$(dirname "$0")"
V=0.7.1
SHA=15dd6a8a89cbe8997f37ca0cf035e6ea4d64cd2ecea4aed83ffb9f99f7126939
if [ ! -d "vendor/boringtun-$V" ]; then
  mkdir -p vendor
  curl -fsSL "https://static.crates.io/crates/boringtun/boringtun-$V.crate" -o vendor/b.crate
  echo "$SHA  vendor/b.crate" | { sha256sum -c - 2>/dev/null || shasum -a 256 -c -; }
  tar xzf vendor/b.crate -C vendor && rm vendor/b.crate
  # Único cambio a la copia oficial: donde no hay Unix, el reloj de la biblioteca estándar (el que ya usa en Windows).
  perl -0pi -e 's/#\[cfg\(target_os = "windows"\)\]/#[cfg(not(unix))]/g' "vendor/boringtun-$V/src/sleepyinstant/mod.rs"
fi
rustup target add wasm32-wasip1 >/dev/null 2>&1 || true
cargo build --release --locked --target wasm32-wasip1
cp target/wasm32-wasip1/release/starseed_vpn_motor.wasm ../servidor-local/vpn-motor.wasm
(cd ../servidor-local && sha256sum vpn-motor.wasm > ../vpn-motor/vpn-motor.wasm.sha256)
ls -l ../servidor-local/vpn-motor.wasm
