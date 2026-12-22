#!/usr/bin/env node
/**
 * Portal del Wi-Fi gratuito (INT1222) · contrato: architecture/internet-gratuito-malla-1222.md §4.
 * Node ≥ 18, sin dependencias. Lo arranca `nodo-linux.sh`; el tráfico lo filtra nftables (tabla `starseed_gratis`) y
 * este proceso solo mete y saca aparatos de sus conjuntos. Si se cae, nadie nuevo entra y nadie se cuela.
 */
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { createPublicKey, randomBytes, verify } from "node:crypto";
import { createSocket } from "node:dgram";
import { promises as dns } from "node:dns";
import { readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { crearSesiones, estadoCaptivo, macValida } from "./sesiones.mjs";
import { paginaBienvenida, paginaConectado } from "./pagina.mjs";

const orden = promisify(execFile);
const cfg = {
  puerta: "10.83.0.1", puerto: 8380, interfaz: "ss-gratis", malla: null, puertoMalla: 8381, web: "https://starseed-os.vercel.app/",
  abrirApp: "starseed://malla/internet-gratuito", totalKbps: 6000, kbpsInvitado: 4000, graciaMs: 60_000, cicloMs: 3000, limitada: null,
  jardin: ["starseed-os.vercel.app", "nxstilnyidvkqeosofuh.supabase.co"], usoEn: "/var/lib/starseed/internet-gratuito-uso.json", tabla: "starseed_gratis",
  ...JSON.parse(readFileSync(process.argv[2] ?? "/etc/starseed/internet-gratuito.json", "utf8")),
};
const PORTAL = `http://${cfg.puerta}/`;
const sesiones = crearSesiones({ graciaMs: cfg.graciaMs });
const retos = new Map();
/** mac → { v, t }: permiso para aceptar desde la ventana de la web, que no puede enviar un formulario al nodo. */
const fichas = new Map();
const WEB = cfg.web.replace(/\/$/, "");
// Cerrado hasta comprobar la conexión: un fallo nuestro nunca puede gastar datos limitados.
let pausado = "El nodo está arrancando.";
const log = (...a) => console.log(new Date().toISOString(), ...a);

/* ── nftables ── */
async function nft(accion, conjunto, mac, ip) {
  try {
    await orden("nft", [accion, "element", "inet", cfg.tabla, conjunto, `{ ${mac} . ${ip} }`]);
    return true;
  } catch (e) {
    if (accion === "add") log("nft:", String(e.stderr ?? e).trim().slice(0, 200));
    return false;
  }
}
const cerrarPaso = async (mac, ip) => {
  await nft("delete", "aceptados", mac, ip);
  await nft("delete", "instalados", mac, ip);
};
async function abrirPaso(mac, ip, nivel) {
  if (!(await nft("add", "aceptados", mac, ip))) return false;
  if (nivel === "instalado") await nft("add", "instalados", mac, ip);
  return true;
}
async function admitir(mac, ip, nivel) {
  if (!sesiones.aceptar(mac, ip, nivel)) return false;
  if (await abrirPaso(mac, ip, sesiones.de(mac).nivel)) return true;
  sesiones.olvidar(mac);
  return false;
}

/* ── Quién está ── */
async function vecinosIp() {
  const { stdout } = await orden("ip", ["-4", "neigh", "show", "dev", cfg.interfaz]);
  const m = new Map();
  for (const l of stdout.split("\n")) {
    const r = /^(\S+) .*?lladdr (\S+).* (\S+)\s*$/.exec(l);
    if (r && r[3] !== "FAILED") m.set(r[2], { ip: r[1], estado: r[3] });
  }
  return m;
}
/** Con antena: los asociados al Wi-Fi, que es la señal de verdad. Sin ella (cable o pruebas): quien contesta por ARP. */
async function presentes() {
  try {
    const v = await vecinosIp();
    let asociados = null;
    try {
      if (cfg.sinRadio) throw new Error("por cable");
      const { stdout } = await orden("iw", ["dev", cfg.radio, "station", "dump"]);
      asociados = new Set([...stdout.matchAll(/^Station (\S+)/gm)].map((x) => x[1]));
    } catch {
      /* la interfaz no es una radio */
    }
    if (asociados) return new Map([...asociados].map((mac) => [mac, v.get(mac)?.ip ?? null]));
    // Un vecino «STALE» puede haberse ido: se le pregunta y se mira en la vuelta siguiente.
    const contesta = new Set();
    await Promise.all([...v].filter(([, x]) => x.estado !== "REACHABLE").map(([mac, x]) => orden("ping", ["-c1", "-W1", "-I", cfg.interfaz, x.ip]).then(() => contesta.add(mac), () => undefined)));
    return new Map([...(await vecinosIp())].filter(([mac, x]) => x.estado === "REACHABLE" || contesta.has(mac)).map(([mac, x]) => [mac, x.ip]));
  } catch (e) {
    log("presentes:", String(e.message).slice(0, 200));
    return null;
  }
}
async function macDe(ip) {
  const limpia = String(ip ?? "").replace(/^::ffff:/, "");
  for (const [mac, x] of await vecinosIp()) if (x.ip === limpia) return { mac, ip: limpia };
  return null;
}

/* ── Vecinos de la malla: se anuncian solos por la interfaz de la malla, sin configurar nada ── */
const GRUPO = "239.83.83.83";
/** ip → { visto, salida } */
const vecinos = new Map();
let ofrezco = false;
let baliza = null;
if (cfg.malla) {
  baliza = createSocket({ type: "udp4", reuseAddr: true });
  baliza.on("error", (e) => log("baliza:", e.message));
  baliza.on("message", (m, de) => {
    if (de.address === cfg.malla.ip) return;
    try {
      const o = JSON.parse(m.toString());
      if (o.red !== "starseed-gratis" || (vecinos.size >= 64 && !vecinos.has(de.address))) return;
      if (!vecinos.has(de.address)) log("nodo vecino:", de.address);
      vecinos.set(de.address, { visto: Date.now(), salida: o.salida === true });
    } catch {
      /* no es nuestro */
    }
  });
  baliza.bind(cfg.puertoMalla, () => {
    try {
      baliza.addMembership(GRUPO, cfg.malla.ip);
      baliza.setMulticastInterface(cfg.malla.ip);
    } catch (e) {
      log("baliza:", e.message);
    }
  });
}
function anunciar() {
  if (!baliza) return;
  const m = JSON.stringify({ red: "starseed-gratis", salida: ofrezco });
  baliza.send(m, cfg.puertoMalla, GRUPO, () => undefined);
  for (const [ip, v] of vecinos) if (Date.now() - v.visto > cfg.cicloMs * 4) vecinos.delete(ip);
}

/** «¿Este aparato ya aceptó?» */
async function aceptoEnOtroNodo(mac) {
  const r = await Promise.all([...vecinos.keys()].map(async (n) => {
    try {
      const x = await fetch(`http://${n}:${cfg.puertoMalla}/sesion?mac=${mac}`, { signal: AbortSignal.timeout(1200) });
      return x.ok && (await x.json()).acepto === true;
    } catch {
      return false;
    }
  }));
  return r.includes(true);
}
const preguntados = new Map();
async function heredar(mac, ip) {
  if (!vecinos.size || Date.now() - (preguntados.get(mac) ?? 0) < 5000) return false;
  if (preguntados.size > 5000) preguntados.clear();
  preguntados.set(mac, Date.now());
  if (!(await aceptoEnOtroNodo(mac))) return false;
  log("viene de otro nodo:", mac.slice(0, 8) + "…");
  return admitir(mac, ip, "invitado");
}

/* ── Conexión propia: si es limitada no se presta, salvo permiso escrito a mano ── */
async function salidaPropia() {
  let dev;
  try {
    const { stdout } = await orden("ip", ["-4", "route", "show", "default"]);
    dev = stdout.split("\n").filter((l) => !l.includes("metric 9000")).map((l) => /\bdev (\S+)/.exec(l)?.[1]).find(Boolean);
  } catch {
    return { presta: false, motivo: "No se pudo comprobar la conexión del nodo." };
  }
  if (!dev) return { presta: false, motivo: "El nodo se ha quedado sin internet." };
  let limitada = /^(wwan|ppp|rmnet|usb)/.test(dev) || (cfg.limitadas ?? []).includes(dev);
  try {
    const { stdout } = await orden("nmcli", ["-g", "GENERAL.METERED", "device", "show", dev]);
    if (/^yes/.test(stdout.trim())) limitada = true;
  } catch {
    /* sin NetworkManager: vale el nombre de la interfaz */
  }
  if (!limitada) return { presta: true, kbps: cfg.totalKbps, limitada };
  if (!cfg.limitada) return { presta: false, motivo: "El nodo está usando datos móviles limitados, que no se comparten." };
  if (uso.bytes >= cfg.limitada.mbDia * 1024 ** 2) return { presta: false, motivo: "Se alcanzó el límite de datos compartidos de hoy." };
  return { presta: true, kbps: Math.min(cfg.totalKbps, cfg.limitada.kbps), limitada };
}

/** Lo prestado hoy por conexión limitada. Va al disco: reiniciar el nodo no devuelve el tope del día. */
const uso = { dia: "", bytes: 0 };
try {
  Object.assign(uso, JSON.parse(readFileSync(cfg.usoEn, "utf8")));
} catch {
  /* primera vez */
}
let contadorPrevio = null;
async function contarUso(limitada) {
  const { stdout } = await orden("nft", ["-j", "list", "counter", "inet", cfg.tabla, "compartido"]);
  const n = JSON.parse(stdout).nftables.find((x) => x.counter).counter.bytes;
  const d = contadorPrevio === null || n < contadorPrevio ? 0 : n - contadorPrevio;
  contadorPrevio = n;
  const dia = new Date().toLocaleDateString("sv");
  if (uso.dia !== dia) Object.assign(uso, { dia, bytes: 0 });
  if (!limitada || !d) return;
  uso.bytes += d;
  writeFileSync(cfg.usoEn, JSON.stringify(uso));
}

/* ── Velocidad total: los aparatos con StarSeed OS tienen dos tercios garantizados; lo que sobra se presta ── */
let totalPuesto = 0;
async function ponerTotal(kbps) {
  if (kbps === totalPuesto) return;
  const k = (f) => `${Math.max(8, Math.round(kbps * f))}kbit`;
  const clase = (padre, id, rate, prio) => orden("tc", ["class", "replace", "dev", cfg.interfaz, "parent", padre, "classid", id, "htb", "rate", rate, "ceil", k(1), "prio", String(prio)]);
  await clase("1:", "1:1", k(1), 0);
  await clase("1:1", "1:10", k(2 / 3), 0);
  await clase("1:1", "1:20", k(1 / 3), 1);
  for (const c of ["10", "20"]) await orden("tc", ["qdisc", "replace", "dev", cfg.interfaz, "parent", `1:${c}`, "handle", `${c}:`, "fq_codel"]).catch(() => undefined); // reparte entre conexiones; sin él, el límite sigue valiendo
  const bytes = Math.max(1000, Math.round((kbps * 1000) / 8));
  await orden("nft", [`flush chain inet ${cfg.tabla} subida; add rule inet ${cfg.tabla} subida limit rate over ${bytes} bytes/second burst 65536 bytes drop`]);
  totalPuesto = kbps;
}

/* ── Sin salida propia, la de un nodo vecino ── */
let rutaPor = null;
async function encaminar(por) {
  if (por === rutaPor) return;
  const dev = cfg.malla?.interfaz;
  for (const t of [["table", "1083"], ["metric", "9000"]]) {
    if (por) await orden("ip", ["route", "replace", "default", "via", por, "dev", dev, ...t]);
    else await orden("ip", ["route", "del", "default", ...t]).catch(() => undefined);
  }
  rutaPor = por;
  log(por ? `salida por el nodo vecino ${por}` : "salida propia");
}
/** Solo los nodos anunciados pueden salir por aquí, y solo mientras este nodo presta. */
const nodosPuestos = new Set();
async function ponerNodos() {
  const quiero = new Set(ofrezco ? vecinos.keys() : []);
  for (const ip of [...quiero].filter((x) => !nodosPuestos.has(x))) if (await orden("nft", ["add", "element", "inet", cfg.tabla, "nodos", `{ ${ip} }`]).then(() => true, () => false)) nodosPuestos.add(ip);
  for (const ip of [...nodosPuestos].filter((x) => !quiero.has(x))) {
    await orden("nft", ["delete", "element", "inet", cfg.tabla, "nodos", `{ ${ip} }`]).catch(() => undefined);
    nodosPuestos.delete(ip);
  }
}

/** Antes de aceptar solo se abre StarSeed (instalar o iniciar sesión). */
let jardinEn = 0;
async function regarJardin() {
  if (Date.now() - jardinEn < 300_000) return;
  jardinEn = Date.now();
  for (const h of cfg.jardin) {
    const ips = await dns.resolve4(h).catch(() => []);
    for (const ip of ips) await orden("nft", ["add", "element", "inet", cfg.tabla, "jardin", `{ ${ip} }`]).catch(() => undefined);
  }
}

async function ciclo() {
  const p = await presentes();
  const { fuera, movidas } = sesiones.revisar(p);
  for (const x of fuera) {
    await cerrarPaso(x.mac, x.ip);
    log("se fue:", x.mac.slice(0, 8) + "…");
  }
  for (const x of movidas) {
    if (x.antes) await cerrarPaso(x.mac, x.antes);
    if (!pausado) await abrirPaso(x.mac, x.ip, x.nivel);
  }
  if (p) for (const [mac, ip] of p) if (ip && !sesiones.de(mac)) await heredar(mac, ip);
  const propia = await salidaPropia();
  await contarUso(propia.limitada === true);
  ofrezco = propia.presta;
  const por = propia.presta ? null : (vecinos.has(rutaPor) && vecinos.get(rutaPor).salida ? rutaPor : ([...vecinos].find(([, v]) => v.salida)?.[0] ?? null));
  await encaminar(por);
  await ponerNodos();
  await ponerTotal(propia.presta ? propia.kbps : cfg.totalKbps);
  anunciar();
  void regarJardin();
  void mirarWeb();
  await pausar(propia.presta || por ? null : propia.motivo);
}
async function pausar(m) {
  if (m === pausado) return;
  pausado = m;
  log(m ? `en pausa: ${m}` : "compartiendo");
  for (const x of sesiones.todas()) await (m ? cerrarPaso(x.mac, x.ip) : abrirPaso(x.mac, x.ip, x.nivel));
}

/** ¿Está publicada la ventana completa y la alcanza el nodo? Si no, vale la página propia. */
let webLista = false;
let webMirada = 0;
async function mirarWeb() {
  if (Date.now() - webMirada < (webLista ? 300_000 : 30_000)) return;
  webMirada = Date.now();
  webLista = await fetch(`${WEB}/internet`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(5000) }).then((r) => r.status === 200, () => false);
}
const FICHA_MS = 2 * 3600_000; // da tiempo a ver la guía entera
function fichaDe(mac) {
  const f = fichas.get(mac);
  if (f && Date.now() - f.t < FICHA_MS / 2) return f.v;
  if (fichas.size > 5000) fichas.clear();
  const v = randomBytes(24).toString("base64url");
  fichas.set(mac, { v, t: Date.now() });
  return v;
}
function usarFicha(mac, v) {
  const f = fichas.get(mac);
  if (!f || f.v !== v || Date.now() - f.t > FICHA_MS) return false;
  fichas.delete(mac);
  return true;
}

