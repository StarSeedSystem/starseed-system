/**
 * internet-gratuito/aduana-publica — qué puede cruzar entre esta neurona y una de OTRA cuenta (INT1222-B · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2.5.
 *
 * El túnel de la puerta es el mismo para las mías y para extraños; lo que cambia es la frontera. Cada trama se
 * REHACE campo a campo (lo que no está aquí no cruza):
 *
 *   · Hacia fuera: solo se anuncia internet ofrecido a la capa pública; nunca la cuenta, las capas privadas ni la
 *     batería exacta. Mi neurona sale con su nombre público y las demás mías con un alias al azar.
 *   · Hacia dentro: un extraño nunca es «de los míos» ni de un grupo, no puede anunciar capas privadas, no puede
 *     hablar en nombre de otro ni retirar una puerta mía.
 *
 * Puro: sin red, sin reloj, sin almacén.
 */

import { aliasPublico, esIdPublico } from "./identidad-efimera";
import type { AnuncioPuerta } from "@/lib/malla/puerta/tabla";
import type { Trama } from "@/lib/malla/puerta/tunel";

export interface DepsAduana {
  /** Id privado de esta neurona (el que usa el gestor de la puerta). */
  yo: string;
  /** Mi nombre público de ahora, o null si no hay. */
  miPublico(): string | null;
  /** Solo pruebas: de dónde salen los alias. */
  nuevoAlias?(): string;
}

export interface AduanaPublica {
  salida(vecino: string, t: Trama): Trama | null;
  entrada(vecino: string, t: unknown): Trama | null;
  /** Un vecino se fue: las retiradas de todo lo que se alcanzaba por él, para que el túnel busque otra ruta YA. */
  perdido(vecino: string): Trama[];
  /** Cambió mi nombre público: los alias de antes dejan de valer. */
  olvidar(): void;
}

/** Batería por debajo de la cual se avisa (sin decir el número). */
const BATERIA_BAJA = 0.3;
/** Puertas que se recuerdan por vecino: un extraño no llena la memoria. */
const MAX_PUERTAS_POR_VECINO = 32;

const sid = (x: unknown): x is string => typeof x === "string" && x.length > 0 && x.length <= 40;
const entero = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
const soloCap = (f: unknown): { f?: string[] } => (Array.isArray(f) && f.includes("cap") ? { f: ["cap"] } : {});

