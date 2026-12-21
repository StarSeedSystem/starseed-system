/**
 * relevo/tabla — qué neuronas alcanzan mis vecinas, por qué carril y con qué medida (REL1111I · 2026-11-11).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/red-sin-dependencias.md` §14. Módulo PURO (sin red, sin DOM, sin `node:*`).
 *
 * Cada neurona manda a sus vecinas DIRECTAS de la misma cuenta, por cada carril abierto con ellas, un anuncio corto
 * `tu.rva`: quién es, si hace de relevo y la lista de SUS vecinas directas (neurona, carril, kb/s y ms medidos, y si
 * esa vecina entiende el relevo). Con eso, A sabe que B llega a C sin que nadie tenga que conocer la red entera.
 *
 *   · Fase 1 = un solo relevo: el anuncio solo lleva vecinas directas (no se reanuncia lo aprendido), así que la ruta
 *     más larga posible es A → B → C. Con eso no puede formarse un bucle de anuncios.
 *   · Caducidad: un anuncio vale `CADUCA_MS` (3,5 anuncios). Además, en cuanto cae mi carril con una vecina, se olvida
 *     todo lo que ella anunció (no hace falta esperar a que caduque), y un anuncio nuevo sustituye entero al anterior
 *     (si B deja de ver a C, su siguiente anuncio ya no lo lleva; B lo manda en cuanto cambia, no a los 10 s).
 *   · LAB1220C (fase 2, cadenas): una neurona que entiende cadenas lo dice (`x: 2`) y además anuncia, en `vk`, lo que
 *     alcanza A TRAVÉS de otras (grado k ≤ su tope): destino, relevos intermedios en orden (`p`) y lo que se sabe de cada
 *     tramo (`ts`). Es un vector de caminos: cada camino lleva sus neuronas, así que no puede formar un bucle, y se anuncia
 *     con horizonte dividido (a una vecina nunca se le anuncia un camino que pase por ella, que es lo que aprendí de ella)
 *     y sin contar a infinito (al caer un tramo, el siguiente anuncio de quien lo tenía ya no lo lleva y se propaga). Lo
 *     aprendido caduca con el anuncio que lo trajo, como lo de primer grado. Una app de fase 1 ignora `x` y `vk`.
 *   · Solo se aceptan anuncios de una vecina de MI cuenta y cuyo `n` es la neurona que el carril ya probó (saludo firmado):
 *     nadie puede anunciarse por otra.
 *
 * Nunca lanza.
 */

import { COSTE_RELEVO_MS, costeTramo } from "./ruta";
import { TECHO_RELEVOS } from "./sobre";

export const T_ANUNCIO = "tu.rva";
export const VERSION_RELEVO = 1;
/** Cada cuánto se repite el anuncio aunque nada cambie. */
export const ANUNCIO_MS = 10_000;
/** Lo que vale un anuncio sin renovarse. */
export const CADUCA_MS = 35_000;
export const MAX_VECINAS_ANUNCIO = 24;
/** Carriles que pueden llevar un relevo (P2P de la misma cuenta; ni el relé del servidor, ni LoRa, ni vínculos ajenos). */
export const CARRILES_RELEVO: ReadonlySet<string> = new Set(["ble", "nativo", "local", "cuenta"]);

/** Una vecina directa tal como la anuncia quien la tiene. */
export interface VecinaAnunciada {
  /** Neurona. */
  n: string;
  /** Carril (`ble`, `nativo`, `local`, `cuenta`). */
  c: string;
  /** kb/s medidos (null = sin medir). */
  k: number | null;
  /** ida y vuelta en ms medida (null = sin medir). */
  l: number | null;
  /** 1 = esa vecina entiende el relevo (me mandó su propio anuncio). Una app anterior queda en 0 y nunca es destino de un relevo. */
  r: 0 | 1;
  /** Huella de la identidad de malla de esa vecina, tal como la probó su saludo con quien anuncia (`id:…`). */
  h?: string;
  /** Pública ECDH de cifrado de esa vecina (la que ella anunció): para sellarle un mensaje sin haberla visto nunca. */
  e?: JsonWebKey;
  /** LAB1220C · 1 = esa vecina entiende cadenas (su anuncio lleva `x: 2`): puede ser destino o relevo de una cadena. */
  m?: 1;
}

