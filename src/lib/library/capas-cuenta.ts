// src/lib/library/capas-cuenta.ts
// Lógica para gestionar las capas de la cuenta del usuario en la biblioteca
// BIB1201Bb-d1 · Producción StarSeed

import { setEntityState, getEntityState, type EntityRef } from "@/lib/sync/entity-state";
import { tokenVigente } from "@/lib/storage/carpetas-remotas";
import type { ServicioAlmacenamiento } from "@/lib/storage/carpetas-vinculadas";

export interface ManifiestoCapa {
  categorias: Categoria[];
  version: string;
  generado: string;
  origen?: "maggabox" | "drive" | "ambos";
  driveId?: string;
  sha256?: string;
  tamano?: number;
  mtime?: string;
}

export interface Categoria {
  nombre: string;
  proyectos: Proyecto[];
}

export interface Proyecto {
  nombre: string;
  etapas: Etapa[];
}

export interface Etapa {
  nombre: string;
  archivos: Archivo[];
}

export interface Archivo {
  ruta: string;
  tipo: string;
  tamano?: number;
  sha256?: string;
  mtime?: string;
}

export interface CapaCuenta {
  id: string;
  nombre: string;
  nodo?: string;
  rutaNodo?: string;
  manifiestoUrl: string;
  manifiesto: ManifiestoCapa | null;
  tipo: "maggabox" | "drive" | "ambas" | "difiere";
  estado?: "en-linea" | "fuera-linea" | "sin-sesion-drive";
  ultimaSinc: string | null;
  canal?: string;
  insignia: "maggabox" | "drive" | "ambos" | "difierne" | "fuera-linea";
}

export type KeyCapas = "library-capas";

const KEY_CAPAS: KeyCapas = "library-capas";

export interface RegistroCapas {
  capas: CapaCuenta[];
  actualizado?: string;
}

interface EntityStateCapas {
  capas: CapaCuenta[];
  actualizado?: string;
  metadata?: {
    cuenta?: string;
    canalActivo?: string;
  };
}

async function leerManifiestoDesdeUrl(url: string): Promise<ManifiestoCapa | null> {
  try {
    const resp = await fetch(url, { cache: "no-store" });
    if (!resp.ok) return null;
    const data = await resp.json() as Partial<ManifiestoCapa>;
    if (!data.categorias || !Array.isArray(data.categorias)) return null;
    return data as ManifiestoCapa;
  } catch {
    return null;
  }
}

