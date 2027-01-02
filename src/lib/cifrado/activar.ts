/**
 * Poner, cambiar y quitar el cifrado opcional de un cerebro (CIF1224A).
 * ============================================================================
 * Orden que no se cambia:
 *  1. la configuración (con los sobres) se guarda y se vuelve a LEER;
 *  2. se comprueba que la contraseña y el código abren esa copia guardada;
 *  3. solo entonces se cifra, archivo por archivo, comprobando cada uno antes de
 *     escribirlo. Si algo se corta, `reconciliar` sigue donde se quedó.
 * Quitar el cifrado va al revés: primero todo en claro y al final la configuración.
 */

import { senalEsencial } from "@/lib/consumo/guardian";
import { createClient } from "@/utils/supabase/client";
import { listMemoryFiles, type MemoryFile } from "@/lib/cerebro/memory-files";
import { protegerCopiasLocales } from "@/lib/brains/memory-offline";
import {
  claveDisponible,
  enAlcance,
  leerCifrado,
  olvidarConfiguracion,
  recordarConfiguracion,
  type AlcanceCifrado,
  type CifradoCerebro,
} from "@/lib/cifrado/cerebros";
import { guardarClave, olvidarClave } from "@/lib/cifrado/llavero";
import {
  aBase64,
  abrirLlave,
  cifrarTexto,
  conSobres,
  crearLlave,
  descifrarTexto,
  esCifrado,
  hacerSobre,
  importarClave,
  leerCabecera,
  nuevoCodigo,
  problemaContrasena,
  type Llavero,
} from "@/lib/cifrado/nucleo.mjs";

export type LlavePreparada = Awaited<ReturnType<typeof crearLlave>>;
export type Progreso = (hechos: number, total: number) => void;

export interface Resultado {
  ok: boolean;
  mensaje: string;
  /** Memorias que aún no están como deberían. */
  pendientes: number;
}

const fallo = (mensaje: string, pendientes = 0): Resultado => ({ ok: false, mensaje, pendientes });

type Lectura = { owner: string; config: Record<string, unknown>; cifrado: CifradoCerebro | null };

/** Configuración recién leída de un cerebro PROPIO: solo quien lo administra cambia su cifrado. */
async function leerPropio(brainId: string): Promise<Lectura | null> {
  try {
    const sb = createClient();
    const { data: sesion } = await sb.auth.getUser();
    const owner = sesion?.user?.id;
    if (!owner) return null;
    const { data, error } = await sb.from("brains").select("config").eq("owner", owner).eq("id", brainId).abortSignal(senalEsencial(20_000)).maybeSingle();
    if (error || !data) return null;
    const config = ((data as { config?: Record<string, unknown> }).config ?? {}) as Record<string, unknown>;
    return { owner, config, cifrado: leerCifrado(config) };
  } catch {
    return null;
  }
}

/** Guarda `config.cifrado` sin tocar el resto y devuelve lo que quedó guardado de verdad. */
async function guardarCifrado(brainId: string, cifrado: CifradoCerebro | null): Promise<Lectura | null> {
  const actual = await leerPropio(brainId);
  if (!actual) return null;
  const config: Record<string, unknown> = { ...actual.config };
  if (cifrado) config.cifrado = cifrado;
  else delete config.cifrado;
  try {
    const { error } = await createClient()
      .from("brains").update({ config, updated_at: new Date().toISOString() }).eq("owner", actual.owner).eq("id", brainId);
    if (error) return null;
  } catch {
    return null;
  }
  olvidarConfiguracion(brainId);
  const releido = await leerPropio(brainId);
  if (releido) recordarConfiguracion(brainId, releido.cifrado);
  return releido;
}

/** Primer paso: crea la llave y el código en la memoria de la pestaña. No guarda nada. */
export function prepararLlave(contrasena: string): Promise<LlavePreparada> {
  return crearLlave(contrasena);
}

async function abren(llavero: Llavero, secretos: string[]): Promise<boolean> {
  for (const s of secretos) if (!(await abrirLlave(llavero, s))) return false;
  return true;
}

