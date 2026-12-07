"use client";

export type NodoCapa = "maggabox" | "drive" | "neurona";

export type OrigenArchivo = "maggabox" | "drive" | "ambos" | "difiere" | "fuera-de-linea";

export interface PunteroCapa {
  id: string;
  nombre: string;
  nodo: NodoCapa;
  rutaRelativa: string;
  driveRootId?: string;
  canalMetaGenesis?: string;
  versionManifiesto?: number;
  actualizadoEn?: string;
}

export interface ManifiestoCapa {
  version: number;
  actualizadoEn: string;
  categorias: CategoriaManifiesto[];
}

export interface CategoriaManifiesto {
  id: string;
  nombre: string;
  proyectos: ProyectoManifiesto[];
}

export interface ProyectoManifiesto {
  id: string;
  nombre: string;
  etapas: EtapaManifiesto[];
}

export interface EtapaManifiesto {
  id: string;
  nombre: string;
  archivos: ArchivoManifiesto[];
}

export interface ArchivoManifiesto {
  id: string;
  nombre: string;
  mime?: string;
  tamaño: number;
  sha256?: string;
  mtime: string;
  origen: OrigenArchivo;
  driveId?: string;
  maggaboxRuta?: string;
  enlaceDrive?: string;
}

export interface CapaCuenta {
  puntero: PunteroCapa;
  manifiesto: ManifiestoCapa | null;
  estado: "cargando" | "listo" | "error" | "sin-nodo" | "sin-drive";
  error?: string;
}

export interface ArbolCapaNodo {
  tipo: "categoria" | "proyecto" | "etapa" | "archivo";
  id: string;
  nombre: string;
  hijos?: ArbolCapaNodo[];
  archivo?: ArchivoManifiesto;
  badge?: OrigenArchivo;
}

export function crearPunteroProduccionStarSeed(uid: string): PunteroCapa {
  return {
    id: `capa-produccion-${uid}`,
    nombre: "Producción StarSeed",
    nodo: "maggabox",
    rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
    driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canalMetaGenesis: "Producción audiovisual · diseño",
    versionManifiesto: 0,
    actualizadoEn: new Date().toISOString(),
  };
}

export function punterosIniciales(uid: string): PunteroCapa[] {
  return [crearPunteroProduccionStarSeed(uid)];
}

export function leerManifiestoDesdeJSON(json: string): ManifiestoCapa | null {
  try {
    const obj = JSON.parse(json);
    if (!obj.version || !obj.actualizadoEn || !Array.isArray(obj.categorias)) {
      return null;
    }
    return obj as ManifiestoCapa;
  } catch {
    return null;
  }
}

export function construirArbolDesdeManifiesto(manifiesto: ManifiestoCapa): ArbolCapaNodo[] {
  return manifiesto.categorias.map((cat) => ({
    tipo: "categoria" as const,
    id: cat.id,
    nombre: cat.nombre,
    hijos: cat.proyectos.map((proj) => ({
      tipo: "proyecto" as const,
      id: proj.id,
      nombre: proj.nombre,
      hijos: proj.etapas.map((etapa) => ({
        tipo: "etapa" as const,
        id: etapa.id,
        nombre: etapa.nombre,
        hijos: etapa.archivos.map((archivo) => ({
          tipo: "archivo" as const,
          id: archivo.id,
          nombre: archivo.nombre,
          archivo,
          badge: archivo.origen,
        })),
      })),
    })),
  }));
}

export function badgeToLabel(origen: OrigenArchivo): string {
  switch (origen) {
    case "maggabox":
      return "Maggabox";
    case "drive":
      return "Drive";
    case "ambos":
      return "En ambos";
    case "difiere":
      return "Difiere";
    case "fuera-de-linea":
      return "Fuera de línea";
  }
}

export function badgeToVariant(origen: OrigenArchivo): "default" | "secondary" | "outline" | "destructive" {
  switch (origen) {
    case "maggabox":
      return "default";
    case "drive":
      return "secondary";
    case "ambos":
      return "outline";
    case "difiere":
      return "destructive";
    case "fuera-de-linea":
      return "outline";
  }
}

export function determinarOrigenArchivo(
  enMaggabox: boolean,
  enDrive: boolean,
  shaMaggabox?: string,
  shaDrive?: string
): OrigenArchivo {
  if (!enMaggabox && !enDrive) return "fuera-de-linea";
  if (enMaggabox && enDrive) {
    if (shaMaggabox && shaDrive && shaMaggabox !== shaDrive) return "difiere";
    return "ambos";
  }
  if (enMaggabox) return "maggabox";
  return "drive";
}

export function estadoCapaSinNodo(puntero: PunteroCapa): CapaCuenta {
  return {
    puntero,
    manifiesto: null,
    estado: "sin-nodo",
    error: `El nodo ${puntero.nodo} no está en línea. La capa se leerá desde Drive cuando esté disponible.`,
  };
}

export function estadoCapaSinDrive(puntero: PunteroCapa): CapaCuenta {
  return {
    puntero,
    manifiesto: null,
    estado: "sin-drive",
    error: "La sesión de Drive ha caducado. Reconecta Drive para ver los archivos de la nube.",
  };
}

