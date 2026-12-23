/**
 * INT1222-I · Qué antenas tiene este nodo y con cuál emitir. Solo lee; quien cambia algo es `nodo-linux.sh`.
 *   node antenas.mjs --estado   en palabras     node antenas.mjs --plan [CONFIG.json]   una línea: modo|antena|canal|motivo
 *   node antenas.mjs --router-de-casa   por dónde sale a internet el Wi-Fi de casa, para reconocer a un teléfono que lo use
 */
import { execFile, execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import net from "node:net";
import { pathToFileURL } from "node:url";

const APARTE = /^(lo|ss-gratis|ssg\d|veth|docker|br-|virbr|tun|tap|wg|tailscale)/;

/** Lo que dice `iw phy <x> info`: si emite, si puede recibir y emitir a la vez, y en qué canales. */
export function leerPhy(texto) {
  const modos = (texto.match(/Supported interface modes:\n((?:\s+\* .*\n?)+)/)?.[1] ?? "").split("\n").map((l) => l.replace(/^\s*\*\s*/, "").trim());
  const canales = [...texto.matchAll(/\* [\d.]+ MHz \[(\d+)\](.*)/g)].filter((m) => !/disabled|no IR|radar/i.test(m[2])).map((m) => Number(m[1]));
  // Cada combinación empieza por «* #{»; las líneas siguientes son su continuación.
  const comb = (texto.split(/valid interface combinations:/)[1] ?? "").split(/\n\s*\* (?=#\{)/).slice(1);
  const aLaVez = comb.some((c) => {
    if (Number(c.match(/total <= (\d+)/)?.[1] ?? 1) < 2) return false;
    const grupos = [...c.matchAll(/#\{([^}]*)\} <= (\d+)/g)].map((m) => ({ tipos: m[1].split(",").map((x) => x.trim()), max: Number(m[2]) }));
    const recibe = grupos.filter((g) => g.tipos.includes("managed"));
    const emite = grupos.filter((g) => g.tipos.includes("AP"));
    return recibe.some((r) => emite.some((e) => r !== e || r.max >= 2));
  });
  return { emite: modos.includes("AP"), aLaVez, canales, n: /^\s*HT(20|20\/HT40)$/m.test(texto) };
}

/**
 * Con qué emitir, de mejor a peor: una antena que no da internet, o la misma que lo recibe si sabe hacer las dos cosas.
 * `telefono`: null, «casa», «fuera» o «sin-permiso». `cableConInternet`: antes de quitarle la red a una antena hay que saber que la otra salida funciona.
 * @param {{ salida: string | null, cableConInternet: boolean, antenas: any[], canalLibre?: number, telefono?: string | null }} nodo
 */
export function elegirPlan({ salida, cableConInternet, antenas, canalLibre = 6, telefono = null }) {
  if (telefono === "fuera") return { modo: "datos", antena: salida, motivo: "El teléfono conectado por cable no está en el Wi-Fi de casa. Para no gastar sus datos móviles, no se comparte." };
  if (telefono === "sin-permiso") return { modo: "esperar", motivo: "El internet llega por un teléfono. Para compartirlo solo mientras use el Wi-Fi de casa, activa con --telefono-wifi." };
  if (!antenas.length) return { modo: "esperar", motivo: "Este nodo no tiene antena Wi-Fi." };
  const deSalida = antenas.find((a) => a.nombre === salida);
  const canalDe = (a) => (a.canales.includes(canalLibre) ? canalLibre : a.canales[0]);
  const libre = antenas.filter((a) => a !== deSalida && a.emite && a.canales.length).sort((a, b) => Number(b.usb) - Number(a.usb) || a.nombre.localeCompare(b.nombre))[0];
  if (libre && salida && (deSalida || cableConInternet)) return { modo: "libre", antena: libre.nombre, canal: canalDe(libre), motivo: deSalida ? `${deSalida.nombre} recibe internet y ${libre.nombre} lo reparte.` : `Internet llega por ${salida} y ${libre.nombre} lo reparte.` };
  if (!salida) return { modo: "esperar", motivo: "Este nodo no tiene internet ahora." };
  if (!deSalida && !cableConInternet) return { modo: "esperar", motivo: `${salida} está conectado, pero no da internet.` };
  if (deSalida?.emite && deSalida.aLaVez && deSalida.canales.includes(deSalida.canal))
    return { modo: "misma", antena: deSalida.nombre, canal: deSalida.canal, motivo: `${deSalida.nombre} recibe y reparte a la vez, a media velocidad.` };
  if (deSalida?.emite && deSalida.aLaVez) return { modo: "esperar", motivo: `${deSalida.nombre} no puede emitir en el canal ${deSalida.canal ?? "actual"} del router. Pon el router en un canal del 1 al 11.` };
  if (deSalida?.emite) return { modo: "esperar", motivo: `${deSalida.nombre} recibe internet y no sabe emitir a la vez. Al conectar un cable de red al router, o una antena USB, el Wi-Fi gratuito se enciende solo.` };
  return { modo: "esperar", motivo: "Ninguna antena libre de este nodo puede emitir. Añade una antena USB que admita punto de acceso." };
}

const orden = (p, ...a) => {
  try {
    return execFileSync(p, a, { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return "";
  }
};
const leer = (r) => {
  try {
    return readFileSync(r, "utf8").trim();
  } catch {
    return "";
  }
};
const responde = (host, puerto) =>
  new Promise((res) => {
    const s = net.connect({ host, port: puerto, timeout: 4000 });
    const fin = (v) => (s.destroy(), res(v));
    s.once("connect", () => fin(true)).once("error", () => fin(false)).once("timeout", () => fin(false));
  });

/**
 * INT1222-S · Un teléfono conectado por USB da lo mismo su Wi-Fi que sus datos móviles, y no dice cuál. Se le reconoce por
 * el programa que lo atiende; dos de ellos valen también para adaptadores de red, que llevan dirección física de fábrica.
 */
export function esTelefono(programa, mac) {
  return /^(rndis_host|ipheth|cdc_mbim|qmi_wwan)$/.test(programa) || (/^cdc_(ncm|ether)$/.test(programa) && (parseInt(mac, 16) & 2) !== 0);
}
export function telefonoPorCable(dev) {
  try {
    return esTelefono(realpathSync(`/sys/class/net/${dev}/device/driver`).split("/").pop(), leer(`/sys/class/net/${dev}/address`));
  } catch {
    return false;
  }
}

/** Quién contesta en el salto `n` del camino a internet por `dev`. */
export const quienContesta = (ping) => [...ping.matchAll(/^From (\d+(?:\.\d+){3}) /gm)].map((m) => m[1]);
const enElSalto = async (dev, n) => {
  const uno = (d) => new Promise((res) => execFile("ping", ["-n", "-c1", "-W2", `-t${n}`, "-I", dev, d], { timeout: 4000, env: { ...process.env, LC_ALL: "C" } }, (_, out) => res(quienContesta(String(out ?? "")))));
  return [...new Set((await Promise.all(["1.1.1.1", "9.9.9.9"].map(uno))).flat())];
};
/**
 * El camino de casa: el router y el primero que conteste detrás («192.168.0.1 10.4.96.1», o con «-» si alguno calla). El
 * router solo no basta: esa misma dirección la usan millones de redes, también móviles.
 */
export async function aprenderCasa(dev, router) {
  if (!router || !(await enElSalto(dev, 1)).includes(router)) return "";
  const camino = [router];
  for (let n = 2; n <= 4; n++) {
    const vistos = [...new Set([...(await enElSalto(dev, n)), ...(await enElSalto(dev, n))])];
    camino.push(vistos.join(",") || "-");
    if (vistos.length) return camino.join(" ");
  }
  return "";
}
/** ¿Sale el teléfono por el Wi-Fi de casa? Es el mismo camino, un salto más lejos (alguno no cuenta como salto). En la duda, no. */
export async function telefonoEnCasa(dev, casa) {
  const camino = String(casa ?? "").split(" ").map((x, i) => [i + 1, x.split(",")]).filter(([, x]) => /\d/.test(x[0]));
  if (!dev || camino.length < 2) return false;
  const saltos = [...new Set(camino.flatMap(([n]) => [n, n + 1]))];
  for (let intento = 0; intento < 2; intento++) {
    const vistos = new Map(await Promise.all(saltos.map(async (n) => [n, await enElSalto(dev, n)])));
    if ([1, 0].some((mas) => camino.every(([n, quien]) => vistos.get(n + mas).some((v) => quien.includes(v))))) return true;
  }
  return false;
}

/** La salida a internet de menor métrica. La de la malla (9000) no cuenta: es prestada. */
export function leerSalida(rutas) {
  const r = rutas.split("\n").filter((l) => l.startsWith("default")).map((l) => ({ dev: l.match(/ dev (\S+)/)?.[1], m: Number(l.match(/ metric (\d+)/)?.[1] ?? 0) }));
  return r.filter((x) => x.dev && x.m < 9000).sort((a, b) => a.m - b.m)[0]?.dev ?? null;
}

export async function mirarNodo(cfg = {}) {
  const salida = leerSalida(orden("ip", "-4", "route", "show", "default"));
  const antenas = [], cables = [];
  for (const nombre of readdirSync("/sys/class/net").filter((n) => !APARTE.test(n))) {
    const base = `/sys/class/net/${nombre}`;
    if (!existsSync(`${base}/device`)) continue;
    if (!existsSync(`${base}/wireless`)) {
      if (leer(`${base}/type`) === "1") cables.push({ nombre, conectado: leer(`${base}/carrier`) === "1" });
      continue;
    }
    const info = orden("iw", "dev", nombre, "info");
    const phy = leerPhy(orden("iw", "phy", `phy${info.match(/wiphy (\d+)/)?.[1]}`, "info"));
    let usb = false;
    try {
      usb = /\/usb\d/.test(realpathSync(`${base}/device`));
    } catch { /* sin ruta: no es USB */ }
    antenas.push({ nombre, usb, ...phy, canal: Number(info.match(/channel (\d+)/)?.[1]) || null });
  }
  const porAntena = antenas.some((a) => a.nombre === salida);
  const cableConInternet = !!salida && !porAntena && ((await responde("1.1.1.1", 443)) || (await responde("9.9.9.9", 443)));
  let telefono = null;
  if (salida && !cfg.limitada && (telefonoPorCable(salida) || cfg.telefonos?.includes(salida))) telefono = !cfg.telefonoWifi ? "sin-permiso" : (await telefonoEnCasa(salida, cfg.telefonoWifi)) ? "casa" : "fuera";
  return { salida, cableConInternet, antenas, cables, telefono };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const n = await mirarNodo(JSON.parse((process.argv[3] && leer(process.argv[3])) || "{}"));
  const p = elegirPlan(n);
  if (process.argv[2] === "--router-de-casa") {
    // Con la antena todavía en el Wi-Fi de casa. Después ya no se ve.
    const antena = n.antenas.find((a) => a.nombre === n.salida)?.nombre;
    if (antena) console.log(await aprenderCasa(antena, /via (\S+)/.exec(orden("ip", "-4", "route", "show", "default", "dev", antena))?.[1]));
  } else if (process.argv[2] === "--plan") console.log([p.modo, p.antena ?? "", p.canal ?? "", p.motivo].join("|"));
  else {
    console.log(`Salida a internet: ${n.salida ?? "ninguna"}`);
    for (const c of n.cables) console.log(`Cable ${c.nombre}: ${c.conectado ? "conectado" : "sin conectar"}`);
    for (const a of n.antenas) console.log(`Antena ${a.nombre}${a.usb ? " (USB)" : ""}: emite=${a.emite ? "sí" : "no"}, recibe y emite a la vez=${a.aLaVez ? "sí" : "no"}${a.nombre === n.salida ? ", da internet a este nodo" : ""}`);
    console.log(`Con --auto: ${p.motivo}`);
  }
}
