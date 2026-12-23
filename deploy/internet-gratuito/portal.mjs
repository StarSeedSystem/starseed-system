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
import { telefonoEnCasa, telefonoPorCable } from "./antenas.mjs";
import { crearDirecciones, ipDeInvitado } from "./direcciones.mjs";
import { crearItinerancia } from "./itinerancia.mjs";
import { crearSesiones, estadoCaptivo, macValida } from "./sesiones.mjs";
import { paginaBienvenida, paginaConectado } from "./pagina.mjs";

const orden = promisify(execFile);
const cfg = {
  puerta: "10.83.0.1", puerto: 8380, interfaz: "ss-gratis", malla: null, puertoMalla: 8381, web: "https://starseed-os.vercel.app/",
  abrirApp: "starseed://malla/internet-gratuito", totalKbps: 6000, kbpsInvitado: 4000, graciaMs: 60_000, cicloMs: 3000, limitada: null, telefonoWifi: null,
  jardin: ["starseed-os.vercel.app", "nxstilnyidvkqeosofuh.supabase.co"], usoEn: "/var/lib/starseed/internet-gratuito-uso.json", tabla: "starseed_gratis",
  ...JSON.parse(readFileSync(process.argv[2] ?? "/etc/starseed/internet-gratuito.json", "utf8")),
};
// En automático la antena la elige `nodo-linux.sh`, no la configuración.
cfg.radio = process.env.SG_RADIO || cfg.radio;
const PORTAL = `http://${cfg.puerta}/`;
const sesiones = crearSesiones({ graciaMs: cfg.graciaMs });
const direcciones = crearDirecciones();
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
/** `cortar`: lo que tenía abierto se corta en el acto. Si solo se fue, se calla: puede volver con ello desde otro nodo. */
const cerrarPaso = async (mac, ip, cortar = false) => {
  await nft("delete", "aceptados", mac, ip);
  await nft("delete", "instalados", mac, ip);
  if (cortar) await echado("add", ip);
};
const echado = (accion, ip) => orden("nft", [accion, "element", "inet", cfg.tabla, "echados", `{ ${ip} }`]).catch(() => undefined);
async function abrirPaso(mac, ip, nivel) {
  if (!(await nft("add", "aceptados", mac, ip))) return false;
  if (nivel === "instalado") await nft("add", "instalados", mac, ip);
  await echado("delete", ip);
  return true;
}
async function admitir(mac, ip, nivel) {
  if (!sesiones.aceptar(mac, ip, nivel)) return false;
  // En pausa se recuerda que aceptó; el paso se abre al volver.
  if (pausado || (await abrirPaso(mac, ip, sesiones.de(mac).nivel))) return true;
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
      // Quien pasó a otro nodo sigue un rato en la lista de la antena: solo cuenta si se le ha oído después.
      const callado = (mac, ms) => (nodos.cedidoEn(mac) ?? Infinity) + Number(ms) < Date.now();
      asociados = new Set([...stdout.matchAll(/^Station (\S+)[^]*?inactive time:\s*(\d+) ms/gm)].filter(([, mac, ms]) => nodos.cedidoEn(mac) === null || callado(mac, ms)).map((x) => x[1]));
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
/** ip → { visto, salida, nace } */
const vecinos = new Map();
const NACE = randomBytes(6).toString("base64url");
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
      const v = vecinos.get(de.address);
      if (!v) log("nodo vecino:", de.address);
      else if (v.nace !== o.nace) void nodos.cayo(de.address);
      vecinos.set(de.address, { visto: Date.now(), salida: o.salida === true, nace: o.nace });
      for (const x of Array.isArray(o.tengo) ? o.tengo.slice(0, 40) : []) direcciones.anotar(x?.[0], x?.[1], x?.[2]);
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
/** Aparatos que este nodo ve ahora y tienen dirección. */
let aqui = [];
function anunciar(macs = aqui) {
  if (!baliza) return;
  const trozos = direcciones.contar(macs);
  for (const tengo of trozos.length ? trozos : [[]]) baliza.send(JSON.stringify({ red: "starseed-gratis", salida: ofrezco, nace: NACE, tengo }), cfg.puertoMalla, GRUPO, () => undefined);
  for (const [ip, v] of vecinos) {
    if (Date.now() - v.visto <= cfg.cicloMs * 4) continue;
    vecinos.delete(ip);
    void nodos.cayo(ip);
  }
}

/** Lo que saben los demás nodos entra en el servidor de direcciones: nadie recibe una que ya tiene otro. */
let reservasPuestas = "";
async function reservar() {
  const dir = process.env.SG_TMP;
  if (!dir || !cfg.malla) return;
  direcciones.caducar();
  const r = direcciones.reservas();
  if (r === reservasPuestas) return;
  writeFileSync(`${dir}/reservas`, r + "\n");
  process.kill(Number(readFileSync(`${dir}/dnsmasq.pid`, "utf8")), "SIGHUP");
  reservasPuestas = r;
}

const nodos = crearItinerancia({
  cfg, orden, sesiones, vecinos, direcciones, cerrarPaso, log, estaPausado: () => pausado !== null,
  async admitir(mac, ip, nivel) {
    const ok = await admitir(mac, ip, nivel);
    if (ok && direcciones.anotar(mac, ip)) anunciar([mac]);
    return ok;
  },
});
if (cfg.malla) nodos.vigilar();
const preguntados = new Map();
async function heredar(mac, ip) {
  if (!vecinos.size || Date.now() - (preguntados.get(mac) ?? 0) < 5000) return false;
  if (preguntados.size > 5000) preguntados.clear();
  preguntados.set(mac, Date.now());
  return nodos.traer(mac, ip);
}

/* ── Conexión propia: si es limitada no se presta, salvo permiso escrito a mano ── */
const teniaLimite = new Map();
async function salidaPropia() {
  let dev;
  try {
    const { stdout } = await orden("ip", ["-4", "route", "show", "default"]);
    dev = stdout.split("\n").filter((l) => !l.includes("metric 9000")).map((l) => /\bdev (\S+)/.exec(l)?.[1]).find(Boolean);
  } catch {
    return { presta: false, motivo: "No se pudo comprobar la conexión del nodo." };
  }
  if (!dev) return { presta: false, motivo: "El nodo se ha quedado sin internet." };
  const telefono = telefonoPorCable(dev) || (cfg.telefonos ?? []).includes(dev);
  let limitada = telefono || /^(wwan|ppp|rmnet|usb)/.test(dev) || (cfg.limitadas ?? []).includes(dev);
  try {
    const { stdout } = await orden("nmcli", ["-g", "GENERAL.METERED", "device", "show", dev]);
    const conLimite = /^yes/.test(stdout.trim());
    teniaLimite.set(dev, conLimite);
    if (conLimite) limitada = true;
  } catch {
    /* Sin NetworkManager vale el nombre de la interfaz. Si solo ha dejado de contestar, sigue valiendo lo último que dijo. */
    if (teniaLimite.get(dev)) limitada = true;
  }
  // Con permiso escrito a mano, un teléfono vale mientras vaya por el Wi-Fi de casa. Se mira en cada vuelta.
  if (telefono && cfg.telefonoWifi && (await telefonoEnCasa(dev, cfg.telefonoWifi))) limitada = false;
  if (!limitada) return { presta: true, kbps: cfg.totalKbps, limitada };
  if (!cfg.limitada && telefono && cfg.telefonoWifi) return { presta: false, motivo: "El teléfono del nodo ha salido del Wi-Fi, y sus datos móviles no se comparten." };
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
  const desde = Date.now();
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
  if (p) {
    aqui = [...p].filter(([mac, ip]) => ipDeInvitado(ip) && direcciones.anotar(mac, ip)).map(([mac]) => mac);
    // Quien pasó a otro nodo mientras se miraba no se reclama: se lo quitaríamos al nodo donde está.
    for (const [mac, ip] of p) if (ip && !sesiones.de(mac) && (nodos.cedidoEn(mac) ?? 0) < desde) await heredar(mac, ip);
  }
  await reservar().catch((e) => log("reservas:", String(e.message).slice(0, 200)));
  const propia = await salidaPropia();
  await contarUso(propia.limitada === true);
  ofrezco = propia.presta;
  const por = propia.presta ? null : (vecinos.has(rutaPor) && vecinos.get(rutaPor).salida ? rutaPor : ([...vecinos].find(([, v]) => v.salida)?.[0] ?? null));
  await encaminar(por);
  await ponerNodos();
  await ponerTotal(propia.presta ? propia.kbps : cfg.totalKbps);
  anunciar();
  await nodos.repasar();
  void regarJardin();
  void mirarWeb();
  await pausar(propia.presta || por ? null : propia.motivo);
}
async function pausar(m) {
  if (m === pausado) return;
  pausado = m;
  log(m ? `en pausa: ${m}` : "compartiendo");
  for (const x of sesiones.todas()) await (m ? cerrarPaso(x.mac, x.ip, true) : abrirPaso(x.mac, x.ip, x.nivel));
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
    if (s) await cerrarPaso(mac, s.ip, true);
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
    // Solo a un nodo que se está anunciando ahora mismo, y se contesta a su dirección de la malla.
    const nodo = String(req.socket.remoteAddress ?? "").replace(/^::ffff:/, "");
    if (req.method !== "POST" || req.url !== "/llego" || !vecinos.has(nodo)) return json(res, 404, {});
    const o = JSON.parse(await cuerpo(req));
    if (!macValida(o?.mac) || !ipDeInvitado(o?.ip)) return json(res, 400, {});
    return json(res, 200, await nodos.ceder(o.mac, o.ip, nodo));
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
