/**
 * Registro de direcciones que comparten los nodos (INT1222-H) · contrato: architecture/internet-gratuito-malla-1222.md §3. Puro.
 *
 * Cada nodo cuenta qué aparato tiene qué dirección. Así dos aparatos no acaban con la misma y, cuando uno llega a otro
 * nodo, ese nodo ya sabe cuál es la suya. En memoria y con caducidad: nada al disco.
 */
import { macValida } from "./sesiones.mjs";

/** Lo mismo que dura un préstamo de dirección. */
export const VIDA_MS = 3600_000;
const MAX = 4096;
/** Que quepan en un solo paquete de red. */
export const POR_MENSAJE = 20;

const byte = (x) => /^\d{1,3}$/.test(x) && Number(x) <= 255;
export const ipValida = (ip) => typeof ip === "string" && ip.split(".").length === 4 && ip.split(".").every(byte);
/** Dirección de invitado: 10.83.1.0 a 10.83.254.255. */
export const ipDeInvitado = (ip) => ipValida(ip) && /^10\.83\.(?!0\.|255\.)/.test(ip);

/** Entre dos que dicen tener la misma: la tiene quien la recibió antes; a igualdad, la dirección física menor. */
const antes = (a, b) => a[1].desde - b[1].desde || (a[0] < b[0] ? -1 : 1);

export function crearDirecciones({ ahora = () => Date.now(), vidaMs = VIDA_MS } = {}) {
  /** mac → { ip, desde, visto } */
  const r = new Map();
  return {
    anotar(mac, ip, desde = ahora()) {
      if (!macValida(mac) || !ipDeInvitado(ip) || !Number.isFinite(desde) || desde < 0) return false;
      const p = r.get(mac);
      if (!p && r.size >= MAX) return false;
      r.set(mac, { ip, desde: p?.ip === ip ? Math.min(p.desde, desde) : desde, visto: ahora() });
      return true;
    },
    ipDe: (mac) => r.get(mac)?.ip ?? null,
    caducar() {
      for (const [mac, x] of r) if (ahora() - x.visto > vidaMs) r.delete(mac);
    },
    /** Una línea `mac,ip` por dirección, solo para quien de verdad la tiene. Es el formato de `dhcp-hostsfile`. */
    reservas() {
      const dueno = new Map();
      for (const x of r) {
        const y = dueno.get(x[1].ip);
        if (!y || antes(x, y) < 0) dueno.set(x[1].ip, x);
      }
      return [...dueno.values()].map(([mac, x]) => `${mac},${x.ip}`).sort().join("\n");
    },
    /** Lo de estos aparatos, en trozos que caben en un paquete. */
    contar(macs) {
      const l = [...macs].filter((m) => r.has(m)).map((m) => [m, r.get(m).ip, r.get(m).desde]);
      const trozos = [];
      for (let i = 0; i < l.length; i += POR_MENSAJE) trozos.push(l.slice(i, i + POR_MENSAJE));
      return trozos;
    },
  };
}

const PROTOS = { 6: "tcp", 17: "udp", tcp: "tcp", udp: "udp" };
const puerto = (n) => Number.isInteger(n) && n > 0 && n < 65536;
/** Conexiones abiertas de un aparato: [protocolo, puerto suyo, destino, puerto del destino]. Lo que no encaja se descarta. */
export function leerFlujos(lista, max = 512) {
  if (!Array.isArray(lista)) return [];
  return lista.filter((f) => Array.isArray(f) && PROTOS[f[0]] && puerto(f[1]) && ipValida(f[2]) && puerto(f[3])).slice(0, max).map((f) => [PROTOS[f[0]], f[1], f[2], f[3]]);
}

/** Lo que devuelve `nft -j list set … flujos`, solo de una dirección. */
export function flujosDeNft(json, ip) {
  const set = json?.nftables?.find((x) => x.set)?.set;
  return leerFlujos((set?.elem ?? []).map((e) => (e.elem?.val ?? e)?.concat).filter((c) => Array.isArray(c) && c[0] === ip).map((c) => c.slice(1)));
}

/** Lo que devuelve `nft -j list map … ancla`: conexiones TCP que salían por una marca, [dirección, puerto suyo, destino, puerto del destino]. */
export function ancladosDeNft(json, marca) {
  const map = json?.nftables?.find((x) => x.map)?.map;
  return (map?.elem ?? [])
    .filter((e) => Array.isArray(e) && e[1] === marca)
    .map((e) => (e[0]?.elem?.val ?? e[0])?.concat)
    .filter((c) => Array.isArray(c) && ipDeInvitado(c[0]) && leerFlujos([c.slice(1)])[0]?.[0] === "tcp")
    .map((c) => [c[0], c[2], c[3], c[4]]);
}