/** LAB1220C · un tramo de un camino anunciado: carril y lo que midió quien lo tiene (null = sin medir). */
export interface TramoAnunciado {
  c: string;
  k: number | null;
  l: number | null;
}

/** LAB1220C · una neurona que alcanzo A TRAVÉS de otras: los relevos intermedios en orden y cada tramo desde mí. */
export interface VecinaLejana {
  n: string;
  /** Relevos entre quien anuncia y `n` (en orden; ninguno es quien anuncia ni `n`). */
  p: string[];
  /** Tramos desde quien anuncia hasta `n` (p.length + 1). */
  ts: TramoAnunciado[];
  h?: string;
  e?: JsonWebKey;
}

/** Sanea una pública ECDH P-256 en JWK (solo los campos públicos). */
export function leerClaveEc(x: unknown): JsonWebKey | null {
  const o = x as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || o.kty !== "EC" || o.crv !== "P-256") return null;
  if (typeof o.x !== "string" || typeof o.y !== "string" || o.x.length > 64 || o.y.length > 64 || "d" in o) return null;
  return { kty: "EC", crv: "P-256", x: o.x, y: o.y };
}

export interface AnuncioRelevo {
  t: typeof T_ANUNCIO;
  v: 1;
  /** Quién anuncia. */
  n: string;
  /** Su cuenta. */
  u?: string;
  /** Nombre del aparato (para «por relevo de <nombre>»). */
  nm?: string;
  /** Número de secuencia (crece en cada anuncio de esta neurona). */
  s: number;
  /** 1 = acepto hacer de relevo ahora (ajuste encendido y topes de batería y datos con margen). */
  rel: 0 | 1;
  /** Mi pública ECDH de cifrado. */
  e?: JsonWebKey;
  vs: VecinaAnunciada[];
  /** LAB1220C · 2 = entiendo cadenas (reenvío a otro relevo y anuncio `vk`). */
  x?: 2;
  /** LAB1220C · lo que alcanzo a través de otras. */
  vk?: VecinaLejana[];
}

function corto(x: unknown, n: number): string | null {
  return typeof x === "string" && x.length > 0 && x.length <= n ? x : null;
}
function numONulo(x: unknown): number | null {
  return typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null;
}

export function crearAnuncio(p: {
  yo: string;
  uid?: string | null;
  nombre?: string | null;
  seq: number;
  ofrezco: boolean;
  clave?: JsonWebKey | null;
  vecinas: VecinaAnunciada[];
  /** LAB1220C · entiendo cadenas. */
  multisalto?: boolean;
  /** LAB1220C · lo que alcanzo a través de otras (ya filtrado para quien lo recibe). */
  lejanas?: VecinaLejana[];
}): AnuncioRelevo {
  const vistas = new Set<string>();
  const vs: VecinaAnunciada[] = [];
  for (const v of p.vecinas) {
    if (v.n === p.yo || vistas.has(`${v.n}|${v.c}`)) continue;
    vistas.add(`${v.n}|${v.c}`);
    const e = v.e ? leerClaveEc(v.e) : null;
    vs.push({ n: v.n, c: v.c, k: numONulo(v.k), l: numONulo(v.l), r: v.r ? 1 : 0, ...(v.h ? { h: v.h } : {}), ...(e ? { e } : {}), ...(v.m ? { m: 1 as const } : {}) });
    if (vs.length >= MAX_VECINAS_ANUNCIO) break;
  }
  const vk = p.multisalto ? sanearLejanas(p.lejanas ?? [], p.yo) : [];
  return {
    t: T_ANUNCIO,
    v: 1,
    n: p.yo,
    ...(p.uid ? { u: p.uid } : {}),
    ...(p.nombre ? { nm: p.nombre.slice(0, 60) } : {}),
    s: p.seq,
    rel: p.ofrezco ? 1 : 0,
    ...(p.clave && leerClaveEc(p.clave) ? { e: leerClaveEc(p.clave) as JsonWebKey } : {}),
    vs,
    ...(p.multisalto ? { x: 2 as const } : {}),
    ...(vk.length ? { vk } : {}),
  };
}

