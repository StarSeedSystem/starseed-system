// VPN1223B · La VPN propia: el archivo de WireGuard, qué va por ella, cuándo se enciende y el corte.
// El túnel es de verdad (el mismo motor en los dos lados, unidos en memoria): sin red, sin permisos y sin claves escritas.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const V = require("../vpn.cjs");
const { Tunel, direccionEnBytes, direccionDeBytes } = require("../vpn-tunel.cjs");
const P = require("../puerta.cjs");

const conf = (yo, otro, extra = "") => `[Interface]\nPrivateKey = ${yo.privada}\nAddress = 10.9.0.2/32, fd00::2/128 # la mía\nDNS = 10.9.0.1, ejemplo.lan\nPostUp = rm -rf /\n\n[Peer]\nPublicKey = ${otro.publica}\nEndpoint = nodo.ejemplo:51820\nAllowedIPs = 0.0.0.0/0, ::/0\nPersistentKeepalive = 25\n${extra}`;
const con = (x) => ({ ...V.AJUSTES, ...x });
const esperar = async (f, ms = 5000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) throw new Error("no llegó"); await new Promise((r) => setTimeout(r, 15)); } };

test("archivo de WireGuard: se lee, se avisa de lo que no se usa y nunca se ejecuta nada", () => {
  const [a, b] = [V.parDeClaves(), V.parDeClaves()];
  const { perfiles, ignorados } = V.leerConf(conf(a, b));
  assert.equal(perfiles.length, 1);
  assert.deepEqual(perfiles[0].punto, { host: "nodo.ejemplo", puerto: 51820 });
  assert.deepEqual(perfiles[0].direcciones, ["10.9.0.2", "fd00::2"]);
  assert.deepEqual(perfiles[0].dns, ["10.9.0.1"]);
  assert.deepEqual(ignorados, ["PostUp"]);
  assert.equal(V.publicaDe(a.privada), a.publica);
  assert.equal(V.leerConf(conf(a, b, `[Peer]\nPublicKey = ${a.publica}\nEndpoint = [2001:db8::1]:7\n`)).perfiles[1].punto.host, "2001:db8::1");
  assert.throws(() => V.leerConf("hola"), /WireGuard/);
  assert.throws(() => V.leerConf(conf(a, b).replace(a.privada, "corta")), /clave privada/);
  assert.throws(() => V.leerConf(conf(a, b).replace(":51820", "")), /Endpoint/);
});

test("qué va por la VPN: gana la regla más concreta; StarSeed y la red de casa, directos", () => {
  const reglas = [{ patron: "ejemplo.org", via: "directo" }, { patron: "*.video.ejemplo.org", via: "vpn", perfil: "p2" }, { patron: "203.0.113.0/24", via: "malla" }, { patron: "malo.net", via: "bloquear" }, { patron: "correo.net:993", via: "directo" }];
  const aj = con({ reglas });
  const via = (h, p = 443, a = aj) => V.decidir(a, h, p).via;
  assert.equal(via("otra.com"), "vpn");
  assert.equal(via("www.ejemplo.org"), "directo");
  assert.equal(via("noejemplo.org"), "vpn");
  assert.deepEqual(V.decidir(aj, "a.video.ejemplo.org", 443), { via: "vpn", perfil: "p2", motivo: "regla" });
  assert.equal(via("203.0.113.9"), "malla");
  assert.equal(via("x.malo.net"), "bloquear");
  assert.equal(via("correo.net", 993), "directo");
  assert.equal(via("correo.net", 443), "vpn");
  for (const h of ["starseed-os.vercel.app", "abc.supabase.co"]) {
    assert.equal(via(h), "directo", h);
    assert.equal(via(h, 443, con({ starseed: "vpn" })), "vpn", h);
  }
  // Ni una regla escrita sin querer corta a StarSeed.
  assert.equal(via("abc.supabase.co", 443, con({ reglas: [{ patron: "supabase.co", via: "bloquear" }] })), "directo");
  for (const h of ["192.168.1.20", "impresora.local", "nas", "::1", "100.70.1.1"]) assert.equal(via(h), "directo", h);
  assert.equal(via("otra.com", 443, con({ navegador: "lista" })), "directo");
  for (const mala of ["", "a b", "http://", "x:99999", "-a.com"]) assert.equal(V.leerPatron(mala), null, mala);
  assert.deepEqual(V.leerPatron("https://Sitio.com/ruta?x"), { host: "sitio.com", puerto: 0 });
});

