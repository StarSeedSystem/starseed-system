"use strict";
// INT1222-E · Conexión con límite de datos según el sistema. Las salidas son las de cada programa; ninguna se ejecuta aquí.
const test = require("node:test");
const assert = require("node:assert");
const { conexionMedida, crearPuertaLocal } = require("../puerta.cjs");

const programas = (tabla) => async (p, args) => tabla[[p, ...args].join(" ")] ?? tabla[p] ?? "";

test("Linux: lo que dice NetworkManager de la conexión propia, no de la que da la malla", async () => {
  const con = (m, rutas = "default via 192.168.1.1 dev wlan0 proto dhcp metric 600\n") => conexionMedida("linux", programas({ ip: rutas, "nmcli -g GENERAL.METERED device show wlan0": m }));
  assert.equal(await con("yes (guessed)\n"), true);
  assert.equal(await con("yes\n"), true);
  assert.equal(await con("no (guessed)\n"), false);
  assert.equal(await con("unknown\n"), null);
  assert.equal(await con(""), null, "sin NetworkManager no se inventa");
  assert.equal(await con("no\n", "default via 10.0.0.1 dev mesh0 metric 9000\n"), null);
});

test("Windows: solo «sin restricción» cuenta como sin límite", async () => {
  const con = (n) => conexionMedida("win32", programas({ "powershell.exe": n }));
  assert.equal(await con("1\r\n"), false);
  assert.equal(await con("2\r\n"), true);
  assert.equal(await con("3\r\n"), true);
  assert.equal(await con("0\r\n"), null);
  assert.equal(await con(""), null);
});

test("macOS: reconoce el Wi-Fi que da un teléfono", async () => {
  const con = (gw, dev, dhcp) => conexionMedida("darwin", programas({ route: `   gateway: ${gw}\n  interface: ${dev}\n`, [`ipconfig getpacket ${dev}`]: dhcp }));
  assert.equal(await con("172.20.10.1", "en0", "op = BOOTREPLY\n"), true, "iPhone");
  assert.equal(await con("192.168.43.1", "en0", "vendor_specific (opaque):\n0000  41 4e 44 52 4f 49 44 5f  4d 45 54 45 52 45 44  ANDROID_METERED\n"), true, "Android");
  assert.equal(await con("192.168.43.1", "en0", "vendor_specific (opaque): \n0000  41 4e 44 52 4f 49 44 5f  4d 45 54 45 52 45 44\n"), true);
  assert.equal(await con("192.168.1.1", "en0", "op = BOOTREPLY\nrouter (ip_mult): {192.168.1.1}\n"), false);
  assert.equal(await con("10.8.0.1", "utun3", ""), null, "una VPN no se sabe por dónde sale");
  assert.equal(await con("192.168.1.1", "en0", ""), null, "dirección fija: sin datos del router");
});

test("Android: lo que apuntó la app; sin apunte no se inventa", async () => {
  const con = (t) => conexionMedida("android", async () => "", () => { if (t === null) throw new Error("no está"); return t; });
  assert.equal(await con('{"medida":true}'), true);
  assert.equal(await con('{"medida":false}'), false);
  assert.equal(await con('{"medida":null}'), null);
  assert.equal(await con("roto"), null);
  assert.equal(await con(null), null);
});

test("la página lo pregunta por la puerta local", async () => {
  const p = crearPuertaLocal({});
  let cuerpo = "";
  const resp = { headersSent: false, writeHead() {}, end: (b) => (cuerpo = String(b)) };
  await p.manejar({ method: "POST", url: "/__starseed/puerta/conexion", on() {} }, resp);
  assert.ok("medida" in JSON.parse(cuerpo));
});