/* ── HTTP ── */
function cuerpo(req, max = 4096) {
  return new Promise((res, rej) => {
    let b = "";
    req.on("data", (d) => {
      b += d;
      if (b.length > max) {
        rej(new Error("grande"));
        req.destroy();
      }
    });
    req.on("end", () => res(b));
    req.on("error", rej);
  });
}
const enviar = (res, codigo, texto, tipo = "text/html; charset=utf-8", extra = {}) => {
  res.writeHead(codigo, { "content-type": tipo, "cache-control": "no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'", ...extra });
  res.end(texto);
};
const json = (res, codigo, o, tipo = "application/json") => enviar(res, codigo, JSON.stringify(o), tipo);

/** El aparato firma `starseed-internet-gratuito|reto|mac` con su clave (SPKI en base64). Un reto, un uso.
 * Ed25519 en escritorio; P-256 en Android, que no trae Ed25519 hasta la versión 13. */
function pruebaInstalado(o, mac) {
  const reto = retos.get(mac);
  retos.delete(mac);
  if (!reto || Date.now() - reto.t > 60_000 || o?.reto !== reto.v) return false;
  try {
    const k = createPublicKey({ key: Buffer.from(String(o.clave), "base64"), format: "der", type: "spki" });
    const curva = k.asymmetricKeyType === "ec" && k.asymmetricKeyDetails?.namedCurve === "prime256v1";
    if (!curva && k.asymmetricKeyType !== "ed25519") return false;
    return verify(curva ? "sha256" : null, Buffer.from(`starseed-internet-gratuito|${reto.v}|${mac}`), k, Buffer.from(String(o.firma), "base64"));
  } catch {
    return false;
  }
}

