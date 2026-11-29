import type { Grafo4D } from '../modelo';
import { construirGrafoCerebros } from './cerebros';
import { construirGrafoEducacion, type PlantillaEducacion } from './educacion';

export type PlantillaId = 'educacion' | 'cerebros';

export interface PlantillaConfig {
  id: PlantillaId;
  titulo: string;
  descripcion: string;
  capaPrincipal: string;
  fuenteIcono: 'graduacion' | 'cerebro';
}

export const PLANTILLAS_REGISTRO: readonly PlantillaConfig[] = [
  {
    id: 'educacion',
    titulo: 'Educación',
    descripcion: 'Rutas de aprendizaje, lecciones, videos y ejercicios en 3D/4D',
    capaPrincipal: 'educacion',
    fuenteIcono: 'graduacion',
  },
  {
    id: 'cerebros',
    titulo: 'Cerebros',
    descripcion: 'Memorias vivas, carpetas y archivos como recuerdos multiformato',
    capaPrincipal: 'cerebros',
    fuenteIcono: 'cerebro',
  },
];

export type EntryPoint = 'grafo' | 'nodos';

export type ResultadoPlantilla =
  | { plantillaId: 'educacion'; grafo: Grafo4D; siguientePaso: string | null; huecos: unknown[]; brillo: Map<string, number>; padres: Map<string, string | null>; nodosCount: number; aristasCount: number }
  | { plantillaId: 'cerebros'; grafo: Grafo4D; nodosCount: number; aristasCount: number };

export function obtenerPlantilla(id: PlantillaId): PlantillaConfig | undefined {
  return PLANTILLAS_REGISTRO.find((p) => p.id === id);
}

export function nodosCount(grafo: Grafo4D): number {
  return grafo.nodos.size;
}

export function aristasCount(grafo: Grafo4D): number {
  return grafo.aristas.length;
}

export function registrarEducacion(entrada: Parameters<typeof construirGrafoEducacion>[0]): PlantillaEducacion {
  return construirGrafoEducacion(entrada);
}

export function registrarCerebros(
  entradas: Parameters<typeof construirGrafoCerebros>[0],
  vinculos: Parameters<typeof construirGrafoCerebros>[1],
  ahora: Parameters<typeof construirGrafoCerebros>[2],
): Grafo4D {
  return construirGrafoCerebros(entradas, vinculos, ahora);
}