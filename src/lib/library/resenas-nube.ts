"use client";

/**
 * Biblioteca · Reseñas y comentarios PÚBLICOS por versión (PRB0102).
 *
 * Cada autor guarda lo suyo en SU propia fila de `entity_state` (`owner_kind='user'`), con
 * `acl:{scope:'public'}` dentro del valor: las reglas de la base dejan que lo lea cualquiera y que
 * solo lo escriba su autor. Quién escribió algo sale de la fila (`owner_id`), nunca de lo que diga
 * el valor: así nadie firma con el nombre de otra persona. Sin migración.
 *
 *   · `resena:<paquete>@<version>`          → una reseña por persona y versión
 *   · `comentarios-lib:<paquete>@<version>` → los comentarios de esa persona en esa versión
 */

import { createClient } from "@/utils/supabase/client";
import { uidActual } from "@/lib/consumo/usuario";
import { deviceId } from "@/lib/sync/entity-state";
import { fetchProfilesByIds } from "@/lib/social/os-profiles";
import type { EstadisticasVersion, ResenaConId } from "./resenas";

export const PREFIJO_RESENA = "resena:";
export const PREFIJO_COMENTARIOS = "comentarios-lib:";
export const MAX_TEXTO = 4000;
const MAX_FILAS = 500;
const MAX_COMENTARIOS_PERSONA = 50;

export interface FilaPublica { owner_id: string; key: string; value: unknown; updated_at?: string | null }

export interface ComentarioVersion {
  id: string;
  authorId: string;
  authorLabel?: string;
  body: string;
  createdAt: string;
  editedAt?: string;
}

interface ComentarioGuardado { id: string; body: string; createdAt: string; editedAt?: string }

export type Resultado<T = undefined> = { ok: true; valor: T } | { ok: false; error: string };

export const claveResena = (paqueteId: string, version: string) => `${PREFIJO_RESENA}${paqueteId}@${version}`;
export const claveComentarios = (paqueteId: string, version: string) => `${PREFIJO_COMENTARIOS}${paqueteId}@${version}`;

const esObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texto = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const fecha = (v: unknown, respaldo: string): string => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : respaldo);

/** Fila de la nube → reseña. Lo que no encaje (otro paquete, estrellas imposibles, sin texto) se descarta. */
export function filaAResena(fila: FilaPublica, paqueteId: string, nombres: Record<string, string> = {}): ResenaConId | null {
  const base = `${PREFIJO_RESENA}${paqueteId}@`;
  if (!fila.key.startsWith(base) || !esObj(fila.value)) return null;
  const version = fila.key.slice(base.length);
  const estrellas = typeof fila.value.estrellas === "number" ? Math.round(fila.value.estrellas) : 0;
  const cuerpo = texto(fila.value.texto, MAX_TEXTO);
  if (!version || estrellas < 1 || estrellas > 5 || !cuerpo) return null;
  return {
    id: `${fila.owner_id}:${fila.key}`,
    estrellas,
    texto: cuerpo,
    autorId: fila.owner_id,
    autorLabel: nombres[fila.owner_id],
    fecha: fecha(fila.value.fecha, fila.updated_at ?? new Date(0).toISOString()),
    version,
  };
}

function comentariosDeValor(valor: unknown): ComentarioGuardado[] {
  if (!esObj(valor) || !Array.isArray(valor.comentarios)) return [];
  return valor.comentarios.flatMap((c): ComentarioGuardado[] => {
    if (!esObj(c)) return [];
    const id = texto(c.id, 80), body = texto(c.body, MAX_TEXTO), createdAt = fecha(c.createdAt, "");
    if (!id || !body || !createdAt) return [];
    return [{ id, body, createdAt, ...(typeof c.editedAt === "string" ? { editedAt: c.editedAt } : {}) }];
  });
}

/** Filas de la nube → comentarios de todas las personas, del más antiguo al más nuevo. */
export function filasAComentarios(filas: FilaPublica[], nombres: Record<string, string> = {}): ComentarioVersion[] {
  return filas
    .flatMap((f) => comentariosDeValor(f.value).map((c) => ({
      ...c, id: `${f.owner_id}:${c.id}`, authorId: f.owner_id, authorLabel: nombres[f.owner_id],
    })))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Media y distribución de una lista de reseñas. */
export function estadisticas(lista: ResenaConId[], version: string): EstadisticasVersion {
  const distribucion: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let suma = 0;
  for (const r of lista) { distribucion[r.estrellas] += 1; suma += r.estrellas; }
  return { version, total: lista.length, media: lista.length ? Math.round((suma / lista.length) * 10) / 10 : 0, distribucion };
}

const escaparLike = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);
const SIN_SESION = "Inicia sesión para publicar.";
const mensaje = (e: unknown) => (e as Error)?.message || "No hay conexión. Inténtalo otra vez.";

async function nombresDe(filas: FilaPublica[]): Promise<Record<string, string>> {
  const ids = [...new Set(filas.map((f) => f.owner_id))];
  if (!ids.length) return {};
  try {
    const perfiles = await fetchProfilesByIds(ids);
    return Object.fromEntries(Object.entries(perfiles).map(([id, p]) => [id, p.displayName]));
  } catch {
    return {}; // sin nombres se pinta «Usuario»
  }
}

