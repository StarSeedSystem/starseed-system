import type { PlantillaEducacion, EntradaPlantillaEducacion } from './educacion';
import type { PlantillaCreacion, EntradaPlantillaCreacion } from './creacion';
import type { Grafo4D } from '../modelo';
import { construirGrafoEducacion } from './educacion';
import { construirGrafoCreacion } from './creacion';
import { construirGrafoCerebros, type EntradaRecuerdo, type VinculoRecuerdo } from './cerebros';

export type IdPlantilla = 'educacion' | 'cerebros' | 'creacion' | 'politica' | 'cultura' | 'ia' | 'metagenesis';

export interface MetadatosPlantilla {
  id: IdPlantilla;
  titulo: string;
  descripcion: string;
  icono: string;
  sistemas: string[];
  capasPorDefecto: string[];
}

export const PLANTILLAS_DISPONIBLES: readonly MetadatosPlantilla[] = [
  {
    id: 'educacion',
    titulo: 'Educación',
    descripcion: 'Rutas de aprendizaje, prerrequisitos, progreso y ramas de cualquier formato',
    icono: 'graduation-cap',
    sistemas: ['education'],
    capasPorDefecto: ['educacion', 'ruta', 'rama'],
  },
  {
    id: 'cerebros',
    titulo: 'Cerebros',
    descripcion: 'Carpetas, archivos y memorias como recuerdos vivos; fusión y telepatía',
    icono: 'brain',
    sistemas: ['brains'],
    capasPorDefecto: ['cerebros', 'cerebro', 'carpeta', 'memoria'],
  },
  {
    id: 'creacion',
    titulo: 'Creación',
    descripcion: 'Protomolécula y lienzo universal: proyectos, capas, versiones, colaboradores',
    icono: 'sparkles',
    sistemas: ['protomolecula', 'canvas'],
    capasPorDefecto: ['creacion', 'nebulosa', 'capa', 'version', 'recurso'],
  },
  {
    id: 'politica',
    titulo: 'Política (PoliGenesis)',
    descripcion: 'Propuestas, enmiendas, debates, votos, decisiones, partidos y asambleas',
    icono: 'gavel',
    sistemas: ['governance', 'poligenesis'],
    capasPorDefecto: ['politica', 'propuesta', 'debate', 'voto', 'asamblea'],
  },
  {
    id: 'cultura',
    titulo: 'Cultura',
    descripcion: 'Obras, autores, corrientes, influencias, lugares y épocas',
    icono: 'palette',
    sistemas: ['cultura'],
    capasPorDefecto: ['cultura', 'obra', 'autor', 'corriente', 'epoca'],
  },
  {
    id: 'ia',
    titulo: 'IA',
    descripcion: 'Astraura, agentes, bots, habilidades y conectores; quién llama a quién en vivo',
    icono: 'bot',
    sistemas: ['astraura', 'agentes', 'bots'],
    capasPorDefecto: ['ia', 'agente', 'bot', 'habilidad', 'conector'],
  },
  {
    id: 'metagenesis',
    titulo: 'MetaGenesis',
    descripcion: 'Olas, tareas, agentes, medios, sueños y publicaciones del enjambre',
    icono: 'git-branch',
    sistemas: ['metagenesis'],
    capasPorDefecto: ['metagenesis', 'ola', 'tarea', 'agente', 'medio', 'sueño'],
  },
];

export function metadatosPlantilla(id: IdPlantilla): MetadatosPlantilla | undefined {
  return PLANTILLAS_DISPONIBLES.find((p) => p.id === id);
}

export interface ResultadoPlantilla {
  grafo: Grafo4D;
  siguientePaso: string | null;
  huecos: HuecoPlantilla[];
  padres: Map<string, string | null>;
  brillo?: Map<string, number>;
  anillos?: Map<string, number>;
}

export type HuecoPlantilla =
  | { tipo: 'educacion'; temaId: string; motivo: string; detalle: string }
  | { tipo: 'creacion'; proyectoId: string; motivo: string; detalle: string }
  | { tipo: string; [clave: string]: unknown };

