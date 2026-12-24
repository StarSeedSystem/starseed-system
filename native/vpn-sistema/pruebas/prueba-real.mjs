#!/usr/bin/env node
/*
 * prueba-real.mjs — pone, enciende, usa, apaga y quita la VPN de verdad en un Mac o un Windows (VPN1224B, 2026-12-24).
 *
 *   node native/vpn-sistema/pruebas/prueba-real.mjs <carpeta con starseed-vpn, la de `preparar.mjs --salida`>
 *
 * Cambia la red y los servicios del equipo donde corre: solo se ejecuta en las máquinas de usar y tirar de GitHub
 * (vpn-sistema.yml). El servidor es examples/servidor_prueba.rs: contesta a los ping de cualquier dirección y a cualquier
 * nombre con 10.99.0.80, así que lo que contesta él no puede venir de internet.
 */
import { execFileSync, spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import fs from "node:fs";
import { connect } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

if (process.env.GITHUB_ACTIONS !== "true") throw new Error("solo en las máquinas de GitHub: cambia la red del equipo");
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MAC = process.platform === "darwin";
const BIN = path.resolve(process.argv[2], MAC ? "starseed-vpn" : "starseed-vpn.exe");
const DEL_TUNEL = "10.99.0.80";

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const correr = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const intenta = (f) => { try { return f(); } catch { return null; } };
/** Como quien usa el equipo. En la app, lo que pide permiso lo pregunta el sistema; aquí se llama ya como administrador. */
const vpn = (...a) => JSON.parse(correr(BIN, a));
const admin = (...a) => JSON.parse(MAC ? correr("sudo", [BIN, ...a]) : correr(BIN, a));
const ping = (ip) => intenta(() => correr("ping", MAC ? ["-c", "1", "-t", "3", ip] : ["-n", "1", "-w", "3000", ip])) !== null;
/** Un nombre nuevo cada vez: ninguna respuesta puede salir de una memoria. */
const nombre = async () => (await lookup(`p${Date.now()}.starseed.test`, 4).catch(() => null))?.address ?? null;
const llega = (ip, puerto) => new Promise((r) => {
  const s = connect({ host: ip, port: puerto, timeout: 8_000 }, () => { s.destroy(); r(true); });
  s.once("error", () => r(false)).once("timeout", () => { s.destroy(); r(false); });
});
const rutas = () =>
  MAC
    ? correr("netstat", ["-rn", "-f", "inet"]).split("\n").filter((l) => /^(default|0\/1|128\.0\/1)\s/.test(l)).map((l) => l.trim().split(/\s+/).slice(0, 4).join(" ")).join("\n")
    : correr("powershell", ["-NoProfile", "-Command", "Get-NetRoute -DestinationPrefix 0.0.0.0/0 | Sort-Object ifIndex | ForEach-Object { \"$($_.ifIndex) $($_.NextHop)\" }"]).trim();

function comprobar(que, bien, detalle = "") {
  console.log(`${bien ? "✓" : "✗"} ${que}${detalle ? ` · ${detalle}` : ""}`);
  if (!bien) throw new Error(que);
}

async function hasta(fase, tope = 30_000) {
  const t = Date.now();
  let e = vpn("estado");
  while (e.fase !== fase && Date.now() - t < tope) { await espera(200); e = vpn("estado"); }
  comprobar(`queda «${fase}»`, e.fase === fase, `${((Date.now() - t) / 1000).toFixed(1)} s · ${JSON.stringify(e)}`);
  return e;
}

function servidor(archivo, permitidas) {
  const exe = path.join(RAIZ, "target", "debug", "examples", MAC ? "servidor_prueba" : "servidor_prueba.exe");
  const p = spawn(exe, [archivo, permitidas], { stdio: ["ignore", "pipe", "inherit"] });
  return new Promise((bien, mal) => {
    p.stdout.once("data", () => bien(p));
    p.once("exit", (c) => mal(new Error(`el servidor de prueba salió con ${c}`)));
  });
}

async function vuelta(titulo, permitidas, dentro) {
  console.log(`\n── ${titulo} (${permitidas}) ──`);
  const conf = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vpn-")), "cliente.conf");
  const s = await servidor(conf, permitidas);
  try {
    const antes = rutas();
    comprobar("se pone con permiso de administrador", admin("raiz-instalar", conf, String(process.getuid?.() ?? "-")).ok);
    const e = vpn("estado");
    comprobar("puesta, apagada y al día", e.fase === "apagada" && !e.vieja, JSON.stringify(e));
    vpn("encender");
    await hasta("encendida");
    comprobar("el servidor contesta por el túnel", ping("10.99.0.1"));
    await dentro();
    // En Mac la cuenta se escribe cada 2 s.
    let uso = vpn("estado");
    for (let i = 0; i < 20 && !uso.recibidos; i++) { await espera(250); uso = vpn("estado"); }
    comprobar("cuenta el tráfico", uso.recibidos > 0 && uso.enviados > 0, `${uso.recibidos} / ${uso.enviados} bytes`);
    vpn("apagar");
    await hasta("apagada", 5_000);
    comprobar("al apagarla se deshace el túnel", !ping("10.99.0.1"));
    comprobar("los nombres vuelven a su servidor", (await nombre()) !== DEL_TUNEL);
    comprobar("las rutas quedan como estaban", rutas() === antes, rutas().replaceAll("\n", " | "));
  } catch (e) {
    diagnostico();
    throw e;
  } finally {
    intenta(() => admin("raiz-quitar"));
    s.removeAllListeners("exit");
    s.kill();
  }
}

function diagnostico() {
  const ordenes = MAC
    ? [["sudo", ["launchctl", "print", "system/app.starseed.os.vpn"]], ["scutil", ["--dns"]], ["netstat", ["-rn", "-f", "inet"]], ["ifconfig", []]]
    : [["sc.exe", ["query", "WireGuardTunnel$starseed-os"]], ["route", ["print", "-4"]], ["ipconfig", ["/all"]]];
  for (const [c, a] of ordenes) console.log(`\n$ ${c} ${a.join(" ")}\n${intenta(() => correr(c, a)) ?? "(falló)"}`);
}

await vuelta("Solo una red", "10.99.0.0/24", async () => {
  // Por dirección y no por nombre: los nombres los contesta el DNS de la VPN también cuando solo lleva una red.
  comprobar("lo demás sigue por fuera", await llega("1.1.1.1", 443));
});

await vuelta("Todo el aparato", "0.0.0.0/0", async () => {
  comprobar("cualquier dirección sale por la VPN", ping("203.0.113.7"));
  const ip = await nombre();
  comprobar("los nombres los contesta el servidor de la VPN", ip === DEL_TUNEL, String(ip));
  if (!MAC) return;
  // Si el servicio muere, el sistema lo levanta y la VPN vuelve sola.
  correr("sudo", ["pkill", "-9", "-f", "PrivilegedHelperTools/app.starseed.os.vpn"]);
  await espera(1_000);
  const t = Date.now();
  while (!ping("10.99.0.1") && Date.now() - t < 40_000) await espera(500);
  await hasta("encendida");
  comprobar("vuelve sola si el servicio muere", (await nombre()) === DEL_TUNEL, `${((Date.now() - t) / 1000).toFixed(1)} s`);
});

console.log("\n── Al quitarla ──");
comprobar("no queda ninguna VPN puesta", vpn("estado").fase === "sin-poner");
const restos = MAC
  ? ["/Library/PrivilegedHelperTools/app.starseed.os.vpn", "/Library/LaunchDaemons/app.starseed.os.vpn.plist", "/Library/Application Support/StarSeed VPN"]
  : [path.join(process.env.ProgramFiles, "StarSeed OS VPN")];
comprobar("no queda ningún archivo", restos.every((r) => !fs.existsSync(r)));
