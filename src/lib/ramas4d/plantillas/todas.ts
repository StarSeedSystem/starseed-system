import type { Grafo4D, Nodo } from '../modelo';
import { construirGrafoCerebros } from './cerebros';
import { construirGrafoEducacion, type PlantillaEducacion } from './educacion';
import { construirGrafoPolitica, type PlantillaPolitica } from './politica';
import { construirGrafoIA, type PlantillaIA } from './ia';
import { construirGrafoCreacion, type PlantillaCreacion } from './creacion';
import { construirGrafoMetagenesis, type PlantillaMetagenesis } from './metagenesis';

export type PlantillaId = 'educacion' | 'cerebros' | 'politica' | 'cultura' | 'ia' | 'creacion' | 'metagenesis';

export type FuenteIcono = 'graduacion' | 'cerebro' | 'politica' | 'cultura' | 'ia' | 'creacion' | 'metagenesis';

export interface PlantillaConfig {
  id: PlantillaId;
  titulo: string;
  descripcion: string;
  capaPrincipal: string;
  fuenteIcono: FuenteIcono;
  /** Capas del grafo común que pertenecen a esta plantilla (por defecto, la principal). */
  capas?: readonly string[];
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

/**
 * Plantillas especializadas que MV1125T une al Multiverso 5D. Se registran aparte para no
 * romper la compatibilidad del registro base de MV1125S; `PLANTILLAS_TODAS` es la lista viva
 * que usa la interfaz.
 */
export const PLANTILLAS_ESPECIALIZADAS: readonly PlantillaConfig[] = [
  {
    id: 'politica',
    titulo: 'Política',
    descripcion: 'PoliGenesis: propuestas, enmiendas, debates, votos, decisión y ejecución',
    capaPrincipal: 'politica',
    fuenteIcono: 'politica',
    capas: ['politica', 'gobierno'],
  },
  {
    id: 'cultura',
    titulo: 'Cultura',
    descripcion: 'Obras, autores, corrientes y conocimiento conectado por temas y categorías',
    capaPrincipal: 'cultura',
    fuenteIcono: 'cultura',
    capas: ['cultura', 'conocimiento'],
  },
  {
    id: 'ia',
    titulo: 'IA',
    descripcion: 'Astraura, agentes, bots, habilidades y conectores: quién llama a quién, en vivo',
    capaPrincipal: 'ia',
    fuenteIcono: 'ia',
    capas: ['ia', 'astraura'],
  },
  {
    id: 'creacion',
    titulo: 'Creación',
    descripcion: 'Protomolécula y lienzo universal: proyectos, capas, recursos y versiones',
    capaPrincipal: 'creacion',
    fuenteIcono: 'creacion',
    capas: ['creacion', 'canvas'],
  },
  {
    id: 'metagenesis',
    titulo: 'MetaGenesis',
    descripcion: 'Olas, tareas, agentes, medios, sueños y publicaciones de todo StarSeed',
    capaPrincipal: 'metagenesis',
    fuenteIcono: 'metagenesis',
    capas: ['metagenesis'],
  },
];

/** Registro completo y vivo: el base de MV1125S más las plantillas especializadas de MV1125T. */
export const PLANTILLAS_TODAS: readonly PlantillaConfig[] = [
  ...PLANTILLAS_REGISTRO,
  ...PLANTILLAS_ESPECIALIZADAS,
];

export type EntryPoint = 'grafo' | 'nodos';

export type ResultadoPlantilla =
  | { plantillaId: 'educacion'; grafo: Grafo4D; siguientePaso: string | null; huecos: unknown[]; brillo: Map<string, number>; padres: Map<string, string | null>; nodosCount: number; aristasCount: number }
  | { plantillaId: 'cerebros'; grafo: Grafo4D; nodosCount: number; aristasCount: number }
  | { plantillaId: 'politica'; plantilla: PlantillaPolitica; nodosCount: number; aristasCount: number }
  | { plantillaId: 'ia'; plantilla: PlantillaIA; nodosCount: number; aristasCount: number }
  | { plantillaId: 'creacion'; plantilla: PlantillaCreacion; nodosCount: number; aristasCount: number }
  | { plantillaId: 'metagenesis'; plantilla: PlantillaMetagenesis; nodosCount: number; aristasCount: number };

export function obtenerPlantilla(id: PlantillaId): PlantillaConfig | undefined {
  return PLANTILLAS_TODAS.find((p) => p.id === id);
}

/** Capas del grafo común que pertenecen a una plantilla (si no declara, su capa principal). */
export function capasDePlantilla(id: PlantillaId): readonly string[] {
  const config = obtenerPlantilla(id);
  return config?.capas ?? (config ? [config.capaPrincipal] : []);
}

/** ¿Este nodo del grafo común pertenece a la plantilla? Solo mira capas, tipo y etiquetas. */
export function nodoEsDePlantilla(nodo: Nodo, id: PlantillaId): boolean {
  const capas = capasDePlantilla(id);
  if (capas.length === 0) return false;
  return (
    capas.includes(nodo.tipo) ||
    nodo.capas.some((c) => capas.some((buscada) => c === buscada || c.includes(buscada))) ||
    nodo.etiquetas.some((e) => capas.some((buscada) => e.toLowerCase() === buscada))
  );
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

export function registrarPolitica(entrada: Parameters<typeof construirGrafoPolitica>[0]): PlantillaPolitica {
  return construirGrafoPolitica(entrada);
}

export function registrarIA(entrada: Parameters<typeof construirGrafoIA>[0]): PlantillaIA {
  return construirGrafoIA(entrada);
}

export function registrarCreacion(entrada: Parameters<typeof construirGrafoCreacion>[0]): PlantillaCreacion {
  return construirGrafoCreacion(entrada);
}

export function registrarMetagenesis(entrada: Parameters<typeof construirGrafoMetagenesis>[0]): PlantillaMetagenesis {
  return construirGrafoMetagenesis(entrada);
}