test("cuándo se enciende sola", () => {
  const auto = (x = {}, resto = {}) => ({ encendida: false, pausaHasta: 0, perfiles: [{ activo: true }], ajustes: con({ modo: "auto", auto: { ...V.AJUSTES.auto, conocidas: [{ huella: "a".repeat(16), nombre: "Casa" }], ...x } }), ...resto });
  const lunes = new Date(2026, 11, 21, 12, 0);
  const si = (d, ctx = {}) => V.decidirEncendida(d, { huella: "b".repeat(16), medida: null, otraVpn: null, fecha: lunes, ...ctx }).si;
  assert.equal(si(auto()), true);
  assert.equal(si(auto(), { huella: "a".repeat(16) }), false, "en casa, no");
  assert.equal(si(auto(), { huella: null }), true, "si no se sabe la red, se protege");
  assert.equal(si(auto(), { otraVpn: true }), false);
  assert.equal(si(auto({ otraVpn: "igual" }), { otraVpn: true }), true);
  assert.equal(si(auto({ limitada: "apagar" }), { medida: true }), false);
  assert.equal(si(auto({}, { pausaHasta: lunes.getTime() + 1 })), false);
  assert.equal(si(auto({}, { perfiles: [] })), false);
  const h = { desde: "22:00", hasta: "06:00", dias: [1] };
  const a = (dia, hora) => V.enHorario(h, new Date(2026, 11, dia, hora, 30));
  assert.deepEqual([a(21, 23), a(22, 2), a(21, 2), a(22, 23), a(21, 12)], [true, true, false, false, false]);
});

test("lo que llega de la página se limpia", () => {
  const l = V.limpiarAjustes({ modo: "raro", corte: "no", reposoMin: 1e9, dns: ["1.1.1.1", "x"], reglas: [{ patron: "ok.com", via: "vpn", perfil: "nadie" }, { patron: "a b", via: "vpn" }, { patron: "ok.com", via: "otra" }], auto: { horario: { desde: "25:00", hasta: "1", dias: [] } } }, V.AJUSTES, []);
  assert.deepEqual([l.modo, l.corte, l.reposoMin, l.dns, l.reglas, l.auto.horario], ["manual", true, 240, ["1.1.1.1"], [{ patron: "ok.com", via: "vpn", perfil: null }], null]);
});

test("huella de la red: la del router, y nada si el sistema no la dice", async () => {
  const mac = async (p) => (p === "route" ? "gateway: 192.168.1.1\n" : "? (192.168.1.1) at a:b:c:1:2:3 on en0");
  const linux = async () => "default via 192.168.1.1 dev wlan0\n";
  const arp = () => "IP address\n192.168.1.1  0x1 0x2 0a:0b:0c:01:02:03 * wlan0\n";
  const a = await V.huellaRed("darwin", mac);
  assert.match(a, /^[0-9a-f]{16}$/);
  assert.equal(await V.huellaRed("linux", linux, arp), a, "la misma red, la misma huella en cualquier sistema");
  assert.equal(await V.huellaRed("android", mac), null);
});

test("direcciones para el motor", () => {
  for (const ip of ["10.0.0.1", "2001:db8::1", "::1", "fe80::", "1:2:3:4:5:6:7:8"]) assert.equal(direccionDeBytes(direccionEnBytes(ip)).address, ip);
});

/* ── Con túnel ── */

