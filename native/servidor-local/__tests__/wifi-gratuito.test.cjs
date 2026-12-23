"use strict";
// INT1222-C · La app entra sola en el Wi-Fi gratuito. El nodo de verdad se prueba en deploy/internet-gratuito/prueba-red-simulada.sh.
const test = require("node:test");
const assert = require("node:assert");
const crypto = require("node:crypto");
const http = require("node:http");
const { crearPuertaLocal, entrarWifiGratuito, pedirPortal, recordarWifiGratuito } = require("../puerta.cjs");

const red = (...ips) => () => ({ lo: [{ address: "127.0.0.1" }], wlan0: ips.map((address) => ({ address })) });
const RETO = { reto: "A".repeat(32), mac: "02:00:00:00:00:01" };

function nodo({ captive = true, admite = true, reto = RETO, starseed } = {}) {
  const pedidos = [];
  const pedir = async (metodo, ruta, cuerpo) => {
    pedidos.push({ ruta: `${metodo} ${ruta}`, cuerpo: cuerpo ? JSON.parse(cuerpo) : null });
    if (ruta === "/api/captivo") return { captive, starseed };
    if (ruta === "/instalado/reto") return reto;
    return { ok: admite };
  };
  return { pedidos, pedir };
}

test("fuera del Wi-Fi gratuito no se pregunta nada a la red", async () => {
  const n = nodo();
  assert.equal(await entrarWifiGratuito(red("192.168.1.20"), n.pedir), "fuera");
  assert.equal(await entrarWifiGratuito(red("10.83.0.1"), n.pedir), "fuera", "el propio nodo no entra en su Wi-Fi");
  assert.equal(n.pedidos.length, 0);
});

test("entra firmando el reto, con una clave distinta cada vez", async () => {
  const n = nodo();
  assert.equal(await entrarWifiGratuito(red("10.83.4.7"), n.pedir), "dentro");
  assert.equal(await entrarWifiGratuito(red("10.83.4.7"), n.pedir), "dentro");
  const envios = n.pedidos.filter((p) => p.cuerpo).map((p) => p.cuerpo);
  for (const e of envios) {
    const k = crypto.createPublicKey({ key: Buffer.from(e.clave, "base64"), format: "der", type: "spki" });
    assert.ok(crypto.verify(null, Buffer.from(`starseed-internet-gratuito|${RETO.reto}|${RETO.mac}`), k, Buffer.from(e.firma, "base64")));
    assert.deepEqual(Object.keys(e).sort(), ["clave", "firma", "reto"], "nada que identifique a la persona");
  }
  assert.notEqual(envios[0].clave, envios[1].clave);
});

test("si ya hay paso no repite, y si el nodo no deja lo dice", async () => {
  const con = nodo({ captive: false });
  assert.equal(await entrarWifiGratuito(red("10.83.4.7"), con.pedir), "dentro");
  assert.equal(con.pedidos.length, 1);
  assert.equal(await entrarWifiGratuito(red("10.83.4.7"), nodo({ admite: false }).pedir), "no");
  assert.equal(await entrarWifiGratuito(red("10.83.4.7"), nodo({ reto: { reto: "x|y", mac: "z" } }).pedir), "no", "no firma cualquier cosa");
});

test("quien entró por la ventana antes de instalarla firma para recibir más, y si no puede sigue dentro", async () => {
  const con = nodo({ captive: false, starseed: "invitado" });
  assert.equal(await entrarWifiGratuito(red("10.83.4.7"), con.pedir), "dentro");
  assert.deepEqual(con.pedidos.map((p) => p.ruta), ["GET /api/captivo", "GET /instalado/reto", "POST /instalado"]);
  assert.equal(await entrarWifiGratuito(red("10.83.4.7"), nodo({ captive: false, starseed: "invitado", admite: false }).pedir), "dentro");
  const ya = nodo({ captive: false, starseed: "instalado" });
  assert.equal(await entrarWifiGratuito(red("10.83.4.7"), ya.pedir), "dentro");
  assert.equal(ya.pedidos.length, 1);
});

test("otra red con las mismas direcciones se deja en paz", async () => {
  const n = [];
  assert.equal(await entrarWifiGratuito(red("10.83.4.7"), async (_m, r) => (n.push(r), null)), "fuera");
  assert.deepEqual(n, ["/api/captivo"]);
});

test("la petición corta respuestas raras o enormes", async () => {
  const s = http.createServer((q, r) => (q.url === "/bien" ? r.end('{"captive":true}') : q.url === "/html" ? r.end("<html>") : r.end("x".repeat(100_000))));
  await new Promise((f) => s.listen(0, "127.0.0.1", f));
  const en = { host: "127.0.0.1", port: s.address().port };
  assert.deepEqual(await pedirPortal("GET", "/bien", "", en), { captive: true });
  assert.equal(await pedirPortal("GET", "/html", "", en), null);
  assert.equal(await pedirPortal("GET", "/enorme", "", en), null);
  s.close();
  assert.equal(await pedirPortal("GET", "/bien", "", en), null, "sin nadie al otro lado");
});

test("Linux: guarda el Wi-Fi detrás de cualquier otro y lo quita al desactivar", async () => {
  const con = async (activo, nombres) => {
    const o = [];
    await recordarWifiGratuito(activo, async (p, a) => (o.push([p, ...a].join(" ")), nombres));
    return o.slice(1);
  };
  const [alta, ...mas] = await con(true, "Casa\nlo\n");
  assert.match(alta, /^nmcli connection add type wifi .*ssid StarSeed Internet Libre .*autoconnect-priority -100$/);
  assert.equal(mas.length, 0);
  assert.deepEqual(await con(true, "Casa\nStarSeed Internet Libre\n"), [], "ya guardado");
  assert.deepEqual(await con(true, ""), [], "sin NetworkManager no se intenta");
  assert.deepEqual(await con(false, "Casa\nStarSeed Internet Libre\n"), ["nmcli connection delete id StarSeed Internet Libre"]);
  assert.deepEqual(await con(false, "Casa\n"), []);
});

test("la página lo enciende y lo apaga; apagado no se entra en ningún sitio", async () => {
  let veces = 0;
  const p = crearPuertaLocal({ entrarWifiGratuito: async () => (veces++, "dentro") });
  const s = http.createServer((q, r) => p.manejar(q, r));
  await new Promise((f) => s.listen(0, "127.0.0.1", f));
  const pide = async (activo) => (await fetch(`http://127.0.0.1:${s.address().port}/__starseed/puerta/portal`, { method: "POST", body: JSON.stringify({ activo }) })).json();
  assert.deepEqual(await pide(false), { estado: null });
  assert.equal(veces, 0);
  await pide(true);
  await new Promise((f) => setTimeout(f, 20));
  assert.deepEqual(await pide(true), { estado: "dentro" });
  assert.equal(veces, 1, "encender dos veces no duplica");
  assert.deepEqual(await pide(false), { estado: null });
  s.close();
  s.closeAllConnections();
  p.cerrar?.();
});