export function construirTodas(
  entrada: {
    educacion?: EntradaPlantillaEducacion;
    cerebros?: { entradas: EntradaRecuerdo[]; vinculos: VinculoRecuerdo[]; ahora: number };
    creacion?: EntradaPlantillaCreacion;
  },
): Record<IdPlantilla, ResultadoPlantilla | null> {
  const ahora = entrada.educacion?.ahora ?? entrada.creacion?.ahora ?? entrada.cerebros?.ahora ?? Date.now();

  const educacion = entrada.educacion
    ? (() => {
        const r = construirGrafoEducacion(entrada.educacion!);
        return {
          grafo: r.grafo,
          siguientePaso: r.siguientePaso,
          huecos: r.huecos.map((h) => ({ tipo: 'educacion' as const, temaId: h.temaId, motivo: h.motivo, detalle: h.detalle })),
          padres: r.padres,
          brillo: r.brillo,
          anillos: r.anillos,
        };
      })()
    : null;

  const cerebros = entrada.cerebros
    ? (() => {
        const grafo = construirGrafoCerebros(entrada.cerebros!.entradas, entrada.cerebros!.vinculos, entrada.cerebros!.ahora);
        return {
          grafo,
          siguientePaso: null,
          huecos: [] as HuecoPlantilla[],
          padres: new Map<string, string | null>(),
        };
      })()
    : null;

  const creacion = entrada.creacion
    ? (() => {
        const r = construirGrafoCreacion(entrada.creacion!);
        return {
          grafo: r.grafo,
          siguientePaso: r.siguientePaso,
          huecos: r.huecos.map((h) => ({ tipo: 'creacion' as const, proyectoId: h.proyectoId, motivo: h.motivo, detalle: h.detalle })),
          padres: r.padres,
        };
      })()
    : null;

  const plantillasVacias: Record<IdPlantilla, ResultadoPlantilla | null> = {
    educacion,
    cerebros,
    creacion,
    politica: null,
    cultura: null,
    ia: null,
    metagenesis: null,
  };

  return plantillasVacias;
}

export function unirGrafos(resultados: Record<IdPlantilla, ResultadoPlantilla | null>): Grafo4D {
  const { crearGrafo } = require('../modelo');
  const grafoUnido = crearGrafo();

  for (const resultado of Object.values(resultados)) {
    if (!resultado) continue;
    for (const [id, nodo] of resultado.grafo.nodos) {
      if (!grafoUnido.nodos.has(id)) {
        grafoUnido.nodos.set(id, nodo);
      }
    }
    for (const arista of resultado.grafo.aristas) {
      const existe = grafoUnido.aristas.some(
        (a) => a.de === arista.de && a.a === arista.a && a.tipo === arista.tipo,
      );
      if (!existe) {
        grafoUnido.aristas.push(arista);
      }
    }
    for (const [padre, hijos] of resultado.grafo.ramas) {
      const existentes = grafoUnido.ramas.get(padre) ?? [];
      for (const hijo of hijos) {
        if (!existentes.includes(hijo)) {
          existentes.push(hijo);
        }
      }
      grafoUnido.ramas.set(padre, existentes);
    }
  }

  return grafoUnido;
}

export function capasUnicas(resultados: Record<IdPlantilla, ResultadoPlantilla | null>): string[] {
  const capas = new Set<string>();
  for (const resultado of Object.values(resultados)) {
    if (!resultado) continue;
    for (const nodo of resultado.grafo.nodos.values()) {
      for (const capa of nodo.capas) {
        capas.add(capa);
      }
    }
  }
  return Array.from(capas).sort();
}

export function sistemasUnicos(resultados: Record<IdPlantilla, ResultadoPlantilla | null>): string[] {
  const sistemas = new Set<string>();
  for (const [id, resultado] of Object.entries(resultados)) {
    if (!resultado) continue;
    const meta = metadatosPlantilla(id as IdPlantilla);
    if (meta) {
      for (const sistema of meta.sistemas) {
        sistemas.add(sistema);
      }
    }
  }
  return Array.from(sistemas).sort();
}