/** Segundo paso, cuando la persona ya confirmó que guardó el código. */
export async function activarCifrado(
  brainId: string,
  p: LlavePreparada,
  o: { contrasena: string; alcance: AlcanceCifrado; publicar: boolean; recordar: boolean },
  progreso?: Progreso,
): Promise<Resultado> {
  const actual = await leerPropio(brainId);
  if (!actual) return fallo("No se pudo leer el cerebro. Solo lo puede cifrar la cuenta que lo administra.");
  if (actual.cifrado) return fallo("Este cerebro ya tiene cifrado. Si se quedó a medias, usa «Terminar».");

  const cifrado: CifradoCerebro = {
    v: 1, activo: true, alcance: o.alcance, llave: p.llave, sobres: p.sobres,
    ...(o.publicar ? { clavePublica: aBase64(p.bytes) } : {}),
  };
  const guardado = await guardarCifrado(brainId, cifrado);
  if (guardado?.cifrado?.llave !== p.llave || !(await abren(guardado.cifrado, [o.contrasena, p.codigo]))) {
    if (guardado?.cifrado?.llave === p.llave) await guardarCifrado(brainId, null);
    return fallo("No se pudo guardar la llave. No se ha cifrado nada.");
  }
  await guardarClave(p.llave, await importarClave(p.bytes), o.recordar);
  return reconciliar(brainId, progreso);
}

/** Lo que le falta a una memoria para estar como dice la configuración. null = ya está bien. */
type Cambio = "cifrar" | "descifrar" | "sobres" | null;

function cambioDe(c: CifradoCerebro, f: MemoryFile): Cambio {
  const cabecera = leerCabecera(f.content);
  if (!cabecera) return enAlcance(c, f) ? "cifrar" : null;
  if (cabecera.llave !== c.llave) return null; // de otra llave (restaurada): se abre con la suya
  if (!enAlcance(c, f)) return "descifrar";
  return JSON.stringify(cabecera.sobres) !== JSON.stringify(c.sobres) ? "sobres" : null;
}

/** Cuántas memorias faltan por cifrar, descifrar o poner al día. */
export async function pendientesDeCifrado(brainId: string, cifrado: CifradoCerebro): Promise<number> {
  const filas = await listMemoryFiles(brainId, { forma: "guardada", esencial: true, estricta: true });
  return filas.filter((f) => cambioDe(cifrado, f) !== null).length;
}

async function escribirSiNoCambio(owner: string, f: MemoryFile, content: string): Promise<boolean> {
  try {
    let q = createClient()
      .from("brain_memory_files")
      .update({ content, updated_at: new Date().toISOString() })
      .eq("owner", owner)
      .eq("id", f.id);
    if (f.updated_at) q = q.eq("updated_at", f.updated_at);
    const { data, error } = await q.select("id");
    return !error && Array.isArray(data) && data.length === 1;
  } catch {
    return false;
  }
}

/** Deja todas las memorias como dice la configuración. Se puede cortar y repetir. */
export async function reconciliar(brainId: string, progreso?: Progreso): Promise<Resultado> {
  const actual = await leerPropio(brainId);
  if (!actual) return fallo("No se pudo leer el cerebro.");
  const c = actual.cifrado;
  if (!c) return { ok: true, mensaje: "Este cerebro no está cifrado.", pendientes: 0 };
  recordarConfiguracion(brainId, c);
  const clave = await claveDisponible(c.llave, brainId);
  if (!clave) return fallo("Abre primero el cerebro con la contraseña en esta neurona.");

  let quedan = 0;
  // Dos vueltas: si otra neurona guardó mientras tanto, se vuelve a leer y se repite.
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    let filas: MemoryFile[];
    try {
      filas = (await listMemoryFiles(brainId, { forma: "guardada", esencial: true, estricta: true })).filter((f) => cambioDe(c, f) !== null);
    } catch {
      // Sin esta lectura no se sabe si queda algo: dar por hecho que no borraba la configuración con memorias aún cifradas.
      return fallo("No se pudieron leer las memorias. Pulsa «Terminar» para seguir donde se quedó.", Math.max(quedan, 1));
    }
    quedan = filas.length;
    if (quedan === 0) break;
    let vistos = 0;
    progreso?.(0, filas.length);
    for (const f of filas) {
      try {
        const cambio = cambioDe(c, f);
        let nuevo = conSobres(f.content, c.sobres);
        if (cambio === "descifrar") nuevo = await descifrarTexto(clave, f.content);
        else if (cambio === "cifrar") {
          nuevo = await cifrarTexto(clave, c, f.content);
          if ((await descifrarTexto(clave, nuevo)) !== f.content) throw new Error("no coincide");
        }
        if (await escribirSiNoCambio(actual.owner, f, nuevo)) quedan--;
      } catch {
        /* esta memoria se queda como estaba y cuenta como pendiente */
      }
      progreso?.(++vistos, filas.length);
    }
  }
  if (quedan > 0) return fallo(`Faltan ${quedan} memoria(s). Pulsa «Terminar» para seguir donde se quedó.`, quedan);

  if (!c.activo) {
    if (!(await guardarCifrado(brainId, null))) return fallo("Todo está en claro, pero no se pudo quitar la configuración. Pulsa «Terminar».");
    await olvidarClave(c.llave);
    return { ok: true, mensaje: "Cifrado quitado: las memorias vuelven a estar en claro.", pendientes: 0 };
  }
  await protegerCopiasLocales(brainId);
  return { ok: true, mensaje: "Cifrado al día.", pendientes: 0 };
}

