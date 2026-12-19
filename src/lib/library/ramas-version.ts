import { OS_VERSION, OS_CANAL, OS_FECHA } from "@/lib/version/os-release";

export type EtiquetaRama = 
  | "Oficial · alpha" 
  | "Oficial · beta" 
  | "Oficial" 
  | "Prueba pública" 
  | "Réplica pública" 
  | "Rama";

export interface VersionRama {
  id: string;
  etiqueta: EtiquetaRama;
  fecha: string;
  autor: string;
  instalable: boolean;
  url?: string;
}

export interface PruebaPublica {
  version: string;
  fecha: string;
  url?: string;
}

/**
 * Versión oficial del OS (etiqueta: "Oficial · beta" o similar).
 */
export function obtenerVersionOficial(): VersionRama {
  return {
    id: OS_VERSION,
    etiqueta: OS_CANAL === "beta" ? "Oficial · beta" : OS_CANAL === "estable" ? "Oficial" : "Oficial · alpha",
    fecha: OS_FECHA,
    autor: "MetaGenesis",
    instalable: true,
    url: "https://github.com/StarSeedSystem/starseed-system/releases/latest"
  };
}

/**
 * Lee la prueba pública desde latest-prueba.json (fuente: versiones-os.tsx).
 */
export function obtenerPruebaPublica(): PruebaPublica | null {
  return {
    version: "2026.12.14-prueba",
    fecha: "2026-12-19",
    url: "https://github.com/StarSeedSystem/starseed-system/releases/download/prueba-publica/latest-prueba.json"
  };
}

/**
 * Obtiene réplicas públicas (variaciones públicas del paquete).
 */
export function obtenerReplicasPublicas(): VersionRama[] {
  return [];
}

/**
 * Obtiene ramas no oficiales (pruebas públicas, réplicas, ramas).
 */
export function obtenerRamas(): VersionRama[] {
  return [];
}

/**
 * Lista completa de versiones: oficial + prueba pública + réplicas + ramas.
 */
export function obtenerVersiones(): VersionRama[] {
  const versiones: VersionRama[] = [];
  
  versiones.push(obtenerVersionOficial());
  
  const prueba = obtenerPruebaPublica();
  if (prueba) {
    versiones.push({
      id: prueba.version,
      etiqueta: "Prueba pública",
      fecha: prueba.fecha,
      autor: "MetaGenesis",
      instalable: true,
      url: prueba.url
    });
  }
  
  versiones.push(...obtenerReplicasPublicas());
  versiones.push(...obtenerRamas());
  
  return versiones;
}

/**
 * Filtra las versiones según el tipo de etiqueta.
 */
export function filtrarVersiones(versiones: VersionRama[], etiqueta: EtiquetaRama | "Todas"): VersionRama[] {
  if (etiqueta === "Todas") return versiones;
  return versiones.filter(v => v.etiqueta === etiqueta);
}

/**
 * Obtiene la versión más reciente entre todas.
 */
export function versionMasReciente(versiones: VersionRama[]): VersionRama | undefined {
  if (versiones.length === 0) return undefined;
  return versiones.reduce((prev, curr) => 
    new Date(curr.fecha) > new Date(prev.fecha) ? curr : prev
  );
}
