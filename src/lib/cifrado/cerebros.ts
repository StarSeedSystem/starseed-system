/**
 * Cifrado opcional de un cerebro: configuración, alcance y paso por el que
 * entran y salen TODAS sus memorias (CIF1224A).
 * ============================================================================
 * Contrato: architecture/cifrado-cerebros-1224.md. `memory-files.ts` es quien
 * llama aquí; las pantallas y los sincronizadores no cifran por su cuenta.
 *
 * Reglas que no se negocian:
 *  · un archivo que no se pudo abrir NUNCA se sobrescribe con texto;
 *  · si no se sabe si el cerebro está cifrado, no se escribe en la nube;
 *  · un texto que ya viene cifrado pasa tal cual (trae sus propios sobres).
 */

import { senalEsencial } from "@/lib/consumo/guardian";
import { createClient } from "@/utils/supabase/client";
import { inferMemoryType } from "@/lib/brains/memory-types";
import { avisarCerebroCifrado, claveDe, guardarClave } from "@/lib/cifrado/llavero";
import {
  cifrarTexto,
  deBase64,
  descifrarTexto,
  esCifrado,
  importarClave,
  leerCabecera,
  leerLlavero,
  type Llavero,
} from "@/lib/cifrado/nucleo.mjs";

export type AlcanceCifrado =
  | { tipo: "todo" }
  /** Capas del cerebro: tipos de memoria (alma, sueños, habilidades…). */
  | { tipo: "capas"; ids: string[] }
  | { tipo: "memorias"; nombres: string[] };

export interface CifradoCerebro extends Llavero {
  v: 1;
  /** false = se está quitando: lo que quede cifrado se sigue pudiendo abrir. */
  activo: boolean;
  alcance: AlcanceCifrado;
  /**
   * Solo si se eligió «lo abre quien pueda leer el cerebro»: la llave, en claro,
   * en la configuración del cerebro. Nunca viaja dentro de las copias.
   */
  clavePublica?: string;
}

export type EstadoCifrado = "abierto" | "bloqueado" | "danado";

/** Lo que una memoria lleva consigo cuando su forma guardada está cifrada. */
export interface MarcaCifrado extends Llavero {
  estado: EstadoCifrado;
}

/** Mínimo de una fila de `brain_memory_files` que hace falta aquí. */
export interface FilaMemoria {
  id: string;
  brain_id: string | null;
  name: string;
  content: string;
  meta: Record<string, unknown>;
  cifrado?: MarcaCifrado;
}

const textos = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string" && !!v) : []);

/** Lee `brain.config.cifrado` validando todo. null = sin cifrado. */
export function leerCifrado(config: unknown): CifradoCerebro | null {
  const c = (config as { cifrado?: Record<string, unknown> } | null | undefined)?.cifrado;
  const llavero = leerLlavero(c);
  if (!c || !llavero || c.v !== 1) return null;
  const a = c.alcance as { tipo?: string; ids?: unknown; nombres?: unknown } | undefined;
  const alcance: AlcanceCifrado =
    a?.tipo === "capas" ? { tipo: "capas", ids: textos(a.ids) } : a?.tipo === "memorias" ? { tipo: "memorias", nombres: textos(a.nombres) } : { tipo: "todo" };
  return {
    v: 1,
    activo: c.activo !== false,
    alcance,
    ...llavero,
    ...(typeof c.clavePublica === "string" && c.clavePublica ? { clavePublica: c.clavePublica } : {}),
  };
}

/** ¿A esta memoria le toca estar cifrada? */
export function enAlcance(c: CifradoCerebro | null, f: Pick<FilaMemoria, "name" | "meta">): boolean {
  if (!c?.activo) return false;
  if (c.alcance.tipo === "todo") return true;
  if (c.alcance.tipo === "capas") return c.alcance.ids.includes(inferMemoryType(f.name, f.meta).id);
  const nombre = f.name.trim().toLowerCase();
  return c.alcance.nombres.some((n) => n.trim().toLowerCase() === nombre);
}

/* ── Configuración vigente, con caché corta ────────────────────────────── */