export function estadoCapaError(puntero: PunteroCapa, error: string): CapaCuenta {
  return {
    puntero,
    manifiesto: null,
    estado: "error",
    error,
  };
}

export function estadoCapaLista(puntero: PunteroCapa, manifiesto: ManifiestoCapa): CapaCuenta {
  return {
    puntero: { ...puntero, versionManifiesto: manifiesto.version, actualizadoEn: manifiesto.actualizadoEn },
    manifiesto,
    estado: "listo",
  };
}

export function estadoCapaCargando(puntero: PunteroCapa): CapaCuenta {
  return {
    puntero,
    manifiesto: null,
    estado: "cargando",
  };
}

export function filtrarArbolPorBusqueda(arbol: ArbolCapaNodo[], busqueda: string): ArbolCapaNodo[] {
  if (!busqueda.trim()) return arbol;
  const q = busqueda.toLowerCase();

  function filtrarNodo(nodo: ArbolCapaNodo): ArbolCapaNodo | null {
    const coincide = nodo.nombre.toLowerCase().includes(q);
    if (nodo.tipo === "archivo") {
      return coincide ? nodo : null;
    }
    const hijosFiltrados = (nodo.hijos ?? [])
      .map(filtrarNodo)
      .filter((h): h is ArbolCapaNodo => h !== null);
    if (coincide || hijosFiltrados.length > 0) {
      return { ...nodo, hijos: hijosFiltrados };
    }
    return null;
  }

  return arbol.map(filtrarNodo).filter((n): n is ArbolCapaNodo => n !== null);
}

export function contarArchivosEnArbol(arbol: ArbolCapaNodo[]): number {
  let count = 0;
  for (const nodo of arbol) {
    if (nodo.tipo === "archivo") count++;
    else if (nodo.hijos) count += contarArchivosEnArbol(nodo.hijos);
  }
  return count;
}

export function obtenerEstadisticasCapa(capa: CapaCuenta): {
  categorias: number;
  proyectos: number;
  etapas: number;
  archivos: number;
} {
  if (!capa.manifiesto) return { categorias: 0, proyectos: 0, etapas: 0, archivos: 0 };
  let proyectos = 0;
  let etapas = 0;
  let archivos = 0;
  for (const cat of capa.manifiesto.categorias) {
    proyectos += cat.proyectos.length;
    for (const proj of cat.proyectos) {
      etapas += proj.etapas.length;
      for (const etapa of proj.etapas) {
        archivos += etapa.archivos.length;
      }
    }
  }
  return { categorias: capa.manifiesto.categorias.length, proyectos, etapas, archivos };
}

// ── Registro por cuenta (entity_state · SOLO punteros) ──
// Lo privado (árbol y archivos) nunca viaja a Supabase: aquí solo viven los
// punteros que dicen DE DÓNDE leer la capa (nodo, ruta, raíz de Drive, canal).

export const CLAVE_REGISTRO_CAPAS = "library-capas";

export interface RegistroCapasCuenta {
  capas: PunteroCapa[];
  actualizado: string;
}

export function crearRegistroCapasInicial(uid: string): RegistroCapasCuenta {
  return { capas: punterosIniciales(uid), actualizado: new Date().toISOString() };
}

const NODOS_VALIDOS: readonly NodoCapa[] = ["maggabox", "drive", "neurona"];

function esPunteroValido(valor: unknown): valor is PunteroCapa {
  if (!valor || typeof valor !== "object") return false;
  const p = valor as Record<string, unknown>;
  return (
    typeof p.id === "string" &&
    p.id.length > 0 &&
    typeof p.nombre === "string" &&
    p.nombre.length > 0 &&
    typeof p.rutaRelativa === "string" &&
    NODOS_VALIDOS.includes(p.nodo as NodoCapa)
  );
}

/**
 * Sanea lo que llegó de `entity_state`: acepta SOLO punteros. Cualquier campo
 * que no sea un puntero (árboles, contenido privado, blobs) se descarta, y si
 * el registro está vacío o corrupto se cae a la semilla de Producción StarSeed.
 */
export function punterosDesdeRegistro(raw: unknown, uid: string): PunteroCapa[] {
  const lista: unknown[] = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { capas?: unknown } | null)?.capas)
      ? ((raw as { capas: unknown[] }).capas)
      : [];
  const punteros = lista.filter(esPunteroValido).map((p) => ({
    id: p.id,
    nombre: p.nombre,
    nodo: p.nodo,
    rutaRelativa: p.rutaRelativa,
    ...(typeof p.driveRootId === "string" ? { driveRootId: p.driveRootId } : {}),
    ...(typeof p.canalMetaGenesis === "string" ? { canalMetaGenesis: p.canalMetaGenesis } : {}),
    ...(typeof p.versionManifiesto === "number" ? { versionManifiesto: p.versionManifiesto } : {}),
    ...(typeof p.actualizadoEn === "string" ? { actualizadoEn: p.actualizadoEn } : {}),
  }));
  return punteros.length > 0 ? punteros : punterosIniciales(uid);
}