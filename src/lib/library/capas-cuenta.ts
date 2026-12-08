export interface ProyectoCapa {
  id: string;
  nombre: string;
  etapas: EtapaCapa[];
  ficha?: string;
  driveLink?: string;
  maggaboxLink?: string;
}

export interface EtapaCapa {
  id: string;
  nombre: string;
  estado: "pendiente" | "en-curso" | "completada" | "bloqueada";
  archivo?: string;
}

export interface ManifiestoCapa {
  id: string;
  nombre: string;
  nodo: string;
  ruta: string;
  driveFolderId?: string;
  canalMetaGenesis?: string;
  origen: "maggabox" | "drive" | "local";
  proyectos: ProyectoCapa[];
  updatedAt: string;
}

export interface CapaCuenta {
  id: string;
  nombre: string;
  nodo: string;
  origen: "maggabox" | "drive" | "local";
  estadoConexion: "en-linea" | "fuera-linea" | "error";
  proyectosCount: number;
  driveLink?: string;
}

export interface CrearCapaCuentaParams {
  id: string;
  nombre: string;
  nodo: string;
  origen: "maggabox" | "drive" | "local";
  proyectosCount: number;
  driveLink?: string;
}

export type OrigenCapa = "maggabox" | "drive" | "local";

export function tipoOrigenCapa(origen: OrigenCapa): OrigenCapa {
  return origen;
}

export function etiquetaOrigenCapa(origen: OrigenCapa): string {
  const mapa: Record<OrigenCapa, string> = {
    maggabox: "Maggabox",
    drive: "Google Drive",
    local: "Local",
  };
  return mapa[origen] ?? origen;
}

export function colorOrigenCapa(origen: OrigenCapa): string {
  const colores: Record<OrigenCapa, string> = {
    maggabox: "text-purple-400",
    drive: "text-blue-400",
    local: "text-emerald-400",
  };
  return colores[origen] ?? "text-muted-foreground";
}

export function iconoOrigenCapa(origen: OrigenCapa): { displayName: string; className?: string } {
  const iconos: Record<OrigenCapa, { displayName: string; className?: string }> = {
    maggabox: { displayName: "Cloud", className: "text-purple-400" },
    drive: { displayName: "HardDrive", className: "text-blue-400" },
    local: { displayName: "Folder", className: "text-emerald-400" },
  };
  return iconos[origen] ?? { displayName: "Folder" };
}

export interface ResultadoLecturaCapa {
  ok: boolean;
  capas?: CapaCuenta[];
  error?: string;
}

const LS_KEY_CAPAS = "starseed.capas.cuenta.v1";

export function leerCapasCuenta(): CapaCuenta[] {
  try {
    const raw = localStorage.getItem(LS_KEY_CAPAS);
    if (!raw) return [];
    const dato = JSON.parse(raw) as CapaCuenta[];
    if (!Array.isArray(dato)) return [];
    return dato.map((c) => ({
      ...c,
      estadoConexion: "en-linea",
    }));
  } catch {
    return [];
  }
}

export function guardarCapasCuenta(capas: CapaCuenta[]): void {
  try {
    const dato = capas.map((c) => ({
      ...c,
      estadoConexion: "en-linea",
    }));
    localStorage.setItem(LS_KEY_CAPAS, JSON.stringify(dato));
  } catch {
    // Cuota o modo privado
  }
}

export function limpiarCapasCuenta(): void {
  try {
    localStorage.removeItem(LS_KEY_CAPAS);
  } catch {
    // Cuota o modo privado
  }
}

export function agregarCapaCuenta(capas: CapaCuenta[], nueva: CapaCuenta): CapaCuenta[] {
  const existente = capas.find((c) => c.id === nueva.id);
  if (existente) {
    return capas.map((c) => (c.id === nueva.id ? { ...nueva, estadoConexion: "en-linea" } : c));
  }
  return [...capas, { ...nueva, estadoConexion: "en-linea" }];
}

export function eliminarCapaCuenta(capas: CapaCuenta[], id: string): CapaCuenta[] {
  return capas.filter((c) => c.id !== id);
}

export function obtenerEstadoSinNodo(capas: ManifiestoCapa[]): "maggabox-offline" | "drive-error" | "ok" {
  if (!capas.some((c) => c.nodo)) return "maggabox-offline";
  return "ok";
}

export function crearCapaCuenta(params: CrearCapaCuentaParams): CapaCuenta {
  return {
    id: params.id,
    nombre: params.nombre,
    nodo: params.nodo,
    origen: params.origen,
    estadoConexion: "en-linea",
    proyectosCount: params.proyectosCount,
    driveLink: params.driveLink,
  };
}