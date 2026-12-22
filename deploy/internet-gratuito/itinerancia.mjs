/**
 * Caminar de un nodo a otro sin cortar nada (INT1222-H) · contrato: architecture/internet-gratuito-malla-1222.md §3.
 *
 * Lo que el aparato ya tenía abierto sigue saliendo por el nodo donde empezó (su ancla), y la respuesta vuelve al nodo
 * donde está ahora. Lo nuevo sale por el nodo nuevo. El nodo de antes no espera a que el aparato se despida: se lo dice
 * el nodo que lo acaba de ver.
 */
import { spawn } from "node:child_process";
import { connect } from "node:net";
import { ancladosDeNft, flujosDeNft, ipDeInvitado, leerFlujos } from "./direcciones.mjs";
import { macValida } from "./sesiones.mjs";

/** Marca de «sale por un ancla»: 0x5300 + número del nodo. La misma base está en las reglas de `nodo-linux.sh`. */
const MARCA = 0x5300;
const TABLA = 11000;
export const PRIORIDAD = 10830;
/** Número de protocolo de las rutas que ponemos, para poder quitarlas todas de una vez. */
export const PROTO = "183";
/** Puertos nuestros desde los que se avisa de un corte; las reglas `disfrazar` los cambian por los del otro lado. */
const AVISOS = 20830;