export function crearAduanaPublica(deps: DepsAduana): AduanaPublica {
  const alias = new Map<string, string>();
  const deAlias = new Set<string>();
  const puertas = new Map<string, Set<string>>();
  const nuevoAlias = deps.nuevoAlias ?? aliasPublico;

  /** Cómo se llama hacia fuera a `id`: mi nombre público, el alias de una neurona mía o el que ya es público. */
  const afuera = (id: string): string | null => {
    if (id === deps.yo) return deps.miPublico();
    if (esIdPublico(id)) return id;
    let a = alias.get(id);
    if (!a) {
      a = nuevoAlias();
      alias.set(id, a);
      deAlias.add(a);
    }
    return a;
  };
  const cadenaAfuera = (via: readonly string[]): string[] | null => {
    const r = via.map(afuera);
    return r.every((x): x is string => x !== null) ? r : null;
  };

  /** Lo que no depende de quién lo manda: numeración, datos y cierre de un túnel ya abierto. */
  function deTunel(o: Record<string, unknown>): Trama | null {
    if (!sid(o.s)) return null;
    const s = o.s;
    const m = typeof o.m === "string" ? o.m.slice(0, 40) : undefined;
    switch (o.k) {
      case "esp":
        return { k: "esp", s };
      case "ok":
        return { k: "ok", s, ...soloCap(o.f) };
      case "err":
        return { k: "err", s, m: m ?? "err" };
      case "fin":
        return { k: "fin", s, ...(m ? { m } : {}), ...(entero(o.n) ? { n: o.n } : {}) };
      case "ack":
        return entero(o.n) ? { k: "ack", s, n: o.n } : null;
      case "dat":
        return entero(o.n) && typeof o.b === "string" ? { k: "dat", s, n: o.n, b: o.b } : null;
      default:
        return null;
    }
  }

  function salida(_vecino: string, t: Trama): Trama | null {
    switch (t.k) {
      case "anuncio": {
        const a = t.a;
        if (a.op !== true || !a.capas.includes("internet")) return null;
        const id = afuera(a.id);
        const via = cadenaAfuera(a.via);
        if (!id || !via) return null;
        const baja = !a.cargando && a.bateria !== null && a.bateria < BATERIA_BAJA;
        const limpio: AnuncioPuerta = {
          v: 1,
          id,
          capas: ["internet"],
          latenciaMs: a.latenciaMs === null ? null : Math.round(a.latenciaMs / 10) * 10,
          anchoKbps: a.anchoKbps,
          medida: a.medida,
          bateria: baja ? 0.2 : null,
          cargando: !baja,
          op: true,
          ...soloCap(a.f),
          saltos: a.saltos,
          via,
          ts: a.ts,
        };
        return { k: "anuncio", a: limpio };
      }
      case "abrir": {
        const de = afuera(t.de);
        const via = cadenaAfuera(t.via);
        if (!de || !via) return null;
        return { k: "abrir", s: t.s, host: t.host, port: t.port, ttl: t.ttl, via, de, mc: false, am: "publica", ...soloCap(t.f) };
      }
      case "retira": {
        // De una neurona mía que nunca se nombró fuera no hay nada que retirar.
        if (t.id !== deps.yo && !esIdPublico(t.id) && !alias.has(t.id)) return null;
        const id = afuera(t.id);
        return id ? { k: "retira", id } : null;
      }
      default:
        return deTunel(t as unknown as Record<string, unknown>);
    }
  }

  /** ¿Es uno de los nombres con los que YO nombro a los míos? Nadie de fuera puede usarlos como propios. */
  const mio = (id: string): boolean => id === deps.miPublico() || deAlias.has(id);

  function entrada(vecino: string, x: unknown): Trama | null {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    if (o.k === "anuncio") {
      const a = o.a as Record<string, unknown> | null;
      if (!a || typeof a !== "object" || a.op !== true || !Array.isArray(a.capas) || !a.capas.includes("internet")) return null;
      const via = a.via;
      if (!esIdPublico(a.id) || !Array.isArray(via) || !via.length || via.length > 8 || !via.every(esIdPublico)) return null;
      if (!entero(a.saltos) || via.length !== a.saltos + 1) return null;
      // Quien habla es el último de la cadena: nadie anuncia en nombre de otro. Si ya pasó por los míos, es un bucle.
      if (via[via.length - 1] !== vecino || via.some(mio)) return null;
      let mias = puertas.get(vecino);
      if (!mias) puertas.set(vecino, (mias = new Set()));
      if (!mias.has(a.id)) {
        if (mias.size >= MAX_PUERTAS_POR_VECINO) return null;
        mias.add(a.id);
      }
      const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
      return {
        k: "anuncio",
        a: {
          v: 1,
          id: a.id,
          capas: ["internet"],
          latenciaMs: n(a.latenciaMs),
          anchoKbps: n(a.anchoKbps),
          medida: a.medida === true,
          bateria: typeof a.bateria === "number" ? 0.2 : null,
          cargando: a.cargando === true,
          op: true,
          ...soloCap(a.f),
          saltos: a.saltos,
          via: [...via],
          ts: n(a.ts) ?? 0,
        },
      };
    }
    if (o.k === "abrir") {
      const via = o.via;
      if (!sid(o.s) || typeof o.host !== "string" || !entero(o.port) || !entero(o.ttl)) return null;
      if (!esIdPublico(o.de) || !Array.isArray(via) || !via.length || via.length > 8 || !via.every(esIdPublico)) return null;
      if (via[via.length - 1] !== vecino || via[0] !== o.de || mio(o.de)) return null;
      const publico = deps.miPublico();
      return {
        k: "abrir",
        s: o.s,
        host: o.host,
        port: o.port,
        ttl: o.ttl,
        // Mi propio nombre vuelve a ser el de dentro, para que el gestor reconozca el bucle.
        via: via.map((v) => (v === publico ? deps.yo : v)),
        de: o.de,
        mc: false,
        am: "publica",
        ...soloCap(o.f),
      };
    }
    if (o.k === "retira") {
      if (!esIdPublico(o.id) || mio(o.id)) return null;
      puertas.get(vecino)?.delete(o.id);
      return { k: "retira", id: o.id };
    }
    return deTunel(o);
  }

  return {
    salida,
    entrada,
    perdido(vecino) {
      const ids = [...(puertas.get(vecino) ?? [])];
      puertas.delete(vecino);
      return ids.map((id) => ({ k: "retira" as const, id }));
    },
    olvidar() {
      alias.clear();
      deAlias.clear();
      puertas.clear();
    },
  };
}
