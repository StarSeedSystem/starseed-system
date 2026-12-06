"use client";

/**
 * CAPAS DE LA CUENTA — registro por cuenta en entity_state(user:<uid>, 'library-capas')
 * con SOLO punteros (nada de datos privados en Supabase).
 *
 * Semilla: "Producción StarSeed" (nodo `maggabox`, ruta
 * `capas_privadas/maggasukha/produccion-starseed`, Drive
 * `1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY`, canal "Producción audiovisual · diseño").
 *
 * Las capas son legibles por los cerebros de contexto del perfil activo
 * (acceso lectura por defecto). La Protomolécula propone, una persona acepta.
 */

import { getEntityState, setEntityState, subscribeEntityState, type EntityRef } from "@/lib/sync/entity-state";
import { currentUserRef } from "@/lib/sync/entity-state";

export const CAPAS_CUENTA_KEY = "library-capas";

export type NodoCapa = "maggabox" | "drive" | "otro";

export interface CapaCuentaPuntero {
  id: string;
  nombre: string;
  nodo: NodoCapa;
  ruta: string;
  driveRootId: string;
  canal: string;
  activa: boolean;
  propuesta: boolean;
}

export type CapaCuenta = CapaCuentaPuntero;

export interface CapasCuentaDoc {
  capas: CapaCuenta[];
  version: number;
  actualizado: string;
}

export const CAPA_PRODUCCION_STARSEED: CapaCuenta = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  ruta: "capas_privadas/maggasukha/produccion-starseed",
  driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
  activa: true,
  propuesta: false,
};

function isClient(): boolean {
  return typeof window !== "undefined";
}

function userRef(): EntityRef | null {
  if (!isClient()) return null;
  const uid = (window as unknown as { __starseed_uid?: string }).__starseed_uid;
  return uid ? { kind: "user", id: uid } : null;
}

export function defaultCapasCuentaDoc(): CapasCuentaDoc {
  return {
    capas: [CAPA_PRODUCCION_STARSEED],
    version: 1,
    actualizado: new Date().toISOString(),
  };
}

export function normalizeCapasCuentaDoc(raw: Partial<CapasCuentaDoc> | null | undefined): CapasCuentaDoc {
  if (!raw) return defaultCapasCuentaDoc();
  const capas = Array.isArray(raw.capas)
    ? raw.capas
        .filter((c): c is CapaCuenta => !!c && typeof c.id === "string" && c.id.length > 0)
        .map((c) => ({
          id: c.id,
          nombre: typeof c.nombre === "string" ? c.nombre : "Sin nombre",
          nodo: c.nodo === "maggabox" || c.nodo === "drive" ? c.nodo : ("otro" as NodoCapa),
          ruta: typeof c.ruta === "string" ? c.ruta : "",
          driveRootId: typeof c.driveRootId === "string" ? c.driveRootId : "",
          canal: typeof c.canal === "string" ? c.canal : "",
          activa: typeof c.activa === "boolean" ? c.activa : true,
          propuesta: typeof c.propuesta === "boolean" ? c.propuesta : false,
        }))
    : [];
  return {
    capas,
    version: typeof raw.version === "number" && raw.version > 0 ? raw.version : 1,
    actualizado: typeof raw.actualizado === "string" ? raw.actualizado : new Date().toISOString(),
  };
}

export function punteroProduccionStarSeed(): CapaCuentaPuntero {
  return { ...CAPA_PRODUCCION_STARSEED };
}

export function capasValidas(capas: CapaCuenta[]): boolean {
  if (!Array.isArray(capas) || capas.length === 0) return false;
  return capas.every((c) => typeof c.id === "string" && c.id.length > 0);
}

export function capaTieneNodo(capa: CapaCuenta): boolean {
  return typeof capa.nodo === "string" && capa.nodo.length > 0;
}

export function capaTieneDrive(capa: CapaCuenta): boolean {
  return typeof capa.driveRootId === "string" && capa.driveRootId.length > 0;
}

export function obtenerCapasActivas(capas: CapaCuenta[]): CapaCuenta[] {
  if (!Array.isArray(capas)) return [];
  return capas.filter((c) => c.activa === true);
}

export function obtenerCapaPorId(capas: CapaCuenta[], id: string): CapaCuenta | null {
  if (!Array.isArray(capas)) return null;
  return capas.find((c) => c.id === id) ?? null;
}

export function fusionarCapasCuenta(a: CapasCuentaDoc | null, b: CapasCuentaDoc | null): CapasCuentaDoc {
  if (!a && !b) return defaultCapasCuentaDoc();
  if (!a) return normalizeCapasCuentaDoc(b!);
  if (!b) return normalizeCapasCuentaDoc(a!);

  const docA = normalizeCapasCuentaDoc(a);
  const docB = normalizeCapasCuentaDoc(b);

  const mapa = new Map<string, CapaCuenta>();
  for (const c of docA.capas) mapa.set(c.id, c);
  for (const c of docB.capas) {
    const existente = mapa.get(c.id);
    if (!existente || (docB.actualizado >= docA.actualizado)) {
      mapa.set(c.id, c);
    }
  }

  return {
    capas: Array.from(mapa.values()),
    version: Math.max(docA.version, docB.version),
    actualizado: new Date().toISOString(),
  };
}

export async function leerCapasCuenta(): Promise<CapasCuentaDoc> {
  try {
    const ref = await currentUserRef();
    if (!ref) return defaultCapasCuentaDoc();
    const row = await getEntityState<CapasCuentaDoc>(ref, CAPAS_CUENTA_KEY);
    if (!row || !row.value) return defaultCapasCuentaDoc();
    return normalizeCapasCuentaDoc(row.value);
  } catch {
    return defaultCapasCuentaDoc();
  }
}

export async function guardarCapasCuenta(doc: CapasCuentaDoc): Promise<void> {
  try {
    const ref = await currentUserRef();
    if (!ref) return;
    const normalizado = normalizeCapasCuentaDoc({ ...doc, actualizado: new Date().toISOString() });
    await setEntityState(ref, CAPAS_CUENTA_KEY, normalizado);
  } catch {
    /* best-effort */
  }
}

export function suscribirCapasCuenta(cb: (doc: CapasCuentaDoc) => void): () => void {
  if (!isClient()) return () => {};
  let unsub: (() => void) | null = null;
  void currentUserRef().then((ref) => {
    if (!ref) return;
    unsub = subscribeEntityState<CapasCuentaDoc>(ref, CAPAS_CUENTA_KEY, (change) => {
      if (change.self) return;
      cb(normalizeCapasCuentaDoc(change.value));
    });
  });
  return () => {
    if (unsub) unsub();
  };
}

export async function asegurarCapaProduccionStarSeed(): Promise<void> {
  const doc = await leerCapasCuenta();
  const existe = doc.capas.some((c) => c.id === "produccion-starseed");
  if (!existe) {
    await guardarCapasCuenta({
      ...doc,
      capas: [CAPA_PRODUCCION_STARSEED, ...doc.capas],
    });
  }
}

export type { EntityRef } from "@/lib/sync/entity-state";
