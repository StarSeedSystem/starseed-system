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

// INT1222-P · En la Maggabox, con la memoria llena, `nmcli` tardó más de los 4 s la primera vez: la neurona estuvo un minuto sin ofrecer internet.
test("si un programa no contesta a la primera, se le pregunta otra vez", async () => {
  const perezoso = (tabla) => {
    const vistos = new Set();
    return async (p, args) => {
      if (vistos.has(p)) return tabla[p] ?? "";
      vistos.add(p);
      return "";
    };
  };
  assert.equal(await conexionMedida("linux", perezoso({ ip: "default via 192.168.1.1 dev wlan0 metric 600\n", nmcli: "no (guessed)\n" })), false);
  assert.equal(await conexionMedida("linux", perezoso({ ip: "default via 192.168.1.1 dev wlan0 metric 600\n", nmcli: "yes\n" })), true);
  assert.equal(await conexionMedida("win32", perezoso({ "powershell.exe": "2\r\n" })), true);
});

test("un «no se sabe» se vuelve a preguntar pronto; una respuesta clara se guarda", async (t) => {
  t.mock.timers.enable({ apis: ["Date"] });
  const respuestas = [null, false];
  let veces = 0;
  const p = crearPuertaLocal({ conexionMedida: async () => respuestas[veces++] });
  const preguntar = async () => {
    let cuerpo = "";
    await p.manejar({ method: "POST", url: "/__starseed/puerta/conexion", on() {} }, { headersSent: false, writeHead() {}, end: (b) => (cuerpo = String(b)) });
    return JSON.parse(cuerpo).medida;
  };
  assert.equal(await preguntar(), null);
  t.mock.timers.tick(process.platform === "win32" ? 21_000 : 6_000);
  assert.equal(await preguntar(), false);
  t.mock.timers.tick(6_000);
  assert.equal(await preguntar(), false);
  assert.equal(veces, 2);
});

// INT1222-AE · Con el teléfono, esperar 15 s a enterarse de que pasó a datos móviles es gastar el saldo de la persona.
test("en Android el cambio de red se nota enseguida", async (t) => {
  const real = Object.getOwnPropertyDescriptor(process, "platform");
  Object.defineProperty(process, "platform", { ...real, value: "android" });
  t.after(() => Object.defineProperty(process, "platform", real));
  t.mock.timers.enable({ apis: ["Date"] });
  const respuestas = [false, true];
  let veces = 0;
  const p = crearPuertaLocal({ conexionMedida: async () => respuestas[veces++], datosMoviles: () => null });
  const preguntar = async () => {
    let cuerpo = "";
    await p.manejar({ method: "POST", url: "/__starseed/puerta/conexion", on() {} }, { headersSent: false, writeHead() {}, end: (b) => (cuerpo = String(b)) });
    return JSON.parse(cuerpo).medida;
  };
  assert.equal(await preguntar(), false);
  t.mock.timers.tick(2_000);
  assert.equal(await preguntar(), true);
});

// INT1222-AA · Los datos móviles los mide la app Android; aquí solo se leen, y lo raro no llega a la página.
test("datos móviles: lo que midió la app, y nada fuera de Android", () => {
  const { datosMoviles } = require("../puerta.cjs");
  const con = (red, datos) => datosMoviles("android", (r) => {
    const t = r.endsWith("datos-moviles.json") ? datos : red;
    if (t === null) throw new Error("no está");
    return t;
  });
  assert.deepEqual(con('{"medida":true,"movil":true}', '{"en":2000,"arranque":1000,"encendidos":true,"aparato":500,"tramos":[[0,7200000,300]]}'), {
    movil: true, encendidos: true, en: 2000, arranque: 1000, aparato: 500, tramos: [[0, 7200000, 300]],
  });
  assert.deepEqual(con('{"movil":false}', '{"en":2000,"arranque":1000,"encendidos":null,"aparato":null,"tramos":null}'), {
    movil: false, encendidos: null, en: 2000, arranque: 1000, aparato: null, tramos: null,
  });
  assert.deepEqual(con(null, '{"en":2000,"aparato":-2,"tramos":[[1,2],["a",2,3],[1,2,3]]}').tramos, [[1, 2, 3]]);
  assert.equal(con(null, '{"en":2000,"aparato":-2}').aparato, null);
  assert.equal(con('{"medida":true,"vpn":false}', null), null, "una app anterior no dice nada");
  assert.equal(datosMoviles("darwin", () => '{"movil":true}'), null);
});