async function atender(req, res) {
  const host = String(req.headers.host ?? "").split(":")[0];
  const url = new URL(req.url ?? "/", "http://x");
  const ruta = url.pathname;
  // Cualquier web sin cifrar que pida el aparato, incluida la de prueba de su sistema, acaba en la bienvenida.
  if (host !== cfg.puerta) return enviar(res, 302, "", "text/plain", { location: PORTAL });
  const quien = await macDe(req.socket.remoteAddress);
  if (!quien) return enviar(res, 503, "No reconozco este aparato en la red. Vuelve a conectarte al Wi-Fi.", "text/plain; charset=utf-8");
  const { mac, ip } = quien;
  const bienvenida = (codigo, aviso) => {
    const nonce = randomBytes(16).toString("base64");
    // La ficha va en el fragmento: no sale del aparato hacia el servidor de la web.
    const destino = webLista && !pausado ? `${WEB}/internet#ficha=${fichaDe(mac)}&kbps=${cfg.kbpsInvitado}` : null;
    return enviar(res, codigo, paginaBienvenida({ ...cfg, aviso, pausado, destino, nonce }), undefined, {
      "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${new URL(WEB).origin}; form-action 'self' ${new URL(WEB).origin}; frame-ancestors 'none'`,
    });
  };
  const entrar = async (ir) => {
    if (!(await admitir(mac, ip, "invitado"))) return bienvenida(503, "El nodo está lleno ahora mismo. Prueba en un momento.");
    log("aceptó:", mac.slice(0, 8) + "…");
    return enviar(res, 303, "", "text/plain", { location: PORTAL + (["instalar", "abrir"].includes(ir) ? `?ir=${ir}` : "") });
  };

  if (req.method === "GET" && ruta === "/") {
    if (!pausado && !sesiones.de(mac)) await heredar(mac, ip);
    if (pausado || !sesiones.de(mac)) return bienvenida(200);
    const nonce = randomBytes(16).toString("base64");
    return enviar(res, 200, paginaConectado({ ...cfg, ir: url.searchParams.get("ir"), guia: webLista ? `${WEB}/internet?guia=1` : null, nonce }), undefined, {
      "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'`,
    });
  }
  if (req.method === "GET" && ruta === "/api/captivo") return json(res, 200, estadoCaptivo(pausado ? null : sesiones.de(mac), PORTAL), "application/captive+json");
  if (req.method === "POST" && ruta === "/aceptar") {
    if (pausado) return bienvenida(503);
    const o = new URLSearchParams(await cuerpo(req));
    if (o.get("condiciones") !== "si") return bienvenida(400, "Marca que aceptas las condiciones de uso para conectarte.");
    return entrar(o.get("ir"));
  }
  // Desde la ventana de la web se vuelve con un enlace. La ficha demuestra que lo pulsó este aparato y no otra página.
  if (req.method === "GET" && ruta === "/aceptar") {
    if (pausado) return bienvenida(503);
    if (sesiones.de(mac)) return entrar(url.searchParams.get("ir"));
    if (url.searchParams.get("condiciones") !== "si" || !usarFicha(mac, url.searchParams.get("ficha"))) return bienvenida(403, "Ese permiso ya no vale. Acepta aquí las condiciones para conectarte.");
    return entrar(url.searchParams.get("ir"));
  }
  if (req.method === "POST" && ruta === "/salir") {
    const s = sesiones.de(mac);
    sesiones.olvidar(mac);
    preguntados.set(mac, Date.now());
    if (s) await cerrarPaso(mac, s.ip);
    return enviar(res, 303, "", "text/plain", { location: PORTAL });
  }
  if (req.method === "GET" && ruta === "/instalado/reto") {
    if (retos.size > 500) retos.clear();
    const v = randomBytes(24).toString("base64url");
    retos.set(mac, { v, t: Date.now() });
    return json(res, 200, { reto: v, mac });
  }
  if (req.method === "POST" && ruta === "/instalado") {
    let o = null;
    try {
      o = JSON.parse(await cuerpo(req));
    } catch {
      /* se rechaza abajo */
    }
    if (pausado) return json(res, 503, { ok: false, motivo: "pausado" });
    if (!pruebaInstalado(o, mac)) return json(res, 403, { ok: false, motivo: "firma" });
    return json(res, 200, { ok: await admitir(mac, ip, "instalado") });
  }
  return enviar(res, 302, "", "text/plain", { location: PORTAL });
}

