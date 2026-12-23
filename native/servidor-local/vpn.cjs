/**
 * vpn.cjs — la VPN propia de StarSeed OS: perfiles, qué pasa por ella y cuándo (VPN1223B · 2026-12-23).
 * Contrato: `architecture/vpn-y-malla-1223.md`.
 *
 * Los túneles viven en `vpn-tunel.cjs`. Aquí se decide, sitio a sitio, si una conexión va por la VPN, directa, por la
 * malla o se corta. La malla (Bluetooth, Wi-Fi directo, red local, llamadas y sincronización) no pasa por aquí: por eso
 * ni la VPN ni su corte pueden tocarla. Las claves privadas no salen de este archivo hacia la página.
 */
"use strict";

const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const dns = require("node:dns");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");

const PLAZO_LISTO_MS = 8_000;
const CASTIGO_MS = 2 * 60_000;
const MEDIR_CADA_MS = 30 * 60_000;
const VUELTA_MS = 10_000;
const MAX_PERFILES = 32;
const MAX_REGLAS = 200;
/** Si un perfil no trae DNS se pregunta a estos, siempre por dentro del túnel. */
const DNS_POR_DEFECTO = ["1.1.1.1", "9.9.9.9"];
const VIAS = ["vpn", "directo", "malla", "bloquear"];

const AJUSTES = {
  modo: "manual", // «manual» · «auto»
  navegador: "todo", // «todo» · «lista» (solo los sitios con regla) · «nada»
  prestado: "directo", // el internet que se presta a otras neuronas: «directo» · «vpn»
  starseed: "directo", // la web y los datos de StarSeed: «directo» · «vpn»
  corte: true, // si la VPN cae, lo que iba por ella se corta (y nada más)
  sinInternet: "malla", // sin internet propio, lo que iba por la VPN: «malla» · «cortar»
  eleccion: "orden", // «orden» · «rapida» · «rotar» · «fija»
  perfilFijo: null,
  rotarHoras: 6,
  reposoMin: 0, // minutos sin uso antes de soltar el túnel (0 = nunca)
  dns: [],
  reglas: [], // { patron, via, perfil }
  auto: { redesNuevas: true, conocidas: [], limitada: "igual", horario: null, otraVpn: "apagar" },
};

/* ── El archivo de WireGuard ── */

const claveValida = (s) => /^[A-Za-z0-9+/]{43}=$/.test(String(s || "")) && Buffer.from(s, "base64").length === 32;
const fallo = (m) => Object.assign(new Error(m), { visible: true });

function leerPunto(s) {
  const m = /^(?:\[([0-9a-f:]+)\]|([^\s:/@[\]]+)):(\d{1,5})$/i.exec(String(s || "").trim());
  const puerto = m ? Number(m[3]) : 0;
  if (!m || puerto < 1 || puerto > 65535) throw fallo("La dirección del servidor («Endpoint») no es válida: debe ser algo como servidor.ejemplo:51820.");
  return { host: (m[1] || m[2]).toLowerCase(), puerto };
}
function leerRango(s) {
  const [ip, bits] = String(s).trim().split("/");
  const max = net.isIPv4(ip) ? 32 : net.isIPv6(ip) ? 128 : 0;
  const n = bits === undefined ? max : /^\d{1,3}$/.test(bits) ? Number(bits) : -1;
  return max && n >= 0 && n <= max ? { ip, bits: n } : null;
}

