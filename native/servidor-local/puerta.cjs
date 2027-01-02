/**
 * puerta.cjs — el lado de Node de la «puerta de internet» de la malla (PTA1108A · 2026-11-08).
 * Contrato: `architecture/red-sin-dependencias.md` §5.3.
 *
 * La página (que habla con la malla: Bluetooth, Wi‑Fi directo, LAN…) no puede abrir sockets TCP ni hacer TLS crudo;
 * Node sí. Este módulo ofrece a la página «tuberías» de bytes por HTTP local (siempre POST y siempre tras la guarda
 * del pase de `guarda.cjs`):
 *
 *   · SALIDA (esta neurona es la puerta): `tcp` abre un socket a host:puerto —tras resolver el DNS y rechazar toda
 *     dirección privada— y la página lee (`leer`, espera larga) y escribe (`escribir`) sus bytes.
 *   · ENTRADA (esta neurona pide salida): el proxy HTTP de 127.0.0.1 (CONNECT y HTTP simple) y `fetch` crean una
 *     tubería por petición; la página la ve en `pendientes`, abre el túnel por la malla y avisa en `abierto`.
 *     El TLS va de punta a punta entre el navegador (o Node, en `fetch`) y el sitio: la puerta solo ve bytes cifrados.
 *
 * Sin dependencias. Apagable con STARSEED_PUERTA=0. El proxy solo atiende mientras la página lo activa (`modo`).
 */
"use strict";

const { execFile } = require("node:child_process");
const crypto = require("node:crypto");
const dns = require("node:dns");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");
const { Duplex } = require("node:stream");

const PREFIJO = "/__starseed/puerta/";
const MAX_TUBERIAS = 64;
const TROZO_LECTURA = 64 * 1024;
const ESPERA_LARGA_MS = 20_000;
const PLAZO_ABRIR_MS = 12_000;
/** INT1222-L · Tras el último byte, lo que se deja a quien lee despacio antes de cortar. */
const PLAZO_ACABAR_MS = 30_000;
const INACTIVA_MS = 5 * 60_000;
const MAX_CUERPO_ESCRIBIR = 1024 * 1024;
const MAX_CUERPO_FETCH = 8 * 1024 * 1024;
// PTA1110A
const PUERTOS_WEB = [80, 443, 8080, 8443];
/** LAB1220D · Único host de las pruebas de internet compartido (lista cerrada en src/lib/malla/puerta/prueba-internet.ts). */
const HOSTS_PRUEBA_INTERNET = new Set(["starseed-os.vercel.app"]);
/** INT1222-AC · Con quién se confirma que hay internet si el servidor del OS no contesta (sin nombres que resolver). */
const SEGUNDO_SITIO = "1.1.1.1";
const SIN_RED = /^(ENETUNREACH|ENETDOWN|EHOSTUNREACH|EADDRNOTAVAIL)$/;
const PUERTOS_IA_LOCAL = [8000, 11434, 1234]; // lista FIJA: Astraura local, Ollama, LM Studio (nunca un puerto que pida la página)
const TTL_DNS_MS = 60_000;
const PLAZO_CONECTAR_MS = 8_000;
const TTL_IA_MS = 15_000;

/** ¿Es una IP que una puerta nunca debe tocar? (loopback, privada, enlace local, CGNAT, multicast, mapeadas…) */
function ipInterna(ip) {
  const s = String(ip || "").toLowerCase();
  let v4 = null;
  if (net.isIPv4(s)) v4 = s;
  else if (net.isIPv6(s)) {
    if (s === "::" || s === "::1") return true;
    const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (m) v4 = m[1];
    else if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(s)) return true; // mapeada en hex: se rechaza sin más
    else return /^(fc|fd)/.test(s) || /^fe[89ab]/.test(s) || /^ff/.test(s) || /^2001:db8/.test(s) || /^64:ff9b/.test(s);
  } else return true;
  const [a, b] = v4.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && v4.startsWith("192.0.0.")) || a >= 224;
}

// PTA1108C · Capas concedidas: lo único privado que se puede abrir. La página calcula la concesión con la política;
// aquí se vuelve a comprobar contra la dirección YA RESUELTA (DNS rebinding) y se conecta a esa misma IP, sin volver a resolver.
function v4De(ip) {
  const s = String(ip || "").toLowerCase();
  if (net.isIPv4(s)) return s;
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  return m ? m[1] : null;
}
function aNumero(v4) {
  const o = v4.split(".").map(Number);
  return ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
}
function enCidr(ip, cidr) {
  const m = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(String(cidr || ""));
  const v4 = v4De(ip);
  if (!m || !v4 || !net.isIPv4(m[1])) return false;
  const bits = Number(m[2]);
  if (bits > 32) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return ((aNumero(v4) & mask) >>> 0) === ((aNumero(m[1]) & mask) >>> 0);
}
// Rangos que una concesión puede cubrir: nunca públicos, enlace local (169.254/16: metadatos de la nube) ni multicast.
const RANGOS_CONCEDIBLES = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10", "127.0.0.0/8"];
const concedible = (ip) => RANGOS_CONCEDIBLES.some((r) => enCidr(ip, r));

/** Subredes IPv4 privadas de las interfaces de esta máquina (para la capa «LAN» y para nombres locales). */
function subredesLocales(interfaces) {
  const out = [];
  const tabla = typeof interfaces === "function" ? interfaces() : interfaces || os.networkInterfaces();
  for (const lista of Object.values(tabla || {})) {
    for (const i of lista || []) {
      if (i.family !== "IPv4" && i.family !== 4) continue;
      if (i.internal || !i.netmask || !concedible(i.address)) continue;
      const bits = i.netmask.split(".").reduce((n, x) => n + Number(x).toString(2).replace(/0/g, "").length, 0);
      if (bits >= 8) out.push(`${i.address}/${bits}`);
    }
  }
  return out;
}

const correr = (programa, args, plazo = 4000) =>
  new Promise((res) => {
    const env = { ...process.env, PATH: `${process.env.PATH || ""}:/usr/sbin:/sbin` };
    execFile(programa, args, { timeout: plazo, windowsHide: true, env }, (e, salida) => res(e ? "" : String(salida)));
  });

/**
 * INT1222-I · Antenas y cables de esta máquina, para sugerir cómo colocarla en la malla. Solo capacidades: ni nombres de
 * red, ni direcciones. `emite`/`aLaVez` = null cuando el sistema no lo dice. En Linux es la misma lectura que
 * `deploy/internet-gratuito/antenas.mjs`.
 */