/** LAB1220C · deja solo caminos lejanos bien formados (sin bucles, tramos que cuadran, dentro del techo). */
function sanearLejanas(lista: unknown, quien: string): VecinaLejana[] {
  if (!Array.isArray(lista)) return [];
  const out: VecinaLejana[] = [];
  const vistos = new Set<string>();
  for (const x of lista.slice(0, MAX_VECINAS_ANUNCIO)) {
    const w = x as Record<string, unknown> | null;
    if (!w || typeof w !== "object") continue;
    const n = corto(w.n, 120);
    if (!n || n === quien || vistos.has(n)) continue;
    if (!Array.isArray(w.p) || !Array.isArray(w.ts)) continue;
    const pp = w.p as unknown[];
    const ts = w.ts as unknown[];
    if (pp.length < 1 || pp.length > TECHO_RELEVOS - 1 || ts.length !== pp.length + 1) continue;
    if (!pp.every((y) => corto(y, 120))) continue;
    const camino = pp as string[];
    if (new Set(camino).size !== camino.length || camino.includes(quien) || camino.includes(n)) continue;
    const tramos: TramoAnunciado[] = [];
    for (const t of ts) {
      const tt = t as Record<string, unknown> | null;
      const c = corto(tt?.c, 12);
      if (!c || !CARRILES_RELEVO.has(c)) break;
      tramos.push({ c, k: numONulo(tt?.k), l: numONulo(tt?.l) });
    }
    if (tramos.length !== ts.length) continue;
    const h = corto(w.h, 64);
    const e = leerClaveEc(w.e);
    vistos.add(n);
    out.push({ n, p: [...camino], ts: tramos, ...(h ? { h } : {}), ...(e ? { e } : {}) });
  }
  return out;
}

/** Lee y sanea un anuncio recibido. Null si no lo es. */
export function leerAnuncio(x: unknown): AnuncioRelevo | null {
  const o = x as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || o.t !== T_ANUNCIO || o.v !== 1) return null;
  const n = corto(o.n, 120);
  if (!n || typeof o.s !== "number" || !Number.isFinite(o.s)) return null;
  const vs: VecinaAnunciada[] = [];
  if (Array.isArray(o.vs)) {
    for (const v of o.vs.slice(0, MAX_VECINAS_ANUNCIO)) {
      const w = v as Record<string, unknown> | null;
      const vn = corto(w?.n, 120);
      const vc = corto(w?.c, 12);
      if (!vn || !vc || !CARRILES_RELEVO.has(vc) || vn === n) continue;
      const h = corto(w?.h, 64);
      const e = leerClaveEc(w?.e);
      vs.push({ n: vn, c: vc, k: numONulo(w?.k), l: numONulo(w?.l), r: w?.r === 1 ? 1 : 0, ...(h ? { h } : {}), ...(e ? { e } : {}), ...(w?.m === 1 ? { m: 1 as const } : {}) });
    }
  }
  const u = corto(o.u, 120);
  const nm = corto(o.nm, 60);
  const e = leerClaveEc(o.e);
  const multi = o.x === 2;
  const vk = multi ? sanearLejanas(o.vk, n) : [];
  return {
    t: T_ANUNCIO,
    v: 1,
    n,
    ...(u ? { u } : {}),
    ...(nm ? { nm } : {}),
    s: o.s,
    rel: o.rel === 1 ? 1 : 0,
    ...(e ? { e } : {}),
    vs,
    ...(multi ? { x: 2 as const } : {}),
    ...(vk.length ? { vk } : {}),
  };
}

