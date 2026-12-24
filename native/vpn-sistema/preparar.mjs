#!/usr/bin/env node
/*
 * preparar.mjs — compila la VPN de todo el aparato y la mete en el instalador de StarSeed OS (VPN1224B, 2026-12-24).
 * Contrato: architecture/vpn-y-malla-1223.md · La usan native-build.yml y vpn-sistema.yml.
 *
 *   node native/vpn-sistema/preparar.mjs --plataforma darwin-universal|win32-x64 [--conf native/src-tauri/tauri.conf.json] [--salida <carpeta>]
 *
 * Con --conf deja `binaries/starseed-vpn-<triple>` (va junto a la app) y, en Windows, `recursos/vpn/` con las dos bibliotecas de
 * WireGuard, y lo apunta en la configuración. Con --salida solo deja los archivos ahí, para probarlos. En Linux no hace falta:
 * la lleva NetworkManager. Si algo falla sale con 1 y no toca la configuración: el instalador sale igual, sin esta parte, y la
 * app lo dice en Señales › VPN.
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ejecutar, tarDelSistema } from "../servidor-local/preparar.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SRC_TAURI = path.resolve(AQUI, "..", "src-tauri");
export const EXTERNAL_BIN = "binaries/starseed-vpn";
export const RECURSO = { origen: "recursos/vpn/", destino: "vpn/" };
/** El archivo oficial de WireGuardNT, sin tocar: es la única forma en que su licencia deja repartirlo. */
export const WIREGUARD_NT = {
  url: "https://download.wireguard.com/wireguard-nt/wireguard-nt-1.1.zip",
  sha256: "dceb30a9bc4be48cce0f74160fc88a585a2c2627366e8f846fc6658f9038dace",
};
const TRIPLES = { "darwin-universal": ["aarch64-apple-darwin", "x86_64-apple-darwin"], "win32-x64": ["x86_64-pc-windows-msvc"] };

export function leerArgs(argv) {
  const a = {};
  for (let i = 0; i < argv.length; i += 2) {
    const k = { "--plataforma": "plataforma", "--conf": "conf", "--salida": "salida" }[argv[i]];
    if (!k || !argv[i + 1]) throw new Error(`opción desconocida o sin valor: ${argv[i]}`);
    a[k] = argv[i + 1];
  }
  if (!TRIPLES[a.plataforma]) throw new Error(`--plataforma debe ser una de: ${Object.keys(TRIPLES).join(", ")}`);
  if (!a.conf === !a.salida) throw new Error("hace falta --conf o --salida (uno de los dos)");
  return a;
}

/** Añade el programa y sus bibliotecas sin quitar lo que ya hubiera (el servidor local usa los mismos dos sitios). */
export function parchearConf(conf, windows) {
  const c = structuredClone(conf);
  c.bundle = c.bundle || {};
  if (Array.isArray(c.bundle.resources) && c.bundle.resources.length) throw new Error("bundle.resources es una lista: pásala a mapa");
  c.bundle.externalBin = [...new Set([...(c.bundle.externalBin ?? []), EXTERNAL_BIN])];
  if (windows) c.bundle.resources = { ...(Array.isArray(c.bundle.resources) ? {} : c.bundle.resources), [RECURSO.origen]: RECURSO.destino };
  return c;
}

function compilar(triple, windows) {
  ejecutar("cargo", ["build", "--release", "--locked", "--target", triple], { cwd: AQUI, stdio: "inherit" });
  return path.join(AQUI, "target", triple, "release", windows ? "starseed-vpn.exe" : "starseed-vpn");
}

/** tunnel.dll, compilada desde el código oficial (versión y sumas en windows/go.sum). */
function tunel(destino) {
  ejecutar("go", ["build", "-buildmode=c-shared", "-trimpath", "-buildvcs=false", "-ldflags=-w -s", "-o", destino, "golang.zx2c4.com/wireguard/windows/embeddable-dll-service"], {
    cwd: path.join(AQUI, "windows"),
    stdio: "inherit",
    env: { ...process.env, GOOS: "windows", GOARCH: "amd64", CGO_ENABLED: "1", GOFLAGS: "-mod=readonly" },
  });
  fs.rmSync(destino.replace(/\.dll$/, ".h"), { force: true });
}

