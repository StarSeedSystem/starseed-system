import type { Grafo4D } from '../modelo';
import { construirGrafoCerebros } from './cerebros';
import { construirGrafoEducacion, type PlantillaEducacion } from './educacion';
import { construirGrafoPolitica, type EntradaPlantillaPolitica, type PlantillaPolitica } from './politica';
import { construirGrafoCultura, type EntradaPlantillaCultura, type PlantillaCultura } from './cultura';
import { construirGrafoIA, type EntradaPlantillaIA, type PlantillaIA } from './ia';
import { construirGrafoCreacion, type EntradaPlantillaCreacion, type PlantillaCreacion } from './creacion';
import { construirGrafoMetagenesis, type EntradaPlantillaMetagenesis, type PlantillaMetagenesis } from './metagenesis';

export type PlantillaId =
  | 'educacion'
  | 'cerebros'
  | 'politica'
  | 'cultura'
  | 'ia'
  | 'creacion'
  | 'metagenesis';

export interface PlantillaConfig {
  id: PlantillaId;
  titulo: string;
  descripcion: string;
  capaPrincipal: string;
  fuenteIcono: 'graduacion' | 'cerebro' | 'landmark' | 'palette' | 'bot' | 'sparkles' | 'git-branch';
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
  {
    id: 'politica',
    titulo: 'Política (PoliGenesis)',
    descripcion: 'Propuesta → enmiendas → debates → votos → decisión → ejecución; partidos y asambleas',
    capaPrincipal: 'politica',
    fuenteIcono: 'landmark',
  },
  {
    id: 'cultura',
    titulo: 'Cultura',
    descripcion: 'Obras, autores, corrientes, influencias, lugares y épocas en 4D',
    capaPrincipal: 'cultura',
    fuenteIcono: 'palette',
  },
  {
    id: 'ia',
    titulo: 'IA (Astraura)',
    descripcion: 'Astraura, agentes, bots, habilidades y conectores; quién llama a quién en vivo',
    capaPrincipal: 'ia',
    fuenteIcono: 'bot',
  },
  {
    id: 'creacion',
    titulo: 'Creación (Protomolécula)',
    descripcion: 'Proyectos, capas, recursos, versiones y colaboradores como nebulosa viva',
    capaPrincipal: 'creacion',
    fuenteIcono: 'sparkles',
  },
  {
    id: 'metagenesis',
    titulo: 'MetaGenesis',
    descripcion: 'Núcleo con olas en órbita, tareas, agentes, medios, sueños y publicaciones',
    capaPrincipal: 'metagenesis',
    fuenteIcono: 'git-branch',
  },
];

export type EntryPoint = 'grafo' | 'nodos';

export type ResultadoPlantilla =
  | { plantillaId: 'educacion'; grafo: Grafo4D; siguientePaso: string | null; huecos: unknown[]; brillo: Map<string, number>; padres: Map<string, string | null>; nodosCount: number; aristasCount: number }
  | { plantillaId: 'cerebros'; grafo: Grafo4D; nodosCount: number; aristasCount: number }
  | { plantillaId: 'politica'; grafo: Grafo4D; siguientePaso: string | null; huecos: unknown[]; brillo: Map<string, number>; padres: Map<string, string | null>; lineaTiempo: unknown[] }
  | { plantillaId: 'cultura'; grafo: Grafo4D; siguientePaso: string | null; huecos: unknown[]; brillo: Map<string, number>; padres: Map<string, string | null> }
  | { plantillaId: 'ia'; grafo: Grafo4D; siguientePaso: string | null; huecos: unknown[]; brillo: Map<string, number>; padres: Map<string, string | null> }
  | { plantillaId: 'creacion'; grafo: Grafo4D; siguientePaso: string | null; huecos: unknown[]; padres: Map<string, string | null> }
  | { plantillaId: 'metagenesis'; grafo: Grafo4D; siguientePaso: string | null; huecos: unknown[]; padres: Map<string, string | null> };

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

export function registrarPolitica(entrada: EntradaPlantillaPolitica): PlantillaPolitica {
  return construirGrafoPolitica(entrada);
}

export function registrarCultura(entrada: EntradaPlantillaCultura): PlantillaCultura {
  return construirGrafoCultura(entrada);
}

export function registrarIA(entrada: EntradaPlantillaIA): PlantillaIA {
  return construirGrafoIA(entrada);
}

export function registrarCreacion(entrada: EntradaPlantillaCreacion): PlantillaCreacion {
  return construirGrafoCreacion(entrada);
}

export function registrarMetagenesis(entrada: EntradaPlantillaMetagenesis): PlantillaMetagenesis {
  return construirGrafoMetagenesis(entrada);
}