async function antenasDelNodo(so = process.platform, ejecutar = correr) {
  if (so === "linux") {
    const base = "/sys/class/net/";
    const leer = (r) => { try { return fs.readFileSync(r, "utf8").trim(); } catch { return ""; } };
    let salida = "";
    for (const l of (await ejecutar("ip", ["-4", "route", "show", "default"])).split("\n")) if (!salida && !/metric 9000/.test(l)) salida = (l.match(/ dev (\S+)/) || [])[1] || "";
    const antenas = [];
    const cables = [];
    let nombres = [];
    try { nombres = fs.readdirSync(base).filter((n) => fs.existsSync(`${base}${n}/device`)); } catch { /* sin /sys */ }
    for (const n of nombres) {
      if (!fs.existsSync(`${base}${n}/wireless`)) {
        if (leer(`${base}${n}/type`) === "1") cables.push({ conectado: leer(`${base}${n}/carrier`) === "1", daInternet: n === salida });
        continue;
      }
      const phy = ((await ejecutar("iw", ["dev", n, "info"])).match(/wiphy (\d+)/) || [])[1];
      const info = phy === undefined ? "" : await ejecutar("iw", ["phy", `phy${phy}`, "info"]);
      antenas.push({ daInternet: n === salida, emite: info ? /^\s*\* AP$/m.test(info) : null, aLaVez: info ? recibeYEmite(info) : null });
    }
    return { so, antenas, cables };
  }
  if (so === "darwin") {
    const puertos = (await ejecutar("networksetup", ["-listallhardwareports"])).split(/\n\s*\n/).map((b) => ({ tipo: (b.match(/Hardware Port: (.+)/) || [])[1] || "", dev: (b.match(/Device: (\S+)/) || [])[1] })).filter((p) => p.dev);
    const salida = ((await ejecutar("route", ["-n", "get", "default"])).match(/interface: (\S+)/) || [])[1];
    const conIp = os.networkInterfaces();
    return {
      so,
      antenas: puertos.filter((p) => /Wi-?Fi|AirPort/i.test(p.tipo)).map((p) => ({ daInternet: p.dev === salida, emite: null, aLaVez: null })),
      cables: puertos.filter((p) => /Ethernet|LAN/i.test(p.tipo) && !/Adapter \(en/i.test(p.tipo)).map((p) => ({ conectado: !!conIp[p.dev], daInternet: p.dev === salida })),
    };
  }
  return { so, antenas: [], cables: [] };
}

/**
 * INT1222-AD · Veces que el router pidió a este aparato cambiar de antena en el último cuarto de hora, y el aparato lo hizo.
 * Sale del registro del sistema, que tarda unos 10 s en leerse: se pide solo después de un corte. Devuelve un número, nunca
 * nombres de red ni direcciones. `null` = no se sabe (otro sistema, o una cuenta sin permiso para leer el registro).
 */
async function cambiosWifi(so = process.platform, ejecutar = correr) {
  if (so !== "darwin") return null;
  const registro = await ejecutar("/usr/bin/nice", ["-n", "10", "/usr/bin/log", "show", "--last", "15m", "--style", "compact", "--predicate", 'processID == 0 AND eventMessage CONTAINS "roamed due to BTM Request"'], 60_000);
  return registro ? (registro.match(/status = 0 [^\n]*roamed due to BTM Request/g) || []).length : null;
}

/**
 * INT1222-E · ¿La conexión con la que sale esta máquina tiene límite de datos? true / false / null (el sistema no lo dice).
 * Android lo escribe la app (`red.json`), Linux lo da NetworkManager y Windows su coste de red. macOS no lo publica: se
 * mira lo mismo que mira NetworkManager, si quien da la red es un teléfono (la marca de Android en el DHCP o la red fija
 * de los iPhone). Un router de casa con una SIM limitada no lo delata nadie: eso lo declara la persona.
 */
async function conexionMedida(so = process.platform, correrUna = correr, leer = (r) => fs.readFileSync(r, "utf8")) {
  // INT1222-P · Con la memoria llena, un programa puede tardar en abrirse más de lo que se le espera. A la segunda ya está
  // cargado. Sin insistir, la neurona se quedaba un minuto sin ofrecer internet por no saber si su conexión tenía límite.
  const ejecutar = async (programa, args) => (await correrUna(programa, args)) || correrUna(programa, args);
  if (so === "android") {
    try {
      const m = JSON.parse(leer(path.join(os.homedir(), "starseed", "red.json"))).medida;
      return typeof m === "boolean" ? m : null;
    } catch {
      return null;
    }
  }
  if (so === "linux") {
    // La puerta principal de la malla (métrica 9000) no cuenta: es internet de otro.
    const ruta = (await ejecutar("ip", ["-4", "route", "show", "default"])).split("\n").find((l) => l && !/metric 9000/.test(l)) || "";
    const dev = (ruta.match(/ dev (\S+)/) || [])[1];
    if (!dev) return null;
    const m = (await ejecutar("nmcli", ["-g", "GENERAL.METERED", "device", "show", dev])).trim();
    return /^yes/.test(m) ? true : /^no/.test(m) ? false : null;
  }
  if (so === "win32") {
    const orden = "[void][Windows.Networking.Connectivity.NetworkInformation,Windows,ContentType=WindowsRuntime]; $p=[Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile(); if($p){[int]$p.GetConnectionCost().NetworkCostType}";
    const c = (await ejecutar("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", orden])).trim();
    return c === "1" ? false : c === "2" || c === "3" ? true : null;
  }
  if (so === "darwin") {
    const r = await ejecutar("route", ["-n", "get", "default"]);
    const dev = (r.match(/interface: (\S+)/) || [])[1] || "";
    if (/^172\.20\.10\.\d+$/.test((r.match(/gateway: (\S+)/) || [])[1] || "")) return true;
    if (!/^en\d+$/.test(dev)) return null; // módem, VPN o puente: no se sabe
    const dhcp = await ejecutar("ipconfig", ["getpacket", dev]);
    return !dhcp ? null : /ANDROID_METERED/.test(dhcp) || /41 4e 44 52 4f 49 44 5f 4d 45 54 45 52 45 44/i.test(dhcp.replace(/\s+/g, " ")) ? true : false;
  }
  return null;
}

/**
 * INT1222-AA · Datos móviles del teléfono, que mide la app (`datos-moviles.json`): si están encendidos, lo gastado por el
 * aparato desde su `arranque` y lo de StarSeed por `tramos`. `movil`: internet sale ahora por ellos. `null` fuera de Android
 * o con una app que aún no lo mide.
 */
function datosMoviles(so = process.platform, leer = (r) => fs.readFileSync(r, "utf8")) {
  if (so !== "android") return null;
  const de = (archivo) => {
    try {
      return JSON.parse(leer(path.join(os.homedir(), "starseed", archivo))) || {};
    } catch {
      return {};
    }
  };
  const { movil } = de("red.json");
  const d = de("datos-moviles.json");
  if (typeof movil !== "boolean" && typeof d.en !== "number") return null;
  const numero = (x) => (Number.isFinite(x) && x >= 0 ? x : null);
  const tramos = Array.isArray(d.tramos) ? d.tramos.filter((t) => Array.isArray(t) && t.length === 3 && t.every((x) => numero(x) !== null)).slice(-400) : null;
  return {
    movil: typeof movil === "boolean" ? movil : null,
    encendidos: typeof d.encendidos === "boolean" ? d.encendidos : null,
    en: numero(d.en),
    arranque: numero(d.arranque),
    aparato: numero(d.aparato),
    tramos,
  };
}

// VPN1223A · Nombres que ponen a su interfaz las VPN corrientes. En macOS todas usan `utun`, y el sistema también las suyas (sin IPv4).
const NOMBRE_TUNEL = /^(u?tun|tap|wg|wt\d|tailscale|zt|zerotier|nordlynx|proton|mullvad|ipsec|vti|gpd|cscotun|cloudflarewarp|nebula)/i;
const ADAPTADOR_TUNEL = /TAP-|Wintun|WireGuard|OpenVPN|Tailscale|ZeroTier|NordLynx|Proton|Mullvad|AnyConnect|PANGP|Fortinet|WARP|\bVPN\b/i;

/**
 * VPN1223A · ¿Hay una VPN encendida en esta máquina? `salida`: internet sale por ella (true / false / null si el sistema no
 * lo dice). `privada`: hay una red privada (Tailscale, WireGuard entre nodos…) aunque internet no vaya por ahí.
 * Se pregunta por dónde se llega a una dirección de fuera y no por la ruta por defecto: WireGuard y OpenVPN la dejan como
 * estaba y añaden las suyas. Android lo escribe la app (`red.json`). Un módem también usa `ppp`: ahí no se afirma nada.
 */
async function vpnActiva(so = process.platform, correrUna = correr, leer = (r) => fs.readFileSync(r, "utf8"), interfaces = () => os.networkInterfaces()) {
  const ejecutar = async (programa, args) => (await correrUna(programa, args)) || correrUna(programa, args);
  if (so === "android") {
    try {
      const v = JSON.parse(leer(path.join(os.homedir(), "starseed", "red.json"))).vpn;
      return { salida: typeof v === "boolean" ? v : null, privada: false };
    } catch {
      return { salida: null, privada: false };
    }
  }
  const hayPrivada = (menos) => Object.entries(interfaces() || {}).some(([n, l]) => n !== menos && NOMBRE_TUNEL.test(n) && (l || []).some((i) => (i.family === "IPv4" || i.family === 4) && !i.internal));
  if (so === "win32") {
    const orden = "$i=(Find-NetRoute -RemoteIPAddress 1.1.1.1 -ErrorAction Stop | Select-Object -First 1).InterfaceIndex; [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() | ForEach-Object { try { if($_.GetIPProperties().GetIPv4Properties().Index -eq $i){ [string][int]$_.NetworkInterfaceType+'|'+$_.Name+'|'+$_.Description } } catch {} }";
    const [tipo, nombre, texto] = ((await ejecutar("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", orden])).trim().split(/\r?\n/)[0] || "").split("|");
    if (!tipo) return { salida: null, privada: hayPrivada() };
    const tunel = tipo === "53" || tipo === "131" || NOMBRE_TUNEL.test(nombre || "") || ADAPTADOR_TUNEL.test(texto || "");
    return { salida: tunel ? true : tipo === "23" ? null : false, privada: hayPrivada(nombre) };
  }
  let dev = "";
  if (so === "linux") dev = ((await ejecutar("ip", ["-4", "route", "get", "1.1.1.1"])).match(/ dev (\S+)/) || [])[1] || "";
  else if (so === "darwin") dev = ((await ejecutar("route", ["-n", "get", "1.1.1.1"])).match(/interface: (\S+)/) || [])[1] || "";
  if (!dev) return { salida: null, privada: hayPrivada() };
  let tunel = NOMBRE_TUNEL.test(dev);
  if (!tunel && so === "linux") {
    // Con otro nombre, el núcleo dice si es un túnel de programa o de WireGuard.
    const hay = (archivo, marca) => { try { return marca.test(leer(`/sys/class/net/${dev}/${archivo}`)); } catch { return false; } };
    tunel = hay("tun_flags", /./) || hay("uevent", /DEVTYPE=wireguard/);
  }
  return { salida: tunel ? true : /^ppp/.test(dev) ? null : false, privada: hayPrivada(dev) };
}