type Vigente = { ok: true; cifrado: CifradoCerebro | null } | { ok: false };
const VIGENCIA_MS = 60_000;
const cache = new Map<string, { en: number; cifrado: CifradoCerebro | null }>();

export function olvidarConfiguracion(brainId: string): void {
  cache.delete(brainId);
}

export function recordarConfiguracion(brainId: string, cifrado: CifradoCerebro | null): void {
  cache.set(brainId, { en: Date.now(), cifrado });
}

/** Cifrado vigente de un cerebro (propio o compartido contigo). `ok:false` = no se pudo saber. */
export async function cifradoVigente(brainId: string, fresca = false): Promise<Vigente> {
  const guardada = cache.get(brainId);
  if (!fresca && guardada && Date.now() - guardada.en < VIGENCIA_MS) return { ok: true, cifrado: guardada.cifrado };
  try {
    const { data, error } = await createClient().from("brains").select("config").eq("id", brainId).abortSignal(senalEsencial(20_000)).maybeSingle();
    if (error) return { ok: false };
    const cifrado = leerCifrado((data as { config?: unknown } | null)?.config);
    recordarConfiguracion(brainId, cifrado);
    return { ok: true, cifrado };
  } catch {
    return { ok: false };
  }
}

/** La clave de un llavero: abierta aquí o publicada en el propio cerebro. */
export async function claveDisponible(llave: string, brainId: string | null): Promise<CryptoKey | null> {
  const aqui = await claveDe(llave);
  if (aqui || !brainId) return aqui;
  const v = await cifradoVigente(brainId);
  if (!v.ok || v.cifrado?.llave !== llave || !v.cifrado.clavePublica) return null;
  try {
    const clave = await importarClave(deBase64(v.cifrado.clavePublica));
    await guardarClave(llave, clave, false);
    return clave;
  } catch {
    return null;
  }
}

/* ── Lo que se sabe de cada archivo ────────────────────────────────────── */

interface Ficha {
  brain_id: string | null;
  name: string;
  meta: Record<string, unknown>;
  /** Llavero de su última forma guardada, si estaba cifrada. */
  llavero: Llavero | null;
  /** Se leyó sin poder abrirlo: escribir encima borraría su contenido. */
  cerrado: boolean;
}
const fichas = new Map<string, Ficha>();

function anotar(f: FilaMemoria, llavero: Llavero | null, cerrado: boolean): void {
  if (f.id) fichas.set(f.id, { brain_id: f.brain_id, name: f.name, meta: f.meta, llavero, cerrado });
}

/** La configuración en caché dice otra cosa que lo guardado (otra neurona lo cambió): se vuelve a leer. */
function contrastar(f: FilaMemoria, llave: string): void {
  const c = f.brain_id ? cache.get(f.brain_id) : undefined;
  if (f.brain_id && c && c.cifrado?.llave !== llave) olvidarConfiguracion(f.brain_id);
}

/** Abre una memoria tal como está guardada. Si no se puede, sale vacía y marcada: nunca enseña el cifrado. */
export async function abrirMemoria<T extends FilaMemoria>(f: T): Promise<T> {
  if (!f || !esCifrado(f.content)) {
    if (f) anotar(f, null, false);
    return f;
  }
  const { llave, sobres } = leerCabecera(f.content) as Llavero;
  contrastar(f, llave);
  const clave = await claveDisponible(llave, f.brain_id);
  let estado: EstadoCifrado = "bloqueado";
  let content = "";
  if (clave) {
    try {
      content = await descifrarTexto(clave, f.content);
      estado = "abierto";
    } catch {
      estado = "danado";
    }
  }
  anotar(f, { llave, sobres }, estado !== "abierto");
  if (f.brain_id) avisarCerebroCifrado(f.brain_id, llave, estado === "abierto");
  return { ...f, content, cifrado: { estado, llave, sobres } };
}

export async function abrirMemorias<T extends FilaMemoria>(filas: T[]): Promise<T[]> {
  const out: T[] = [];
  for (const f of filas) out.push(await abrirMemoria(f));
  return out;
}

/** ¿Esta memoria está cerrada con llave (o dañada) en este aparato? */
export function estaCerrada(f: Pick<FilaMemoria, "cifrado"> | null | undefined): boolean {
  return !!f?.cifrado && f.cifrado.estado !== "abierto";
}

