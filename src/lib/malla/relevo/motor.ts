/**
 * relevo/motor — una neurona llega a otra a través de una neurona de en medio (REL1111I · 2026-11-11).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/red-sin-dependencias.md` §14. Fase 1: neuronas de la MISMA cuenta, un solo relevo.
 *
 * Es un motor por instancia (todas sus dependencias se inyectan): la app crea uno (`relevo/real.ts`) y el banco de
 * pruebas crea tres o cuatro, uno por neurona, sobre carriles simulados. Hace cinco cosas:
 *   1 · anuncia a mis vecinas de la cuenta a quién llego yo (`tu.rva`) y aprende lo que anuncian ellas (`TablaAlcance`);
 *   2 · elige la ruta hacia un destino (`elegirRuta`: directo primero, luego el relevo más barato con histéresis, sin los
 *       vetados) y la vuelve a elegir cuando cambia un carril, llega un anuncio, un relevo dice que no o falta un acuse;
 *   3 · manda un mensaje sellado de punta a punta y espera el acuse sellado del destino; sin acuse, reintenta por otra
 *       ruta; sin ruta, espera a que aparezca (dentro del plazo). El destino entrega cada id una sola vez;
 *   4 · da un `CanalArchivos` hacia un destino para el motor de archivos: cada trama va con acuse de punta a punta, en
 *       orden, y si el relevo cae a mitad se repite por otro (o se espera) sin duplicar nada;
 *   5 · hace de relevo para otras neuronas de la cuenta, con sus topes, y dice que no (`tu.rvn`) cuando no puede.
 * Cada ruta elegida, cada cambio y su motivo, y cada negativa dejan una línea (`anotar`, que la app lleva a `enlaces.log`).
 *
 * LAB1220C (fase 2): CADENAS de hasta `maxRelevos` relevos (por defecto `MAX_RELEVOS_DEFECTO`, techo `TECHO_RELEVOS`). El
 * origen elige la cadena entera (directo, un relevo o cadena, por coste y con histéresis) a partir de los anuncios de grado
 * k y la pone en la trama (`c`, con los saltos que quedan en `s`). Un relevo reenvía a otro relevo SOLO si no tiene carril
 * directo con el destino (o si la ruta es forzada por una orden de prueba) y su tabla le dice que el siguiente llega; si
 * ya está en `r`, se agotaron los saltos o la cadena pasa de su tope, no la reenvía. Cada relevo deja su marca (carril de
 * entrada y salida, ida y vuelta medida, ms que la tuvo) y el destino las devuelve firmadas en el acuse: así el origen
 * sabe la ruta entera y los ms de cada tramo que se midieron (lo que no, «sin medir»). Con `maxRelevos: 1` el motor se
 * porta como uno de fase 1 (no anuncia cadenas y dice que no a una trama de cadena).
 * Nunca lanza.
 */

import type { CanalArchivos } from "@/lib/network/archivos-malla";
import type { SobreMensaje } from "@/lib/malla/transporte-universal";
import type { TestigoRelevo } from "@/lib/malla/testigo-trozos"; // LAB1220E (solo el tipo)
import { ANUNCIO_MS, CARRILES_RELEVO, crearAnuncio, leerAnuncio, TablaAlcance, T_ANUNCIO, type TramoAnunciado, type VecinaAnunciada } from "./tabla";
import { claveRuta, costeRuta, costeTramo, elegirRuta, type MotivoRuta, type RutaCandidata } from "./ruta";
import {
  abrirAcuseConRuta,
  abrirMensaje,
  MAX_RELEVOS_DEFECTO,
  TECHO_RELEVOS,
  type RutaAcuse,
  type SelloSalto,
  leerNegativa,
  leerTramaDatos,
  MAX_SALTOS,
  parsear,
  sellarAcuse,
  sellarMensaje,
  T_DATOS,
  T_NEGATIVA,
  VistosAcotados,
  type CriptoRelevo,
  type TramaDatos,
  type TramaNegativa,
} from "./sobre";

/** Un carril DIRECTO de esta neurona con una vecina. */
export interface CarrilRelevo {
  id: string;
  /** `ble`, `nativo`, `local`, `cuenta`… */
  tipo: string;
  /** Neurona al otro lado (la que probó el saludo del carril). */
  vecina: string;
  /** Es de mi cuenta (probado por el carril: faro, certificado o malla de la cuenta). */
  mismaCuenta: boolean;
  nombre?: string | null;
  kbps: number | null;
  rttMs: number | null;
  /** Huella (`id:…`) que probó el saludo de este carril. */
  huella?: string | null;
}

export interface MensajeRelevado {
  sobre: SobreMensaje;
  origen: string;
  /** Neurona que hizo de relevo (null = llegó por un carril directo con el formato del relevo). */
  relevo: string | null;
  nombreRelevo: string | null;
  /** Último carril (el que tengo con el relevo o con el origen). */
  carril: CarrilRelevo;
  /** LAB1220C · relevos por los que pasó, en orden ([] = directo). */
  cadena?: string[];
}

export interface DepsMotorRelevo {
  /**
   * LAB1220C · tope de relevos de una cadena (saltos = relevos + 1), como origen, como relevo y en lo que anuncio. Por defecto
   * `MAX_RELEVOS_DEFECTO`; nunca más de `TECHO_RELEVOS`. Con 1, como en fase 1.
   */
  maxRelevos?: number;
  yo(): { neurona: string; uid?: string | null; nombre?: string | null; clave?: JsonWebKey | null } | null;
  carriles(): CarrilRelevo[];
  /** Manda un texto por un carril directo; true si el carril lo aceptó (o lo acusó). */
  enviarPorCarril(carrilId: string, texto: string): Promise<boolean> | boolean;
  /** Pública ECDH de cifrado de una neurona (vivo → instantánea → certificado → servidor en la app). */
  clavePublica(neurona: string): Promise<JsonWebKey | null>;
  cripto: CriptoRelevo;
  /** ¿Puedo hacer de relevo ahora para `bytes` más? (ajuste «mis neuronas», batería y datos del día). */
  puedoRelevar(bytes: number): { ok: boolean; motivo?: string };
  /** PUE0101A · peso de estabilidad de una vecina como puente (1 = no se corta). Sin él, todas valen igual. */
  estabilidad?(vecina: string): number;
  sumarRelevado?(bytes: number): void;
  entregar(m: MensajeRelevado): void;
  /** Una trama de archivo para mí: el que la recibe la pasa al motor con este canal de vuelta. */
  alArchivo?(origen: string, texto: string, canal: CanalArchivos, info: { relevo: string | null; nombreRelevo: string | null }): void;
  /** Cada trama que reenvío por otra neurona (para auditar qué ve un relevo; solo el banco lo usa). */
  alRelevar?(t: TramaDatos): void;
  /**
   * (LAB1220E) Testigo de una orden de prueba: anota SOLO tamaño y huella de lo sellado que pasa (nunca contenido) y
   * prueba a abrirlo con el `abrir` de este relevo (debe fallar). Lo enciende la orden; sin él, nada cambia.
   */
  testigo?: TestigoRelevo;
  anotar?(linea: string): void;
  ahora?(): number;
  esperar?(ms: number): Promise<void>;
}

