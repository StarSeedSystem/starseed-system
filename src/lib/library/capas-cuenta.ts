"use client";

import { getEntityState, setEntityState, subscribeEntityState, type EntityRef } from "@/lib/sync/entity-state";
import { validarManifiestoCapa, type ManifiestoCapa, obtenerEstadoOrigen as obtenerEstadoOrigenBase, obtenerEstadoCapa as obtenerEstadoCapaBase, escalaIdentidad as escalaIdentidadBase, obtenerIconoSegunEstado as obtenerIconoSegunEstadoBase, type EstadoCapa as EstadoCapaBase, type EstadoConexionCapa } from "./manifiesto-capa";

export interface PunteroCapa {
  id: string;
  nombre: string;
  nodo?: string;
  rutaNodo?: string;
  driveFolderId?: string;
  canalMetaGenesis?: string;
  ultimaSinc?: string;
  manifiestoUrl?: string;
}

export interface CapaCuenta {
  id: string;
  nombre: string;
  manifiestoUrl: string;
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
  ultimaSinc: string;
}

const CLAVE_CAPAS = "library-capas";

function usuarioRef(uid: string): EntityRef {
  return { kind: "user", id: uid };
}

async function leerCapasEntityState(userId: string): Promise<PunteroCapa[]> {
  try {
    const row = await getEntityState<PunteroCapa[]>(usuarioRef(userId), CLAVE_CAPAS);
    if (!row?.value) return [];
    return row.value;
  } catch {
    return [];
  }
}

async function guardarCapasEntityState(userId: string, capas: PunteroCapa[]): Promise<void> {
  try {
    await setEntityState(usuarioRef(userId), CLAVE_CAPAS, capas);
  } catch {
    /* best-effort */
  }
}

export type EstadoCapa = EstadoCapaBase;

export async function fetchCapasCuenta(userId: string): Promise<CapaCuenta[]> {
  const puntadores = await leerCapasEntityState(userId);

  const capas: CapaCuenta[] = [];

  for (const p of puntadores) {
    const tipo: CapaCuenta["tipo"] = p.nodo && p.driveFolderId ? "ambas" : p.nodo ? "maggabox" : p.driveFolderId ? "drive" : "difiere";

    capas.push({
      id: p.id,
      nombre: p.nombre,
      manifiestoUrl: p.manifiestoUrl ?? "",
      tipo,
      ultimaSinc: p.ultimaSinc ?? new Date().toISOString(),
    });
  }

  return capas;
}

export async function leerManifiestoCapaDesdeUrl(url: string): Promise<{ ok: boolean; manifiesto?: ManifiestoCapa; error?: string }> {
  try {
    const respuesta = await fetch(url, { cache: "no-store" });
    if (!respuesta.ok) {
      return { ok: false, error: `Error HTTP ${respuesta.status}` };
    }
    const datos = await respuesta.json();
    const validado = await validarManifiestoCapa(datos);
    if (!validado.valido) {
      return { ok: false, error: validado.errores?.join(", ") ?? "Manifiesto inválido" };
    }
    return { ok: true, manifiesto: datos as ManifiestoCapa };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message ?? "Error de red" };
  }
}

export function obtenerEstadoOrigen(puntero: PunteroCapa): "maggabox" | "drive" | "ambas" | "difiere" {
  return obtenerEstadoOrigenBase(puntero);
}

export async function obtenerEstadoCapa(puntero: PunteroCapa, estadoConexion: EstadoConexionCapa): Promise<EstadoCapa> {
  return obtenerEstadoCapaBase(puntero, estadoConexion);
}

export async function agregarCapa(userId: string, capa: PunteroCapa): Promise<void> {
  const capasActuales = await leerCapasEntityState(userId);
  if (capasActuales.some((c) => c.id === capa.id)) return;

  const nuevas = [...capasActuales, capa];
  await guardarCapasEntityState(userId, nuevas);
}

export async function eliminarCapa(userId: string, capaId: string): Promise<void> {
  const capasActuales = await leerCapasEntityState(userId);
  const nuevas = capasActuales.filter((c) => c.id !== capaId);
  await guardarCapasEntityState(userId, nuevas);
}

export async function actualizarUltimaSinc(userId: string, capaId: string, timestamp: string): Promise<void> {
  const capasActuales = await leerCapasEntityState(userId);
  const nuevas = capasActuales.map((c) => (c.id === capaId ? { ...c, ultimaSinc: timestamp } : c));
  await guardarCapasEntityState(userId, nuevas);
}

export function escalaIdentidad(tipo: "maggabox" | "drive" | "ambas" | "difiere"): string {
  return escalaIdentidadBase(tipo as "maggabox" | "drive" | "ambas");
}

export function obtenerIconoSegunEstado(conectado: boolean, error?: string): string {
  return obtenerIconoSegunEstadoBase(conectado, error);
}

export { validarManifiestoCapa, type ManifiestoCapa, type EstadoConexionCapa };