/* ── Escritura ─────────────────────────────────────────────────────────── */

export type FormaGuardada = { ok: true; content: string; cifrada: boolean } | { ok: false; motivo: string };

export const MOTIVO_CERRADA = "Esta memoria está cifrada y cerrada en esta neurona. Ábrela con la contraseña para cambiarla.";
const MOTIVO_SIN_DATO = "No se pudo comprobar si el cerebro está cifrado. Vuelve a intentarlo.";

type Destino = { id?: string; brain_id: string | null; name: string; meta: Record<string, unknown> };

/**
 * Forma en la que `content` debe quedar guardado. `paraNube: false` es para las
 * copias de este aparato: sin conexión no se puede preguntar a la nube y se
 * decide con lo último que se supo del archivo.
 */
export async function formaGuardada(destino: Destino, content: string, paraNube = true): Promise<FormaGuardada> {
  if (esCifrado(content)) return { ok: true, content, cifrada: true };
  const ficha = destino.id ? fichas.get(destino.id) : undefined;
  if (ficha?.cerrado) return { ok: false, motivo: MOTIVO_CERRADA };
  if (!destino.brain_id) return { ok: true, content, cifrada: false };

  const v = await cifradoVigente(destino.brain_id);
  let llavero: Llavero | null;
  if (v.ok) llavero = v.cifrado && enAlcance(v.cifrado, destino) ? v.cifrado : null;
  else if (paraNube) return { ok: false, motivo: MOTIVO_SIN_DATO };
  else llavero = ficha?.llavero ?? null;

  if (!llavero) return { ok: true, content, cifrada: false };
  const clave = await claveDisponible(llavero.llave, destino.brain_id);
  if (!clave) return { ok: false, motivo: MOTIVO_CERRADA };
  return { ok: true, content: await cifrarTexto(clave, llavero, content), cifrada: true };
}

/** Lo mismo para una escritura que solo trae el id. */
export async function formaGuardadaPorId(id: string, content: string): Promise<FormaGuardada> {
  let ficha = fichas.get(id);
  if (!ficha && !esCifrado(content)) {
    try {
      const { data, error } = await createClient()
        .from("brain_memory_files").select("id,brain_id,name,meta,content").eq("id", id).maybeSingle();
      if (error) return { ok: false, motivo: MOTIVO_SIN_DATO };
      // Sin fila no hay nada que proteger: la actualización tampoco tocará nada.
      if (!data) return { ok: true, content, cifrada: false };
      const fila = data as Record<string, unknown>;
      await abrirMemoria({
        id,
        brain_id: (fila.brain_id as string) ?? null,
        name: String(fila.name ?? ""),
        meta: (fila.meta as Record<string, unknown>) ?? {},
        content: String(fila.content ?? ""),
      });
      ficha = fichas.get(id);
    } catch {
      return { ok: false, motivo: MOTIVO_SIN_DATO };
    }
  }
  return formaGuardada({ id, brain_id: ficha?.brain_id ?? null, name: ficha?.name ?? "", meta: ficha?.meta ?? {} }, content);
}

/** Tras escribir: el archivo queda conocido y abierto con su forma nueva. */
export function anotarEscritura(id: string, guardado: string): void {
  const ficha = fichas.get(id);
  if (!ficha) return;
  const c = leerCabecera(guardado);
  fichas.set(id, { ...ficha, llavero: c ? { llave: c.llave, sobres: c.sobres } : null });
}

/** Abre un texto suelto de una copia local (cola o conflicto). null = no se puede abrir aquí. */
export async function abrirTexto(texto: string, brainId: string | null): Promise<string | null> {
  if (!esCifrado(texto)) return texto;
  const { llave } = leerCabecera(texto) as Llavero;
  const clave = await claveDisponible(llave, brainId);
  if (!clave) return null;
  try {
    return await descifrarTexto(clave, texto);
  } catch {
    return null;
  }
}

/** Solo pruebas. */
export function _reiniciarCifradoCerebros(): void {
  cache.clear();
  fichas.clear();
}