export interface ResultadoRelevo {
  ok: boolean;
  confirmado: boolean;
  /** null = fue directo con el formato del relevo. */
  relevo: string | null;
  nombreRelevo: string | null;
  /** Tipo del primer carril. */
  carril: string | null;
  carrilId: string | null;
  intentos: Array<{ relevo: string | null; ok: boolean; detalle: string }>;
  ms: number;
  motivo?: string;
  /**
   * (LAB1220A) Tramos de la ruta usada: el primero es el carril por el que salió de verdad («propio»); el segundo, lo que
   * el relevo anunció de su carril con el destino («anunciado», no medido aquí) o «desconocido» si no lo dijo.
   */
  tramos?: TramoRuta[];
  /** LAB1220C · relevos de la ruta usada, en orden ([] = directo). Si el destino firmó la ruta, la que firmó. */
  cadena?: string[];
}

export interface TramoRuta {
  de: string;
  a: string;
  carril: string;
  /**
   * «propio» = el carril por el que salió este aparato; «declarado» (LAB1220C) = lo que dijo el relevo al reenviar esta
   * trama, devuelto por el destino en su acuse firmado; «anunciado» = lo que el relevo anunció de su carril (puede ser
   * de hace unos segundos); «desconocido» = sin dato.
   */
  fuente: "propio" | "anunciado" | "declarado" | "desconocido";
  /** LAB1220C · ida y vuelta medida de ese carril por quien lo tiene (ms); null = sin medir. */
  ms?: number | null;
}

/**
 * (LAB1220A) Ruta forzada por una orden de prueba de la cuenta: el relevo pedido (id o sus 8 primeros caracteres), si se
 * veta el directo y hasta cuándo vale. Solo se elige entre vecinas de MI cuenta con carril útil (las de otra cuenta ni
 * siquiera son candidatas) y nunca se cae a otra ruta: sin la pedida, el envío falla con su motivo.
 */
export interface RutaForzada {
  relevo?: string;
  /** LAB1220C · cadena concreta de relevos, en orden (cada uno id o sus 8 primeros caracteres). Manda sobre `relevo`. */
  relevos?: string[];
  vetarDirecto?: boolean;
  hasta?: number;
}

export interface OpcionesEnvioRelevo {
  /** Tiempo total para entregar (esperando ruta incluida). */
  plazoMs?: number;
  /** Espera del acuse por cada intento. */
  esperaAcuseMs?: number;
  /** (LAB1220A) Solo órdenes de prueba: ruta forzada. */
  forzado?: RutaForzada;
}

/** Trozo de archivo por relevo: cabe con holgura en una trama de Bluetooth (16 KiB) una vez en base64 y dentro de otro JSON. */
export const TROZO_RELEVO_BLE = 6 * 1024;
const ESPERA_SIN_RUTA_MS = 150;
const VETO_SIN_ACUSE_MS = 12_000;
const VETO_NEGATIVA_MS = 30_000;
const PLAZO_MENSAJE_MS = 20_000;
const ESPERA_ACUSE_MS = 2_500;
const PLAZO_TRAMA_ARCHIVO_MS = 45_000;
const ESPERA_LISTO_MS = 60_000;

export interface MotorRelevo {
  /** Texto `tu.rv*` que llegó por un carril directo. true si era del relevo. */
  recibir(texto: string, carrilId: string): boolean;
  /** Cambió algún carril: olvidar lo de vecinas caídas, volver a elegir rutas y anunciar si hace falta. */
  refrescar(): void;
  /** Llamar cada segundo o así: caducidad, anuncio periódico, rutas. */
  tic(): void;
  anunciar(): void;
  /** ¿Hay ruta ahora hacia `destino`? (sin anotar nada). */
  alcanza(destino: string): { relevo: string | null; nombreRelevo: string | null; carril: string; cadena: string[] } | null;
  enviarMensaje(destino: string, sobre: SobreMensaje, opts?: OpcionesEnvioRelevo): Promise<ResultadoRelevo>;
  /** (LAB1220A) ¿Hay ahora la ruta que pide una orden de prueba? (sin anotar nada). */
  alcanzaForzado(destino: string, f: RutaForzada): { ok: true; relevo: string | null; carril: string; cadena: string[] } | { ok: false; motivo: string };
  /** `forzado` (LAB1220A): un canal aparte, solo por la ruta pedida, que no se guarda para otros envíos. */
  canalHacia(destino: string, forzado?: RutaForzada): CanalArchivos;
  /** Destinos a los que llego por relevo ahora. */
  destinos(): string[];
  /** Hace cuánto (ms) tuve ruta hacia `destino`; null si nunca en esta sesión. Para decidir si merece esperar a que vuelva. */
  alcanzableHace(destino: string): number | null;
  nombreDe(neurona: string): string | null;
  /** Huella de una neurona: la de mi carril directo con ella o, si no lo hay, la que anuncian mis vecinas de la cuenta. */
  huellaDe(neurona: string): string | null;
  /** Pública ECDH de cifrado de una neurona según los anuncios de mi cuenta (respaldo de `clavePublica`). */
  claveAnunciada(neurona: string): JsonWebKey | null;
  estadisticas(): { relevadas: number; bytesRelevados: number; bucles: number; negativasDadas: number; negativasRecibidas: number; entregados: number; duplicados: number };
  parar(): void;
}