/** Todas las reseñas públicas de un paquete, de la más nueva a la más antigua. */
export async function leerResenas(paqueteId: string): Promise<Resultado<ResenaConId[]>> {
  try {
    const { data, error } = await createClient()
      .from("entity_state").select("owner_id, key, value, updated_at")
      .eq("owner_kind", "user").like("key", `${escaparLike(`${PREFIJO_RESENA}${paqueteId}@`)}%`)
      .order("updated_at", { ascending: false }).limit(MAX_FILAS);
    if (error) return { ok: false, error: error.message };
    const filas = (data ?? []) as FilaPublica[];
    const nombres = await nombresDe(filas);
    const valor = filas.flatMap((f) => filaAResena(f, paqueteId, nombres) ?? []).sort((a, b) => b.fecha.localeCompare(a.fecha));
    return { ok: true, valor };
  } catch (e) {
    return { ok: false, error: mensaje(e) };
  }
}

async function guardarMio(key: string, valor: Record<string, unknown>): Promise<Resultado> {
  const uid = await uidActual();
  if (!uid) return { ok: false, error: SIN_SESION };
  const { error } = await createClient().from("entity_state").upsert(
    { owner_kind: "user", owner_id: uid, key, value: { ...valor, acl: { scope: "public" } }, device_id: deviceId() },
    { onConflict: "owner_kind,owner_id,key" },
  );
  return error ? { ok: false, error: error.message } : { ok: true, valor: undefined };
}

async function borrarMio(key: string): Promise<Resultado> {
  const uid = await uidActual();
  if (!uid) return { ok: false, error: SIN_SESION };
  const { error } = await createClient().from("entity_state").delete()
    .eq("owner_kind", "user").eq("owner_id", uid).eq("key", key);
  return error ? { ok: false, error: error.message } : { ok: true, valor: undefined };
}

/** Publica o actualiza TU reseña de esa versión (una por persona y versión). */
export async function publicarResena(paqueteId: string, version: string, estrellas: number, cuerpo: string): Promise<Resultado> {
  const limpio = texto(cuerpo, MAX_TEXTO);
  const n = Math.round(estrellas);
  if (!limpio) return { ok: false, error: "La reseña no puede estar vacía." };
  if (!(n >= 1 && n <= 5)) return { ok: false, error: "Elige de 1 a 5 estrellas." };
  try {
    return await guardarMio(claveResena(paqueteId, version), { estrellas: n, texto: limpio, fecha: new Date().toISOString() });
  } catch (e) {
    return { ok: false, error: mensaje(e) };
  }
}

export async function quitarResena(paqueteId: string, version: string): Promise<Resultado> {
  try { return await borrarMio(claveResena(paqueteId, version)); } catch (e) { return { ok: false, error: mensaje(e) }; }
}

async function filasComentarios(paqueteId: string, version: string, soloDe?: string): Promise<FilaPublica[]> {
  let q = createClient().from("entity_state").select("owner_id, key, value, updated_at")
    .eq("owner_kind", "user").eq("key", claveComentarios(paqueteId, version));
  if (soloDe) q = q.eq("owner_id", soloDe);
  const { data, error } = await q.limit(MAX_FILAS);
  if (error) throw new Error(error.message);
  return (data ?? []) as FilaPublica[];
}

export async function leerComentarios(paqueteId: string, version: string): Promise<Resultado<ComentarioVersion[]>> {
  try {
    const filas = await filasComentarios(paqueteId, version);
    return { ok: true, valor: filasAComentarios(filas, await nombresDe(filas)) };
  } catch (e) {
    return { ok: false, error: mensaje(e) };
  }
}

/** Lee MIS comentarios de la nube, aplica el cambio y los guarda (si la lectura falla, no se pisa nada). */
async function cambiarMios(
  paqueteId: string, version: string, fn: (mios: ComentarioGuardado[]) => ComentarioGuardado[],
): Promise<Resultado> {
  try {
    const uid = await uidActual();
    if (!uid) return { ok: false, error: SIN_SESION };
    const filas = await filasComentarios(paqueteId, version, uid);
    const nuevos = fn(comentariosDeValor(filas[0]?.value));
    const clave = claveComentarios(paqueteId, version);
    if (!nuevos.length) return await borrarMio(clave);
    if (nuevos.length > MAX_COMENTARIOS_PERSONA) return { ok: false, error: "Ya tienes muchos comentarios en esta versión. Borra alguno antes." };
    return await guardarMio(clave, { comentarios: nuevos });
  } catch (e) {
    return { ok: false, error: mensaje(e) };
  }
}

/** El id que ve la pantalla es «autor:id»; el guardado, solo «id». */
const idPropio = (id: string) => id.slice(id.indexOf(":") + 1);

export function comentar(paqueteId: string, version: string, cuerpo: string): Promise<Resultado> {
  const body = texto(cuerpo, MAX_TEXTO);
  if (!body) return Promise.resolve({ ok: false, error: "El comentario no puede estar vacío." });
  return cambiarMios(paqueteId, version, (m) => [...m, { id: crypto.randomUUID(), body, createdAt: new Date().toISOString() }]);
}

export function editarComentario(paqueteId: string, version: string, id: string, cuerpo: string): Promise<Resultado> {
  const body = texto(cuerpo, MAX_TEXTO);
  if (!body) return Promise.resolve({ ok: false, error: "El comentario no puede estar vacío." });
  return cambiarMios(paqueteId, version, (m) => m.map((c) => (c.id === idPropio(id) ? { ...c, body, editedAt: new Date().toISOString() } : c)));
}

export function borrarComentario(paqueteId: string, version: string, id: string): Promise<Resultado> {
  return cambiarMios(paqueteId, version, (m) => m.filter((c) => c.id !== idPropio(id)));
}
