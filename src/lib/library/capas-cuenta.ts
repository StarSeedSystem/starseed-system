"use client";

import { getEntityState, setUserState, subscribeEntityState, type EntityRef } from "@/lib/sync/entity-state";
import { validarManifiestoCapa, type ManifiestoCapa } from "./manifiesto-capa";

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
    await setUserState(usuarioRef(userId), CLAVE_CAPAS, capas);
  } catch {
    /* best-effort */
  }
}

export type EstadoCapa = {
  conectado: boolean;
  fuente: "maggabox" | "drive" | "ambas" | "desconocido";
  manifiesto?: ManifiestoCapa;
  error?: string;
  ultimaActualizacion?: string;
};

export interface ManifiestoCapa {
  version?: number;
  generado?: string;
  categorias: CategoriaManifiesto[];
}

export interface CategoriaManifiesto {
  nombre: string;
  proyectos: ProyectoManifiesto[];
}

export interface ProyectoManifiesto {
  nombre: string;
  etapas?: EtapaManifiesto[];
  archivos?: ArchivoManifiesto[];
}

export interface EtapaManifiesto {
  nombre: string;
  archivos: ArchivoManifiesto[];
}

export interface ArchivoManifiesto {
  ruta: string;
  nombre: string;
  tamano?: number;
  sha256?: string;
  origen?: "maggabox" | "drive";
  url?: string;
}

export interface ResultadoManifiesto {
  ok: boolean;
  manifiesto?: ManifiestoCapa;
  error?: string;
}

export function fusionarManifiestos(base: ManifiestoCapa, actual: ManifiestoCapa, nodoId: string): ManifiestoCapa {
  const proyectosMap = new Map<string, ProyectoManifiesto>();

  for (const p of base.categorias.flatMap((c) => c.proyectos)) {
    proyectosMap.set(p.nombre, { ...p });
  }

  for (const cat of actual.categorias) {
    let baseCat = Array.from(proyectosMap.values()).find((p) => true) as any;
    if (!proyectosMap.has(cat.nombre)) {
      proyectosMap.set(cat.nombre, { nombre: cat.nombre, etapas: cat.proyectos.map((p) => ({ nombre: p.nombre, archivos: p.archivos ?? [] })), archivos: cat.proyectos.flatMap((p) => p.archivos ?? []) });
    }
  }

  const categorias: CategoriaManifiesto[] = Array.from(proyectosMap.values()).map((p) => ({
    nombre: p.nombre,
    proyectos: p.etapas ?? [],
  }));

  return { version: actual.version ?? base.version, generado: actual.generado ?? base.generado, categorias };
}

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

export async function leerManifiestoCapaDesdeUrl(url: string): Promise<ResultadoManifiesto> {
  try {
    const respuesta = await fetch(url, { cache: "no-store" });
    if (!respuesta.ok) {
      return { ok: false, error: `Error HTTP ${respuesta.status}` };
    }
    const datos = await respuesta.json();
    const validado = validarManifiestoCapa(datos);
    if (!validado.valido) {
      return { ok: false, error: validado.errores?.join(", ") ?? "Manifiesto inválido" };
    }
    return { ok: true, manifiesto: datos as ManifiestoCapa };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message ?? "Error de red" };
  }
}

export function obtenerEstadoOrigen(puntero: PunteroCapa): "maggabox" | "drive" | "ambas" | "difiere" {
  if (puntero.nodo && puntero.driveFolderId) return "ambas";
  if (puntero.nodo) return "maggabox";
  if (puntero.driveFolderId) return "drive";
  return "difiere";
}

export interface EstadoConexionCapa {
  nodoEnLinea: boolean;
  driveConectado: boolean;
  errorNodo?: string;
  errorDrive?: string;
}

export async function obtenerEstadoCapa(puntero: PunteroCapa, estadoConexion: EstadoConexionCapa): Promise<EstadoCapa> {
  const fuente = obtenerEstadoOrigen(puntero);
  const conectadoNodo = puntero.nodo ? estadoConexion.nodoEnLinea : false;
  const conectadoDrive = puntero.driveFolderId ? estadoConexion.driveConectado : false;

  let conectado = false;
  if (fuente === "ambas") {
    conectado = conectadoNodo && conectadoDrive;
  } else if (fuente === "maggabox") {
    conectado = conectadoNodo;
  } else if (fuente === "drive") {
    conectado = conectadoDrive;
  }

  let manifiesto: ManifiestoCapa | undefined;
  let error: string | undefined;

  if (conectado && puntero.manifiestoUrl) {
    const resultado = await leerManifiestoCapaDesdeUrl(puntero.manifiestoUrl);
    if (resultado.ok && resultado.manifiesto) {
      manifiesto = resultado.manifiesto;
    } else {
      error = resultado.error;
    }
  } else if (!conectado) {
    if (!estadoConexion.nodoEnLinea && puntero.nodo) error = "Nodo fuera de línea";
    if (!estadoConexion.driveConectado && puntero.driveFolderId) error = "Sesión de Drive caducada";
  }

  return {
    conectado,
    fuente,
    manifiesto,
    error,
    ultimaActualizacion: puntero.ultimaSinc,
  };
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

export function escalaIdentidad(tipo: "maggabox" | "drive" | "ambas"): string {
  if (tipo === "maggabox") return "Maggabox · en línea";
  if (tipo === "drive") return "Drive · sincronizado";
  if (tipo === "ambas") return "Maggabox · Drive · en línea";
  return "sin conexión";
}

export function obtenerIconoSegunEstado(conectado: boolean, error?: string): string {
  if (error) return "❌";
  if (conectado) return "✅";
  return "⏳";
}