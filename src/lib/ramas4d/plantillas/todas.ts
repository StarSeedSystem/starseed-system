import type { Grafo4D, Nodo } from '../modelo';
import type { Fuente } from '../fuentes/tipos';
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

/** Plantillas especializadas del Multiverso 5D: subgrafos del universo común, sin registros nuevos. */
export type PlantillaEspecializadaId = 'politica' | 'cultura' | 'ia' | 'creacion' | 'metagenesis';

export interface PlantillaEspecializada {
  id: PlantillaEspecializadaId;
  titulo: string;
  descripcion: string;
  /** Prefijos de capa (`nodo.capas`) que la definen. */
  capas: readonly string[];
  /** Tipos de nodo que también la definen aunque no lleven la capa. */
  tipos: readonly string[];
  /** Id de la fuente del bus que la alimenta (`Fuente.id`). */
  fuenteId: string;
}

export const PLANTILLAS_ESPECIALIZADAS: readonly PlantillaEspecializada[] = [
  {
    id: 'politica',
    titulo: 'Política',
    descripcion: 'Propuestas, enmiendas, debates, votos y decisiones con sus delegaciones',
    capas: ['gobierno', 'politico'],
    tipos: ['propuesta'],
    fuenteId: 'gobierno',
  },
  {
    id: 'cultura',
    titulo: 'Cultura',
    descripcion: 'Obras, autores, eventos y lugares como constelaciones',
    capas: ['cultural', 'cultura', 'eventos', 'entidades'],
    tipos: ['obra'],
    fuenteId: 'eventos',
  },
  {
    id: 'ia',
    titulo: 'IA',
    descripcion: 'Astraura, agentes, bots, habilidades y conectores: quién llama a quién',
    capas: ['ia'],
    tipos: ['agente', 'bot', 'habilidad', 'conector'],
    fuenteId: 'ia',
  },
  {
    id: 'creacion',
    titulo: 'Creación',
    descripcion: 'Lienzos y proyectos: capas, recursos, versiones y colaboradores',
    capas: ['creacion'],
    tipos: ['proyecto'],
    fuenteId: 'creacion',
  },
  {
    id: 'metagenesis',
    titulo: 'MetaGenesis',
    descripcion: 'Olas, tareas, agentes y medios del enjambre de StarSeed',
    capas: ['metagenesis'],
    tipos: ['ola', 'tarea'],
    fuenteId: 'metagenesis',
  },
];

export function obtenerPlantillaEspecializada(id: string): PlantillaEspecializada | undefined {
  return PLANTILLAS_ESPECIALIZADAS.find((p) => p.id === id);
}

/** ¿Pertenece el nodo a la plantilla? Por capa (prefijo) o por tipo. */
export function nodoDePlantilla(nodo: Nodo, plantilla: PlantillaEspecializada): boolean {
  return (
    nodo.capas.some((c) => plantilla.capas.some((p) => c.startsWith(p))) ||
    plantilla.tipos.includes(nodo.tipo)
  );
}

/** Fuentes que el Multiverso suma al bus (carga perezosa: solo lee lo que ya existe). */
export async function fuentesDelMultiverso(): Promise<Fuente[]> {
  const [cer, con, edu, gob, ia, cre, meta, eve, ent, varMod] = await Promise.all([
    import('../fuentes/cerebros'),
    import('../fuentes/conocimiento'),
    import('../fuentes/educacion'),
    import('../fuentes/gobierno'),
    import('../fuentes/ia'),
    import('../fuentes/creacion'),
    import('../fuentes/metagenesis'),
    import('../fuentes/eventos'),
    import('../fuentes/entidades'),
    import('../fuentes/variaciones'),
  ]);
  return [
    cer.fuenteCerebros,
    con.fuenteConocimiento,
    edu.fuenteEducacion,
    gob.fuenteGobierno,
    ia.crearFuenteIA(),
    cre.crearFuenteCreacion(),
    meta.crearFuenteMetagenesis(),
    eve.fuenteEventos,
    ent.fuenteEntidades,
    varMod.crearFuenteVariaciones(),
  ];
}