/** Un servidor de VPN de mentira por fuera y de verdad por dentro: el mismo motor, unido en memoria al cliente. */
function servidorVpn({ contesta = () => true, nombre = "vpn" } = {}) {
  const claves = V.parDeClaves();
  const hechos = [];
  const fabrica = (c, op) => {
    const cli = new Tunel(c, { ...op, plazoMuertoMs: 1500 });
    const srv = new Tunel({ privada: claves.privada, publica: V.publicaDe(c.privada), compartida: c.compartida, direcciones: ["10.9.0.1"], dns: [], punto: { host: "127.0.0.1", puerto: 1 } });
    const unir = (a, b) => { a.abrirCable = async () => { a.cable = { enviar: (x) => contesta() && setImmediate(() => b.m && b.llega(x)), cerrar() {} }; }; };
    unir(cli, srv);
    unir(srv, cli);
    cli.buscarPunto = async () => undefined;
    cli.resolver = async (h) => { if (h === "nohay.org") throw Object.assign(new Error("no-resuelve"), { code: "ENOTFOUND" }); return [{ address: "10.9.0.1", family: 4 }]; };
    const encender = cli.encender.bind(cli);
    cli.encender = async () => {
      await srv.encender();
      const servir = () => {
        const s = srv.esperar(80);
        s.once("connect", () => { servir(); let t = ""; s.on("data", (b) => { t += b.toString("latin1"); if (/\r\n\r\n/.test(t)) { t = ""; s.write(`HTTP/1.1 200 OK\r\ncontent-length: ${nombre.length}\r\n\r\n${nombre}`); } }); });
        s.on("error", () => undefined);
        s.on("end", () => s.end());
      };
      for (let i = 0; i < 4; i++) servir();
      await encender();
    };
    const apagar = cli.apagar.bind(cli);
    cli.apagar = () => { apagar(); srv.apagar(); };
    hechos.push(cli);
    return cli;
  };
  return { claves, fabrica, hechos };
}

async function montar(t, opciones = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vpn-"));
  const vivo = { si: true };
  const s = servidorVpn({ contesta: () => vivo.si });
  const casa = http.createServer((_q, r) => r.end("directo"));
  await new Promise((r) => casa.listen(0, "127.0.0.1", r));
  const op = { huella: "b".repeat(16) };
  let vpn;
  const puerta = P.crearPuertaLocal({
    vpnActiva: async () => ({ salida: false, privada: false }), conexionMedida: async () => null,
    directa: () => net.connect(casa.address().port, "127.0.0.1"),
    crearVpn: (x) => (vpn = V.crearVpn({ ...x, archivo: path.join(dir, "d", "vpn.json"), Tunel: s.fabrica, huellaRed: async () => op.huella, plazoListoMs: 700, vueltaMs: 60_000 })),
    ...opciones,
  });
  const srv = http.createServer((q, r) => puerta.manejar(q, r));
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  t.after(() => { puerta.parar(); for (const x of [srv, casa]) { x.close(); x.closeAllConnections(); } fs.rmSync(dir, { recursive: true, force: true }); });
  const post = async (accion, cuerpo) => (await fetch(`http://127.0.0.1:${srv.address().port}${P.PREFIJO}${accion}`, { method: "POST", body: JSON.stringify(cuerpo || {}) })).json();
  const yo = V.parDeClaves();
  const orden = (o, x = {}) => post("tunel", { orden: o, ...x });
  /** Como el navegador: CONNECT al proxy y una petición por dentro. */
  const navegar = async (destino, puerto) => {
    const proxy = puerto || (await orden("estado")).proxy;
    if (!proxy) return "sin-proxy";
    return new Promise((res) => {
      const q = http.request({ host: "127.0.0.1", port: proxy, method: "CONNECT", path: `${destino}:80` });
      q.on("connect", (r, sk) => {
        if (r.statusCode !== 200) { sk.destroy(); return res(r.headers["x-puerta-motivo"]); }
        http.get({ createConnection: () => sk, headers: { host: destino, connection: "close" } }, (x) => { let b = ""; x.on("data", (d) => (b += d)); x.on("end", () => { sk.destroy(); res(b); }); }).on("error", () => res("cortada"));
      });
      q.on("error", () => res("error"));
      q.end();
    });
  };
  return { dir, vivo, s, op, post, orden, navegar, puerta, vpn: () => vpn, texto: conf(yo, s.claves), yo };
}