async function leerManifiestoDesdeDrive(
  servicio: ServicioAlmacenamiento,
  carpetaId: string,
  token: string,
  rutaManifiesto = "manifiesto.json"
): Promise<ManifiestoCapa | null> {
  try {
    if (servicio === "google-drive") {
      const url = `https://www.googleapis.com/drive/v3/files/${carpetaId}?` +
        `fields=name, mimeType, modifiedTime&supportsAllDrives=true`;
      const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!resp.ok) return null;
      const data = await resp.json();
      const manifiestoPath = data.name === rutaManifiesto ? data.name : rutaManifiesto;
      return leerManifiestoDesdeUrl(`https://drive.google.com/uc?id=${carpetaId}&export=download`);
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchCapasCuenta(userId: string, opts?: { refrescar?: boolean }): Promise<CapaCuenta[]> {
  if (!userId) return [];

  const ref: EntityRef = { kind: "user", id: userId };
  const estado = await getEntityState<EntityStateCapas>(ref, KEY_CAPAS);

  const valorActual = estado?.value;
  if (valorActual?.capas && !opts?.refrescar) {
    return valorActual.capas;
  }

  const ahora = new Date().toISOString();
  const nuevoEstado: EntityStateCapas = {
    capas: [],
    actualizado: ahora,
    metadata: { cuenta: userId },
  };

  await setEntityState(ref, KEY_CAPAS, nuevoEstado);
  return [];
}

export async function agregarCapaCuenta(
  userId: string,
  capa: Omit<CapaCuenta, "insignia">
): Promise<CapaCuenta | null> {
  if (!userId) return null;

  const ref: EntityRef = { kind: "user", id: userId };
  const estadoActual = await getEntityState<EntityStateCapas>(ref, KEY_CAPAS);
  const capasActuales = estadoActual?.value?.capas ?? [];

  const ahora = new Date().toISOString();
  const nuevaCapa: CapaCuenta = {
    ...capa,
    id: capa.id || `capa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    manifiesto: capa.manifiesto,
    estado: capa.estado ?? "en-linea",
    insignia: calcularInsignia(capa.tipo, capa.estado),
    ultimaSinc: ahora,
  };

  const nuevasCapas = [...capasActuales, nuevaCapa];
  const nuevoEstado: EntityStateCapas = {
    capas: nuevasCapas,
    actualizado: ahora,
    metadata: { cuenta: userId, ...estadoActual?.value?.metadata },
  };

  await setEntityState(ref, KEY_CAPAS, nuevoEstado);
  return nuevaCapa;
}

export async function actualizarManifiestoCapa(
  userId: string,
  capaId: string,
  nuevoManifiesto: ManifiestoCapa
): Promise<CapaCuenta | null> {
  if (!userId) return null;

  const ref: EntityRef = { kind: "user", id: userId };
  const estadoActual = await getEntityState<EntityStateCapas>(ref, KEY_CAPAS);
  const capasActuales = estadoActual?.value?.capas ?? [];

  const indice = capasActuales.findIndex((c) => c.id === capaId);
  if (indice === -1) return null;

  const ahora = new Date().toISOString();
  const capaActualizada: CapaCuenta = {
    ...capasActuales[indice],
    manifiesto: nuevoManifiesto,
    estado: "en-linea",
    insignia: calcularInsignia(capasActuales[indice].tipo, "en-linea"),
    ultimaSinc: ahora,
  };

  const nuevasCapas = [...capasActuales.slice(0, indice), capaActualizada, ...capasActuales.slice(indice + 1)];
  const nuevoEstado: EntityStateCapas = {
    capas: nuevasCapas,
    actualizado: ahora,
    metadata: { cuenta: userId, ...estadoActual?.value?.metadata },
  };

  await setEntityState(ref, KEY_CAPAS, nuevoEstado);
  return capaActualizada;
}

export async function eliminarCapaCuenta(userId: string, capaId: string): Promise<boolean> {
  if (!userId) return false;

  const ref: EntityRef = { kind: "user", id: userId };
  const estadoActual = await getEntityState<EntityStateCapas>(ref, KEY_CAPAS);
  const capasActuales = estadoActual?.value?.capas ?? [];

  if (!capasActuales.some((c) => c.id === capaId)) return false;

  const ahora = new Date().toISOString();
  const nuevasCapas = capasActuales.filter((c) => c.id !== capaId);
  const nuevoEstado: EntityStateCapas = {
    capas: nuevasCapas,
    actualizado: ahora,
    metadata: { cuenta: userId, ...estadoActual?.value?.metadata },
  };

  const resultado = await setEntityState(ref, KEY_CAPAS, nuevoEstado);
  return resultado !== null;
}

export function calcularInsignia(tipo: CapaCuenta["tipo"], estado?: CapaCuenta["estado"]): CapaCuenta["insignia"] {
  if (estado === "fuera-linea") return "fuera-linea";
  if (tipo === "ambas") return "ambos";
  if (tipo === "maggabox") return "maggabox";
  if (tipo === "drive") return "drive";
  if (tipo === "difiere") return "difierne";
  return "difierne";
}

async function comprobarEstadoNodo(capa: CapaCuenta): Promise<CapaCuenta["estado"]> {
  if (!capa.nodo) return "fuera-linea";

  try {
    const resp = await fetch(capa.manifiestoUrl, { method: "HEAD", cache: "no-store" });
    if (resp.ok) return "en-linea";
    return "fuera-linea";
  } catch {
    return "fuera-linea";
  }
}

export function validarManifiesto(data: unknown): data is ManifiestoCapa {
  if (!data || typeof data !== "object") return false;
  const obj = data as Record<string, unknown>;
  if (!Array.isArray(obj.categorias)) return false;
  for (const cat of obj.categorias) {
    if (!cat || typeof cat !== "object") return false;
    const c = cat as Record<string, unknown>;
    if (typeof c.nombre !== "string") return false;
    if (!Array.isArray(c.proyectos)) return false;
    for (const proj of c.proyectos) {
      if (!proj || typeof proj !== "object") return false;
      const p = proj as Record<string, unknown>;
      if (typeof p.nombre !== "string") return false;
      if (!Array.isArray(p.etapas)) return false;
      for (const etapa of p.etapas) {
        if (!etapa || typeof etapa !== "object") return false;
        const e = etapa as Record<string, unknown>;
        if (!Array.isArray(e.archivos)) return false;
      }
    }
  }
  return true;
}

export interface ManifiestoConOrigen {
  manifiesto: ManifiestoCapa;
  origen: "maggabox" | "drive" | "ambos";
  driveId?: string;
  nodo?: string;
  canal?: string;
  manifiestoUrl: string;
}

export async function cargarManifiestoPorOrigen(
  origen: ManifiestoConOrigen
): Promise<ManifiestoCapa | null> {
  const { manifiesto, origen: origenTipo, driveId } = origen;

  if (origenTipo === "maggabox" || origenTipo === "ambos") {
    try {
      const man = await leerManifiestoDesdeUrl(origen.manifiestoUrl);
      if (man) return man;
    } catch {
      // Continuar a Drive si falla Maggabox
    }
  }

  if (origenTipo === "drive" || origenTipo === "ambos") {
    const token = await tokenVigente("google-drive");
    if (token && driveId) {
      try {
        const man = await leerManifiestoDesdeDrive("google-drive", driveId, token);
        if (man) return man;
      } catch {
        // Fallo al leer de Drive
      }
    }
  }

  return null;
}

export async function fusionarManifiestos(
  local: ManifiestoCapa,
  remoto: ManifiestoCapa
): Promise<ManifiestoCapa> {
  // Versión por defecto
  const VERSION = "1";

  // Estructura simplificada: categorias con proyectos y etapas
  interface CatSimplificada {
    nombre: string;
    proyectos: { nombre: string; etapas: { nombre: string; archivos: string[] }[] }[];
  }

  const categoriasLocal: CatSimplificada[] = [];
  const categoriasRemoto: CatSimplificada[] = [];

  // Extraer categorías locales simples
  for (const cat of (local.categorias || [])) {
    const nombre = cat.nombre || "Sin categoría";
    const proyectos: { nombre: string; etapas: { nombre: string; archivos: string[] }[] }[] = [];

    for (const proj of (cat.proyectos || [])) {
      const projNombre = proj.nombre || "Sin proyecto";
      const etapas: { nombre: string; archivos: string[] }[] = [];

      for (const etap of (proj.etapas || [])) {
        const etNombre = etap.nombre || "Sin etapa";
        const archivos = (etap.archivos || [])
          .filter((a: any) => a?.ruta)
          .map((a: any) => a.ruta);

        etapas.push({ nombre: etNombre, archivos });
      }

      proyectos.push({ nombre: projNombre, etapas });
    }

    categoriasLocal.push({ nombre, proyectos });
  }

  // Extraer categorías remotas simples
  for (const cat of (remoto.categorias || [])) {
    const nombre = cat.nombre || "Sin categoría";
    const proyectos: { nombre: string; etapas: { nombre: string; archivos: string[] }[] }[] = [];

    for (const proj of (cat.proyectos || [])) {
      const projNombre = proj.nombre || "Sin proyecto";
      const etapas: { nombre: string; archivos: string[] }[] = [];

      for (const etap of (proj.etapas || [])) {
        const etNombre = etap.nombre || "Sin etapa";
        const archivos = (etap.archivos || [])
          .filter((a: any) => a?.ruta)
          .map((a: any) => a.ruta);

        etapas.push({ nombre: etNombre, archivos });
      }

      proyectos.push({ nombre: projNombre, etapas });
    }

    categoriasRemoto.push({ nombre, proyectos });
  }

  // Fusionar: combinar categorías con mismo nombre, agregar las nuevas
  const fusionadas: CatSimplificada[] = [];

  // Primero añadir todas las categorías locales
  for (const catLocal of categoriasLocal) {
    const existe = fusionadas.find((c) => c.nombre === catLocal.nombre);

    if (existe) {
      // Combinar proyectos de la categoría existente
      for (const projLocal of catLocal.proyectos) {
        const projExistente = existe.proyectos.find((p) => p.nombre === projLocal.nombre);

        if (projExistente) {
          // Combinar etapas
          for (const etapLocal of projLocal.etapas) {
            const etapExistente = projExistente.etapas.find((e) => e.nombre === etapLocal.nombre);

            if (etapExistente) {
              // Añadir archivos nuevos (sin duplicados por ruta)
              const yaHay = etapExistente.archivos;
              const nuevos = etapLocal.archivos.filter((a: string) => !yaHay.includes(a));
              etapExistente.archivos.push(...nuevos);
            } else {
              projExistente.etapas.push(etapLocal);
            }
          }
        } else {
          existe.proyectos.push(projLocal);
        }
      }
    } else {
      fusionadas.push({ ...catLocal });
    }
  }

  // Agregar categorías remotas que no existen en locales
  for (const catRemoto of categoriasRemoto) {
    const existe = fusionadas.find((c) => c.nombre === catRemoto.nombre);

    if (!existe) {
      fusionadas.push({ ...catRemoto });
    }
  }

  // Asegurar al menos una categoría
  if (fusionadas.length === 0) {
    fusionadas.push({
      nombre: "Sin categoría",
      proyectos: [{ nombre: "Sin proyecto", etapas: [{ nombre: "Sin etapa", archivos: [] }] }],
    });
  }

  // Forzar retorno explícito para evitar inferencia de tipo
  const resultado: ManifiestoCapa = {
    categorias: fusionadas as unknown as Categoria[],
    version: VERSION,
    generado: new Date().toISOString(),
    origen: "ambos",
  };

  return resultado;
}

export interface EstadoSinNodo {
  nodoEnLinea: boolean;
  driveConectado: boolean;
  tokenVigente?: string;
  mensaje?: string;
}

export async function obtenerEstadoSinNodo(userId: string): Promise<EstadoSinNodo> {
  const ref: EntityRef = { kind: "user", id: userId };
  const estado = await getEntityState<EntityStateCapas>(ref, KEY_CAPAS);

  const token = await tokenVigente("google-drive");
  const capas = estado?.value?.capas ?? [];

  const tieneCapasDrive = capas.some((c) => c.tipo === "drive" || c.tipo === "ambas");
  const nodoEnLinea = estado?.value?.capas?.some((c) => c.estado === "en-linea") ?? false;

  return {
    nodoEnLinea,
    driveConectado: !!token,
    tokenVigente: token ?? undefined,
    mensaje: construirMensajeEstado(tieneCapasDrive, !!token, nodoEnLinea),
  };
}

function construirMensajeEstado(tieneCapasDrive: boolean, tokenDrive: boolean, nodoEnLinea: boolean): string | undefined {
  if (nodoEnLinea) return undefined;
  if (tieneCapasDrive && !tokenDrive) return "La sesión de Drive ha caducado. Reconecta tu cuenta para ver las capas.";
  if (!tieneCapasDrive && !tokenDrive) return "No hay capas sincronizadas. Conecta una cuenta de Drive o sincroniza desde Maggabox.";
  if (!nodoEnLinea) return "El nodo de Maggabox está fuera de línea. Algunas capas no están disponibles.";
  return undefined;
}

export interface ContadorCapas {
  total: number;
  enLinea: number;
  fueraLinea: number;
  maggabox: number;
  drive: number;
  archivosTotales: number;
}

export function contarEstadisticas(capas: CapaCuenta[]): ContadorCapas {
  const total = capas.length;
  const enLinea = capas.filter((c) => c.estado === "en-linea").length;
  const fueraLinea = capas.filter((c) => c.estado === "fuera-linea").length;
  const maggabox = capas.filter((c) => c.tipo === "maggabox" || c.tipo === "ambas").length;
  const drive = capas.filter((c) => c.tipo === "drive" || c.tipo === "ambas").length;
  const archivosTotales = capas.reduce((acc, c) => {
    if (c.manifiesto?.categorias) {
      for (const cat of c.manifiesto.categorias) {
        for (const proj of cat.proyectos) {
          for (const etapa of proj.etapas) {
            acc += etapa.archivos.length;
          }
        }
      }
    }
    return acc;
  }, 0);

  return { total, enLinea, fueraLinea, maggabox, drive, archivosTotales };
}