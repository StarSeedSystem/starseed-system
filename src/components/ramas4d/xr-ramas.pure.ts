import type { Cuerpo } from './nodos-instanciados';
import type { Nodo } from '@/lib/ramas4d/modelo';
import type { NivelCalidad } from '@/lib/xr/tipos';
import type { ModoRendimiento } from '@/lib/perf/modo-rendimiento';
import type { PerfTierAuto } from '@/lib/perf/modo-rendimiento';
import { topesEscena, seleccionarVisibles } from '@/lib/ramas4d/topes';
import { PERFILES } from '@/lib/xr/calidad-perfiles';

export type ModoXR = 'vr-inmersivo' | 'ar-passthrough' | 'ar-mano' | '3d-pantalla';

export interface SeleccionXR {
  id: string | null;
  distancia: number;
  punto: [number, number, number] | null;
}

export interface PanelDetalle {
  id: string;
  titulo: string;
  tipo: string;
  formato: string;
  alcance: string;
  ref: string;
  posicion: [number, number, number];
}

/** Distancia máxima de selección en metros por modo XR. */
export const DISTANCIA_SELECCION: Record<ModoXR, number> = {
  'vr-inmersivo': 12,
  'ar-passthrough': 8,
  'ar-mano': 5,
  '3d-pantalla': 20,
};

/** Mapea NivelCalidad de XR a PerfTierAuto de device-tier. */
function tierDeNivel(nivel: NivelCalidad): PerfTierAuto {
  switch (nivel) {
    case 'maxima':
    case 'alta': return 'high';
    case 'media': return 'mid';
    case 'baja':
    case 'minima': return 'low';
  }
}

/** Mapea modo XR a modo de rendimiento base. */
function modoRendimientoDeXR(modo: ModoXR): ModoRendimiento {
  switch (modo) {
    case 'vr-inmersivo': return 'eco';
    case 'ar-passthrough': return 'eco';
    case 'ar-mano': return 'eficiente';
    default: return 'auto';
  }
}

/** Topes de rendimiento para XR (más estrictos que en pantalla). */
export function topesXR(nivel: NivelCalidad, modo: ModoXR): ReturnType<typeof topesEscena> {
  const tier = tierDeNivel(nivel);
  const modoRendimiento = modoRendimientoDeXR(modo);
  const base = topesEscena({ tier, modo: modoRendimiento, sinUso: false });
  const factor = modo === 'vr-inmersivo' ? 0.6 : modo === 'ar-passthrough' ? 0.7 : modo === 'ar-mano' ? 0.5 : 1;
  return {
    maxCuerpos: Math.floor(base.maxCuerpos * factor),
    maxAristas: Math.floor(base.maxAristas * factor),
    maxParticulas: Math.floor(base.maxParticulas * factor),
    maxEtiquetas: Math.floor(base.maxEtiquetas * factor),
    cuadros: base.cuadros === 0 ? 0 : Math.max(30, Math.floor(base.cuadros * factor)),
  };
}

/** Filtra cuerpos visibles según topes XR, forzando el seleccionado. */
export function seleccionarVisiblesXR(
  cuerpos: Cuerpo[],
  topes: ReturnType<typeof topesEscena>,
  seleccionadoId: string | null
): Cuerpo[] {
  const forzado = cuerpos.findIndex((c) => c.id === seleccionadoId);
  const pesos = cuerpos.map((c) => c.peso);
  const indices = seleccionarVisibles(pesos, topes.maxCuerpos, forzado >= 0 ? [forzado] : []);
  return indices.map((i) => cuerpos[i]);
}

/** Construye el panel de detalle para un nodo seleccionado. */
export function panelDetalleDe(nodo: Nodo, posicion: [number, number, number]): PanelDetalle {
  return {
    id: nodo.id,
    titulo: nodo.titulo,
    tipo: nodo.tipo,
    formato: nodo.formato,
    alcance: nodo.alcance,
    ref: nodo.ref,
    posicion,
  };
}

/** Calcula la posición del panel flotante delante de la persona. */
export function posicionPanelFlotante(
  cabezaPos: [number, number, number],
  cabezaDir: [number, number, number],
  distancia = 1.2,
  alturaOjos = 1.6
): [number, number, number] {
  const x = cabezaPos[0] + cabezaDir[0] * distancia;
  const y = Math.max(alturaOjos - 0.1, cabezaPos[1] + cabezaDir[1] * distancia - 0.15);
  const z = cabezaPos[2] + cabezaDir[2] * distancia;
  return [x, y, z];
}

/** Determina si un nodo debe mostrarse en el modo XR actual según sus capas. */
export function nodoVisibleEnCapas(nodo: Nodo, capasVisibles: string[]): boolean {
  if (capasVisibles.length === 0) return true;
  return nodo.capas.some((c) => capasVisibles.some((v) => c.startsWith(v)));
}

/** Agrupa cuerpos por grupo visual para InstancedMesh. */
export function agruparPorGrupoVisual(cuerpos: Cuerpo[]): Map<string, Cuerpo[]> {
  const mapa = new Map<string, Cuerpo[]>();
  for (const c of cuerpos) {
    const grupo = grupoDe(c.tipo);
    if (!mapa.has(grupo)) mapa.set(grupo, []);
    mapa.get(grupo)!.push(c);
  }
  return mapa;
}

/** Grupo visual según el tipo de nodo (de nodos-instanciados). */
export function grupoDe(tipo: string): string {
  switch (tipo) {
    case 'neurona': return 'estrella';
    case 'cerebro': case 'proyecto': case 'ola': return 'galaxia';
    case 'carpeta': case 'proceso': return 'sistema';
    case 'agente': case 'bot': case 'habilidad': case 'conector': return 'cometa';
    case 'entidad': case 'propuesta': case 'capa': return 'constelacion';
    default: return 'planeta';
  }
}

/** Radio del cuerpo según peso y si está seleccionado/hover. */
export function radioCuerpo(peso: number, activo: boolean): number {
  const PHI = 1.618;
  return (0.28 + Math.min(1, Math.max(0, peso)) * 0.5) * (activo ? PHI : 1);
}