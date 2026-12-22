/**
 * INT1222-I · Qué antenas tiene este nodo y con cuál emitir. Solo lee; quien cambia algo es `nodo-linux.sh`.
 *   node antenas.mjs --estado   en palabras     node antenas.mjs --plan   una línea: modo|antena|canal|motivo
 */
import { execFileSync } from "node:child_process";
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
  return { emite: modos.includes("AP"), aLaVez, canales };
}

/**
 * Con qué emitir, de mejor a peor: una antena que no da internet, o la misma que lo recibe si sabe hacer las dos cosas.
 * `cableConInternet`: antes de quitarle la red a una antena hay que saber que la otra salida funciona.
 */
export function elegirPlan({ salida, cableConInternet, antenas, canalLibre = 6 }) {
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

/** La salida a internet de menor métrica. La de la malla (9000) no cuenta: es prestada. */
export function leerSalida(rutas) {
  const r = rutas.split("\n").filter((l) => l.startsWith("default")).map((l) => ({ dev: l.match(/ dev (\S+)/)?.[1], m: Number(l.match(/ metric (\d+)/)?.[1] ?? 0) }));
  return r.filter((x) => x.dev && x.m < 9000).sort((a, b) => a.m - b.m)[0]?.dev ?? null;
}

export async function mirarNodo() {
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
  return { salida, cableConInternet, antenas, cables };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const n = await mirarNodo();
  const p = elegirPlan(n);
  if (process.argv[2] === "--plan") console.log([p.modo, p.antena ?? "", p.canal ?? "", p.motivo].join("|"));
  else {
    console.log(`Salida a internet: ${n.salida ?? "ninguna"}`);
    for (const c of n.cables) console.log(`Cable ${c.nombre}: ${c.conectado ? "conectado" : "sin conectar"}`);
    for (const a of n.antenas) console.log(`Antena ${a.nombre}${a.usb ? " (USB)" : ""}: emite=${a.emite ? "sí" : "no"}, recibe y emite a la vez=${a.aLaVez ? "sí" : "no"}${a.nombre === n.salida ? ", da internet a este nodo" : ""}`);
    console.log(`Con --auto: ${p.motivo}`);
  }
}