/** Lee un archivo de WireGuard. Uno con varios servidores da un perfil por servidor. */
function leerConf(texto) {
  const cabeza = {};
  const pares = [];
  const ignorados = new Set();
  let donde = null;
  for (const cruda of String(texto || "").slice(0, 64 * 1024).split(/\r?\n/)) {
    const l = cruda.replace(/[#;].*$/, "").trim();
    if (!l) continue;
    if (/^\[interface\]$/i.test(l)) { donde = cabeza; continue; }
    if (/^\[peer\]$/i.test(l)) { pares.push((donde = {})); continue; }
    const m = /^(\w+)\s*=\s*(.*)$/.exec(l);
    if (!m || !donde) throw fallo("Este archivo no parece de WireGuard.");
    const k = m[1].toLowerCase();
    if (!["privatekey", "address", "dns", "mtu", "publickey", "presharedkey", "endpoint", "allowedips", "persistentkeepalive"].includes(k)) ignorados.add(m[1]);
    donde[k] = donde[k] && ["address", "dns", "allowedips"].includes(k) ? donde[k] + "," + m[2] : m[2];
  }
  const lista = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!claveValida(cabeza.privatekey)) throw fallo("Al archivo le falta la clave privada («PrivateKey») o está cortada.");
  const direcciones = lista(cabeza.address).map((x) => leerRango(x)).filter(Boolean).map((r) => r.ip);
  if (!direcciones.length) throw fallo("Al archivo le falta la dirección de este aparato («Address»).");
  if (!pares.length) throw fallo("Al archivo le falta el servidor («[Peer]»).");
  const mtu = Number(cabeza.mtu) || 0;
  const perfiles = pares.map((p) => {
    if (!claveValida(p.publickey)) throw fallo("Al archivo le falta la clave del servidor («PublicKey») o está cortada.");
    if (p.presharedkey && !claveValida(p.presharedkey)) throw fallo("La clave compartida («PresharedKey») está cortada.");
    const permitidas = lista(p.allowedips).map((x) => leerRango(x));
    if (permitidas.includes(null)) throw fallo("Los rangos permitidos («AllowedIPs») no son válidos.");
    return {
      privada: cabeza.privatekey, publica: p.publickey, compartida: p.presharedkey || null,
      direcciones, dns: lista(cabeza.dns).filter((x) => net.isIP(x)), mtu: mtu >= 576 && mtu <= 9000 ? mtu : 0,
      punto: leerPunto(p.endpoint), keepalive: Math.min(65535, Number(p.persistentkeepalive) || 0),
      permitidas: permitidas.length ? permitidas : [{ ip: "0.0.0.0", bits: 0 }, { ip: "::", bits: 0 }],
    };
  });
  return { perfiles, ignorados: [...ignorados] };
}

function parDeClaves() {
  const { privateKey } = crypto.generateKeyPairSync("x25519");
  const j = privateKey.export({ format: "jwk" });
  const b64 = (x) => Buffer.from(x, "base64url").toString("base64");
  return { privada: b64(j.d), publica: b64(j.x) };
}
function publicaDe(privada) {
  const der = Buffer.concat([Buffer.from("302e020100300506032b656e04220420", "hex"), Buffer.from(privada, "base64")]);
  const j = crypto.createPublicKey(crypto.createPrivateKey({ key: der, format: "der", type: "pkcs8" })).export({ format: "jwk" });
  return Buffer.from(j.x, "base64url").toString("base64");
}

/**
 * Tu propio nodo como salida: las claves de los dos lados y lo que hay que ejecutar una vez en el nodo (un Linux).
 * El guion lleva la clave del nodo: se enseña una sola vez y no se guarda.
 */
function prepararNodo(punto) {
  const { host, puerto } = leerPunto(/:\d+$/.test(punto) ? punto : `${punto}:51820`);
  if (!net.isIP(host) && !/^[a-z0-9.-]{1,253}$/.test(host)) throw fallo("La dirección del nodo no es válida.");
  const nodo = parDeClaves();
  const mia = parDeClaves();
  const compartida = crypto.randomBytes(32).toString("base64");
  const n = crypto.randomInt(1, 255);
  const red = `10.84.${n}`;
  const guion = `#!/usr/bin/env bash
# StarSeed OS · Convierte este Linux en la salida de tu VPN. Se ejecuta una vez, en el nodo: sudo bash nodo-vpn.sh
# Si el nodo está detrás de un router, abre en él el puerto UDP ${puerto} hacia este equipo.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Ejecútalo con sudo."; exit 1; }
[ ! -e /etc/wireguard/starseed.conf ] || { echo "Ya existe /etc/wireguard/starseed.conf: no se toca nada."; exit 1; }
command -v wg-quick >/dev/null || { apt-get update && apt-get install -y wireguard-tools iptables; }
SALIDA=$(ip -4 route show default | awk '{print $5; exit}')
umask 077
mkdir -p /etc/wireguard
cat > /etc/wireguard/starseed.conf <<FIN
[Interface]
Address = ${red}.1/24
ListenPort = ${puerto}
PrivateKey = ${nodo.privada}
PostUp = sysctl -qw net.ipv4.ip_forward=1; iptables -I FORWARD -i %i -j ACCEPT; iptables -I FORWARD -o %i -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT; iptables -t nat -A POSTROUTING -s ${red}.0/24 -o $SALIDA -j MASQUERADE
PostDown = iptables -D FORWARD -i %i -j ACCEPT; iptables -D FORWARD -o %i -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT; iptables -t nat -D POSTROUTING -s ${red}.0/24 -o $SALIDA -j MASQUERADE

[Peer]
PublicKey = ${mia.publica}
PresharedKey = ${compartida}
AllowedIPs = ${red}.2/32
FIN
systemctl enable --now wg-quick@starseed
echo "Listo: este nodo ya es la salida de tu VPN."
`;
  const conf = {
    privada: mia.privada, publica: nodo.publica, compartida, direcciones: [`${red}.2`], dns: [], mtu: 0,
    punto: { host, puerto }, keepalive: 25, permitidas: [{ ip: "0.0.0.0", bits: 0 }],
  };
  return { conf, guion };
}

/* ── Decidir ── */

function listaDe(rangos) {
  const b = new net.BlockList();
  for (const r of rangos) b.addSubnet(r.ip, r.bits, net.isIPv4(r.ip) ? "ipv4" : "ipv6");
  return b;
}
const dentro = (b, ip) => b.check(ip, net.isIPv4(ip) ? "ipv4" : "ipv6");
const PRIVADAS = listaDe([["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16], ["100.64.0.0", 10], ["169.254.0.0", 16], ["127.0.0.0", 8], ["0.0.0.0", 8], ["224.0.0.0", 3], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["::1", 128]].map(([ip, bits]) => ({ ip, bits })));

const esStarSeed = (h) => /(^|\.)starseed[\w-]*\./.test(h) || /(^|\.)supabase\.(co|in)$/.test(h);
const esLocal = (h) => (net.isIP(h) ? dentro(PRIVADAS, h) : !h.includes(".") || /\.(local|localhost|internal|lan|home\.arpa)$/.test(h));

/** «ejemplo.org» (y lo que cuelga de él), una IP, un rango, y con «:443» si solo importa ese puerto. */
function leerPatron(s) {
  let t = String(s || "").trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/^(\*\.|\.)/, "");
  const rango = leerRango(t.replace(/^\[|\]$/g, ""));
  if (rango) return { rango, puerto: 0 };
  t = t.split(/[/?#]/)[0];
  const m = /^(.+?)(?::(\d{1,5}))?$/.exec(t);
  const puerto = m && m[2] ? Number(m[2]) : 0;
  const host = m ? m[1].replace(/\.$/, "") : "";
  if (puerto > 65535) return null;
  if (net.isIP(host)) return { rango: leerRango(host), puerto };
  return /^([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(host) ? { host, puerto } : null;
}
function casa(p, host, puerto) {
  if (!p || (p.puerto && p.puerto !== puerto)) return false;
  if (p.host) return host === p.host || host.endsWith("." + p.host);
  return net.isIP(host) !== 0 && net.isIP(host) === net.isIP(p.rango.ip) && dentro(listaDe([p.rango]), host);
}

/** Por dónde va una conexión del navegador. La regla más concreta gana: primero el sitio, luego lo general. */
function decidir(aj, host, puerto, redesDelPerfil = null) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  if (esStarSeed(h)) return { via: aj.starseed === "vpn" ? "vpn" : "directo", motivo: "starseed" };
  let mejor = null;
  for (const r of aj.reglas) {
    const p = leerPatron(r.patron);
    if (!casa(p, h, puerto)) continue;
    const peso = (p.host ? p.host.length : p.rango.bits) * 2 + (p.puerto ? 1 : 0);
    if (!mejor || peso > mejor.peso) mejor = { peso, via: r.via, perfil: r.perfil || null, motivo: "regla" };
  }
  if (mejor) return { via: mejor.via, perfil: mejor.perfil, motivo: mejor.motivo };
  if (esLocal(h)) return { via: redesDelPerfil && net.isIP(h) && dentro(redesDelPerfil, h) ? "vpn" : "directo", motivo: "local" };
  return { via: aj.navegador === "todo" ? "vpn" : "directo", motivo: "general" };
}

function enHorario(h, fecha) {
  if (!h) return false;
  const min = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const [a, b, x] = [min(h.desde), min(h.hasta), fecha.getHours() * 60 + fecha.getMinutes()];
  const dia = fecha.getDay();
  if (a < b) return h.dias.includes(dia) && x >= a && x < b;
  // Pasa de medianoche: la madrugada cuenta como del día anterior.
  return x >= a ? h.dias.includes(dia) : x < b && h.dias.includes((dia + 6) % 7);
}

/** ¿Toca tenerla encendida? `ctx`: { huella, medida, otraVpn, fecha }. */
function decidirEncendida(datos, ctx) {
  const { ajustes: aj, encendida, pausaHasta } = datos;
  if (pausaHasta && ctx.fecha.getTime() < pausaHasta) return { si: false, motivo: "En pausa" };
  if (!datos.perfiles.some((p) => p.activo)) return { si: false, motivo: "No hay ningún perfil activo" };
  if (aj.modo !== "auto") return { si: encendida, motivo: encendida ? "Encendida a mano" : "Apagada a mano" };
  const a = aj.auto;
  if (a.otraVpn === "apagar" && ctx.otraVpn === true) return { si: false, motivo: "Ya hay otra VPN encendida en este aparato" };
  if (ctx.medida === true && a.limitada !== "igual") return a.limitada === "encender" ? { si: true, motivo: "Conexión con datos limitados" } : { si: false, motivo: "Conexión con datos limitados" };
  if (enHorario(a.horario, ctx.fecha)) return { si: true, motivo: "Dentro del horario" };
  const conocida = ctx.huella && a.conocidas.find((c) => c.huella === ctx.huella);
  if (conocida) return { si: false, motivo: `Red de confianza: ${conocida.nombre}` };
  if (a.redesNuevas) return { si: true, motivo: ctx.huella ? "Red que no está entre las de confianza" : "El sistema no deja saber qué red es" };
  return { si: false, motivo: "Ninguna regla pide encenderla" };
}

/** Limpia lo que llega de la página: solo campos y valores conocidos. */
function limpiarAjustes(nuevo, antes, ids) {
  const n = nuevo && typeof nuevo === "object" ? nuevo : {};
  const uno = (k, vale) => (vale.includes(n[k]) ? n[k] : antes[k]);
  const numero = (k, min, max) => (Number.isFinite(n[k]) ? Math.min(max, Math.max(min, Math.round(n[k]))) : antes[k]);
  const a = n.auto && typeof n.auto === "object" ? n.auto : {};
  const ha = a.horario;
  const hora = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  return {
    modo: uno("modo", ["manual", "auto"]),
    navegador: uno("navegador", ["todo", "lista", "nada"]),
    prestado: uno("prestado", ["directo", "vpn"]),
    starseed: uno("starseed", ["directo", "vpn"]),
    corte: typeof n.corte === "boolean" ? n.corte : antes.corte,
    sinInternet: uno("sinInternet", ["malla", "cortar"]),
    eleccion: uno("eleccion", ["orden", "rapida", "rotar", "fija"]),
    perfilFijo: n.perfilFijo === undefined ? antes.perfilFijo : ids.includes(n.perfilFijo) ? n.perfilFijo : null,
    rotarHoras: numero("rotarHoras", 1, 168),
    reposoMin: numero("reposoMin", 0, 240),
    dns: Array.isArray(n.dns) ? n.dns.filter((x) => net.isIP(x)).slice(0, 4) : antes.dns,
    reglas: Array.isArray(n.reglas)
      ? n.reglas.filter((r) => r && VIAS.includes(r.via) && leerPatron(r.patron)).slice(0, MAX_REGLAS).map((r) => ({ patron: String(r.patron).trim().slice(0, 253), via: r.via, perfil: ids.includes(r.perfil) ? r.perfil : null }))
      : antes.reglas,
    auto: {
      redesNuevas: typeof a.redesNuevas === "boolean" ? a.redesNuevas : antes.auto.redesNuevas,
      conocidas: Array.isArray(a.conocidas) ? a.conocidas.filter((c) => c && /^[0-9a-f]{16}$/.test(c.huella)).slice(0, 50).map((c) => ({ huella: c.huella, nombre: String(c.nombre || "Mi red").slice(0, 40) })) : antes.auto.conocidas,
      limitada: ["igual", "encender", "apagar"].includes(a.limitada) ? a.limitada : antes.auto.limitada,
      horario: ha === null ? null : ha && hora(ha.desde) && hora(ha.hasta) && ha.desde !== ha.hasta && Array.isArray(ha.dias) ? { desde: ha.desde, hasta: ha.hasta, dias: [...new Set(ha.dias)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) } : antes.auto.horario,
      otraVpn: ["apagar", "igual"].includes(a.otraVpn) ? a.otraVpn : antes.auto.otraVpn,
    },
  };
}

/**
 * Qué red es esta, sin saber su nombre: la dirección física de su router, resumida. Dos casas con las mismas IP no se
 * confunden. `null` = el sistema no lo dice (Android): se trata como red desconocida.
 */
async function huellaRed(so = process.platform, ejecutar = correr, leer = (r) => fs.readFileSync(r, "utf8")) {
  let mac = "";
  const una = (s) => (String(s).match(/\b[0-9a-f]{1,2}(?:[:-][0-9a-f]{1,2}){5}\b/i) || [])[0] || "";
  if (so === "linux") {
    const gw = ((await ejecutar("ip", ["-4", "route", "show", "default"])).split("\n").filter((l) => !/metric 9000/.test(l)).join("\n").match(/ via (\S+)/) || [])[1];
    if (gw) try { mac = una(leer("/proc/net/arp").split("\n").find((l) => l.startsWith(gw + " ")) || ""); } catch { /* sin tabla */ }
  } else if (so === "darwin") {
    const gw = ((await ejecutar("route", ["-n", "get", "default"])).match(/gateway: (\d\S+)/) || [])[1];
    if (gw) mac = una(await ejecutar("arp", ["-n", gw]));
  } else if (so === "win32") {
    mac = una(await ejecutar("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "$r=Get-NetRoute -DestinationPrefix 0.0.0.0/0 | Sort-Object RouteMetric | Select-Object -First 1; (Get-NetNeighbor -InterfaceIndex $r.ifIndex -IPAddress $r.NextHop).LinkLayerAddress"]));
  }
  const limpia = mac.toLowerCase().split(/[:-]/).map((x) => x.padStart(2, "0")).join(":");
  return !mac || /^(00:){5}00$/.test(limpia) ? null : crypto.createHash("sha256").update("starseed-red|" + limpia).digest("hex").slice(0, 16);
}
const correr = (programa, args) =>
  new Promise((res) => {
    const env = { ...process.env, PATH: `${process.env.PATH || ""}:/usr/sbin:/sbin` };
    execFile(programa, args, { timeout: 4000, windowsHide: true, env }, (e, salida) => res(e ? "" : String(salida)));
  });

/** El «trace» de Cloudflare: con qué IP y desde qué país te ve un sitio de fuera. */
function mirarIp(abrir) {
  return new Promise((res) => {
    const host = "www.cloudflare.com";
    const plazo = setTimeout(() => res(null), 12_000);
    const fin = (v) => { clearTimeout(plazo); res(v); };
    Promise.resolve().then(() => abrir(host, 443)).then((s) => {
      const seguro = tls.connect({ socket: s, servername: host });
      seguro.on("error", () => fin(null));
      http.get({ createConnection: () => seguro, path: "/cdn-cgi/trace", headers: { host, connection: "close" } }, (r) => {
        let t = "";
        r.setEncoding("utf8");
        r.on("data", (x) => (t += x.slice(0, 4096)));
        r.on("end", () => { const ip = (t.match(/^ip=(\S+)/m) || [])[1]; fin(ip ? { ip, pais: (t.match(/^loc=(\S+)/m) || [])[1] || null } : null); });
      }).on("error", () => fin(null));
    }).catch(() => fin(null));
  });
}

/* ── El gestor ── */

function crearVpn(op) {
  const o = op || {};
  const archivo = o.archivo || path.join(os.homedir(), process.platform === "android" ? "starseed" : ".starseed", "vpn.json");
  const ahora = o.ahora || Date.now;
  const Tunel = o.Tunel || ((...a) => new (require("./vpn-tunel.cjs").Tunel)(...a));
  const alCambiar = o.alCambiar || (() => undefined);
  const directa = o.directa || ((host, puerto) => net.connect({ host, port: puerto }));

  let datos = { v: 1, encendida: false, pausaHasta: 0, ajustes: AJUSTES, perfiles: [] };
  let averia = null;
  try {
    const g = JSON.parse(fs.readFileSync(archivo, "utf8"));
    const perfiles = (g.perfiles || []).filter((p) => p && p.id && p.conf && claveValida(p.conf.privada));
    datos = { v: 1, encendida: g.encendida === true, pausaHasta: Number(g.pausaHasta) || 0, perfiles, ajustes: limpiarAjustes(g.ajustes, AJUSTES, perfiles.map((p) => p.id)) };
  } catch (e) {
    // Un archivo ilegible no se pisa: se aparta en cuanto haya que guardar.
    if (e.code !== "ENOENT") averia = "No se pudieron leer los ajustes guardados de la VPN.";
  }

  /** id → { t, promesa } */
  const tuneles = new Map();
  const castigo = new Map();
  const latencias = new Map();
  let activo = null;
  let toca = { si: false, motivo: "" };
  let ctx = { huella: null, medida: null, otraVpn: null };
  let medidoEn = 0;
  let reloj = null;
  const sucesos = [];
  const recientes = [];

  const anotar = (texto) => { sucesos.unshift({ en: ahora(), texto }); sucesos.length = Math.min(sucesos.length, 40); };
  const perfil = (id) => datos.perfiles.find((p) => p.id === id);
  const activos = () => datos.perfiles.filter((p) => p.activo);

  function guardar() {
    fs.mkdirSync(path.dirname(archivo), { recursive: true, mode: 0o700 });
    if (averia) { try { fs.renameSync(archivo, `${archivo}.ilegible`); } catch { /* ya no está */ } averia = null; }
    fs.writeFileSync(archivo + ".tmp", JSON.stringify(datos), { mode: 0o600 });
    fs.renameSync(archivo + ".tmp", archivo);
  }

  /** Un túnel listo para usar, o el error. Quien llega mientras se levanta espera al mismo. */
  function levantar(id, vistos = []) {
    const ya = tuneles.get(id);
    if (ya) return ya.promesa;
    const p = perfil(id);
    if (!p || vistos.includes(id)) return Promise.reject(new Error("vpn-caida"));
    const e = { t: null, promesa: null };
    tuneles.set(id, e); // antes de empezar: lo de abajo corre de seguido hasta la primera espera
    e.promesa = (async () => {
      const por = p.saltoPor ? await levantar(p.saltoPor, [...vistos, id]) : null;
      const servidores = datos.ajustes.dns.length ? datos.ajustes.dns : p.conf.dns.length ? p.conf.dns : DNS_POR_DEFECTO;
      if (tuneles.get(id) !== e) throw new Error("vpn-caida");
      const t = (e.t = Tunel({ ...p.conf, dns: servidores }, { por }));
      t.cubre = ((b) => (ip) => dentro(b, ip))(listaDe(p.conf.permitidas));
      // Un perfil que solo lleva a una red privada no puede preguntar por él los nombres de internet.
      t.nombres = servidores.some(t.cubre) ? (h) => t.resolver(h) : (h) => dns.promises.lookup(h, { all: true });
      t.on("muerto", () => { if (tuneles.get(id) === e) caer(id, "dejó de responder"); });
      await new Promise((res, rej) => {
        const plazo = setTimeout(() => rej(new Error("vpn-caida")), o.plazoListoMs || PLAZO_LISTO_MS);
        t.once("listo", () => { clearTimeout(plazo); res(); });
        t.encender().catch((x) => { clearTimeout(plazo); rej(x); });
      });
      latencias.set(id, t.latenciaMs);
      castigo.delete(id);
      return t;
    })();
    e.promesa.catch(() => { if (tuneles.get(id) === e) caer(id, "no contesta"); });
    return e.promesa;
  }
  function soltar(id) {
    const e = tuneles.get(id);
    if (!e) return;
    tuneles.delete(id);
    // Los que salían por este se quedan sin camino.
    for (const p of datos.perfiles) if (p.saltoPor === id) soltar(p.id);
    if (e.t) e.t.apagar();
    if (activo === id) activo = null;
  }
  function caer(id, porque) {
    castigo.set(id, ahora() + CASTIGO_MS);
    soltar(id);
    const p = perfil(id);
    if (p) anotar(`«${p.nombre}» ${porque}`);
  }

  /** En qué orden se prueban los perfiles ahora mismo. */
  function candidatos() {
    const aj = datos.ajustes;
    let l = activos();
    if (aj.eleccion === "fija") l = l.filter((p) => p.id === aj.perfilFijo);
    else if (aj.eleccion === "rapida") l = [...l].sort((a, b) => (latencias.get(a.id) ?? 9e9) - (latencias.get(b.id) ?? 9e9));
    else if (aj.eleccion === "rotar" && l.length) { const n = Math.floor(ahora() / (aj.rotarHoras * 3_600_000)) % l.length; l = [...l.slice(n), ...l.slice(0, n)]; }
    const sanos = l.filter((p) => (castigo.get(p.id) || 0) <= ahora());
    return (sanos.length ? sanos : l).map((p) => p.id);
  }
  async function tunelActivo() {
    if (activo && tuneles.has(activo)) return tuneles.get(activo).promesa;
    for (const id of candidatos()) {
      try {
        const t = await levantar(id);
        if (activo && tuneles.has(activo)) return tuneles.get(activo).promesa; // otro llegó antes
        activo = id;
        anotar(`Conectada por «${perfil(id).nombre}» (${t.latenciaMs} ms)`);
        return t;
      } catch { /* el siguiente */ }
    }
    throw new Error("vpn-caida");
  }

  /** Abre una conexión por la VPN. `null` = ese destino no lo lleva el perfil (sus «AllowedIPs» no lo incluyen). */
  async function porVpn(host, puerto, idPerfil) {
    const t = await (idPerfil && perfil(idPerfil) ? levantar(idPerfil) : tunelActivo());
    const l = await t.nombres(host);
    const d = l.find((x) => t.cubre(x.address));
    if (!d) return null;
    const s = t.conectar(d.address, puerto);
    await new Promise((res, rej) => { s.once("connect", res); s.once("error", rej); });
    s.removeAllListeners("error");
    return s;
  }

  /* ── Lo que usa la puerta ── */
  const encendida = () => toca.si;
  const llevaNavegador = () => toca.si && (datos.ajustes.navegador !== "nada");
  const presta = () => toca.si && datos.ajustes.prestado === "vpn";
  function redesDelActivo() {
    const p = perfil(activo) || activos()[0];
    const l = p ? p.conf.permitidas.filter((r) => r.bits > 0) : [];
    return l.length ? listaDe(l) : null;
  }
  function via(host, puerto, apuntar = true) {
    const d = decidir(datos.ajustes, host, puerto, redesDelActivo());
    if (!apuntar) return d;
    recientes.unshift({ en: ahora(), host: String(host).slice(0, 120), via: d.via, motivo: d.motivo });
    recientes.length = Math.min(recientes.length, 30);
    return d;
  }
  /** Lo que se presta a otras neuronas: el túnel por el que sale, `null` = directo, o error si hay que cortar. */
  async function tunelPrestado() {
    if (!presta()) return null;
    try { return await tunelActivo(); } catch (e) { if (datos.ajustes.corte) throw new Error("vpn-caida"); return null; }
  }

  /* ── Automático ── */
  async function vuelta() {
    const [huella, medida, otra] = await Promise.all([
      (o.huellaRed || huellaRed)().catch(() => null),
      Promise.resolve(o.medida ? o.medida() : null).catch(() => null),
      Promise.resolve(o.otraVpn ? o.otraVpn() : null).then((v) => (v ? v.salida : null)).catch(() => null),
    ]);
    const cambioRed = huella !== ctx.huella && ctx.huella !== null;
    ctx = { huella, medida, otraVpn: otra };
    if (cambioRed) { castigo.clear(); for (const e of tuneles.values()) if (e.t) void e.t.reanudar(); }
    if (datos.pausaHasta && datos.pausaHasta <= ahora()) { datos.pausaHasta = 0; guardar(); }
    evaluar();
    if (!toca.si) return;
    const reposo = datos.ajustes.reposoMin * 60_000;
    for (const [id, e] of tuneles) {
      if (!e.t || !e.t.listo) continue;
      const enUso = e.t.conexiones.size > 0;
      if (reposo && ahora() - e.t.ultimoUso > reposo) { soltar(id); anotar(`«${perfil(id).nombre}» descansa: volverá al usarla`); } else if (!enUso && id !== activo && ahora() - e.t.ultimoUso > 60_000 && !datos.perfiles.some((p) => p.saltoPor === id && tuneles.has(p.id))) soltar(id);
    }
    if (datos.ajustes.eleccion === "rapida" && ahora() - medidoEn > MEDIR_CADA_MS && (activo || !reposo)) await medir();
    // Hay uno mejor que el de ahora (volvió el primero, tocaba rotar, otro es más rápido): lo nuevo va por él y lo
    // abierto termina por donde estaba.
    const [mejor] = candidatos();
    if (activo && mejor && mejor !== activo) {
      const antes = latencias.get(activo);
      if (datos.ajustes.eleccion !== "rapida" || !antes || (latencias.get(mejor) ?? 9e9) < antes * 0.8) {
        await levantar(mejor).then(() => { activo = mejor; anotar(`Ahora por «${perfil(mejor).nombre}»`); }, () => undefined);
      }
    }
    if (!activo && !reposo) await tunelActivo().catch(() => undefined);
  }
  function evaluar() {
    const antes = toca.si;
    toca = decidirEncendida(datos, { ...ctx, fecha: new Date(ahora()) });
    if (antes === toca.si) return alCambiar();
    anotar(`${toca.si ? "Encendida" : "Apagada"}: ${toca.motivo.toLowerCase()}`);
    if (!toca.si) for (const id of [...tuneles.keys()]) soltar(id);
    alCambiar();
  }
  async function medir() {
    medidoEn = ahora();
    await Promise.all(activos().map(async (p) => {
      if (tuneles.has(p.id)) return;
      await levantar(p.id).catch(() => latencias.delete(p.id));
    }));
  }
  let enVuelta = null;
  const darVuelta = () => (enVuelta = enVuelta || vuelta().catch(() => undefined).finally(() => { enVuelta = null; }));

  /* ── Órdenes de la página ── */
  function estado() {
    const vista = (p) => {
      const e = tuneles.get(p.id);
      const t = e && e.t;
      return {
        id: p.id, nombre: p.nombre, origen: p.origen, activo: p.activo, saltoPor: p.saltoPor || null,
        servidor: `${p.conf.punto.host}:${p.conf.punto.puerto}`, publica: publicaDe(p.conf.privada), direcciones: p.conf.direcciones, dns: p.conf.dns,
        todoInternet: p.conf.permitidas.some((r) => r.bits === 0), permitidas: p.conf.permitidas.map((r) => `${r.ip}/${r.bits}`),
        estado: t && t.listo ? "conectado" : (castigo.get(p.id) || 0) > ahora() ? "sin-respuesta" : e ? "conectando" : "apagado",
        latenciaMs: latencias.get(p.id) ?? null, subidos: t ? t.subidos : 0, bajados: t ? t.bajados : 0,
      };
    };
    return {
      disponible: true, encendida: toca.si, motivo: toca.motivo, aMano: datos.encendida, pausaHasta: datos.pausaHasta || null, activo, averia,
      ajustes: datos.ajustes, perfiles: datos.perfiles.map(vista), red: { huella: ctx.huella, limitada: ctx.medida, otraVpn: ctx.otraVpn },
      sucesos, recientes,
    };
  }
  function nuevoPerfil(nombre, conf, origen) {
    if (datos.perfiles.length >= MAX_PERFILES) throw fallo(`Ya hay ${MAX_PERFILES} perfiles.`);
    const p = { id: crypto.randomUUID(), nombre: String(nombre || "").trim().slice(0, 60) || conf.punto.host, origen, activo: true, saltoPor: null, conf };
    datos.perfiles.push(p);
    return p;
  }
  /** Con qué IP te ven por la VPN y sin ella. Solo cuando la persona lo pide. */
  async function probar(id) {
    const p = perfil(id);
    if (!p) throw fallo("Ese perfil ya no existe.");
    const estaba = tuneles.has(id);
    castigo.delete(id);
    try {
      const t = await levantar(id);
      const [por, sin] = await Promise.all([mirarIp((h, pu) => porVpn(h, pu, id)), mirarIp((h, pu) => directa(h, pu))]);
      return { ok: true, latenciaMs: t.latenciaMs, vpn: por, directa: sin, distinta: por && sin ? por.ip !== sin.ip : null };
    } catch {
      return { ok: false };
    } finally {
      if (!estaba && !toca.si) soltar(id);
    }
  }

  async function orden(c) {
    const p = c.id ? perfil(c.id) : null;
    if (c.id && !p) throw fallo("Ese perfil ya no existe.");
    let extra = {};
    switch (c.orden) {
      case "estado": return estado();
      case "encender": datos.encendida = true; datos.pausaHasta = 0; castigo.clear(); break;
      case "apagar": datos.encendida = false; break;
      case "pausar": datos.pausaHasta = ahora() + Math.min(24 * 60, Math.max(1, Number(c.minutos) || 15)) * 60_000; break;
      case "seguir": datos.pausaHasta = 0; break;
      case "ajustes":
        datos.ajustes = limpiarAjustes(c.ajustes, datos.ajustes, datos.perfiles.map((x) => x.id));
        if (c.ajustes && c.ajustes.dns) for (const id of [...tuneles.keys()]) soltar(id); // el DNS se fija al levantar el túnel
        break;
      case "importar": {
        const l = leerConf(c.texto);
        const n = l.perfiles.map((conf, i) => nuevoPerfil(l.perfiles.length > 1 ? `${c.nombre || conf.punto.host} ${i + 1}` : c.nombre, conf, "archivo"));
        extra = { nuevos: n.map((x) => x.id), ignorados: l.ignorados };
        break;
      }
      case "nodo": {
        const { conf, guion } = prepararNodo(String(c.punto || "").trim());
        extra = { nuevos: [nuevoPerfil(c.nombre || "Mi nodo", conf, "nodo").id], guion };
        break;
      }
      case "perfil": {
        if (typeof c.nombre === "string" && c.nombre.trim()) p.nombre = c.nombre.trim().slice(0, 60);
        if (typeof c.activo === "boolean") { p.activo = c.activo; if (!c.activo) soltar(p.id); }
        if (c.saltoPor !== undefined) {
          for (let x = perfil(c.saltoPor); x; x = perfil(x.saltoPor)) if (x.id === p.id) throw fallo("Ese salto daría vueltas en círculo.");
          p.saltoPor = perfil(c.saltoPor) ? c.saltoPor : null;
          soltar(p.id);
        }
        break;
      }
      case "ordenar": datos.perfiles.sort((a, b) => { const l = Array.isArray(c.ids) ? c.ids : []; return l.indexOf(a.id) - l.indexOf(b.id); }); break;
      case "borrar":
        soltar(p.id);
        datos.perfiles = datos.perfiles.filter((x) => x !== p);
        for (const x of datos.perfiles) if (x.saltoPor === p.id) x.saltoPor = null;
        datos.ajustes = limpiarAjustes(datos.ajustes, datos.ajustes, datos.perfiles.map((x) => x.id));
        break;
      case "probar": { const prueba = await probar(p.id); return { ...estado(), prueba }; }
      case "medir": await medir(); return estado();
      default: throw fallo("orden");
    }
    guardar();
    evaluar();
    if (toca.si) void darVuelta();
    return { ...estado(), ...extra };
  }

  function arrancar() {
    if (reloj) return;
    reloj = setInterval(() => { if (datos.perfiles.length) void darVuelta(); }, o.vueltaMs || VUELTA_MS);
    reloj.unref();
    evaluar();
    if (datos.perfiles.length) void darVuelta();
  }
  function parar() {
    clearInterval(reloj);
    reloj = null;
    for (const id of [...tuneles.keys()]) soltar(id);
  }

  return { arrancar, parar, orden, estado, encendida, llevaNavegador, via, porVpn, tunelPrestado, corte: () => datos.ajustes.corte, sinInternet: () => datos.ajustes.sinInternet, nombreActivo: () => (perfil(activo) || {}).nombre || null, vuelta: darVuelta };
}

module.exports = { AJUSTES, crearVpn, leerConf, leerPatron, decidir, decidirEncendida, enHorario, limpiarAjustes, huellaRed, prepararNodo, publicaDe, parDeClaves };