const servidor = (f) => {
  const s = createServer((req, res) => {
    f(req, res).catch((e) => {
      log("error:", String(e.message).slice(0, 200));
      if (!res.headersSent) enviar(res, 500, "Algo falló en el nodo. Prueba otra vez.", "text/plain; charset=utf-8");
    });
  });
  s.requestTimeout = 10_000;
  s.maxConnections = 400;
  return s;
};
servidor(atender).listen(cfg.puerto, "0.0.0.0", () => log(`portal en ${PORTAL} (puerto ${cfg.puerto})`));
if (cfg.malla) {
  servidor(async (req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    const mac = u.searchParams.get("mac");
    if (u.pathname !== "/sesion" || !macValida(mac)) return json(res, 404, {});
    return json(res, 200, { acepto: sesiones.aceptoAqui(mac) });
  }).listen(cfg.puertoMalla, cfg.malla.ip);
}
process.on("SIGTERM", () => process.exit(0));
for (let fallos = 0; ; ) {
  try {
    await ciclo();
    fallos = 0;
  } catch (e) {
    log("ciclo:", String(e.message).slice(0, 200));
    if (++fallos >= 2) {
      ofrezco = false;
      await ponerNodos().catch(() => undefined);
      await pausar("El nodo tiene un problema y ha dejado de compartir. Se vuelve a probar solo.");
    }
  }
  await new Promise((r) => setTimeout(r, cfg.cicloMs));
}
