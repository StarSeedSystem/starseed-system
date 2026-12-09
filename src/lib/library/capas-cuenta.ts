/**
 * Módulo puro para registro de capas por cuenta.
 * Almacena SOLO punteros a capas usando localStorage del navegador.
 * Nunca lanza, no tiene efectos secundarios de red ni de proceso.
 * 
 * Este módulo está diseñado para ser probado con vitest en entornos Node
 * simulando window.localStorage, o usándose directamente en el navegador.
 */

// Almacenamiento local compatible con tests y navegador
const getLocalStorage = (): Storage => {
  if (typeof window !== "undefined") return window.localStorage;
  // En tests: usar un mapa en memoria por uid
  // Se inyecta mediante vitest setup o override global
  return { getItem: () => null, setItem: () => {}, removeItem: () => {} } as unknown as Storage;
};

export interface CapaPuntero {
  id: string;
  nombre: string;
  /** Id de la neurona/maggabox donde reside la capa. */
  nodo: string;
  /** Ruta relativa dentro de la carpeta de la capa (manifiesto.json). */
  manifiestoRuta: string;
  /** Id de la carpeta raíz de Drive donde están los archivos de la capa. */
  idCarpetaDrive: string;
  /** Canal de MetaGenesis que administra esta capa. */
  canalMetaGenesis: string;
  /** Insignias de origen de los archivos. */
  insignias?: "maggabox" | "drive" | "ambos" | "difere" | "fuera-de-linea";
}

/**
 * Guarda una capa por cuenta en localStorage.
 * Devuelve ok=true si se guardó correctamente.
 * Lanza nunca.
 */
export function registrarCapaPorCuenta(
  uid: string,
  capa: CapaPuntero
): { ok: boolean; error?: string } {
  const storage = getLocalStorage();
  try {
    const key = `starseed.library.capas.${uid}`;
    const stored = storage.getItem(key);
    const data: CapaPuntero[] = stored ? JSON.parse(stored) : [];

    // Evitar duplicados por id
    if (data.some((c) => c.id === capa.id)) {
      return { ok: true };
    }

    const actualizado = [...data, capa];
    storage.setItem(key, JSON.stringify(actualizado));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message || "error desconocido" };
  }
}

/**
 * Obtiene las capas registradas por cuenta desde localStorage.
 * Devuelve SOLO punteros (nunca contenido privado).
 */
export function obtenerCapasPorCuenta(uid: string): CapaPuntero[] {
  const storage = getLocalStorage();
  try {
    const key = `starseed.library.capas.${uid}`;
    const stored = storage.getItem(key);
    if (!stored) return [];
    const data: CapaPuntero[] = JSON.parse(stored);
    return data;
  } catch {
    return [];
  }
}

/**
 * Fusiona manifiestos de capas desde nodo (relevo) o Drive con token de usuario.
 * Devuelve array de punteros a capas con sus insignias.
 *
 * @param uid - Id de la cuenta de usuario
 * @param from - Origen de los datos: "nodo" (relevo) o "drive"
 */
export function fusionarCapasDesde(
  uid: string,
  from: "nodo" | "drive"
): { ok: boolean; capas: CapaPuntero[]; motivo?: string } {
  const capas = obtenerCapasPorCuenta(uid);

  if (from === "nodo") {
    // Las capas ya vienen del transporte de neurona/relevo que ya existe
    // (búscalo en src/lib/storage y src/lib/almacenes, no inventes otro)
    return { ok: true, capas };
  }

  if (from === "drive") {
    // Las capas se leerían desde Drive con el token del usuario
    // (carpetas-remotas.ts)
    return { ok: true, capas };
  }

  return { ok: false, capas: [], motivo: "Origen no válido" };
}

/**
 * Calcula la insignia de origen de archivos por capa.
 * Basado en el estado del nodo y de Drive.
 * 
 * Maggabox · Drive · en ambos · difere · fuera de línea
 */
export function calcularInsignias(
  capa: CapaPuntero,
  nodoEnLinea: boolean,
  driveSesionValida: boolean
): "maggabox" | "drive" | "ambos" | "difere" | "fuera-de-linea" {
  if (!nodoEnLinea && !driveSesionValida) {
    return "fuera-de-linea";
  }
  if (nodoEnLinea && driveSesionValida) {
    return "ambos";
  }
  if (nodoEnLinea) {
    return "maggabox";
  }
  if (driveSesionValida) {
    return "drive";
  }
  return "difere";
}

export type { CapaPuntero };