interface Entrada {
  anuncio: AnuncioRelevo;
  recibido: number;
}

/** Lo que sé de una vecina como posible relevo hacia un destino. */
export interface RelevoPosible {
  relevo: string;
  nombre: string | null;
  /** El tramo relevo → destino tal como lo midió el relevo. */
  tramo: VecinaAnunciada;
  ofrece: boolean;
  edadMs: number;
}

/** LAB1220C · un camino aprendido hacia un destino: la cadena de relevos (la primera es mi vecina) y sus tramos desde ella. */
export interface RutaAprendida {
  cadena: string[];
  /** Nombre de la primera (mi vecina). */
  nombre: string | null;
  /** Tramos desde la primera vecina hasta el destino, tal como se anunciaron (no los medí yo). */
  tramos: Array<{ carril: string; kbps: number | null; rttMs: number | null }>;
  /** La primera vecina ofrece hacer de relevo ahora. */
  ofrece: boolean;
  edadMs: number;
}

export class TablaAlcance {
  private porVecina = new Map<string, Entrada>();

  /**
   * Registra el anuncio de una vecina directa. `deVecina` es la neurona que probó el carril (no lo que diga el anuncio).
   * Devuelve «nuevo», «cambio», «igual» o «rechazado».
   */
  registrar(deVecina: string, a: AnuncioRelevo, ahora: number): "nuevo" | "cambio" | "igual" | "rechazado" {
    if (a.n !== deVecina) return "rechazado";
    const prev = this.porVecina.get(deVecina);
    if (prev && a.s < prev.anuncio.s && ahora - prev.recibido < CADUCA_MS) return "rechazado"; // anuncio viejo que llegó tarde
    this.porVecina.set(deVecina, { anuncio: a, recibido: ahora });
    if (!prev) return "nuevo";
    return firmaAnuncio(prev.anuncio) === firmaAnuncio(a) ? "igual" : "cambio";
  }

  /** Olvida todo lo de una vecina (cayó mi carril con ella). */
  olvidar(vecina: string): boolean {
    return this.porVecina.delete(vecina);
  }

  /** Quita lo caducado; devuelve las vecinas olvidadas. */
  caducar(ahora: number): string[] {
    const fuera: string[] = [];
    for (const [n, e] of this.porVecina) {
      if (ahora - e.recibido > CADUCA_MS) {
        this.porVecina.delete(n);
        fuera.push(n);
      }
    }
    return fuera;
  }

  /** ¿Esta vecina habla relevo? (me mandó un anuncio vigente). */
  hablaRelevo(vecina: string, ahora: number): boolean {
    const e = this.porVecina.get(vecina);
    return !!e && ahora - e.recibido <= CADUCA_MS;
  }

  nombreDe(n: string): string | null {
    const e = this.porVecina.get(n);
    if (e?.anuncio.nm) return e.anuncio.nm;
    return null;
  }

  /** Huella de `n` según lo que anuncian mis vecinas vigentes (null si nadie la anuncia o no coinciden). */
  huellaDe(n: string, ahora: number): string | null {
    let h: string | null = null;
    for (const [, e] of this.porVecina) {
      if (ahora - e.recibido > CADUCA_MS) continue;
      for (const v of [...e.anuncio.vs, ...(e.anuncio.vk ?? [])]) {
        if (v.n !== n || !v.h) continue;
        if (h && h !== v.h) return null; // dos vecinas dicen cosas distintas: no se fía de ninguna
        h = v.h;
      }
    }
    return h;
  }

  /** Pública ECDH de `n`: la que anunció ella misma (si es vecina) o la que repiten mis vecinas (si todas coinciden). */
  claveDe(n: string, ahora: number): JsonWebKey | null {
    const propia = this.porVecina.get(n);
    if (propia?.anuncio.e && ahora - propia.recibido <= CADUCA_MS) return propia.anuncio.e;
    let k: JsonWebKey | null = null;
    for (const [, e] of this.porVecina) {
      if (ahora - e.recibido > CADUCA_MS) continue;
      for (const v of [...e.anuncio.vs, ...(e.anuncio.vk ?? [])]) {
        if (v.n !== n || !v.e) continue;
        if (k && (k.x !== v.e.x || k.y !== v.e.y)) return null;
        k = v.e;
      }
    }
    return k;
  }