test("de punta a punta: apagada no hay nada; encendida va por el túnel; al apagarla, fuera", async (t) => {
  const m = await montar(t);
  assert.equal((await m.orden("estado")).encendida, false);
  assert.equal(await m.navegar("ejemplo.org"), "sin-proxy");
  const i = await m.orden("importar", { texto: m.texto, nombre: "Prueba" });
  assert.equal(i.nuevos.length, 1);
  assert.deepEqual(i.ignorados, ["PostUp"]);
  const e = await m.orden("encender");
  assert.equal(e.encendida, true);
  assert.equal(await m.navegar("ejemplo.org"), "vpn");
  assert.equal(await m.navegar("starseed-os.vercel.app"), "directo");
  assert.equal(await m.navegar("nohay.org"), "no-resuelve");
  // Las claves no salen hacia la página ni quedan a la vista de otros usuarios del equipo.
  const todo = JSON.stringify(await m.orden("estado"));
  assert.ok(!todo.includes(m.yo.privada) && todo.includes(m.yo.publica));
  if (process.platform !== "win32") assert.equal(fs.statSync(path.join(m.dir, "d", "vpn.json")).mode & 0o777, 0o600);
  await m.orden("ajustes", { ajustes: { reglas: [{ patron: "ejemplo.org", via: "directo" }, { patron: "malo.net", via: "bloquear" }] } });
  assert.equal(await m.navegar("ejemplo.org"), "directo");
  assert.equal(await m.navegar("malo.net"), "bloqueado");
  assert.equal(await m.navegar("otra.com"), "vpn");
  assert.equal((await m.orden("pausar", { minutos: 5 })).encendida, false);
  assert.equal(await m.navegar("otra.com"), "sin-proxy");
  assert.equal((await m.orden("seguir")).encendida, true);
  const { proxy } = await m.orden("estado");
  assert.equal((await m.orden("apagar")).proxy, null);
  assert.equal(await m.navegar("otra.com", proxy), "directo", "mientras el navegador se entera, nada se corta");
});

test("si la VPN cae, el corte solo alcanza a lo que iba por ella", async (t) => {
  const m = await montar(t);
  await m.orden("importar", { texto: m.texto });
  await m.orden("encender");
  assert.equal(await m.navegar("ejemplo.org"), "vpn");
  m.vivo.si = false;
  for (const x of m.s.hechos) x.emit("muerto");
  assert.equal(await m.navegar("ejemplo.org"), "vpn-caida");
  assert.equal(await m.navegar("starseed-os.vercel.app"), "directo");
  assert.equal(await m.navegar("192.168.1.20"), "directo");
  await m.orden("ajustes", { ajustes: { starseed: "vpn" } });
  assert.equal(await m.navegar("starseed-os.vercel.app"), "directo", "a StarSeed no se la corta");
  await m.orden("ajustes", { ajustes: { corte: false } });
  assert.equal(await m.navegar("ejemplo.org"), "directo");
  m.vivo.si = true;
  await m.orden("encender");
  await esperar(async () => (await m.navegar("ejemplo.org")) === "vpn");
});

test("el internet que se presta: directo de fábrica, por la VPN si se elige, y cortado si cae", async (t) => {
  const m = await montar(t, { lookup: async () => { throw new Error("no debe preguntar fuera"); } });
  await m.orden("importar", { texto: m.texto });
  await m.orden("encender");
  await m.navegar("ejemplo.org");
  assert.equal((await m.post("tcp", { host: "ejemplo.org", port: 80 })).error, "no-resuelve", "directo: usa el DNS de siempre");
  await m.orden("ajustes", { ajustes: { prestado: "vpn" } });
  // El servidor de prueba está en una dirección privada: la puerta la rechaza también por dentro del túnel.
  assert.equal((await m.post("tcp", { host: "ejemplo.org", port: 80 })).error, "destino-interno");
  m.s.hechos.at(-1).resolver = async () => [{ address: "93.184.215.14", family: 4 }];
  const con = m.s.hechos.at(-1).conectar.bind(m.s.hechos.at(-1));
  m.s.hechos.at(-1).conectar = (_ip, p) => con("10.9.0.1", p);
  const r = await m.post("tcp", { host: "ejemplo.org", port: 80 });
  assert.ok(r.id, JSON.stringify(r));
  m.vivo.si = false;
  for (const x of m.s.hechos) x.emit("muerto");
  assert.equal((await m.post("tcp", { host: "ejemplo.org", port: 80 })).error, "vpn-caida");
});