export async function cambiarAlcance(brainId: string, alcance: AlcanceCifrado, progreso?: Progreso): Promise<Resultado> {
  const actual = await leerPropio(brainId);
  if (!actual?.cifrado) return fallo("No se pudo leer el cifrado del cerebro.");
  if (!(await claveDisponible(actual.cifrado.llave, brainId))) return fallo("Abre primero el cerebro con la contraseña.");
  if (!(await guardarCifrado(brainId, { ...actual.cifrado, activo: true, alcance }))) return fallo("No se pudo guardar el cambio.");
  return reconciliar(brainId, progreso);
}

export async function quitarCifrado(brainId: string, progreso?: Progreso): Promise<Resultado> {
  const actual = await leerPropio(brainId);
  if (!actual?.cifrado) return fallo("No se pudo leer el cifrado del cerebro.");
  if (!(await claveDisponible(actual.cifrado.llave, brainId))) return fallo("Abre primero el cerebro con la contraseña.");
  if (!(await guardarCifrado(brainId, { ...actual.cifrado, activo: false }))) return fallo("No se pudo guardar el cambio.");
  return reconciliar(brainId, progreso);
}

/** Abre uno o varios llaveros con la contraseña o el código. Devuelve cuántos se abrieron. */
export async function desbloquear(llaveros: Llavero[], secreto: string, recordar: boolean): Promise<{ abiertos: number; recordado: boolean }> {
  let abiertos = 0;
  let recordado = recordar;
  const vistos = new Set<string>();
  for (const l of llaveros) {
    if (vistos.has(l.llave)) continue;
    const bytes = await abrirLlave(l, secreto);
    if (!bytes) continue;
    vistos.add(l.llave);
    const enDisco = await guardarClave(l.llave, await importarClave(bytes), recordar);
    recordado = recordado && enDisco;
    abiertos++;
  }
  return { abiertos, recordado: recordado && abiertos > 0 };
}

/**
 * Cambia la contraseña y saca un código nuevo. La llave es la misma: las copias
 * antiguas que ya estén fuera se siguen abriendo con la contraseña antigua.
 * El código nuevo se devuelve para enseñarlo una vez.
 */
export async function cambiarContrasena(
  brainId: string,
  secretoActual: string,
  nueva: string,
  progreso?: Progreso,
): Promise<Resultado & { codigo?: string }> {
  const problema = problemaContrasena(nueva);
  if (problema) return fallo(problema);
  const actual = await leerPropio(brainId);
  if (!actual?.cifrado) return fallo("No se pudo leer el cifrado del cerebro.");
  const c = actual.cifrado;
  const bytes = await abrirLlave(c, secretoActual);
  if (!bytes) return fallo("La contraseña o el código actual no es correcto.");
  const codigo = nuevoCodigo();
  const sobres = [
    await hacerSobre(bytes, c.llave, "contrasena", nueva),
    await hacerSobre(bytes, c.llave, "recuperacion", codigo),
  ];
  const guardado = await guardarCifrado(brainId, { ...c, sobres });
  if (!guardado?.cifrado || !(await abren(guardado.cifrado, [nueva, codigo]))) {
    return fallo("No se pudo guardar la contraseña nueva. Sigue valiendo la de antes.");
  }
  await guardarClave(c.llave, await importarClave(bytes), false);
  return { ...(await reconciliar(brainId, progreso)), codigo };
}

/** Estado para la pantalla. */
export async function estadoCifrado(brainId: string): Promise<{ cifrado: CifradoCerebro | null; abierto: boolean; pendientes: number; ajenos: number } | null> {
  const actual = await leerPropio(brainId);
  if (!actual) return null;
  const filas = await listMemoryFiles(brainId, { forma: "guardada", esencial: true, estricta: true });
  const c = actual.cifrado;
  const ajenos = filas.filter((f) => esCifrado(f.content) && leerCabecera(f.content)?.llave !== c?.llave).length;
  if (!c) return { cifrado: null, abierto: false, pendientes: 0, ajenos };
  recordarConfiguracion(brainId, c);
  return {
    cifrado: c,
    abierto: (await claveDisponible(c.llave, brainId)) !== null,
    pendientes: filas.filter((f) => cambioDe(c, f) !== null).length,
    ajenos,
  };
}