async function wireguardNt(carpeta, trabajo) {
  const r = await fetch(WIREGUARD_NT.url);
  if (!r.ok) throw new Error(`descarga ${WIREGUARD_NT.url} → HTTP ${r.status}`);
  const datos = Buffer.from(await r.arrayBuffer());
  const suma = createHash("sha256").update(datos).digest("hex");
  if (suma !== WIREGUARD_NT.sha256) throw new Error(`el SHA-256 de WireGuardNT no coincide (${suma})`);
  const zip = path.join(trabajo, "wireguard-nt.zip");
  fs.writeFileSync(zip, datos);
  ejecutar(tarDelSistema(), ["-xf", zip, "-C", trabajo]);
  fs.copyFileSync(path.join(trabajo, "wireguard-nt", "bin", "amd64", "wireguard.dll"), path.join(carpeta, "wireguard.dll"));
  fs.copyFileSync(path.join(trabajo, "wireguard-nt", "LICENSE.txt"), path.join(carpeta, "LICENCIA-WireGuardNT.txt"));
}

export async function preparar(a) {
  const windows = a.plataforma === "win32-x64";
  const binarios = a.salida ? path.resolve(a.salida) : path.join(SRC_TAURI, "binaries");
  const bibliotecas = a.salida ? binarios : path.join(SRC_TAURI, RECURSO.origen);
  const trabajo = path.join(AQUI, "target", "preparar");
  fs.rmSync(trabajo, { recursive: true, force: true });
  for (const d of [trabajo, binarios, bibliotecas]) fs.mkdirSync(d, { recursive: true });

  const hechos = TRIPLES[a.plataforma].map((t) => compilar(t, windows));
  let bin = hechos[0];
  if (hechos.length > 1) {
    bin = path.join(trabajo, "starseed-vpn");
    ejecutar("lipo", ["-create", ...hechos, "-output", bin]);
    ejecutar("codesign", ["--force", "--sign", "-", "--timestamp=none", bin]);
  }
  if (windows) {
    tunel(path.join(bibliotecas, "tunnel.dll"));
    await wireguardNt(bibliotecas, trabajo);
  }
  const ext = windows ? ".exe" : "";
  // Tauri busca el nombre con la tripleta; en un Mac universal, también el de las dos partes.
  const nombres = a.salida ? [`starseed-vpn${ext}`] : [...(windows ? [] : ["universal-apple-darwin"]), ...TRIPLES[a.plataforma]].map((t) => `starseed-vpn-${t}${ext}`);
  for (const n of nombres) {
    fs.copyFileSync(bin, path.join(binarios, n));
    fs.chmodSync(path.join(binarios, n), 0o755);
  }
  if (a.conf) {
    const ruta = path.resolve(a.conf);
    fs.writeFileSync(ruta, `${JSON.stringify(parchearConf(JSON.parse(fs.readFileSync(ruta, "utf8")), windows), null, 2)}\n`);
  }
  const pesan = [...nombres.slice(0, 1).map((n) => path.join(binarios, n)), ...(windows ? ["tunnel.dll", "wireguard.dll"].map((n) => path.join(bibliotecas, n)) : [])];
  console.log(`VPN de todo el aparato (${a.plataforma}): ${pesan.map((r) => `${path.basename(r)} ${(fs.statSync(r).size / 1048576).toFixed(1)} MB`).join(" · ")}`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, "vpn=si\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await preparar(leerArgs(process.argv.slice(2)));
  } catch (e) {
    console.error(`[vpn-sistema] no se prepara: ${e?.message ?? e}`);
    process.exit(1);
  }
}