  /** Vecinas que anuncian un carril directo con `destino` (y que `destino` entiende el relevo). Solo vigentes. */
  relevosHacia(destino: string, ahora: number): RelevoPosible[] {
    const out: RelevoPosible[] = [];
    for (const [n, e] of this.porVecina) {
      if (n === destino || ahora - e.recibido > CADUCA_MS) continue;
      // El mejor tramo de esa vecina al destino (puede tener Bluetooth y red local a la vez).
      let mejor: VecinaAnunciada | null = null;
      for (const v of e.anuncio.vs) {
        if (v.n !== destino || v.r !== 1) continue;
        if (!mejor || (v.k ?? 0) > (mejor.k ?? 0)) mejor = v;
      }
      if (mejor) out.push({ relevo: n, nombre: e.anuncio.nm ?? null, tramo: mejor, ofrece: e.anuncio.rel === 1, edadMs: ahora - e.recibido });
    }
    return out;
  }

  /** Destinos alcanzables por relevo (para la interfaz y el registro). Con cadenas (LAB1220C), también los lejanos. */
  destinos(ahora: number, opc: { yo?: string; maxRelevos?: number } = {}): string[] {
    const s = new Set<string>();
    const tope = opc.maxRelevos ?? TECHO_RELEVOS;
    for (const [n, e] of this.porVecina) {
      if (ahora - e.recibido > CADUCA_MS || e.anuncio.rel !== 1) continue;
      for (const v of e.anuncio.vs) if (v.r === 1 && v.n !== n) s.add(v.n);
      if (e.anuncio.x !== 2 || tope < 2) continue;
      for (const v of e.anuncio.vk ?? []) if (1 + v.p.length <= tope && (!opc.yo || (v.n !== opc.yo && !v.p.includes(opc.yo)))) s.add(v.n);
    }
    return Array.from(s).sort();
  }

  /**
   * LAB1220C · todos los caminos que conozco hacia `destino`: de primer grado (una vecina con carril directo con él, como
   * `relevosHacia`) y cadenas (una vecina que entiende cadenas y anuncia que llega por otras), con como mucho `maxRelevos`
   * relevos y sin pasar por mí. Solo vigentes. Ordenados por cadena (estable).
   */
  rutasHacia(destino: string, ahora: number, opc: { yo: string; maxRelevos: number }): RutaAprendida[] {
    const out: RutaAprendida[] = [];
    if (destino === opc.yo || opc.maxRelevos < 1) return out;
    for (const r of this.relevosHacia(destino, ahora)) {
      if (r.relevo === opc.yo) continue;
      out.push({ cadena: [r.relevo], nombre: r.nombre, tramos: [{ carril: r.tramo.c, kbps: r.tramo.k, rttMs: r.tramo.l }], ofrece: r.ofrece, edadMs: r.edadMs });
    }
    if (opc.maxRelevos >= 2) {
      for (const [n, e] of this.porVecina) {
        if (n === destino || n === opc.yo || ahora - e.recibido > CADUCA_MS || e.anuncio.x !== 2) continue;
        for (const v of e.anuncio.vk ?? []) {
          if (v.n !== destino) continue;
          const cadena = [n, ...v.p];
          if (cadena.length > opc.maxRelevos || cadena.includes(opc.yo) || cadena.includes(destino) || new Set(cadena).size !== cadena.length) continue;
          out.push({ cadena, nombre: e.anuncio.nm ?? null, tramos: v.ts.map((t) => ({ carril: t.c, kbps: t.k, rttMs: t.l })), ofrece: e.anuncio.rel === 1, edadMs: ahora - e.recibido });
        }
      }
    }
    return out.sort((a, b) => a.cadena.join(">").localeCompare(b.cadena.join(">")));
  }