export function crearMotorRelevo(deps: DepsMotorRelevo): MotorRelevo {
  const ahora = deps.ahora ?? (() => Date.now());
  const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const anotar = (l: string) => {
    try {
      deps.anotar?.(l);
    } catch {
      /* el registro nunca tumba el envío */
    }
  };
  const tabla = new TablaAlcance();
  /** LAB1220C · tope de relevos de este motor. */
  const tope = Math.max(1, Math.min(TECHO_RELEVOS, Math.floor(Number.isFinite(deps.maxRelevos) ? (deps.maxRelevos as number) : MAX_RELEVOS_DEFECTO)));
  let seq = 0;
  let ultimoAnuncio = 0;
  let firmaVecinas = "";
  let parado = false;
  const rutas = new Map<string, { relevo: string | null; cadena: string[] }>();
  const vetos = new Map<string, number>();
  /** SIM1216: vetos «sin acuse» (blandos). Valen mientras haya otra ruta; si es la única, se reintenta por ella. */
  const vetosBlandos = new Set<string>();
  const esperasAcuse = new Map<string, (r: "ok" | "no") => void>();
  /** LAB1220C · la ruta que firmó el destino en el acuse de cada id (la lee quien esperaba el acuse). */
  const rutasAcuse = new Map<string, RutaAcuse>();
  /** LAB1220C · ruta (clave) por la que salió cada id propio: una negativa veta esa ruta y no otra. */
  const enCurso = new Map<string, { destino: string; clave: string | null; hasta: number }>();
  /** LAB1220C · tramas que reenvié como relevo: si el siguiente dice que no, se lo digo a quien me la dio. */
  const reenviadas = new Map<string, { carrilId: string; hasta: number }>();
  const esperasFa = new Map<string, (r: "ok" | "no") => void>();
  const entregados = new VistosAcotados(8192, 30 * 60_000);
  const tramasArchivo = new VistosAcotados(16384, 30 * 60_000);
  const canales = new Map<string, CanalArchivos>();
  const pasoAnotado = new Map<string, number>();
  const conRuta = new Map<string, number>();
  const est = { relevadas: 0, bytesRelevados: 0, bucles: 0, negativasDadas: 0, negativasRecibidas: 0, entregados: 0, duplicados: 0 };

  const nombre = (n: string | null): string => (n ? (tabla.nombreDe(n) ?? deps.carriles().find((c) => c.vecina === n)?.nombre ?? n.slice(0, 8)) : "directo");
  /** LAB1220C · «Tableta» o «Tableta>Caja»; «directo» sin relevos. */
  const nombreClave = (clave: string | null): string => (clave ? clave.split(">").map((n) => nombre(n)).join(">") : "directo");
  const yoN = () => deps.yo()?.neurona ?? null;
  /** La clave por las fuentes de la neurona (vivo, instantánea, certificado, servidor) y, si no hay, la anunciada por mi cuenta. */
  async function clave(n: string): Promise<JsonWebKey | null> {
    try {
      const k = await deps.clavePublica(n);
      if (k) return k;
    } catch {
      /* se prueba lo anunciado */
    }
    return tabla.claveDe(n, ahora());
  }

  function carrilesUtiles(): CarrilRelevo[] {
    try {
      return deps.carriles().filter((c) => CARRILES_RELEVO.has(c.tipo) && c.mismaCuenta);
    } catch {
      return [];
    }
  }
  function mejorCarrilCon(vecina: string, lista = carrilesUtiles()): CarrilRelevo | null {
    let mejor: CarrilRelevo | null = null;
    for (const c of lista) {
      if (c.vecina !== vecina) continue;
      if (!mejor || costeTramo({ carril: c.tipo, kbps: c.kbps, rttMs: c.rttMs }) < costeTramo({ carril: mejor.tipo, kbps: mejor.kbps, rttMs: mejor.rttMs })) mejor = c;
    }
    return mejor;
  }
  /** Vetos por ruta: la clave es el relevo («B») o la cadena entera («B>C», LAB1220C). */
  const vetado = (destino: string, clave: string) => (vetos.get(`${destino}|${clave}`) ?? 0) > ahora();
  function vetar(destino: string, clave: string | null, ms: number, motivo: string, blando = false): void {
    if (!clave) return;
    vetos.set(`${destino}|${clave}`, ahora() + ms);
    if (blando) vetosBlandos.add(`${destino}|${clave}`);
    else vetosBlandos.delete(`${destino}|${clave}`);
    anotar(`veto destino=${nombre(destino)} relevo=${nombreClave(clave)} ${Math.round(ms / 1000)}s motivo=${motivo.replace(/\s+/g, "-")}`);
  }

  interface Ruta {
    /** Primer relevo (null = directo). */
    relevo: string | null;
    /** LAB1220C · relevos en orden ([] = directo). */
    cadena: string[];
    carril: CarrilRelevo;
    costeMs: number;
    tramos: RutaCandidata["tramos"];
  }
  type Candidata = RutaCandidata & { carril: CarrilRelevo; cadena: string[] };

  /** LAB1220C · candidatas por relevo o cadena hacia `destino` (solo por vecinas de mi cuenta con carril útil y que ofrecen). */
  function candidatasRelevo(destino: string, t: number, lista: CarrilRelevo[], maxRel = tope): { cands: Candidata[]; noOfrece: Candidata[] } {
    const yo = yoN();
    const cands: Candidata[] = [];
    const noOfrece: Candidata[] = [];
    if (!yo) return { cands, noOfrece };
    for (const r of tabla.rutasHacia(destino, t, { yo, maxRelevos: maxRel })) {
      const c = mejorCarrilCon(r.cadena[0], lista);
      if (!c) continue;
      const cand: Candidata = { relevo: r.cadena[0], cadena: r.cadena, carril: c, tramos: [{ carril: c.tipo, kbps: c.kbps, rttMs: c.rttMs }, ...r.tramos], peso: deps.estabilidad?.(r.cadena[0]) ?? 1 };
      (r.ofrece ? cands : noOfrece).push(cand);
    }
    return { cands, noOfrece };
  }

  /** LAB1220C · ¿llego a `destino` solo con más relevos de los que permite mi tope? (para decirlo en vez de esperar). */
  function soloMasAllaDelTope(destino: string): boolean {
    if (tope >= TECHO_RELEVOS) return false;
    const { cands } = candidatasRelevo(destino, ahora(), carrilesUtiles(), TECHO_RELEVOS);
    return cands.length > 0 && cands.every((c) => c.cadena.length > tope);
  }

  function calcular(destino: string): { ruta: Ruta | null; motivo: MotivoRuta; cambia: boolean } {
    const t = ahora();
    const lista = carrilesUtiles();
    const cands: Candidata[] = [];
    // Directo: solo con el formato del relevo si el destino lo entiende (una app anterior va por el camino de siempre).
    const directo = mejorCarrilCon(destino, lista);
    if (directo && tabla.hablaRelevo(destino, t)) cands.push({ relevo: null, cadena: [], carril: directo, tramos: [{ carril: directo.tipo, kbps: directo.kbps, rttMs: directo.rttMs }] });
    cands.push(...candidatasRelevo(destino, t, lista).cands);
    const claves = (c: Candidata) => claveRuta(c);
    let vetados = new Set(cands.map(claves).filter((k): k is string => !!k && vetado(destino, k)));
    // SIM1216: una trama sin acuse (se perdió una en el cable) vetaba al único relevo 12 s y el mensaje quedaba sin ruta
    // aunque el relevo siguiera ahí. Un veto blando no deja sin ruta: si no queda otra, se reintenta por esa misma.
    if (vetados.size && cands.every((c) => { const k = claves(c); return !!k && vetados.has(k); }) && [...vetados].every((v) => vetosBlandos.has(`${destino}|${v}`))) vetados = new Set();
    const d = elegirRuta(cands, rutas.get(destino) ?? null, vetados);
    if (!d.ruta) return { ruta: null, motivo: d.motivo, cambia: d.cambia };
    const claveElegida = claveRuta(d.ruta);
    const elegida = cands.find((c) => claves(c) === claveElegida) ?? null;
    return { ruta: elegida ? { relevo: elegida.relevo, cadena: elegida.cadena, carril: elegida.carril, costeMs: d.ruta.costeMs, tramos: elegida.tramos } : null, motivo: d.motivo, cambia: d.cambia };
  }

  /** Ruta hacia `destino`; si cambia, la anota con su motivo. */
  function rutaHacia(destino: string): Ruta | null {
    const antes = rutas.get(destino) ?? null;
    const { ruta, motivo, cambia } = calcular(destino);
    if (cambia) {
      const de = antes ? nombreClave(claveRuta(antes)) : "-";
      const a = ruta ? nombreClave(claveRuta(ruta)) : "-";
      const resto = ruta && ruta.relevo ? ruta.tramos.slice(1).map((x) => `+${x.carril ?? "?"}`).join("") || "+?" : "";
      anotar(`ruta destino=${nombre(destino)} de=${de} a=${a} motivo=${motivo}${ruta ? ` carril=${ruta.carril.tipo}${resto} coste=${Math.round(ruta.costeMs)}ms${ruta.relevo && deps.estabilidad ? ` estabilidad=x${deps.estabilidad(ruta.relevo).toFixed(2)}` : ""}` : ""}`);
    }
    if (ruta) {
      rutas.set(destino, { relevo: ruta.relevo, cadena: ruta.cadena });
      conRuta.set(destino, ahora());
    }
    else rutas.delete(destino);
    return ruta;
  }

  /** (LAB1220A) Id de la vecina de mi cuenta que nombra la orden (exacto o por sus 8 primeros caracteres, sin ambigüedad). */
  function resolverRelevo(pedido: string, lista: CarrilRelevo[]): string | null {
    const vecinas = Array.from(new Set(lista.map((c) => c.vecina)));
    const p = pedido.toLowerCase();
    const exacta = vecinas.find((v) => v.toLowerCase() === p);
    if (exacta) return exacta;
    if (!/^[0-9a-f]{8}$/.test(p)) return null;
    const por = vecinas.filter((v) => v.toLowerCase().startsWith(p));
    return por.length === 1 ? por[0] : null;
  }

  /** LAB1220C · ¿el relevo `pedido` (id o 8 hex, ya en minúsculas) es la neurona `n`? */
  const coincide = (pedido: string, n: string): boolean => {
    const x = n.toLowerCase();
    return x === pedido || (/^[0-9a-f]{8}$/.test(pedido) && x.startsWith(pedido));
  };

  /** (LAB1220A) La ruta que pide una orden de prueba, o el motivo de que no exista. Nunca otra. (LAB1220C: o una cadena.) */
  function rutaForzada(destino: string, f: RutaForzada): { ruta: Ruta; motivo?: undefined } | { ruta: null; motivo: string } {
    const t = ahora();
    if (typeof f.hasta === "number" && f.hasta <= t) return { ruta: null, motivo: "orden-caducada" };
    const lista = carrilesUtiles();
    const pedidos = (f.relevos?.length ? f.relevos : f.relevo ? [f.relevo] : []).map((x) => String(x).toLowerCase());
    if (pedidos.length > TECHO_RELEVOS || pedidos.length > tope) return { ruta: null, motivo: "demasiados-relevos" };
    if (new Set(pedidos).size !== pedidos.length) return { ruta: null, motivo: "cadena-invalida" };
    let primero: string | null = null;
    if (pedidos.length) {
      primero = resolverRelevo(pedidos[0], lista);
      if (!primero) return { ruta: null, motivo: "relevo-sin-alcance" };
      if (primero === destino || pedidos.some((p) => coincide(p, destino))) return { ruta: null, motivo: "relevo-es-el-destino" };
    }
    const cands: Candidata[] = [];
    if (!primero && !f.vetarDirecto) {
      const directo = mejorCarrilCon(destino, lista);
      if (directo && tabla.hablaRelevo(destino, t)) cands.push({ relevo: null, cadena: [], carril: directo, tramos: [{ carril: directo.tipo, kbps: directo.kbps, rttMs: directo.rttMs }] });
    }
    const { cands: ofrecen, noOfrece } = candidatasRelevo(destino, t, lista);
    // Con relevos pedidos, solo la cadena que encaja entera (misma longitud, cada uno el pedido); sin pedir, cualquiera.
    const encaja = (c: Candidata) => !primero || (c.cadena.length === pedidos.length && c.cadena[0] === primero && c.cadena.every((n, i) => coincide(pedidos[i], n)));
    cands.push(...ofrecen.filter(encaja));
    if (!cands.length) return { ruta: null, motivo: noOfrece.some(encaja) ? "relevo-no-ofrece" : "relevo-sin-alcance" };
    const mejor = cands.map((c) => ({ c, coste: costeRuta(c) })).sort((a, b) => a.coste - b.coste || String(claveRuta(a.c)).localeCompare(String(claveRuta(b.c))))[0];
    return { ruta: { relevo: mejor.c.relevo, cadena: mejor.c.cadena, carril: mejor.c.carril, costeMs: mejor.coste, tramos: mejor.c.tramos } };
  }

  /**
   * (LAB1220A) Tramos de una ruta con lo que se sabe: el primero se usó de verdad («propio», con la ida y vuelta medida de
   * mi carril); los demás, (LAB1220C) los que declaró cada relevo al reenviar esta trama y devolvió el destino en su acuse
   * firmado («declarado», con la ida y vuelta medida del carril de salida de ese relevo) o, si el destino no los devolvió
   * (relevo o destino de fase 1), lo que anunciaron los relevos («anunciado», sin ms: no es de esta trama).
   */
  function tramosDe(origen: string, destino: string, r: Ruta, rt?: RutaAcuse | null): { tramos: TramoRuta[]; cadena: string[] } {
    const ms0 = typeof r.carril.rttMs === "number" ? r.carril.rttMs : null;
    if (rt && rt.r[0] === origen && rt.r.length >= 1 && !rt.r.includes(destino)) {
      const nodos = [...rt.r, destino];
      const tramos: TramoRuta[] = [];
      for (let i = 0; i + 1 < nodos.length; i++) {
        const de = nodos[i];
        const a = nodos[i + 1];
        if (i === 0) {
          tramos.push({ de, a, carril: r.carril.tipo, fuente: "propio", ms: ms0 });
          continue;
        }
        const sello = rt.m.find((x) => x.n === de);
        if (sello) tramos.push({ de, a, carril: sello.cs, fuente: "declarado", ms: sello.l });
        else if (a === destino && rt.ce) tramos.push({ de, a, carril: rt.ce, fuente: "declarado", ms: null });
        else tramos.push({ de, a, carril: "", fuente: "desconocido", ms: null });
      }
      return { tramos, cadena: rt.r.slice(1) };
    }
    const nodos = [origen, ...r.cadena, destino];
    const tramos: TramoRuta[] = [];
    for (let i = 0; i + 1 < nodos.length; i++) {
      if (i === 0) {
        tramos.push({ de: nodos[0], a: nodos[1], carril: r.carril.tipo, fuente: "propio", ms: ms0 });
        continue;
      }
      const carril = r.tramos[i]?.carril;
      tramos.push({ de: nodos[i], a: nodos[i + 1], carril: carril ?? "", fuente: carril ? "anunciado" : "desconocido", ms: null });
    }
    return { tramos, cadena: [...r.cadena] };
  }

  /** LAB1220C · la trama de datos que sale de aquí por la ruta `r` (cadena, saltos y, si es forzada, sin atajos). */
  function tramaPor(r: Ruta, destino: string, id: string, k: TramaDatos["k"], p: string, forzada: boolean): TramaDatos | null {
    const yo = deps.yo();
    if (!yo) return null;
    return {
      t: T_DATOS,
      v: 1,
      id,
      o: yo.neurona,
      d: destino,
      ...(yo.uid ? { u: yo.uid } : {}),
      r: [yo.neurona],
      // `ttl` en el rango de fase 1 (un relevo de fase 1 la lee y, si no puede, dice que no); `s` son los saltos de verdad.
      ttl: MAX_SALTOS,
      k,
      p,
      ...(r.cadena.length ? { c: [...r.cadena] } : {}),
      s: r.cadena.length + 1,
      ...(forzada ? { fz: 1 as const } : {}),
      x: 2,
    };
  }

  /** LAB1220C · apunta por qué ruta salió un id propio (para vetar esa ruta si alguien dice que no). */
  function apuntarSalida(id: string, destino: string, r: Ruta): void {
    enCurso.set(id, { destino, clave: claveRuta(r), hasta: ahora() + 60_000 });
    if (enCurso.size > 2048) for (const [x, v] of enCurso) if (v.hasta < ahora()) enCurso.delete(x);
  }

  async function mandar(t: TramaDatos, carril: CarrilRelevo): Promise<boolean> {
    try {
      return !!(await deps.enviarPorCarril(carril.id, JSON.stringify(t)));
    } catch {
      return false;
    }
  }
  function nuevoId(pref: string): string {
    try {
      return `${pref}${crypto.randomUUID()}`;
    } catch {
      return `${pref}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    }
  }

  function anunciar(): void {
    const yo = deps.yo();
    if (!yo || parado) return;
    const lista = carrilesUtiles();
    const t = ahora();
    const vecinas: VecinaAnunciada[] = lista.map((c) => {
      const e = tabla.claveDe(c.vecina, t);
      return {
        n: c.vecina,
        c: c.tipo,
        k: c.kbps,
        l: c.rttMs,
        r: tabla.hablaRelevo(c.vecina, t) ? 1 : 0,
        ...(c.huella ? { h: c.huella } : {}),
        ...(e ? { e } : {}),
        ...(tope >= 2 && tabla.entiendeCadenas(c.vecina, t) ? { m: 1 as const } : {}),
      };
    });
    const base = { yo: yo.neurona, uid: yo.uid ?? null, nombre: yo.nombre ?? null, seq: ++seq, ofrezco: deps.puedoRelevar(0).ok, clave: yo.clave ?? null, vecinas };
    ultimoAnuncio = t;
    // LAB1220C: con cadenas, cada vecina recibe su anuncio (horizonte dividido: lo lejano que no pasa por ella).
    const lejanas = lejanasPorVecina(lista, t);
    const hechas = new Set<string>();
    for (const c of lista) {
      if (hechas.has(c.vecina)) continue;
      const mejor = mejorCarrilCon(c.vecina, lista);
      if (!mejor) continue;
      hechas.add(c.vecina);
      const texto = JSON.stringify(crearAnuncio({ ...base, multisalto: tope >= 2, lejanas: lejanas.get(c.vecina) ?? [] }));
      void Promise.resolve(deps.enviarPorCarril(mejor.id, texto)).catch(() => false);
    }
  }

  /** LAB1220C · lo lejano (grado ≥ 2) que anuncio a cada vecina, con horizonte dividido. Vacío con tope 1. */
  function lejanasPorVecina(lista: CarrilRelevo[], t: number) {
    const out = new Map<string, ReturnType<TablaAlcance["alcanceParaAnunciar"]>>();
    const yo = yoN();
    if (!yo || tope < 2 || !deps.puedoRelevar(0).ok) return out;
    const directas = new Map<string, TramoAnunciado>();
    for (const c of lista) {
      if (directas.has(c.vecina)) continue;
      const m = mejorCarrilCon(c.vecina, lista);
      if (m) directas.set(c.vecina, { c: m.tipo, k: m.kbps, l: m.rttMs });
    }
    for (const v of directas.keys()) out.set(v, tabla.alcanceParaAnunciar({ yo, para: v, ahora: t, maxRelevos: tope, directas }));
    return out;
  }

  function firmaDeVecinas(): string {
    const t = ahora();
    const lista = carrilesUtiles();
    const lejos = Array.from(lejanasPorVecina(lista, t))
      .map(([v, xs]) => `${v}:${xs.map((x) => `${x.n}<${x.p.join(">")}`).join(";")}`)
      .sort()
      .join(",");
    return (
      lista
        .map((c) => `${c.vecina}:${c.tipo}:${tabla.hablaRelevo(c.vecina, t) ? 1 : 0}:${tabla.entiendeCadenas(c.vecina, t) ? 1 : 0}`)
        .sort()
        .join(",") + `|${deps.puedoRelevar(0).ok ? 1 : 0}|${lejos}`
    );
  }

  function reelegirRutas(): void {
    for (const d of Array.from(rutas.keys())) rutaHacia(d);
  }

  function refrescar(): void {
    if (parado) return;
    const presentes = new Set(carrilesUtiles().map((c) => c.vecina));
    for (const v of tabla.vecinas()) {
      if (!presentes.has(v)) {
        tabla.olvidar(v);
        anotar(`vecina-caida ${nombre(v)}: se olvida lo que anunciaba`);
      }
    }
    const f = firmaDeVecinas();
    if (f !== firmaVecinas) {
      firmaVecinas = f;
      anunciar();
    }
    reelegirRutas();
  }

  function tic(): void {
    if (parado) return;
    const t = ahora();
    for (const v of tabla.caducar(t)) anotar(`anuncio-caducado ${nombre(v)}`);
    for (const d of tabla.destinos(t, { maxRelevos: tope })) conRuta.set(d, t);
    if (t - ultimoAnuncio >= ANUNCIO_MS) {
      firmaVecinas = firmaDeVecinas();
      anunciar();
    } else {
      refrescar();
    }
    reelegirRutas();
  }

  function negar(t: TramaDatos, carril: CarrilRelevo, motivo: string): void {
    const yo = yoN();
    if (!yo) return;
    est.negativasDadas++;
    anotar(`no-relevo o=${nombre(t.o)} d=${nombre(t.d)} motivo=${motivo.replace(/\s+/g, "-")}`);
    const n: TramaNegativa = { t: T_NEGATIVA, v: 1, id: t.id, d: t.d, n: yo, m: motivo };
    void Promise.resolve(deps.enviarPorCarril(carril.id, JSON.stringify(n))).catch(() => false);
  }

  /**
   * LAB1220C · por dónde reenvío una trama que no es para mí, o el motivo de no hacerlo. Directo con el destino si lo tengo
   * (salvo ruta forzada con más relevos detrás); si no, al siguiente de la cadena SOLO si tengo carril directo con él y mi
   * tabla dice que llega al destino por el resto de la cadena.
   */
  function salidaDeRelevo(t: TramaDatos, yo: string): { carril: CarrilRelevo } | { motivo: string } {
    const soy = t.r.length; // soy el relevo número `soy` (1 = el primero)
    const relevos = t.c ? t.c.length : soy;
    const quedan = typeof t.s === "number" ? t.s : t.ttl;
    // Con tope 1 (fase 1) se comporta como entonces: solo primer relevo, y solo hacia un carril directo con el destino.
    if (quedan <= 0 || soy > tope || relevos > tope || (tope < 2 && soy >= MAX_SALTOS)) return { motivo: "demasiados saltos" };
    if (t.c && t.c[soy - 1] !== yo) return { motivo: "no soy el relevo que pide la cadena" };
    const siguientes = t.c ? t.c.slice(soy) : [];
    const directo = mejorCarrilCon(t.d);
    if (directo && (!siguientes.length || !t.fz)) return { carril: directo };
    if (!siguientes.length) return { motivo: `no tengo carril directo con ${nombre(t.d)}` };
    const sig = siguientes[0];
    const c = mejorCarrilCon(sig);
    if (!c) return { motivo: `no tengo carril directo con ${nombre(sig)}` };
    const llega = tabla.rutasHacia(t.d, ahora(), { yo, maxRelevos: TECHO_RELEVOS }).some((r) => r.cadena.join(">") === siguientes.join(">"));
    if (!llega) return { motivo: `mi tabla no dice que ${nombre(sig)} llegue a ${nombre(t.d)}` };
    return { carril: c };
  }

  /** Hacer de relevo: comprobaciones en orden y reenvío por un carril directo con el destino o con el siguiente de la cadena. */
  async function relevar(t: TramaDatos, carril: CarrilRelevo, yo: string): Promise<void> {
    const llegada = ahora();
    if (!carril.mismaCuenta) return negar(t, carril, "solo hago de relevo entre neuronas de mi cuenta");
    if (t.r.includes(yo)) {
      est.bucles++;
      anotar(`bucle-cortado id=${t.id.slice(0, 12)} r=${t.r.map((n) => nombre(n)).join(">")}`);
      return;
    }
    if (t.r[t.r.length - 1] !== carril.vecina) return; // la ruta no acaba en quien me la da: trama falsa, se tira
    const sal = salidaDeRelevo(t, yo);
    if ("motivo" in sal) return negar(t, carril, sal.motivo);
    const salida = sal.carril;
    const bytes = t.p.length;
    const p = deps.puedoRelevar(bytes);
    if (!p.ok) return negar(t, carril, p.motivo ?? "tope de relevo");
    // LAB1220C: mi marca (declarada) si el origen la entiende; saltos que quedan; `ttl` nunca por debajo de 0.
    const sello: SelloSalto = { n: yo, ce: carril.tipo, cs: salida.tipo, l: typeof salida.rttMs === "number" ? salida.rttMs : null, q: Math.max(0, ahora() - llegada) };
    const fuera: TramaDatos = {
      ...t,
      r: [...t.r, yo],
      ttl: Math.max(0, t.ttl - 1),
      ...(typeof t.s === "number" ? { s: t.s - 1 } : {}),
      ...(t.x === 2 ? { m: [...(t.m ?? []), sello] } : {}),
    };
    reenviadas.set(t.id, { carrilId: carril.id, hasta: ahora() + 60_000 });
    if (reenviadas.size > 4096) for (const [x, v] of reenviadas) if (v.hasta < ahora()) reenviadas.delete(x);
    try {
      deps.alRelevar?.(t);
    } catch {
      /* solo auditoría */
    }
    try {
      deps.testigo?.relevo?.(t, (sobre) => deps.cripto.abrir(sobre)); // LAB1220E
    } catch {
      /* solo testigo */
    }
    const ok = await mandar(fuera, salida);
    if (!ok) return negar(t, carril, `el carril con ${nombre(salida.vecina)} no aceptó la trama`);
    est.relevadas++;
    est.bytesRelevados += bytes;
    try {
      deps.sumarRelevado?.(bytes);
    } catch {
      /* contador */
    }
    const clave = `${t.o}|${t.d}`;
    if (ahora() - (pasoAnotado.get(clave) ?? 0) > 30_000) {
      pasoAnotado.set(clave, ahora());
      anotar(`relevo-pasa o=${nombre(t.o)} d=${nombre(t.d)} entra=${carril.tipo} sale=${salida.tipo}${salida.vecina !== t.d ? ` siguiente=${nombre(salida.vecina)}` : ""}`);
    }
  }

  /** Respuestas (acuses) recién mandadas: si el relevo dice que no, se repiten por otra ruta. */
  const respuestas = new Map<string, { destino: string; k: "a" | "fa"; p: string; hasta: number }>();

  async function responder(destino: string, k: "a" | "fa", p: string, id: string): Promise<void> {
    const yo = deps.yo();
    if (!yo) return;
    respuestas.set(id, { destino, k, p, hasta: ahora() + 15_000 });
    if (respuestas.size > 512) for (const [x, v] of respuestas) if (v.hasta < ahora()) respuestas.delete(x);
    for (let i = 0; i < 3; i++) {
      const r = rutaHacia(destino);
      const t = r ? tramaPor(r, destino, id, k, p, false) : null;
      if (r && t) {
        apuntarSalida(id, destino, r);
        if (await mandar(t, r.carril)) return;
        vetar(destino, claveRuta(r), 5_000, "el carril no aceptó la respuesta");
      }
      await esperar(200);
    }
  }

  async function paraMi(t: TramaDatos, carril: CarrilRelevo, yo: string): Promise<void> {
    const relevo = t.r.length > 1 ? t.r[1] : null;
    const cadena = t.r.slice(1);
    const nombreRelevo = relevo ? nombre(relevo) : null;
    if (deps.testigo?.destino && (t.k === "m" || t.k === "f")) {
      try {
        deps.testigo.destino(t, (t.k === "m" ? entregados : tramasArchivo).tiene(t.id, ahora())); // LAB1220E
      } catch {
        /* solo testigo */
      }
    }
    if (t.k === "m") {
      const repetido = entregados.tiene(t.id, ahora());
      if (!repetido) {
        const sobre = await abrirMensaje(deps.cripto, t, yo);
        if (!sobre || sobre.id !== t.id) {
          anotar(`rechazado id=${t.id.slice(0, 12)} o=${nombre(t.o)}: no abre o la firma no es de esa neurona`);
          return;
        }
        if (!entregados.visto(t.id, ahora())) {
          est.entregados++;
          try {
            deps.entregar({ sobre, origen: t.o, relevo, nombreRelevo, carril, cadena });
          } catch {
            /* un oyente roto no tumba el acuse */
          }
        }
      } else {
        est.duplicados++;
      }
      const pub = await clave(t.o);
      if (!pub) return;
      // LAB1220C: si el origen lo entiende, la ruta por la que llegó (con las marcas de los relevos) va firmada en el acuse.
      const rt: RutaAcuse | undefined = t.x === 2 ? { r: [...t.r], m: [...(t.m ?? [])], ce: carril.tipo } : undefined;
      const p = await sellarAcuse(deps.cripto, pub, yo, t.o, t.id, rt);
      if (p) await responder(t.o, "a", p, `a:${t.id}`);
      return;
    }
    if (t.k === "a") {
      const a = await abrirAcuseConRuta(deps.cripto, t, yo);
      if (a) {
        if (a.ruta && esperasAcuse.has(a.id)) rutasAcuse.set(a.id, a.ruta);
        esperasAcuse.get(a.id)?.("ok");
      }
      return;
    }
    if (t.k === "fa") {
      esperasFa.get(t.p)?.("ok");
      return;
    }
    // k === "f"
    void responder(t.o, "fa", t.id, `fa:${t.id}`);
    if (tramasArchivo.visto(t.id, ahora())) {
      est.duplicados++;
      return;
    }
    const canal = canalHacia(t.o) as CanalArchivos & { _entregar(x: string): boolean };
    if (deps.alArchivo) {
      try {
        deps.alArchivo(t.o, t.p, canal, { relevo, nombreRelevo });
      } catch {
        /* el motor de archivos decide */
      }
    } else canal._entregar(t.p);
  }

  function recibir(texto: string, carrilId: string): boolean {
    if (typeof texto !== "string" || !texto.startsWith('{"t":"tu.rv')) return false;
    if (parado) return true;
    const carril = deps.carriles().find((c) => c.id === carrilId);
    if (!carril) return true;
    const yo = yoN();
    if (!yo) return true;
    const x = parsear(texto) as { t?: unknown } | null;
    if (!x) return true;
    if (x.t === T_ANUNCIO) {
      if (!carril.mismaCuenta) return true; // fase 1: solo anuncios de mi cuenta
      const a = leerAnuncio(x);
      if (!a) return true;
      const r = tabla.registrar(carril.vecina, a, ahora());
      if (r === "nuevo" || r === "cambio") {
        // Lo que esta vecina dice ahora es nuevo: sus vetos (dijo que no, o no llegó el acuse por ella) dejan de valer.
        // (LAB1220C: también los de las cadenas que empiezan por ella.)
        for (const k of Array.from(vetos.keys())) if ((k.split("|")[1] ?? "").split(">")[0] === carril.vecina) vetos.delete(k);
        const lejos = (a.vk ?? []).map((v) => `${nombre(v.n)}<${v.p.map((n) => nombre(n)).join(">")}`).join(",");
        anotar(`tabla ${nombre(carril.vecina)} ${a.rel ? "releva" : "no-releva"} alcanza=${a.vs.filter((v) => v.r === 1).map((v) => `${nombre(v.n)}(${v.c})`).join(",") || "-"}${lejos ? ` lejos=${lejos}` : ""}`);
        // Conocerla (o lo nuevo que alcanza) cambia lo que yo anuncio: LAB1220C lo propaga en cuanto cambia.
        const f = firmaDeVecinas();
        if (f !== firmaVecinas) {
          firmaVecinas = f;
          anunciar();
        }
        reelegirRutas();
      }
      return true;
    }
    if (x.t === T_NEGATIVA) {
      const n = leerNegativa(x);
      if (!n || n.n !== carril.vecina) return true;
      est.negativasRecibidas++;
      // LAB1220C: si la trama la reenvié yo como relevo, la negativa vuelve a quien me la dio (con quién dijo que no).
      const mia = enCurso.get(n.id);
      const paso = reenviadas.get(n.id);
      if (!mia && paso && paso.hasta > ahora()) {
        reenviadas.delete(n.id);
        const ng: TramaNegativa = { t: T_NEGATIVA, v: 1, id: n.id, d: n.d, n: yo, m: `${nombre(n.n)}: ${n.m}`.slice(0, 200) };
        void Promise.resolve(deps.enviarPorCarril(paso.carrilId, JSON.stringify(ng))).catch(() => false);
        anotar(`negativa-vuelve id=${n.id.slice(0, 12)} de=${nombre(n.n)} motivo=${n.m.replace(/\s+/g, "-")}`);
        return true;
      }
      vetar(n.d, mia && mia.clave && mia.clave.split(">")[0] === n.n ? mia.clave : n.n, VETO_NEGATIVA_MS, n.m);
      esperasAcuse.get(n.id)?.("no");
      esperasFa.get(n.id)?.("no");
      const resp = respuestas.get(n.id);
      if (resp && resp.hasta > ahora()) void responder(resp.destino, resp.k, resp.p, n.id); // el acuse, por otra ruta
      reelegirRutas();
      return true;
    }
    if (x.t === T_DATOS) {
      const t = leerTramaDatos(x);
      if (!t) return true;
      if (t.d === yo) void paraMi(t, carril, yo);
      else void relevar(t, carril, yo);
      return true;
    }
    return true;
  }

  function esperarRespuesta(mapa: Map<string, (r: "ok" | "no") => void>, id: string, ms: number): Promise<"ok" | "no" | "tiempo"> {
    return new Promise((res) => {
      const reloj = setTimeout(() => {
        mapa.delete(id);
        res("tiempo");
      }, ms);
      mapa.set(id, (r) => {
        clearTimeout(reloj);
        mapa.delete(id);
        res(r);
      });
    });
  }

  async function enviarMensaje(destino: string, sobre: SobreMensaje, opts: OpcionesEnvioRelevo = {}): Promise<ResultadoRelevo> {
    const inicio = ahora();
    const plazo = opts.plazoMs ?? PLAZO_MENSAJE_MS;
    const espera = opts.esperaAcuseMs ?? ESPERA_ACUSE_MS;
    const intentos: ResultadoRelevo["intentos"] = [];
    const fallo = (motivo: string): ResultadoRelevo => ({ ok: false, confirmado: false, relevo: null, nombreRelevo: null, carril: null, carrilId: null, intentos, ms: ahora() - inicio, motivo });
    const yo = deps.yo();
    if (!yo) return fallo("sin identidad de neurona");
    const f = opts.forzado;
    if (f) {
      // LAB1220A: una orden de prueba sin su ruta no espera ni elige otra: falla ya, sin mandar nada.
      const rf = rutaForzada(destino, f);
      if (!rf.ruta) {
        const pedida = f.relevos?.length ? f.relevos.join(">") : f.relevo ? nombre(f.relevo) : "-";
        anotar(`ruta-forzada destino=${nombre(destino)} por=${pedida} motivo=${rf.motivo}`);
        return fallo(rf.motivo);
      }
      anotar(`ruta-forzada destino=${nombre(destino)} por=${nombreClave(claveRuta(rf.ruta))} vetado=${f.vetarDirecto ? "directo" : "-"} carril=${rf.ruta.carril.tipo}`);
    } else if (!calcular(destino).ruta && soloMasAllaDelTope(destino)) {
      // LAB1220C: hay camino, pero con más relevos de los que permite el tope: se dice ya, sin esperar el plazo.
      anotar(`sin-ruta destino=${nombre(destino)} motivo=demasiados-relevos tope=${tope}`);
      return fallo("demasiados-relevos");
    }
    const pub = await clave(destino);
    if (!pub) return fallo("sin la clave de cifrado de esa neurona: no se manda en claro");
    const p = await sellarMensaje(deps.cripto, pub, yo.neurona, destino, sobre);
    if (!p) return fallo("no se pudo sellar el mensaje");
    let esperando = false;
    while (!parado && ahora() - inicio < plazo) {
      let r: Ruta | null;
      if (f) {
        const rf = rutaForzada(destino, f);
        if (!rf.ruta) return fallo(rf.motivo);
        r = rf.ruta;
      } else r = rutaHacia(destino);
      if (!r) {
        if (!esperando) {
          esperando = true;
          anotar(`en-espera destino=${nombre(destino)} id=${sobre.id.slice(0, 12)}: sin ruta, se espera a que aparezca`);
        }
        await esperar(ESPERA_SIN_RUTA_MS);
        continue;
      }
      if (esperando) {
        esperando = false;
        anotar(`reanuda destino=${nombre(destino)} id=${sobre.id.slice(0, 12)} por=${nombreClave(claveRuta(r))} tras=${ahora() - inicio}ms`);
      }
      const t = tramaPor(r, destino, sobre.id, "m", p, !!f);
      if (!t) return fallo("sin identidad de neurona");
      apuntarSalida(sobre.id, destino, r);
      rutasAcuse.delete(sobre.id);
      const salida = esperarRespuesta(esperasAcuse, sobre.id, espera);
      const ok = await mandar(t, r.carril);
      if (!ok) {
        esperasAcuse.get(sobre.id)?.("no");
        await salida;
        intentos.push({ relevo: r.relevo, ok: false, detalle: "el carril no aceptó la trama" });
        vetar(destino, claveRuta(r), 5_000, "el carril no aceptó la trama");
        await esperar(ESPERA_SIN_RUTA_MS);
        continue;
      }
      const res = await salida;
      if (res === "ok") {
        intentos.push({ relevo: r.relevo, ok: true, detalle: "acuse sellado del destino" });
        const rt = rutasAcuse.get(sobre.id) ?? null;
        rutasAcuse.delete(sobre.id);
        const { tramos, cadena } = tramosDe(yo.neurona, destino, r, rt);
        const porQuien = nombreClave(cadena.length ? cadena.join(">") : null);
        anotar(`entregado destino=${nombre(destino)} por=${porQuien} intento=${intentos.length} ms=${ahora() - inicio}`);
        const primero = cadena[0] ?? null;
        return { ok: true, confirmado: true, relevo: primero, nombreRelevo: primero ? nombre(primero) : null, carril: r.carril.tipo, carrilId: r.carril.id, intentos, ms: ahora() - inicio, tramos, cadena };
      }
      if (res === "no") {
        intentos.push({ relevo: r.relevo, ok: false, detalle: "el relevo dijo que no" });
        if (f) return fallo("relevo-dijo-que-no"); // LAB1220A: forzado, no se busca otro
        continue;
      }
      intentos.push({ relevo: r.relevo, ok: false, detalle: `sin acuse en ${espera} ms` });
      if (!f) vetar(destino, claveRuta(r), VETO_SIN_ACUSE_MS, `sin acuse en ${espera} ms`, true);
    }
    anotar(`agotado destino=${nombre(destino)} id=${sobre.id.slice(0, 12)} intentos=${intentos.length} ms=${ahora() - inicio}`);
    if (f) return fallo("relevo-sin-acuse");
    return fallo(intentos.length ? "ningún relevo entregó a tiempo" : "ninguna neurona de tu cuenta llega a esa neurona ahora");
  }

  function canalHacia(destino: string, forzado?: RutaForzada): CanalArchivos {
    const hecho = forzado ? null : canales.get(destino);
    if (hecho) return hecho;
    // LAB1220A: con ruta forzada cada trama va SOLO por la ruta pedida (si desaparece, espera dentro del plazo y si no, falla).
    const rutaCanal = (): Ruta | null => (forzado ? rutaForzada(destino, forzado).ruta : rutaHacia(destino));
    const hayRuta = (): boolean => !!(forzado ? rutaForzada(destino, forzado).ruta : calcular(destino).ruta);
    const oyentes = new Set<(d: string | ArrayBuffer) => void>();
    let pendientes = 0;
    let cola: Promise<unknown> = Promise.resolve();

    async function fiable(texto: string): Promise<boolean> {
      const yo = deps.yo();
      if (!yo) return false;
      const id = nuevoId("f:");
      const inicio = ahora();
      while (!parado && ahora() - inicio < PLAZO_TRAMA_ARCHIVO_MS) {
        if (forzado && typeof forzado.hasta === "number" && forzado.hasta <= ahora()) return false;
        const r = rutaCanal();
        if (!r) {
          await esperar(ESPERA_SIN_RUTA_MS);
          continue;
        }
        const t = tramaPor(r, destino, id, "f", texto, !!forzado);
        if (!t) return false;
        apuntarSalida(id, destino, r);
        const espera = Math.max(1500, Math.min(8000, Math.round(r.costeMs * 6)));
        const salida = esperarRespuesta(esperasFa, id, espera);
        if (!(await mandar(t, r.carril))) {
          esperasFa.get(id)?.("no");
          await salida;
          vetar(destino, claveRuta(r), 5_000, "el carril no aceptó la trama");
          await esperar(ESPERA_SIN_RUTA_MS);
          continue;
        }
        const res = await salida;
        if (res === "ok") return true;
        if (res === "tiempo" && !forzado) vetar(destino, claveRuta(r), VETO_SIN_ACUSE_MS, "trama de archivo sin acuse", true);
      }
      return false;
    }
    function enCola(texto: string): Promise<boolean> {
      pendientes += texto.length;
      const p = cola.then(() => fiable(texto)).catch(() => false);
      cola = p.finally(() => {
        pendientes -= texto.length;
      });
      return p;
    }
    const canal: CanalArchivos & { _entregar(x: string): boolean } = {
      enviar(texto) {
        // Sin ruta ahora se encola igual: espera a que aparezca, como un enlace que se está reconectando.
        void enCola(texto);
        return true;
      },
      enviarConAcuse: (texto) => enCola(texto),
      bufferedAmount: () => pendientes,
      // El trozo se fija en la oferta y la ruta puede cambiar a mitad (de la red local al Bluetooth): siempre el que cabe en una
      // trama de Bluetooth (16 KiB) una vez en base64, sellado y dentro de la trama del relevo.
      tamanoTrozo: () => TROZO_RELEVO_BLE,
      maxTextoBytes: () => 12 * 1024,
      enlaceArriba: hayRuta,
      async esperarListo() {
        const fin = ahora() + ESPERA_LISTO_MS;
        while (!parado && ahora() < fin) {
          if (hayRuta()) return true;
          await esperar(ESPERA_SIN_RUTA_MS);
        }
        return false;
      },
      rutaMedida: () => "relevo",
      resumenVias: () => {
        if (forzado) {
          const rf = rutaForzada(destino, forzado).ruta;
          return rf ? { texto: rf.relevo ? `por relevo (forzado) de ${nombreClave(claveRuta(rf))}` : "directo (forzado)", bps: 0 } : null;
        }
        const r = rutas.get(destino);
        if (!r) return null;
        return { texto: r.relevo ? `por relevo de ${nombreClave(claveRuta(r))}` : "directo", bps: 0 };
      },
      alMensaje(cb) {
        oyentes.add(cb);
        return () => {
          oyentes.delete(cb);
        };
      },
      _entregar(x) {
        for (const cb of Array.from(oyentes)) {
          try {
            cb(x);
          } catch {
            /* un oyente roto no tumba los demás */
          }
        }
        return oyentes.size > 0;
      },
    };
    if (!forzado) canales.set(destino, canal);
    return canal;
  }

  return {
    recibir,
    refrescar,
    tic,
    anunciar,
    alcanza(destino) {
      const r = calcular(destino).ruta;
      return r ? { relevo: r.relevo, nombreRelevo: r.relevo ? nombre(r.relevo) : null, carril: r.carril.tipo, cadena: [...r.cadena] } : null;
    },
    enviarMensaje,
    alcanzaForzado(destino, f) {
      const rf = rutaForzada(destino, f);
      return rf.ruta ? { ok: true, relevo: rf.ruta.relevo, carril: rf.ruta.carril.tipo, cadena: [...rf.ruta.cadena] } : { ok: false, motivo: rf.motivo };
    },
    canalHacia,
    destinos: () => {
      const yo = yoN();
      return tabla.destinos(ahora(), { ...(yo ? { yo } : {}), maxRelevos: tope }).filter((d) => d !== yo);
    },
    alcanzableHace(destino) {
      if (calcular(destino).ruta) return 0;
      const t = conRuta.get(destino);
      return t === undefined ? null : ahora() - t;
    },
    nombreDe: (n) => tabla.nombreDe(n),
    claveAnunciada: (n) => tabla.claveDe(n, ahora()),
    huellaDe: (n) => carrilesUtiles().find((c) => c.vecina === n && c.huella)?.huella ?? tabla.huellaDe(n, ahora()),
    estadisticas: () => ({ ...est }),
    parar() {
      parado = true;
    },
  };
}
