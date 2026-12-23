"use strict";
// VPN1223A · ¿Hay una VPN encendida? Las salidas son las de cada programa; ninguna se ejecuta aquí.
const test = require("node:test");
const assert = require("node:assert");
const { vpnActiva, crearPuertaLocal } = require("../puerta.cjs");

const programa = (salida) => async () => salida;
const nada = () => { throw new Error("no está"); };
const v4 = (address) => [{ family: "IPv4", internal: false, address }];

test("Linux: manda la interfaz por la que se llega a internet", async () => {
  const con = (ruta, leer = nada, red = {}) => vpnActiva("linux", programa(ruta), leer, () => red);
  assert.deepEqual(await con("1.1.1.1 via 192.168.1.1 dev wlan0 src 192.168.1.5 uid 1000\n    cache\n"), { salida: false, privada: false });
  assert.deepEqual(await con("1.1.1.1 dev wg0 table 51820 src 10.2.0.2 uid 1000\n"), { salida: true, privada: false }, "WireGuard deja la ruta por defecto como estaba");
  assert.deepEqual(await con("1.1.1.1 via 10.8.0.1 dev tun0 src 10.8.0.2\n"), { salida: true, privada: false });
  assert.equal((await con("1.1.1.1 dev casa src 10.2.0.2\n", (r) => (r === "/sys/class/net/casa/uevent" ? "DEVTYPE=wireguard\n" : nada()))).salida, true, "con otro nombre lo dice el núcleo");
  assert.equal((await con("1.1.1.1 dev ppp0 src 10.64.1.2\n")).salida, null, "puede ser un módem");
  assert.equal((await con("")).salida, null, "sin internet o sin el programa no se inventa");
});

test("una red privada entre nodos no es una VPN de salida", async () => {
  const red = { wlan0: v4("192.168.1.5"), tailscale0: v4("100.90.1.2") };
  assert.deepEqual(await vpnActiva("linux", programa("1.1.1.1 via 192.168.1.1 dev wlan0\n"), nada, () => red), { salida: false, privada: true });
  assert.deepEqual(await vpnActiva("linux", programa("1.1.1.1 dev tailscale0\n"), nada, () => red), { salida: true, privada: false }, "con nodo de salida, sí");
});

test("macOS: los utun del propio sistema (sin IPv4) no cuentan", async () => {
  const con = (dev, red) => vpnActiva("darwin", programa(`   route to: 1.1.1.1\n  interface: ${dev}\n`), nada, () => red);
  const sistema = { en0: v4("192.168.1.5"), utun0: [{ family: "IPv6", internal: false, address: "fe80::1" }] };
  assert.deepEqual(await con("en0", sistema), { salida: false, privada: false });
  assert.deepEqual(await con("utun4", { ...sistema, utun4: v4("10.2.0.2") }), { salida: true, privada: false });
});

test("Windows: por tipo de adaptador o por su descripción", async () => {
  const con = async (t) => (await vpnActiva("win32", programa(t), nada, () => ({}))).salida;
  assert.equal(await con("71|Wi-Fi|Intel(R) Wi-Fi 6 AX201 160MHz\r\n"), false);
  assert.equal(await con("53|casa|WireGuard Tunnel\r\n"), true);
  assert.equal(await con("6|Ethernet 3|TAP-Windows Adapter V9\r\n"), true);
  assert.equal(await con("23|Trabajo|Trabajo\r\n"), null);
  assert.equal(await con(""), null);
});

test("Android: lo que apuntó la app", async () => {
  const con = async (t) => (await vpnActiva("android", programa(""), () => t)).salida;
  assert.equal(await con('{"medida":null,"vpn":true}'), true);
  assert.equal(await con('{"medida":false,"vpn":false}'), false);
  assert.equal(await con('{"medida":false}'), null, "app anterior");
  assert.equal(await con("roto"), null);
});

test("la página lo pregunta por la puerta local, y no se repite la consulta", async () => {
  let veces = 0;
  const p = crearPuertaLocal({ vpnActiva: async () => (veces++, { salida: true, privada: false }) });
  for (let i = 0; i < 2; i++) {
    let cuerpo = "";
    await p.manejar({ method: "POST", url: "/__starseed/puerta/vpn", on() {} }, { headersSent: false, writeHead() {}, end: (b) => (cuerpo = String(b)) });
    assert.deepEqual(JSON.parse(cuerpo), { salida: true, privada: false });
  }
  assert.equal(veces, 1);
});