// INT1222-C · Lo mismo que emite cualquier nodo (deploy/internet-gratuito/nodo-linux.sh): por eso basta con mirar la dirección propia.
const WIFI_GRATUITO = { nombre: "StarSeed Internet Libre", puerta: "10.83.0.1", red: /^10\.83\./ };

/** Una petición al portal del nodo: solo a su dirección fija, sin seguir desvíos y con tope de tamaño. `null` si no contesta bien. */
function pedirPortal(metodo, ruta, cuerpo = "", { host = WIFI_GRATUITO.puerta, port = 80 } = {}) {
  return new Promise((res) => {
    const pet = http.request({ host, port, path: ruta, method: metodo, agent: false, timeout: 5000, headers: { host: WIFI_GRATUITO.puerta, "content-type": "application/json", "content-length": Buffer.byteLength(cuerpo) } }, (r) => {
      let t = "";
      r.setEncoding("utf8");
      r.on("data", (x) => { t += x; if (t.length > 8192) pet.destroy(); });
      r.on("end", () => { try { res(JSON.parse(t)); } catch { res(null); } });
      r.on("error", () => res(null));
    });
    pet.on("timeout", () => pet.destroy());
    pet.on("error", () => res(null));
    pet.on("close", () => res(null));
    pet.end(cuerpo);
  });
}

/**
 * INT1222-C · Si este aparato está en el Wi-Fi gratuito de StarSeed, demuestra que tiene la app y entra sin ventana.
 * «fuera» = no es esa red · «dentro» = con paso · «no» = el nodo no lo deja ahora. La clave es nueva en cada entrada:
 * los nodos comprueban que hay una app, no pueden seguir a nadie de un sitio a otro.
 */
async function entrarWifiGratuito(interfaces = os.networkInterfaces, pedir = pedirPortal) {
  const mias = Object.values(interfaces()).flat().map((i) => String((i && i.address) || ""));
  if (!mias.some((ip) => WIFI_GRATUITO.red.test(ip)) || mias.includes(WIFI_GRATUITO.puerta)) return "fuera";
  const c = await pedir("GET", "/api/captivo");
  if (!c || typeof c.captive !== "boolean") return "fuera"; // otra red con las mismas direcciones
  if (!c.captive && c.starseed !== "invitado") return "dentro";
  const siNo = c.captive ? "no" : "dentro"; // ya navegaba sin la app: solo se queda sin la capacidad de más
  const r = await pedir("GET", "/instalado/reto");
  if (!r || !/^[\w-]{20,64}$/.test(r.reto) || !/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i.test(r.mac)) return siNo;
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const firma = crypto.sign(null, Buffer.from(`starseed-internet-gratuito|${r.reto}|${r.mac}`), privateKey).toString("base64");
  const f = await pedir("POST", "/instalado", JSON.stringify({ reto: r.reto, clave: publicKey.export({ format: "der", type: "spki" }).toString("base64"), firma }));
  return f && f.ok === true ? "dentro" : siNo;
}

/** INT1222-C · Linux: guarda (o quita) el Wi-Fi gratuito para que se conecte solo, siempre por detrás de cualquier otro. */
async function recordarWifiGratuito(activo, ejecutar = correr) {
  const n = WIFI_GRATUITO.nombre;
  const guardadas = (await ejecutar("nmcli", ["-g", "NAME", "connection", "show"])).split("\n").map((l) => l.trim());
  const esta = guardadas.includes(n);
  if (activo && !esta && guardadas.some(Boolean)) await ejecutar("nmcli", ["connection", "add", "type", "wifi", "ifname", "*", "con-name", n, "ssid", n, "connection.autoconnect", "yes", "connection.autoconnect-priority", "-100"]);
  if (!activo && esta) await ejecutar("nmcli", ["connection", "delete", "id", n]);
}