export function crearItinerancia({ cfg, orden, sesiones, vecinos, direcciones, admitir, cerrarPaso, estaPausado, log }) {
  const malla = cfg.malla?.interfaz;
  /** mac → { ip, nodo, t }: se fue a otro nodo y puede tener conexiones que siguen saliendo por aquí. */
  const cedidos = new Map();
  /** ip del nodo → número. Un nodo que cae y vuelve recibe otro: lo que pasaba por él ya no existe. */
  const anclas = new Map();
  let ultimo = 0;
  let avisos = 0;
  const enCurso = new Set();
  const callar = () => undefined;
  const nft = (...a) => orden("nft", a);
  const elemento = (accion, conjunto, x) => nft(accion, "element", "inet", cfg.tabla, conjunto, `{ ${x} }`);

  async function flujosDe(ip) {
    const { stdout } = await nft("-j", "list", "set", "inet", cfg.tabla, "flujos");
    return flujosDeNft(JSON.parse(stdout), ip);
  }

  async function soltar(mac) {
    const c = cedidos.get(mac);
    if (!c) return false;
    cedidos.delete(mac);
    await orden("ip", ["route", "del", `${c.ip}/32`, "proto", PROTO]).catch(callar);
    await elemento("delete", "cedidos", c.ip).catch(callar);
    return true;
  }

  /** Un nodo vecino dice que este aparato acaba de llegar a él. */
  async function ceder(mac, ip, nodo) {
    const s = sesiones.de(mac);
    const c = cedidos.get(mac);
    if (!s && !c) return { acepto: false, flujos: [] };
    const mia = s?.ip ?? c.ip;
    // Apuntado antes de olvidarlo: si no, la vuelta periódica lo vería sin dueño y se lo quitaría al nodo donde está.
    const cedido = { ip: mia, nodo, t: Infinity };
    cedidos.set(mac, cedido);
    if (s) {
      sesiones.olvidar(mac);
      await cerrarPaso(mac, mia);
    }
    let flujos = [];
    if (mia === ip && !estaPausado()) flujos = await flujosDe(ip).catch((e) => {
      log("conexiones:", String(e.stderr || e.message).trim().slice(0, 200));
      return [];
    });
    if (flujos.length) {
      await orden("ip", ["route", "replace", `${ip}/32`, "via", nodo, "dev", malla, "proto", PROTO]);
      await elemento("add", "cedidos", ip);
    }
    // Si vuelve, su primera trama tiene que verse como nueva.
    await orden("ip", ["neigh", "del", mia, "dev", cfg.interfaz]).catch(callar);
    await orden("bridge", ["fdb", "del", mac, "dev", cfg.radio, "master"]).catch(callar);
    cedido.t = Date.now();
    log("pasa a otro nodo:", mac.slice(0, 8) + "…", `con ${flujos.length} conexiones abiertas`);
    return { acepto: true, flujos };
  }

  async function anclar(nodo, ip, flujos) {
    let n = anclas.get(nodo);
    if (!n) {
      n = (ultimo % 250) + 1;
      ultimo = n;
      const marca = `0x${(MARCA + n).toString(16)}`;
      await elemento("delete", "caidas", marca).catch(callar);
      await orden("ip", ["route", "replace", "default", "via", nodo, "dev", malla, "table", String(TABLA + n), "proto", PROTO]);
      await orden("ip", ["rule", "del", "fwmark", `${marca}/0xffff`, "pref", String(PRIORIDAD)]).catch(callar);
      await orden("ip", ["rule", "add", "fwmark", `${marca}/0xffff`, "lookup", String(TABLA + n), "pref", String(PRIORIDAD)]);
      anclas.set(nodo, n);
    }
    const marca = `0x${(MARCA + n).toString(16)}`;
    await elemento("add", "ancla", flujos.map(([p, a, d, b]) => `${ip} . ${p} . ${a} . ${d} . ${b} : ${marca}`).join(", "));
  }

  /**
   * Quien solo recibe no se entera de que el otro lado ya no está hasta que se cansa de esperar. Se le habla una vez como
   * si fuera él: su respuesta pasa por aquí con la marca de lo caído y vuelve con un «se cortó», y la aplicación reabre.
   */
  async function avisar(marca) {
    const { stdout } = await nft("-j", "list", "map", "inet", cfg.tabla, "ancla");
    const l = ancladosDeNft(JSON.parse(stdout), marca).slice(0, 128);
    if (!l.length) return;
    const desde = AVISOS + 128 * (avisos++ % 8); // si caen dos nodos a la vez, cada aviso usa los suyos
    await elemento("add", "aviso_de", l.map(([, , destino], i) => `${desde + i} : ${destino}`).join(", "));
    await elemento("add", "aviso_puerto", l.map(([, , , puerto], i) => `${desde + i} : ${puerto}`).join(", "));
    await Promise.all(l.map(([ip, suyo], i) => new Promise((listo) => {
      const c = connect({ host: ip, port: suyo, localPort: desde + i });
      const fin = () => listo(c.destroy());
      c.on("error", fin).on("connect", fin);
      setTimeout(fin, 400);
    })));
  }

  async function preguntar(nodo, mac, ip) {
    try {
      const r = await fetch(`http://${nodo}:${cfg.puertoMalla}/llego`, { method: "POST", body: JSON.stringify({ mac, ip }), signal: AbortSignal.timeout(1200) });
      const o = r.ok ? await r.json() : null;
      return { nodo, acepto: o?.acepto === true, flujos: leerFlujos(o?.flujos) };
    } catch {
      return { nodo, acepto: false, flujos: [] };
    }
  }

  /** Este aparato está aquí. ¿Ya había aceptado en otro nodo? Devuelve si se le abre el paso. */
  async function traer(mac, ip) {
    if (!macValida(mac) || !ipDeInvitado(ip) || enCurso.has(mac) || enCurso.size >= 16) return false;
    enCurso.add(mac);
    try {
      const volvia = await soltar(mac);
      const r = await Promise.all([...vecinos.keys()].map((n) => preguntar(n, mac, ip)));
      if (!volvia && !r.some((x) => x.acepto)) return false;
      // Primero el camino de lo que ya estaba abierto; si se abriera antes el paso, saldría por donde no es y se cortaría.
      for (const x of r) if (x.flujos.length) await anclar(x.nodo, ip, x.flujos).catch((e) => log("ancla:", String(e.stderr ?? e.message).trim().slice(0, 200)));
      log("viene de otro nodo:", mac.slice(0, 8) + "…", `con ${r.reduce((n, x) => n + x.flujos.length, 0)} conexiones abiertas`);
      return await admitir(mac, ip, "invitado");
    } finally {
      enCurso.delete(mac);
    }
  }

  /** El puente avisa en cuanto oye a un aparato: no hay que esperar a la vuelta de cada pocos segundos. */
  function vigilar() {
    const p = spawn("bridge", ["monitor", "fdb"], { stdio: ["ignore", "pipe", "ignore"] });
    let resto = "";
    p.stdout.on("data", (d) => {
      const l = (resto + d).split("\n");
      resto = l.pop().slice(-500);
      for (const x of l) {
        const m = /^([0-9a-f:]{17}) dev (\S+)/.exec(x);
        if (!m || m[2] !== cfg.radio || x.includes("permanent") || sesiones.de(m[1])) continue;
        const ip = direcciones.ipDe(m[1]);
        if (ip) void traer(m[1], ip).catch((e) => log("traer:", String(e.message).slice(0, 200)));
      }
    });
    p.on("error", callar);
    p.on("close", () => setTimeout(vigilar, 5000).unref());
    process.once("exit", () => p.kill());
  }

  return {
    ceder,
    traer,
    vigilar,
    /** Desde cuándo dejó de estar aquí: lo que se vio de él antes de esa hora ya no cuenta. */
    cedidoEn: (mac) => cedidos.get(mac)?.t ?? null,
    /** El vecino cayó o arrancó de nuevo: lo que salía por él se corta enseguida, para que la aplicación lo reabra. */
    async cayo(nodo) {
      const n = anclas.get(nodo);
      if (!n) return;
      anclas.delete(nodo);
      await elemento("add", "caidas", `0x${(MARCA + n).toString(16)}`).catch(callar);
      await avisar(MARCA + n).catch((e) => log("avisar:", String(e.message).slice(0, 200)));
    },
    /** Quita los que ya no tienen nada abierto. En pausa no se presta nada, tampoco lo que ya estaba abierto. */
    async repasar() {
      for (const [mac, c] of cedidos) {
        if (estaPausado() || (Date.now() - c.t > cfg.graciaMs && !(await flujosDe(c.ip).catch(() => [])).length)) await soltar(mac);
      }
    },
  };
}