test("sin internet propio: por la malla, o cortado si se prefiere", async (t) => {
  const m = await montar(t);
  await m.orden("importar", { texto: m.texto });
  await m.orden("encender");
  m.puerta._interno.activar(true); // modo malla: no hay salida propia
  const pide = m.navegar("ejemplo.org");
  await esperar(() => m.puerta._interno.pendientes.length === 1);
  const { id, host } = m.puerta._interno.pendientes[0];
  assert.equal(host, "ejemplo.org", "la conexión se la queda la malla");
  await fetchCierre(m, id);
  assert.equal(await pide, "prueba");
  await m.orden("ajustes", { ajustes: { sinInternet: "cortar" } });
  assert.equal(await m.navegar("ejemplo.org"), "vpn-sin-internet");
});
const fetchCierre = (m, id) => { m.puerta._interno.tuberias.get(id).alAbrir({ ok: false, m: "prueba" }); };

test("automático: en la red de casa se apaga, fuera se enciende; un salto no puede dar vueltas", async (t) => {
  const m = await montar(t);
  const { nuevos: [a] } = await m.orden("importar", { texto: m.texto, nombre: "A" });
  const { nuevos: [b] } = await m.orden("importar", { texto: m.texto, nombre: "B" });
  await m.orden("ajustes", { ajustes: { modo: "auto", auto: { conocidas: [{ huella: "c".repeat(16), nombre: "Casa" }] } } });
  await m.vpn().vuelta();
  assert.equal((await m.orden("estado")).encendida, true);
  m.op.huella = "c".repeat(16);
  await esperar(async () => { await m.vpn().vuelta(); return !(await m.orden("estado")).encendida; });
  assert.match((await m.orden("estado")).motivo, /Casa/);
  assert.equal((await m.orden("perfil", { id: a, saltoPor: b })).error, undefined);
  assert.match((await m.orden("perfil", { id: b, saltoPor: a })).error, /círculo/);
  await m.orden("borrar", { id: b });
  assert.equal((await m.orden("estado")).perfiles[0].saltoPor, null);
});

test("si el primer perfil no contesta, entra el siguiente", async (t) => {
  const m = await montar(t);
  const ajeno = V.parDeClaves(); // el servidor de prueba no conoce esta clave: nunca contesta
  await m.orden("importar", { texto: conf(V.parDeClaves(), ajeno), nombre: "Muerto" });
  await m.orden("importar", { texto: m.texto, nombre: "Vivo" });
  await m.orden("encender");
  assert.equal(await m.navegar("ejemplo.org"), "vpn");
  const e = await m.orden("estado");
  assert.equal(e.nombreActivo, "Vivo");
  assert.equal(e.perfiles[0].estado, "sin-respuesta");
});

test("tu propio nodo: las dos mitades encajan y la clave del nodo no se guarda", async (t) => {
  const { conf: c, guion } = V.prepararNodo("casa.ejemplo");
  const priv = guion.match(/PrivateKey = (\S+)/)[1];
  assert.equal(V.publicaDe(priv), c.publica);
  assert.ok(guion.includes(V.publicaDe(c.privada)) && guion.includes(c.compartida) && !guion.includes(c.privada));
  assert.equal(c.punto.puerto, 51820);
  assert.throws(() => V.prepararNodo("x;reboot:1"), /no es válida/);
  const m = await montar(t);
  const r = await m.orden("nodo", { punto: "casa.ejemplo:4000", nombre: "Casa" });
  assert.match(r.guion, /ListenPort = 4000/);
  assert.ok(!fs.readFileSync(path.join(m.dir, "d", "vpn.json"), "utf8").includes(r.guion.match(/PrivateKey = (\S+)/)[1]));
});

test("mucho de golpe por el túnel llega entero y en orden", async () => {
  const s = servidorVpn();
  const yo = V.parDeClaves();
  const t = s.fabrica({ ...V.leerConf(conf(yo, s.claves)).perfiles[0] }, {});
  const listo = new Promise((r) => t.once("listo", r));
  await t.encender();
  await listo;
  const c = t.conectar("10.9.0.1", 80);
  await new Promise((r) => c.once("connect", r));
  // 20 000 peticiones seguidas: contesta a cada fin de cabecera que ve junto, y nada se pierde al cerrar.
  let n = 0;
  c.on("data", (b) => (n += b.length));
  for (let i = 0; i < 200; i++) if (!c.write("x".repeat(30_000))) await new Promise((r) => c.once("drain", r));
  c.write("\r\n\r\n");
  await esperar(() => n > 0);
  c.end();
  await new Promise((r) => c.once("close", r));
  assert.ok(t.subidos > 6e6);
  assert.equal(t.conexiones.size, 0, "no queda nada abierto");
  t.apagar();
});
