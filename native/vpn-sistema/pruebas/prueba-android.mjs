#!/usr/bin/env node
/*
 * prueba-android.mjs — pone, enciende, usa, apaga y quita la VPN de verdad en un emulador de Android (VPN1224B, 2026-12-24).
 *
 *   node native/vpn-sistema/pruebas/prueba-android.mjs <servidor_prueba> <app-release.apk>
 *
 * La app de prueba (android/) lleva el Kotlin y el parche de StarSeed OS, reducida por R8 como la de verdad.
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [SERVIDOR, APK] = process.argv.slice(2);
const APP = "app.starseed.prueba";
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => execFileSync("adb", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const intenta = (f) => { try { return f(); } catch { return ""; } };
/** Como la consola del aparato, que va por la VPN igual que cualquier app. */
const ping = (a) => intenta(() => adb("shell", `su shell ping -c 1 -W 4 ${a}`));

function comprobar(que, bien, detalle = "") {
  console.log(`${bien ? "✓" : "✗"} ${que}${detalle ? ` · ${detalle}` : ""}`);
  if (!bien) throw new Error(que);
}

const orden = (o, ...mas) => adb("shell", "am", "broadcast", "-n", `${APP}/.Ordenes`, "--es", "orden", o, ...mas);
function estado() {
  orden("estado");
  return JSON.parse(intenta(() => adb("shell", "cat", `/data/data/${APP}/files/starseed/vpn/estado.json`)) || "{}");
}
async function hasta(fase, tope = 30_000) {
  const t = Date.now();
  let e = estado();
  while (e.fase !== fase && Date.now() - t < tope) { await espera(500); e = estado(); }
  comprobar(`queda «${fase}»`, e.fase === fase, `${((Date.now() - t) / 1000).toFixed(1)} s · ${JSON.stringify(e)}`);
  return e;
}

/** Pulsa «Aceptar» en el aviso de Android. */
async function aceptar() {
  for (let i = 0; i < 20; i++) {
    await espera(1_000);
    adb("shell", "uiautomator", "dump", "/sdcard/v.xml");
    const nodo = adb("shell", "cat", "/sdcard/v.xml").match(/<node[^>]*resource-id="android:id\/button1"[^>]*>/)?.[0];
    const b = nodo?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number);
    if (b) return adb("shell", "input", "tap", String((b[0] + b[2]) / 2), String((b[1] + b[3]) / 2)) ?? true;
  }
  return null;
}

const conf = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "vpn-")), "cliente.conf");
const s = spawn(SERVIDOR, [conf, "0.0.0.0/0"], { stdio: ["ignore", "pipe", "inherit"] });
await new Promise((r) => s.stdout.once("data", r));
try {
  adb("root");
  adb("wait-for-device");
  adb("install", "-r", APK);
  adb("shell", "am", "start", "-W", "-n", `${APP}/.Principal`);
  await hasta("sin-poner");
  // Desde el emulador, 10.0.2.2 es el equipo donde corre.
  const texto = fs.readFileSync(conf, "utf8").replace("127.0.0.1", "10.0.2.2");
  orden("guardar", "--es", "conf", Buffer.from(texto).toString("base64"));
  const e = await hasta("apagada");
  comprobar("todavía sin permiso de Android", e.permiso === "no-concedido");
  orden("encender");
  comprobar("Android pregunta y se acepta su aviso", (await aceptar()) !== null);
  comprobar("queda con permiso", (await hasta("encendida")).permiso === "concedido");
  comprobar("cualquier dirección sale por la VPN", ping("203.0.113.7").includes("1 received"));
  comprobar("los nombres los contesta el servidor de la VPN", ping(`p${Date.now()}.starseed.test`).includes("10.99.0.80"));
  orden("apagar");
  await hasta("apagada");
  comprobar("al apagarla se deshace el túnel", !ping("203.0.113.7").includes("1 received"));
  orden("encender");
  await hasta("encendida");
  comprobar("la segunda vez no pregunta", ping("203.0.113.7").includes("1 received"));
  orden("quitar");
  await hasta("sin-poner");
} catch (e) {
  console.log(intenta(() => adb("logcat", "-d", "-t", "300", "AndroidRuntime:E", "WireGuard/GoBackend:V", "GoBackend:V", "ActivityManager:W", "*:S")));
  throw e;
} finally {
  s.kill();
}