  /**
   * LAB1220C · lo que anuncio a la vecina `para` como alcanzable A TRAVÉS de otras (grado ≥ 2), con horizonte dividido:
   *   · solo caminos por vecinas mías directas (`directas`, con mi mejor tramo hacia cada una) que entienden cadenas y
   *     ofrecen relevo, y hacia destinos que entienden cadenas;
   *   · nunca un destino que tengo directo (eso ya va en `vs`), ni a `para`, ni a mí;
   *   · nunca un camino que pase por `para` (lo aprendí de ella o vuelve a ella) ni por mí;
   *   · como mucho `maxRelevos` relevos contando el mío (`1 + p.length`); el mejor por coste para cada destino.
   */
  alcanceParaAnunciar(o: { yo: string; para: string; ahora: number; maxRelevos: number; directas: ReadonlyMap<string, TramoAnunciado> }): VecinaLejana[] {
    const tope = Math.min(o.maxRelevos, TECHO_RELEVOS);
    if (tope < 2) return [];
    const mejor = new Map<string, { v: VecinaLejana; coste: number }>();
    const proponer = (v: VecinaLejana) => {
      if (v.n === o.yo || v.n === o.para || o.directas.has(v.n)) return;
      if (1 + v.p.length > tope || v.p.includes(o.yo) || v.p.includes(o.para) || v.p.includes(v.n) || new Set(v.p).size !== v.p.length) return;
      const coste = v.ts.reduce((s, t) => s + costeTramo({ carril: t.c, kbps: t.k, rttMs: t.l }), 0) + v.p.length * COSTE_RELEVO_MS;
      const ya = mejor.get(v.n);
      if (!ya || coste < ya.coste || (coste === ya.coste && v.p.join(">") < ya.v.p.join(">"))) mejor.set(v.n, { v, coste });
    };
    for (const [n, e] of this.porVecina) {
      if (n === o.para || n === o.yo || o.ahora - e.recibido > CADUCA_MS) continue;
      const a = e.anuncio;
      const mio = o.directas.get(n);
      if (!mio || a.x !== 2 || a.rel !== 1) continue;
      for (const w of a.vs) {
        if (w.r !== 1 || w.m !== 1 || w.n === n) continue;
        proponer({ n: w.n, p: [n], ts: [mio, { c: w.c, k: w.k, l: w.l }], ...(w.h ? { h: w.h } : {}), ...(w.e ? { e: w.e } : {}) });
      }
      for (const w of a.vk ?? []) proponer({ n: w.n, p: [n, ...w.p], ts: [mio, ...w.ts], ...(w.h ? { h: w.h } : {}), ...(w.e ? { e: w.e } : {}) });
    }
    return Array.from(mejor.values())
      .map((x) => x.v)
      .sort((a, b) => a.n.localeCompare(b.n))
      .slice(0, MAX_VECINAS_ANUNCIO);
  }

  /** LAB1220C · ¿Entiende cadenas esta vecina? (su anuncio vigente lleva `x: 2`). */
  entiendeCadenas(vecina: string, ahora: number): boolean {
    const e = this.porVecina.get(vecina);
    return !!e && ahora - e.recibido <= CADUCA_MS && e.anuncio.x === 2;
  }

  vecinas(): string[] {
    return Array.from(this.porVecina.keys()).sort();
  }
}

/** Lo que importa de un anuncio para decidir si cambió (sin la secuencia ni las medidas finas). */
function firmaAnuncio(a: AnuncioRelevo): string {
  const lejos = (a.vk ?? []).map((v) => `${v.n}<${v.p.join(">")}`).sort().join(",");
  return `${a.rel}|${a.x ?? 1}|${a.vs.map((v) => `${v.n}:${v.c}:${v.r}:${v.m ?? 0}`).sort().join(",")}|${lejos}`;
}