/** «valid interface combinations» de `iw`: ¿una misma antena puede ser cliente y punto de acceso a la vez? */
function recibeYEmite(info) {
  return (info.split("valid interface combinations:")[1] || "").split(/\n\s*\* (?=#\{)/).slice(1).some((c) => {
    if (Number((c.match(/total <= (\d+)/) || [])[1] || 1) < 2) return false;
    const grupos = [...c.matchAll(/#\{([^}]*)\} <= (\d+)/g)].map((m) => ({ tipos: m[1].split(",").map((x) => x.trim()), max: Number(m[2]) }));
    return grupos.some((r) => r.tipos.includes("managed") && grupos.some((e) => e.tipos.includes("AP") && (r !== e || r.max >= 2)));
  });
}

/** ¿Esta dirección interna está dentro de la concesión? Solo IPv4 y solo rangos concedibles. */
function dentroDeConcesion(ip, c, subredes) {
  const v4 = v4De(ip);
  if (!c || !v4 || !concedible(v4)) return false;
  const rangos = [...(c.cidrs || [])];
  if (c.subredes) rangos.push(...subredes());
  return rangos.some((r) => enCidr(v4, r));
}

/**
 * Resuelve y valida un destino. Devuelve { ip, familia } o lanza Error(motivo).
 * `concedido`: null (solo públicas) o { hosts, cidrs, puertos, subredes }. (`true` queda solo como atajo de pruebas internas.)
 */
async function resolverSeguro(host, concedido, lookup, subredes) {
  const h = String(host || "").toLowerCase().replace(/\.$/, "");
  if (!h || h.length > 253 || /[\s/@\\?#]/.test(h)) throw new Error("destino-no-valido");
  const libre = concedido === true;
  const c = concedido && typeof concedido === "object" ? concedido : null;
  const nombreConcedido = !!c && (net.isIP(h) || (c.hosts || []).map((x) => String(x).toLowerCase()).includes(h));
  if (!libre && (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) && !nombreConcedido) throw new Error("destino-interno");
  let direcciones;
  if (net.isIP(h)) direcciones = [{ address: h, family: net.isIPv6(h) ? 6 : 4 }];
  else {
    try {
      direcciones = await (lookup || dns.promises.lookup)(h, { all: true, verbatim: true });
    } catch {
      throw new Error("no-resuelve");
    }
  }
  if (!direcciones || !direcciones.length) throw new Error("no-resuelve");
  // Si CUALQUIERA de las direcciones es interna y no está en la concesión se rechaza todo (DNS que mezcla públicas y privadas,
  // o un nombre público que de pronto resuelve a 127.0.0.1 / 169.254.169.254 / otra máquina de la LAN).
  if (!libre) {
    for (const d of direcciones) {
      if (!ipInterna(d.address)) continue;
      if (!(nombreConcedido && dentroDeConcesion(d.address, c, subredes || subredesLocales))) throw new Error("destino-interno");
    }
  }
  return { ip: direcciones[0].address, familia: direcciones[0].family, todas: direcciones.map((d) => d.address) };
}

/** Sanea la concesión que llega de la página: listas cortas de texto/números, nada más. */
function concesionLimpia(x) {
  if (!x || typeof x !== "object") return null;
  const lista = (v, max, f) => (Array.isArray(v) ? v.filter(f).slice(0, max) : []);
  return {
    hosts: lista(x.hosts, 16, (h) => typeof h === "string" && h.length <= 253).map((h) => h.toLowerCase()),
    cidrs: lista(x.cidrs, 8, (c) => typeof c === "string" && /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(c)),
    puertos: lista(x.puertos, 8, (p) => Number.isInteger(p) && p > 0 && p < 65536),
    subredes: x.subredes === true,
  };
}

function crearPuertaLocal(opts) {
  const o = opts || {};
  const log = o.log || (() => {});
  const lookup = o.lookup;
  const conectar = o.conectar || ((puerto, ip, alListo) => net.connect({ host: ip, port: puerto }, alListo));
  const tlsOpciones = o.tlsOpciones || {};
  /** @type {Map<string, any>} */
  const tuberias = new Map();
  // PTA1110A · Caché de DNS de la puerta (60 s): la segunda petición al mismo sitio no espera al resolutor. Las direcciones
  // cacheadas se vuelven a validar en CADA uso (`resolverSeguro`), así que no abre ninguna vía de «DNS rebinding».
  const cacheDns = new Map();
  const lookupConCache = async (h, op) => {
    const c = cacheDns.get(h);
    if (c && Date.now() - c.t < TTL_DNS_MS) return c.d;
    const d = await (lookup || dns.promises.lookup)(h, op);
    if (cacheDns.size >= 256) cacheDns.delete(cacheDns.keys().next().value);
    cacheDns.set(h, { t: Date.now(), d });
    return d;
  };
  let cacheIa = { t: 0, puertos: [] };
  const pendientes = []; // tuberías de ENTRADA por abrir
  let esperaPendientes = null;
  let seq = 0;
  let servidorProxy = null;
  let puertoProxy = 0;
  let activo = false;
  let hayPagina = 0; // última vez (ms) que la página preguntó por `pendientes`
  let ultimaDeInternet = 0; // INT1222-AC · última vez (ms) que llegó algo de internet por una salida prestada

  const nuevoId = () => `t${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  /* ── Tuberías ── */
  function crearTuberia(rol, host, puerto) {
    if (tuberias.size >= MAX_TUBERIAS) throw new Error("ocupada");
    const t = {
      id: nuevoId(), rol, host, puerto, aPagina: [], espera: null, cerrada: false, motivo: "", ultimo: Date.now(),
      escribir: null, destruir: null, abierta: rol === "salida", alAbrir: null,
    };
    tuberias.set(t.id, t);
    return t;
  }
  function empujar(t, buf, cb) {
    t.aPagina.push({ buf, cb });
    t.ultimo = Date.now();
    if (t.espera) {
      const e = t.espera;
      t.espera = null;
      e();
    }
  }
  function cerrarTuberia(t, motivo) {
    if (t.cerrada) return;
    t.cerrada = true;
    t.motivo = motivo || "fin";
    if (t.alAbrir) t.alAbrir({ ok: false, m: t.motivo });
    try {
      t.destruir && t.destruir();
    } catch {}
    if (t.espera) {
      const e = t.espera;
      t.espera = null;
      e();
    }
    // Se borra cuando la página ya leyó el cierre o tras un rato.
    setTimeout(() => tuberias.delete(t.id), 30_000).unref();
  }
  function tomar(t) {
    const partes = [];
    let n = 0;
    while (t.aPagina.length && n < TROZO_LECTURA) {
      const e = t.aPagina[0];
      const sobra = TROZO_LECTURA - n;
      if (e.buf.length > sobra) {
        partes.push(e.buf.subarray(0, sobra));
        e.buf = e.buf.subarray(sobra);
        n += sobra;
        break;
      }
      partes.push(e.buf);
      n += e.buf.length;
      t.aPagina.shift();
      if (e.cb) e.cb();
    }
    return Buffer.concat(partes);
  }

  /** SALIDA: socket TCP real, tras validar el destino. */
  async function abrirSalida(host, puerto, concedido) {
    // La política de puertos es de la página (ajustes); aquí solo se exige un puerto válido (y 443 por defecto en `fetch`).
    if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) throw new Error("puerto-no-permitido");
    // PTA1108C: lo privado exige una concesión CON ese puerto; nunca un puerto cualquiera.
    if (concedido && typeof concedido === "object" && !(Array.isArray(concedido.puertos) && concedido.puertos.includes(puerto))) throw new Error("puerto-no-permitido");
    // VPN1223B · Si la persona quiso, el internet que se presta sale por su VPN (nombres incluidos). Lo privado, nunca.
    const tv = vpn && !concedido ? await vpn.tunelPrestado() : null;
    const { ip, todas } = await resolverSeguro(host, concedido, tv ? (h) => tv.nombres(h) : lookupConCache, o.subredes);
    const abrir = tv && tv.cubre(ip) ? (p, d, cb) => tv.conectar(d, p).once("connect", cb) : conectar;
    const t = crearTuberia("salida", host, puerto);
    await new Promise((res, rej) => {
      let s = null;
      const plazo = setTimeout(() => {
        // PTA1110A: fallo rápido y con motivo (antes esperaba al tiempo del sistema, minutos)
        cerrarTuberia(t, "socket:plazo");
        rej(new Error("plazo"));
      }, o.plazoConectarMs || PLAZO_CONECTAR_MS);
      plazo.unref && plazo.unref();
      s = abrir(puerto, ip, () => {
        clearTimeout(plazo);
        // Segunda comprobación con la dirección REAL del socket: debe ser una de las ya validadas.
        const r = s && s.remoteAddress;
        if (r && !todas.includes(r) && !todas.includes(String(r).replace(/^::ffff:/, ""))) {
          cerrarTuberia(t, "socket:destino");
          return rej(new Error("destino-interno"));
        }
        res();
      });
      t.escribir = (b) => new Promise((r) => (s.write(b) ? r() : s.once("drain", r)));
      t.destruir = () => s.destroy();
      t.acabar = () => s.end(); // INT1222-L
      s.setNoDelay && s.setNoDelay(true);
      s.setKeepAlive && s.setKeepAlive(true, 30_000); // PTA1110A
      s.setTimeout && s.setTimeout(INACTIVA_MS, () => cerrarTuberia(t, "inactivo"));
      s.on("data", (b) => {
        if (!concedido) ultimaDeInternet = Date.now(); // INT1222-AC
        if (t.cerrada) return void s.pause(); // INT1222-K: ya no lo quiere nadie; sin leer, el sitio deja de mandar
        empujar(t, b);
        // Contrapresión: si la página no lee, se pausa el socket.
        if (t.aPagina.length > 32 && s.pause) {
          s.pause();
          t.reanudar = () => s.resume();
        }
      });
      s.on("error", (e) => {
        clearTimeout(plazo);
        const cod = String((e && e.code) || "error");
        cerrarTuberia(t, "socket:" + cod.slice(0, 24));
        // PTA1110A: motivos que la página y el usuario entienden
        rej(new Error(cod === "ECONNREFUSED" ? "rechazada" : cod === "ENETUNREACH" || cod === "EHOSTUNREACH" ? "inalcanzable" : cod === "ETIMEDOUT" ? "plazo" : "no-conecta"));
      });
      s.on("close", () => cerrarTuberia(t, "fin"));
    }).catch((e) => {
      tuberias.delete(t.id);
      throw e;
    });
    return t;
  }

  /** ENTRADA: un Duplex que la página rellena/vacía a través de la malla. */
  /** LAB1221 · el token de la sesión de prueba de la página (o null): viaja con la tubería para que solo ESA petición tome su ruta. */
  const tokenPrueba = (x) => (typeof x === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(x) ? x : null);

  function abrirEntrada(host, puerto, prueba = null, trozo = false) {
    const t = crearTuberia("entrada", host, puerto);
    const dup = new Duplex({
      write(chunk, _e, cb) {
        empujar(t, Buffer.from(chunk), () => cb());
      },
      read() {},
      destroy(err, cb) {
        cerrarTuberia(t, err ? "error" : "fin");
        cb(err);
      },
    });
    // PTA1110A: http.request (con o sin agente) llama a estos métodos de net.Socket.
    dup.setTimeout = () => dup;
    dup.setNoDelay = () => dup;
    dup.setKeepAlive = () => dup;
    dup.ref = () => dup;
    dup.unref = () => dup;
    t.escribir = async (b) => {
      dup.push(b);
    };
    t.destruir = () => dup.destroy();
    t.acabar = () => dup.push(null);
    const abierto = new Promise((res) => {
      t.alAbrir = res;
      setTimeout(() => res({ ok: false, m: "sin-respuesta" }), PLAZO_ABRIR_MS).unref();
    });
    pendientes.push({ id: t.id, host, port: puerto, ...(prueba ? { prueba } : {}), ...(trozo ? { trozo } : {}) });
    if (esperaPendientes) {
      const e = esperaPendientes;
      esperaPendientes = null;
      e();
    }
    return { t, dup, abierto: abierto.then((r) => (r.ok ? r : (cerrarTuberia(t, r.m), r))) };
  }

  /* ── VPN1223B · Por dónde sale cada conexión del navegador ── */
  let proxyMalla = false;
  const enCurso = new Set(); // { host, puerto, via, cortar }
  /** Al apagarse la VPN, el navegador tarda un poco en enterarse: hasta entonces el proxy sigue y va directo. */
  const GRACIA_PROXY_MS = 20_000;
  let gracia = null;
  const proxyAbierto = () => Boolean(gracia) || (activo && hayPaginaViva()) || Boolean(vpn && vpn.llevaNavegador());
  const directa = (host, puerto) => (o.directa || ((h, p) => net.connect({ host: h, port: p })))(host, puerto);
  const alConectar = (s) => new Promise((res, rej) => { s.once("connect", () => { s.removeListener("error", rej); res(s); }); s.once("error", rej); });
  const motivoDe = (e) => {
    const c = String((e && e.code) || "");
    return e && /^[a-z-]{3,30}$/.test(e.message) ? e.message : c === "ECONNREFUSED" ? "rechazada" : c === "ENOTFOUND" ? "no-resuelve" : c === "ETIMEDOUT" ? "plazo" : "no-conecta";
  };

  /** Devuelve `{ s, via }` con la conexión abierta, o lanza Error(motivo). Sin VPN encendida, todo es como siempre: por la malla. */
  async function abrirCamino(host, puerto) {
    let via = "malla";
    if (vpn && vpn.llevaNavegador()) {
      const d = vpn.via(host, puerto);
      via = d.via;
      if (via === "bloquear") throw new Error("bloqueado");
      if (via === "vpn" && activo) {
        // Sin internet propio no hay VPN que valga: o por una neurona vecina, o nada.
        if (vpn.sinInternet() === "cortar" && d.motivo !== "starseed") throw new Error("vpn-sin-internet");
        via = "malla";
      }
      if (via === "vpn") {
        try {
          const s = await vpn.porVpn(host, puerto, d.perfil);
          if (s) return { s, via };
        } catch (e) {
          if (!e || e.message !== "vpn-caida") throw new Error(motivoDe(e));
          // El corte solo alcanza a lo que iba por la VPN. A StarSeed (mensajes, sincronización) no lo corta nunca.
          if (vpn.corte() && d.motivo !== "starseed") throw e;
        }
        via = "directo";
      }
      if (via === "directo" && !activo) return { s: await alConectar(directa(host, puerto)).catch((e) => { throw new Error(motivoDe(e)); }), via };
    }
    if (via === "malla" && gracia && !activo) return { s: await alConectar(directa(host, puerto)).catch((e) => { throw new Error(motivoDe(e)); }), via: "directo" };
    if (!hayPaginaViva()) throw new Error("sin-salida");
    const { t, dup, abierto } = abrirEntrada(host, puerto);
    const r = await abierto;
    if (!r.ok) throw new Error(String(r.m || "rechazada"));
    dup.on("close", () => cerrarTuberia(t, "fin"));
    return { s: dup, via: "malla" };
  }
  /** Une el navegador con la conexión abierta y lo recuerda, por si la VPN se enciende o se apaga a mitad. */
  function unir(socket, { s, via }, host, puerto) {
    const e = { host, puerto, via, cortar: () => { socket.destroy(); s.destroy(); } };
    enCurso.add(e);
    s.on("error", () => socket.destroy());
    socket.pipe(s);
    s.pipe(socket);
    socket.on("close", () => { enCurso.delete(e); s.destroy(); });
    s.on("close", () => socket.destroy());
  }
  const fallo502 = (socket, e) => socket.end("HTTP/1.1 502 Puerta\r\nconnection: close\r\nx-puerta-motivo: " + String((e && e.message) || "error").replace(/[^\w:-]/g, "").slice(0, 40) + "\r\n\r\n");
  /** Al cambiar la VPN: el proxy abierto si hace falta, y se corta solo lo que ahora debe ir por otro sitio. */
  async function alCambiarVpn() {
    const lleva = vpn.llevaNavegador();
    for (const e of enCurso) {
      const via = lleva ? vpn.via(e.host, e.puerto, false).via : "directo";
      if (e.via !== "malla" && e.via !== via) e.cortar();
    }
    if (lleva !== llevaba && agentePlano) { agentePlano.destroy(); agentePlano = null; }
    const seApaga = llevaba && !lleva;
    llevaba = lleva;
    if (lleva) { clearTimeout(gracia); gracia = null; }
    if (proxyMalla || lleva) return void (await arrancarProxy());
    if (seApaga) {
      gracia = setTimeout(() => { gracia = null; if (!proxyMalla && !vpn.llevaNavegador()) pararProxy(); }, GRACIA_PROXY_MS);
      gracia.unref();
    } else if (!gracia) pararProxy();
  }
  let llevaba = false;
  let cambioVpn = Promise.resolve();
  let abriendoProxy = null;

  /* ── Proxy HTTP en 127.0.0.1 (CONNECT y HTTP simple) ── */
  function arrancarProxy() {
    if (abriendoProxy) return abriendoProxy; // dos avisos seguidos no abren dos
    return (abriendoProxy = new Promise((res, rej) => {
      const srv = (servidorProxy = http.createServer((req, resp) => {
        if (!proxyAbierto()) {
          resp.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
          return resp.end("Sin salida por la malla ahora mismo.");
        }
        let u;
        try {
          u = new URL(req.url);
        } catch {
          resp.writeHead(400);
          return resp.end();
        }
        if (u.protocol !== "http:") {
          resp.writeHead(501);
          return resp.end("Solo CONNECT para https.");
        }
        const puerto = Number(u.port || 80);
        const cab = { ...req.headers };
        delete cab["proxy-connection"];
        delete cab["proxy-authorization"];
        // PTA1110A · HTTP plano con reutilización de túneles (keep-alive): un túnel por host:puerto, no uno por petición.
        const pet = http.request({ agent: agenteHttp(), host: u.hostname, port: puerto, method: req.method, path: u.pathname + u.search, headers: cab }, (rr) => {
          resp.writeHead(rr.statusCode || 502, rr.headers);
          rr.pipe(resp);
        });
        pet.on("error", (e) => {
          if (!resp.headersSent) {
            resp.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
            if (e && e.message === "vpn-caida") return resp.end("Tu VPN no contesta y tienes puesto cortar si cae. Se cambia en Señales › VPN.");
            resp.end("La puerta no pudo abrir el túnel: " + String((e && e.message) || "error").replace(/^puerta: /, "").slice(0, 40));
          } else resp.destroy();
        });
        req.pipe(pet);
      }));
      // PTA1110A · WebSocket sin TLS (ws://) con una petición GET + Upgrade al proxy: túnel crudo, bytes tal cual. (wss:// y los
      // ws:// que el navegador manda por CONNECT ya pasaban por el CONNECT de abajo.)
      srv.on("upgrade", (req, socket, cabeza) => {
        socket.on("error", () => socket.destroy());
        let u;
        try {
          u = new URL(req.url);
        } catch {
          return socket.end("HTTP/1.1 400 Peticion\r\nconnection: close\r\n\r\n");
        }
        if (!proxyAbierto() || (u.protocol !== "http:" && u.protocol !== "ws:")) return socket.end("HTTP/1.1 503 Sin salida\r\nconnection: close\r\n\r\n");
        const puerto = Number(u.port || 80);
        abrirCamino(u.hostname.replace(/^\[|\]$/g, ""), puerto).then((c) => {
          let cab = req.method + " " + u.pathname + u.search + " HTTP/1.1\r\n";
          for (let i = 0; i < req.rawHeaders.length; i += 2) {
            const k = req.rawHeaders[i];
            if (!/^proxy-/i.test(k)) cab += k + ": " + req.rawHeaders[i + 1] + "\r\n";
          }
          c.s.write(cab + "\r\n");
          if (cabeza && cabeza.length) c.s.write(cabeza);
          unir(socket, c, u.hostname, puerto);
        }).catch((e) => fallo502(socket, e));
      });
      srv.on("connect", (req, socket, cabeza) => {
        socket.on("error", () => socket.destroy());
        const m = /^([^:]+|\[[^\]]+\]):(\d{1,5})$/.exec(String(req.url || ""));
        if (!proxyAbierto() || !m) {
          socket.end("HTTP/1.1 " + (m ? "503" : "400") + " Sin salida\r\nconnection: close\r\n\r\n");
          return;
        }
        const host = m[1].replace(/^\[|\]$/g, "");
        const puerto = Number(m[2]);
        abrirCamino(host, puerto).then((c) => {
          if (socket.destroyed) return c.s.destroy();
          socket.write("HTTP/1.1 200 Conectado\r\n\r\n");
          if (cabeza && cabeza.length) c.s.write(cabeza);
          unir(socket, c, host, puerto);
        }).catch((e) => fallo502(socket, e));
      });
      srv.on("error", (e) => { if (servidorProxy === srv) pararProxy(); rej(e); });
      srv.listen(0, "127.0.0.1", () => {
        if (servidorProxy === srv) puertoProxy = srv.address().port;
        res(puertoProxy);
      });
    }));
  }
  function pararProxy() {
    if (servidorProxy) {
      try {
        servidorProxy.close();
        servidorProxy.closeAllConnections && servidorProxy.closeAllConnections();
      } catch {}
    }
    servidorProxy = abriendoProxy = null;
    puertoProxy = 0;
  }
  const hayPaginaViva = () => Date.now() - hayPagina < ESPERA_LARGA_MS + 8_000;

  /* ── fetch con TLS de punta a punta ── */
  const SALTAR = new Set(["host", "connection", "content-length", "accept-encoding", "transfer-encoding", "keep-alive", "upgrade", "te", "trailer", "cookie", "proxy-authorization", "origin", "referer", "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest"]);
  async function hacerFetch(req, resp, cuerpo) {
    let p;
    try {
      p = JSON.parse(decodeURIComponent(String(req.headers["x-puerta-peticion"] || "")));
    } catch {
      return json(resp, 400, { error: "peticion-no-valida" });
    }
    let u;
    try {
      u = new URL(p.url);
    } catch {
      return json(resp, 400, { error: "url-no-valida" });
    }
    // PTA1108C: un puerto distinto de 443 solo si la página lo pide por una capa (la puerta de la malla lo vuelve a comprobar).
    // PTA1110A: también http:// y los puertos de la web corriente; cualquier otro solo si la página lo aprobó (`capa` o `puertoAprobado`) y la puerta lo vuelve a comprobar.
    const plano = u.protocol === "http:";
    const puertoFetch = Number(u.port || (plano ? 80 : 443));
    const aprobado = p.capa === true || p.puertoAprobado === true;
    if ((u.protocol !== "https:" && !plano) || u.username || u.password || !Number.isInteger(puertoFetch) || puertoFetch < 1 || puertoFetch > 65535 || (!PUERTOS_WEB.includes(puertoFetch) && !o.permitirPuertoFetch && !aprobado)) return json(resp, 400, { error: "url-no-valida" });
    const metodo = String(p.metodo || "GET").toUpperCase();
    if (!/^[A-Z]{3,7}$/.test(metodo)) return json(resp, 400, { error: "metodo-no-valido" });
    // LAB1220D · prueba de internet compartido: la página la pide con `prueba: true` y SOLO a la lista cerrada de su
    // propio OS (GET https al puerto 443). Sale por la malla aunque esta neurona tenga salida propia (modo malla apagado);
    // nada más cambia de ruta.
    // LAB1221 · la marca es el token de la sesión de prueba (o `true`, la forma antigua, que no fija ruta en la página).
    const token = tokenPrueba(p.prueba);
    const pruebaPropia = (p.prueba === true || token !== null) && !plano && puertoFetch === 443 && metodo === "GET" && HOSTS_PRUEBA_INTERNET.has(u.hostname.toLowerCase());
    if ((!activo && !pruebaPropia) || !hayPaginaViva()) return json(resp, 503, { error: "sin-pagina" });
    const cab = { host: u.host, "accept-encoding": "identity", connection: "close" };
    for (const [k, v] of Array.isArray(p.cabeceras) ? p.cabeceras : []) {
      const kk = String(k).toLowerCase();
      if (!SALTAR.has(kk) && /^[a-z0-9-]{1,64}$/.test(kk)) cab[kk] = String(v).slice(0, 4096);
    }
    if (cuerpo && cuerpo.length) cab["content-length"] = String(cuerpo.length);
    let e;
    try {
      e = abrirEntrada(u.hostname, puertoFetch, pruebaPropia ? token : null, p.trozo === true);
    } catch (x) {
      return json(resp, 503, { error: String(x.message) });
    }
    // INT1222-K · Quien pidió se fue: sin esto la vecina seguía bajando (y gastando su internet) hasta el final.
    resp.on("close", () => resp.writableEnded || cerrarTuberia(e.t, "cancelada"));
    const r = await e.abierto;
    if (!r.ok) return resp.destroyed ? undefined : json(resp, 502, { error: r.m });
    const sock = plano ? e.dup : tls.connect({ ...tlsOpciones, socket: e.dup, servername: net.isIP(u.hostname) ? undefined : u.hostname });
    sock.on("error", () => cerrarTuberia(e.t, "tls"));
    const pet = (plano ? http : https).request({ createConnection: () => sock, method: metodo, path: u.pathname + u.search, headers: cab }, (rr) => {
      const cabs = [];
      for (const [k, v] of Object.entries(rr.headers)) if (!["content-encoding", "transfer-encoding", "connection", "keep-alive"].includes(k)) cabs.push([k, Array.isArray(v) ? v.join(", ") : String(v)]);
      resp.writeHead(200, {
        "x-puerta-respuesta": encodeURIComponent(JSON.stringify({ status: rr.statusCode, statusText: rr.statusMessage || "", cabeceras: cabs })),
        "content-type": "application/octet-stream",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      });
      rr.on("data", (b) => {
        resp.write(b);
        // El tope es de lo que espera a que la página lo recoja: contar el total cortaba todo archivo de más de 64 MB.
        if (resp.writableLength > MAX_CUERPO_FETCH * 8) {
          rr.destroy();
          resp.destroy();
        }
      });
      rr.on("end", () => {
        resp.end();
        cerrarTuberia(e.t, "fin");
      });
      rr.on("error", () => resp.destroy());
    });
    pet.setTimeout(30_000, () => pet.destroy(new Error("plazo")));
    pet.on("error", () => {
      if (!resp.headersSent) json(resp, 502, { error: "tls-o-red" });
      else resp.destroy();
      cerrarTuberia(e.t, "error");
    });
    pet.end(cuerpo && cuerpo.length ? cuerpo : undefined);
  }

  /* ── HTTP hacia la página ── */
  function json(resp, codigo, cuerpo) {
    const s = JSON.stringify(cuerpo);
    resp.writeHead(codigo, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(s), "cache-control": "no-store", "x-content-type-options": "nosniff" });
    resp.end(s);
  }
  function leerCuerpo(req, tope) {
    return new Promise((res, rej) => {
      const partes = [];
      let n = 0;
      req.on("data", (b) => {
        n += b.length;
        if (n > tope) {
          rej(new Error("cuerpo-grande"));
          req.destroy();
          return;
        }
        partes.push(b);
      });
      req.on("end", () => res(Buffer.concat(partes)));
      req.on("error", rej);
    });
  }

  // INT1222-E · La página pregunta cada pocos segundos; en Windows cada lectura abre un PowerShell.
  // INT1222-P · Un «no se sabe» caduca antes: mientras dura, esta neurona no ofrece internet.
  // INT1222-AE · En Android es leer un archivo que la app reescribe al cambiar de red: casi no se guarda, para dejar de
  // compartir en cuanto el teléfono pasa a datos móviles.
  const enWindows = process.platform === "win32";
  const duraMedida = enWindows ? 60_000 : process.platform === "android" ? 1_000 : 15_000;
  let medida = { en: -Infinity, dura: 0, valor: Promise.resolve(null) };
  let otraVpn = { en: -Infinity, valor: null }; // VPN1223A
  const vpnReciente = () => {
    if (Date.now() - otraVpn.en > (enWindows ? 60_000 : 15_000)) otraVpn = { en: Date.now(), valor: (o.vpnActiva || vpnActiva)().catch(() => ({ salida: null, privada: false })) };
    return otraVpn.valor;
  };
  const medidaReciente = () => {
    if (Date.now() - medida.en > medida.dura) {
      const esta = { en: Date.now(), dura: duraMedida, valor: null };
      esta.valor = (o.conexionMedida || conexionMedida)().catch(() => null).then((v) => {
        if (v === null) esta.dura = Math.min(duraMedida, enWindows ? 20_000 : 5_000);
        return v;
      });
      medida = esta;
    }
    return medida.valor;
  };

  // INT1222-C · Encendido por la página solo con los términos aceptados. En Android lo hace la app nativa: con datos
  // móviles puestos, lo que sale de Node no va por el Wi-Fi. La página solo deja dicho si está permitido.
  const gratuito = { activo: null, estado: null, reloj: null, enCurso: false };
  async function vueltaGratuito() {
    if (gratuito.enCurso) return;
    gratuito.enCurso = true;
    try {
      const antes = gratuito.estado;
      gratuito.estado = await (o.entrarWifiGratuito || entrarWifiGratuito)();
      // Que el sistema se entere ya de que hay paso y cierre su propia ventana.
      if (process.platform === "linux" && gratuito.estado === "dentro" && antes !== "dentro") await correr("nmcli", ["networking", "connectivity", "check"]);
    } catch { gratuito.estado = null; } finally { gratuito.enCurso = false; }
  }
  function ponerGratuito(activo) {
    const cambia = gratuito.activo !== activo;
    gratuito.activo = activo;
    if (process.platform === "android") {
      const dir = path.join(os.homedir(), "starseed");
      try {
        if (cambia) { fs.writeFileSync(path.join(dir, "gratuito.json.tmp"), JSON.stringify({ activo })); fs.renameSync(path.join(dir, "gratuito.json.tmp"), path.join(dir, "gratuito.json")); }
        gratuito.estado = JSON.parse(fs.readFileSync(path.join(dir, "wifi-gratuito.json"), "utf8")).estado || null;
      } catch { gratuito.estado = null; }
      return;
    }
    if (!cambia) return;
    if (process.platform === "linux" && !o.entrarWifiGratuito) void recordarWifiGratuito(activo).catch(() => undefined);
    clearInterval(gratuito.reloj);
    gratuito.estado = null;
    if (!activo) return;
    gratuito.reloj = setInterval(vueltaGratuito, 10_000);
    gratuito.reloj.unref();
    void vueltaGratuito();
  }

  // VPN1223B · Opcional: quien crea la puerta decide si trae VPN (`starseed-arranque.cjs`).
  const vpn = o.crearVpn ? o.crearVpn({ medida: medidaReciente, otraVpn: vpnReciente, alCambiar: () => { cambioVpn = alCambiarVpn().catch(() => undefined); } }) : null;
  if (vpn) setImmediate(() => vpn.arrancar());

  async function manejar(req, resp) {
    const u = new URL(req.url, "http://x");
    const accion = u.pathname.slice(PREFIJO.length);
    if (req.method !== "POST") return json(resp, 405, { error: "solo-post" });
    try {
      if (accion === "modo") {
        const c = JSON.parse((await leerCuerpo(req, 4096)).toString("utf8") || "{}");
        activo = c.activo === true;
        proxyMalla = activo && c.proxy !== false;
        if (proxyMalla) await arrancarProxy();
        if (!activo) {
          if (!(vpn && vpn.llevaNavegador())) pararProxy();
          for (const t of tuberias.values()) if (t.rol === "entrada") cerrarTuberia(t, "modo-apagado");
        }
        return json(resp, 200, { activo, proxy: (activo && puertoProxy) || null });
      }
      if (accion === "estado") return json(resp, 200, { activo, proxy: puertoProxy || null, tuberias: tuberias.size, pagina: hayPaginaViva(), subredes: subredesLocales(o.interfaces).slice(0, 8) /* PTA1108C */, ia: await puertosIaVivos() /* PTA1110A */ });
      if (accion === "antenas") return json(resp, 200, await antenasDelNodo()); // INT1222-I
      if (accion === "cambios-wifi") return json(resp, 200, { cambios: await cambiosWifi() }); // INT1222-AD
      if (accion === "conexion") return json(resp, 200, { medida: await medidaReciente(), moviles: (o.datosMoviles || datosMoviles)() }); // INT1222-E y AA
      if (accion === "vpn") return json(resp, 200, await vpnReciente()); // VPN1223A
      if (accion === "tunel") {
        // VPN1223B · La VPN propia: `{ orden, … }` y siempre se contesta con el estado entero (nunca con una clave).
        const c = JSON.parse((await leerCuerpo(req, 128 * 1024)).toString("utf8") || "{}");
        if (!vpn) return json(resp, 200, { disponible: false });
        try {
          const e = await vpn.orden(c);
          await cambioVpn; // el puerto que se contesta ya escucha
          return json(resp, 200, { ...e, proxy: (vpn.llevaNavegador() && puertoProxy) || null, nombreActivo: vpn.nombreActivo() });
        } catch (e) {
          return json(resp, 200, { ...vpn.estado(), error: e && e.visible ? e.message : "No se pudo hacer." });
        }
      }
      if (accion === "portal") {
        // INT1222-C
        ponerGratuito(JSON.parse((await leerCuerpo(req, 1024)).toString("utf8") || "{}").activo === true);
        return json(resp, 200, { estado: gratuito.activo ? gratuito.estado : null });
      }
      if (accion === "sonda") {
        // PTA1110A · Solo hosts PÚBLICOS (`resolverSeguro` rechaza lo interno) y solo 443/80: es una prueba de salida, no un conector.
        const c = JSON.parse((await leerCuerpo(req, 1024)).toString("utf8") || "{}");
        const pt = Number(c.port || 443);
        if (!PUERTOS_WEB.includes(pt)) return json(resp, 400, { error: "puerto" });
        return json(resp, 200, await sondaPropia(String(c.host || ""), pt));
      }
      if (accion === "tcp") {
        const c = JSON.parse((await leerCuerpo(req, 4096)).toString("utf8") || "{}");
        try {
          // PTA1108C: `permitirPrivadas` ya no existe; solo una concesión explícita de la política de la página.
          const t = await abrirSalida(String(c.host || ""), Number(c.port), concesionLimpia(c.concedido));
          return json(resp, 200, { id: t.id });
        } catch (e) {
          return json(resp, 200, { error: /^[a-z-]{3,30}$/.test(String(e.message)) ? e.message : "no-conecta" });
        }
      }
      if (accion === "pendientes") {
        hayPagina = Date.now();
        if (!pendientes.length) {
          await new Promise((r) => {
            esperaPendientes = r;
            setTimeout(r, ESPERA_LARGA_MS).unref();
          });
          esperaPendientes = null;
          hayPagina = Date.now();
        }
        return json(resp, 200, { tuberias: pendientes.splice(0, 16) });
      }
      if (accion === "fetch") {
        const cuerpo = await leerCuerpo(req, MAX_CUERPO_FETCH);
        return await hacerFetch(req, resp, cuerpo);
      }
      const t = tuberias.get(u.searchParams.get("id") || "");
      if (!t) return json(resp, 404, { error: "no-existe" });
      t.ultimo = Date.now();
      if (accion === "abierto") {
        const c = JSON.parse((await leerCuerpo(req, 1024)).toString("utf8") || "{}");
        if (t.alAbrir) t.alAbrir(c.ok === true ? { ok: true } : { ok: false, m: String(c.m || "rechazada").slice(0, 40) });
        t.alAbrir = null;
        t.abierta = c.ok === true;
        return json(resp, 200, { ok: true });
      }
      if (accion === "leer") {
        if (!t.aPagina.length && !t.cerrada) {
          await new Promise((r) => {
            t.espera = r;
            setTimeout(r, ESPERA_LARGA_MS).unref();
          });
          t.espera = null;
        }
        const b = tomar(t);
        if (t.reanudar && t.aPagina.length < 8) {
          t.reanudar();
          t.reanudar = null;
        }
        const cab = { "content-type": "application/octet-stream", "content-length": b.length, "cache-control": "no-store", "x-content-type-options": "nosniff" };
        if (t.cerrada && !t.aPagina.length) cab["x-puerta-cierre"] = encodeURIComponent(t.motivo || "fin");
        resp.writeHead(b.length || cab["x-puerta-cierre"] ? 200 : 204, cab);
        return resp.end(b);
      }
      if (accion === "escribir") {
        const b = await leerCuerpo(req, MAX_CUERPO_ESCRIBIR);
        if (t.cerrada || !t.escribir) return json(resp, 410, { error: "cerrada" });
        await t.escribir(b);
        return json(resp, 200, { ok: true });
      }
      if (accion === "cerrar") {
        // INT1222-L: `destroy()` tira lo que el navegador (o el sitio) aún no ha recogido. Primero se acaba y luego se corta.
        const cortar = t.destruir;
        if (t.acabar && cortar && !t.cerrada) {
          t.destruir = null;
          t.acabar();
          setTimeout(cortar, PLAZO_ACABAR_MS).unref();
        }
        cerrarTuberia(t, "fin");
        return json(resp, 200, { ok: true });
      }
      return json(resp, 404, { error: "accion" });
    } catch (e) {
      if (!resp.headersSent) json(resp, 400, { error: String((e && e.message) || "error").slice(0, 60) });
      else resp.destroy();
    }
  }

  /* ── PTA1108B · HTTPS de la propia app por la malla (las /api/* relativas hacia la web publicada) ── */
  /** ¿Hay salida por la malla ahora? (modo encendido y la página escuchando para abrir túneles). */
  const disponibleMalla = () => activo && hayPaginaViva();
  /**
   * Un `https.Agent` cuyas conexiones son túneles de la malla: TLS de punta a punta en Node (la puerta solo ve bytes
   * cifrados). Sin reutilización de sockets: cada petición, un túnel. Si el túnel no se abre, el error lleva
   * `starseedNoEnviado` (no salió ni un byte de la petición) y `starseedRed` (cuenta como fallo de red).
   */
  function agenteMalla() {
    // PTA1110A: con keep-alive (antes un túnel y un TLS nuevos por petición: por Bluetooth, varios viajes de ida y vuelta de más).
    const agente = new https.Agent({ keepAlive: true, keepAliveMsecs: 15_000, maxSockets: 16, maxFreeSockets: 4, scheduling: "lifo", timeout: 60_000 });
    agente.createConnection = (opciones, cb) => {
      const host = String(opciones.host || opciones.hostname || "");
      const puerto = Number(opciones.port) || 443;
      const fallar = (motivo) => {
        const e = new Error("puerta: " + motivo);
        e.code = "ENETUNREACH";
        e.starseedRed = true;
        e.starseedNoEnviado = true;
        cb(e);
      };
      if (!disponibleMalla()) return fallar("sin-salida");
      // PTA1108C + PTA1108B: este agente solo sirve a la web publicada (pública). Nunca lleva una concesión de capas, así que
      // cualquier destino interno (IP privada, localhost, .local, .internal) se corta aquí, sin abrir túnel. Lo demás lo
      // vuelve a comprobar la puerta al resolver (DNS rebinding) con `resolverSeguro(host, null)`: ningún camino lo salta.
      const h = host.toLowerCase().replace(/\.$/, "");
      if (!o.agenteDestinoLibre /* solo pruebas */ && (!h || (net.isIP(h) && ipInterna(h)) || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal"))) {
        return fallar("destino-interno");
      }
      let e;
      try {
        e = abrirEntrada(host, puerto);
      } catch (x) {
        return fallar(String((x && x.message) || "error").slice(0, 40));
      }
      e.abierto.then((r) => {
        if (!r.ok) return fallar(String(r.m || "rechazada").slice(0, 40));
        const sock = tls.connect({ ...tlsOpciones, socket: e.dup, servername: net.isIP(host) ? undefined : opciones.servername || host });
        sock.on("error", () => cerrarTuberia(e.t, "tls"));
        sock.on("close", () => cerrarTuberia(e.t, "fin"));
        cb(null, sock);
      });
    };
    return agente;
  }

  /** PTA1110A · Agente de HTTP plano por la malla (keep-alive): el proxy local lo usa para `http://` y los `ws://` sin CONNECT. */
  let agentePlano = null;
  function agenteHttp() {
    if (agentePlano) return agentePlano;
    const agente = new http.Agent({ keepAlive: true, keepAliveMsecs: 15_000, maxSockets: 16, maxFreeSockets: 4, scheduling: "lifo", timeout: 60_000 });
    agente.createConnection = (opciones, cb) => {
      const host = String(opciones.host || opciones.hostname || "");
      const puerto = Number(opciones.port) || 80;
      const fallar = (motivo) => {
        const e = new Error("puerta: " + motivo);
        e.code = "ENETUNREACH";
        cb(e);
      };
      if (!proxyAbierto()) return fallar("sin-salida");
      // Mismo cierre que `agenteMalla`: nunca un destino interno por la malla; la puerta lo vuelve a comprobar.
      const h = host.toLowerCase().replace(/\.$/, "");
      const porMalla = !(vpn && vpn.llevaNavegador()) || activo;
      if (!h || (porMalla && ((net.isIP(h) && ipInterna(h)) || h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")))) return fallar("destino-interno");
      abrirCamino(host, puerto).then((c) => cb(null, c.s), (e) => fallar(String((e && e.message) || "error").slice(0, 40)));
    };
    agentePlano = agente;
    return agente;
  }

  /** PTA1110A · ¿Qué puertos de IA escuchan en el bucle local de ESTA máquina? Solo la lista fija, cada 15 s, con 400 ms de plazo. */
  async function puertosIaVivos() {
    if (Date.now() - cacheIa.t < TTL_IA_MS) return cacheIa.puertos;
    const vivos = [];
    await Promise.all(
      (o.puertosIa || PUERTOS_IA_LOCAL).map(
        (p) =>
          new Promise((res) => {
            const sk = net.connect({ host: "127.0.0.1", port: p });
            const fin = (ok) => {
              sk.destroy();
              if (ok) vivos.push(p);
              res();
            };
            sk.setTimeout(400, () => fin(false));
            sk.on("connect", () => fin(true));
            sk.on("error", () => fin(false));
          }),
      ),
    );
    cacheIa = { t: Date.now(), puertos: vivos.sort((a, b) => a - b) };
    return cacheIa.puertos;
  }

  /**
   * PTA1110A · ¿Hay salida PROPIA? Un TCP directo desde Node (no desde el webview, que puede estar saliendo por el proxy de la malla).
   *
   * INT1222-AC · Darla por perdida corta a quien la está usando, así que antes se descarta lo que no es un corte (visto el
   * 1-01-2027 en una Mac cargada y con el Wi-Fi lleno: dos «sin internet» de 20 s con internet):
   *  · el servidor del OS tarda o no contesta → al segundo se prueba también otro sitio, y vale el primero que conteste;
   *  · el proceso se quedó parado → la conexión llegó, pero el plazo salta antes: se mira una vuelta más;
   *  · mientras se esperaba llegaban datos de internet por una salida prestada → hay internet, solo está llena.
   * `duda`: se acabó el plazo sin que el sistema diga que no hay red.
   */
  async function sondaPropia(host, puerto) {
    const t0 = Date.now();
    const probar = async (h) => {
      const { ip } = await resolverSeguro(h, null, lookupConCache, o.subredes);
      await new Promise((res, rej) => {
        const sk = conectar(puerto, ip, () => {
          sk.destroy();
          res();
        });
        sk.setTimeout && sk.setTimeout(o.plazoSondaMs || 3_000, () =>
          setImmediate(() => {
            sk.destroy();
            rej(new Error("plazo"));
          }),
        );
        sk.on("error", (e) => rej(new Error(String((e && e.code) || "error"))));
      });
    };
    let reloj = null;
    let contesto = false;
    const primero = probar(host).then(() => void (contesto = true));
    const alSegundo = new Promise((res) => (reloj = setTimeout(res, o.segundoSitioMs || 1_000)));
    const segundo = Promise.race([alSegundo, primero])
      .catch((e) => {
        if (e.message === "destino-interno") throw e; // el nombre lleva a la red de casa: un portal que pide entrar, no internet
      })
      .then(() => (contesto ? undefined : probar(SEGUNDO_SITIO)));
    try {
      await Promise.any([primero, segundo]);
      return { ok: true, ms: Math.max(1, Date.now() - t0) };
    } catch (e) {
      if (ultimaDeInternet > t0) return { ok: true, ms: null };
      return { ok: false, ms: null, duda: !((e && e.errors) || []).some((x) => SIN_RED.test(x.message)) };
    } finally {
      clearTimeout(reloj);
    }
  }

  // Barrido de tuberías sin movimiento.
  const barrido = setInterval(() => {
    const ahora = Date.now();
    for (const t of tuberias.values()) if (!t.cerrada && ahora - t.ultimo > INACTIVA_MS) cerrarTuberia(t, "inactivo");
  }, 30_000);
  barrido.unref();

  return {
    manejar,
    parar() {
      clearInterval(barrido);
      clearInterval(gratuito.reloj);
      if (vpn) vpn.parar();
      clearTimeout(gracia);
      for (const e of enCurso) e.cortar();
      activo = false;
      pararProxy();
      for (const t of tuberias.values()) cerrarTuberia(t, "parada");
    },
    estado: () => ({ activo, proxy: puertoProxy || null, tuberias: tuberias.size }),
    disponibleMalla, // PTA1108B
    agenteMalla, // PTA1108B
    _interno: { abrirSalida, abrirEntrada, tuberias, pendientes, activar: (v) => { activo = v; hayPagina = Date.now(); }, arrancarProxy, agenteMalla },
  };
}

function habilitada(env) {
  return !(env && String(env.STARSEED_PUERTA) === "0");
}

module.exports = { PREFIJO, antenasDelNodo, cambiosWifi, conexionMedida, datosMoviles, vpnActiva, entrarWifiGratuito, pedirPortal, recordarWifiGratuito, recibeYEmite, ipInterna, resolverSeguro, dentroDeConcesion, subredesLocales, concesionLimpia, crearPuertaLocal, habilitada };
