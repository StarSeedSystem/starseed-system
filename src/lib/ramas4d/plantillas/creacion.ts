import type { AlcanceNodo, Grafo4D, Nodo } from '../modelo';
import { anadirArista, anadirNodo, crearGrafo } from '../modelo';

export type FormatoRecurso = 'texto' | 'imagen' | 'video' | 'audio' | 'modelo3d' | 'documento' | 'tabla' | 'pizarra' | 'presentacion' | 'enlace' | 'flujo' | string;

export const formatosRecursoValidos: readonly FormatoRecurso[] = [
  'texto',
  'imagen',
  'video',
  'audio',
  'modelo3d',
  'documento',
  'tabla',
  'pizarra',
  'presentacion',
  'enlace',
  'flujo',
];

export interface CapaProyecto {
  id: string;
  titulo: string;
  padreId?: string;
}

export interface RecursoCreacion {
  id: string;
  titulo: string;
  formato: FormatoRecurso;
  ref: string;
  capaId: string;
  versionId: string;
}

export interface VersionProyecto {
  id: string;
  titulo: string;
  padreId: string | null;
  ramas: string[];
  colaboradores?: string[];
}

export interface ColaboradorProyecto {
  id: string;
  nombre: string;
  rol: string;
  alcance?: AlcanceNodo;
}

export interface ProyectoCreacion {
  id: string;
  titulo: string;
  dueno: string;
  alcance: AlcanceNodo;
  capas: CapaProyecto[];
  recursos: RecursoCreacion[];
  versiones: VersionProyecto[];
  colaboradores: ColaboradorProyecto[];
}

export type MotivoHueco =
  | 'sin-capas'
  | 'capa-sin-recursos'
  | 'recurso-sin-ref'
  | 'version-huerfana'
  | 'colaborador-sin-rol';

export interface HuecoProyecto {
  proyectoId: string;
  motivo: MotivoHueco;
  detalle: string;
}

export interface PlantillaCreacion {
  grafo: Grafo4D;
  siguientePaso: string | null;
  huecos: HuecoProyecto[];
  padres: Map<string, string | null>;
}

export interface EntradaPlantillaCreacion {
  proyectos: ProyectoCreacion[];
  ahora?: number;
}

function limitar01(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.min(1, Math.max(0, valor));
}

function pesoRecurso(formato: FormatoRecurso, enVersionActiva: boolean): number {
  const bases: Record<string, number> = {
    modelo3d: 0.9,
    video: 0.85,
    imagen: 0.8,
    audio: 0.7,
    documento: 0.65,
    presentacion: 0.65,
    pizarra: 0.6,
    tabla: 0.55,
    flujo: 0.55,
    texto: 0.5,
    enlace: 0.4,
  };
  const base = bases[formato] ?? 0.6;
  return enVersionActiva ? Math.min(1, base + 0.2) : base;
}

export function siguienteVersionRecomendada(versiones: readonly VersionProyecto[]): string | null {
  if (versiones.length === 0) return null;
  const conRamas = versiones.filter((v) => v.ramas.length > 0);
  if (conRamas.length === 0) return null;
  return conRamas[conRamas.length - 1].id;
}

export function huecosProyecto(proyectos: readonly ProyectoCreacion[]): HuecoProyecto[] {
  const huecos: HuecoProyecto[] = [];
  for (const proyecto of proyectos) {
    if (proyecto.capas.length === 0) {
      huecos.push({
        proyectoId: proyecto.id,
        motivo: 'sin-capas',
        detalle: `El proyecto "${proyecto.titulo}" no tiene capas`,
      });
    }
    const capasPorId = new Map(proyecto.capas.map((c) => [c.id, c]));
    const capasConRecursos = new Set<string>();
    for (const recurso of proyecto.recursos) {
      if (!recurso.ref || !recurso.ref.trim()) {
        huecos.push({
          proyectoId: proyecto.id,
          motivo: 'recurso-sin-ref',
          detalle: `El recurso "${recurso.titulo}" no tiene referencia para abrirse`,
        });
      }
      if (capasPorId.has(recurso.capaId)) {
        capasConRecursos.add(recurso.capaId);
      }
    }
    for (const capa of proyecto.capas) {
      if (!capasConRecursos.has(capa.id)) {
        huecos.push({
          proyectoId: proyecto.id,
          motivo: 'capa-sin-recursos',
          detalle: `La capa "${capa.titulo}" del proyecto "${proyecto.titulo}" no tiene recursos`,
        });
      }
    }
    const versionesPorId = new Map(proyecto.versiones.map((v) => [v.id, v]));
    for (const version of proyecto.versiones) {
      if (version.padreId !== null && !versionesPorId.has(version.padreId)) {
        huecos.push({
          proyectoId: proyecto.id,
          motivo: 'version-huerfana',
          detalle: `La versión "${version.titulo}" referencia un padre inexistente "${version.padreId}"`,
        });
      }
      const esRaiz = version.padreId === null && (version.id === 'v1' || version.id === 'root' || version.id === 'main');
      if (version.padreId === null && version.ramas.length === 0 && !esRaiz) {
        huecos.push({
          proyectoId: proyecto.id,
          motivo: 'version-huerfana',
          detalle: `La versión "${version.titulo}" no tiene padre ni ramas conectadas`,
        });
      }
    }
    for (const colaborador of proyecto.colaboradores) {
      if (!colaborador.rol.trim()) {
        huecos.push({
          proyectoId: proyecto.id,
          motivo: 'colaborador-sin-rol',
          detalle: `El colaborador "${colaborador.nombre}" no tiene rol definido`,
        });
      }
    }
  }
  return huecos;
}

export function versionColaborador(plantilla: PlantillaCreacion, colaboradorId: string): string[] {
  const versiones: string[] = [];
  for (const arista of plantilla.grafo.aristas) {
    if (arista.tipo === 'participa' && arista.a.endsWith(`:${colaboradorId}`) && arista.de.startsWith('crea:')) {
      const versionId = arista.de.split(':').pop() ?? '';
      const nodoVersion = plantilla.grafo.nodos.get(arista.de);
      if (nodoVersion?.capas.includes('version') && !versiones.includes(versionId)) {
        versiones.push(versionId);
      }
    }
  }
  return versiones;
}

export function padresCreacion(plantilla: PlantillaCreacion, ids: readonly string[]): number[] {
  const indices = new Map(ids.map((id, i) => [id, i]));
  return ids.map((id) => {
    const padre = plantilla.padres.get(id);
    return padre && indices.has(padre) ? indices.get(padre)! : -1;
  });
}

const PREFIJO = 'crea:';

function idProyecto(id: string): string {
  return `${PREFIJO}${id}`;
}

function idEnProyecto(proyectoId: string, sufijo: string): string {
  return `${idProyecto(proyectoId)}:${sufijo}`;
}

function nodoProyecto(proyecto: ProyectoCreacion, ahora: number): Nodo {
  return {
    id: idProyecto(proyecto.id),
    tipo: 'proyecto',
    titulo: proyecto.titulo,
    formato: 'enlace',
    ref: `/creacion/proyectos/${encodeURIComponent(proyecto.id)}`,
    alcance: proyecto.alcance,
    dueno: proyecto.dueno,
    capas: ['creacion', 'nebulosa', 'proyecto'],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 1.0,
    tema: 'creacion',
    categoria: 'proyecto-nebulosa',
    etiquetas: ['creacion', 'nebulosa', `alcance:${proyecto.alcance}`],
  };
}

function nodoCapa(proyecto: ProyectoCreacion, capa: CapaProyecto, ahora: number): Nodo {
  return {
    id: idEnProyecto(proyecto.id, capa.id),
    tipo: 'capa',
    titulo: capa.titulo,
    formato: 'enlace',
    ref: `/creacion/proyectos/${encodeURIComponent(proyecto.id)}/capas/${encodeURIComponent(capa.id)}`,
    alcance: proyecto.alcance,
    dueno: proyecto.dueno,
    capas: ['creacion', 'capa', proyecto.id],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 0.8,
    tema: 'creacion',
    categoria: 'capa-proyecto',
    etiquetas: ['creacion', 'capa', `proyecto:${proyecto.id}`],
  };
}

function nodoRecurso(proyecto: ProyectoCreacion, recurso: RecursoCreacion, enVersionActiva: boolean, ahora: number): Nodo {
  return {
    id: idEnProyecto(proyecto.id, recurso.id),
    tipo: 'archivo',
    titulo: recurso.titulo,
    formato: recurso.formato,
    ref: recurso.ref,
    alcance: proyecto.alcance,
    dueno: proyecto.dueno,
    capas: ['creacion', 'recurso', proyecto.id, recurso.capaId, recurso.versionId],
    t_creado: ahora,
    t_actividad: ahora,
    peso: pesoRecurso(recurso.formato, enVersionActiva),
    tema: 'creacion',
    categoria: 'recurso-creacion',
    etiquetas: ['creacion', 'recurso', recurso.formato, `capa:${recurso.capaId}`, `version:${recurso.versionId}`, enVersionActiva ? 'activa' : 'inactiva'],
  };
}

function nodoVersion(proyecto: ProyectoCreacion, version: VersionProyecto, ahora: number): Nodo {
  return {
    id: idEnProyecto(proyecto.id, version.id),
    tipo: 'proyecto',
    titulo: version.titulo,
    formato: 'enlace',
    ref: `/creacion/proyectos/${encodeURIComponent(proyecto.id)}/versiones/${encodeURIComponent(version.id)}`,
    alcance: proyecto.alcance,
    dueno: proyecto.dueno,
    capas: ['creacion', 'version', 'universo-paralelo', proyecto.id],
    t_creado: ahora,
    t_actividad: ahora,
    peso: version.ramas.length > 0 ? 0.9 : 0.5,
    tema: 'creacion',
    categoria: 'version-proyecto',
    etiquetas: ['creacion', 'version', 'universo-paralelo', `proyecto:${proyecto.id}`, `ramas:${version.ramas.length}`, ...(version.padreId ? [`padre:${version.padreId}`] : ['raiz'])],
  };
}

function nodoColaborador(proyecto: ProyectoCreacion, colaborador: ColaboradorProyecto, ahora: number): Nodo {
  return {
    id: idEnProyecto(proyecto.id, colaborador.id),
    tipo: 'entidad',
    titulo: colaborador.nombre,
    formato: 'enlace',
    ref: `/perfil/${encodeURIComponent(colaborador.id)}`,
    alcance: proyecto.alcance,
    dueno: proyecto.dueno,
    capas: ['creacion', 'colaborador', proyecto.id],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 0.7,
    tema: 'creacion',
    categoria: 'colaborador-proyecto',
    etiquetas: ['creacion', 'colaborador', `rol:${colaborador.rol}`, `proyecto:${proyecto.id}`],
  };
}

function registrarHijo(grafo: Grafo4D, padreId: string, hijoId: string): void {
  const hijos = grafo.ramas.get(padreId) ?? [];
  if (!hijos.includes(hijoId)) {
    hijos.push(hijoId);
    grafo.ramas.set(padreId, hijos);
  }
}

export function construirGrafoCreacion(entrada: EntradaPlantillaCreacion): PlantillaCreacion {
  const ahora = entrada.ahora ?? Date.now();
  const grafo = crearGrafo();
  const padres = new Map<string, string | null>();
  const huecos = huecosProyecto(entrada.proyectos);

  for (const proyecto of entrada.proyectos) {
    const idProy = idProyecto(proyecto.id);
    padres.set(idProy, null);
    anadirNodo(grafo, nodoProyecto(proyecto, ahora));

    const capasPorId = new Map(proyecto.capas.map((c) => [c.id, c]));
    for (const capa of proyecto.capas) {
      const idCapa = idEnProyecto(proyecto.id, capa.id);
      const padreCapa = capa.padreId ? idEnProyecto(proyecto.id, capa.padreId) : idProy;
      padres.set(idCapa, padreCapa);
      anadirNodo(grafo, nodoCapa(proyecto, capa, ahora));
      if (grafo.nodos.has(padreCapa)) {
        anadirArista(grafo, { de: padreCapa, a: idCapa, tipo: 'contiene', t: ahora, intensidad: 1 });
        registrarHijo(grafo, padreCapa, idCapa);
      }
    }

    const recursosPorVersion = new Map<string, RecursoCreacion[]>();
    for (const recurso of proyecto.recursos) {
      const lista = recursosPorVersion.get(recurso.versionId) ?? [];
      lista.push(recurso);
      recursosPorVersion.set(recurso.versionId, lista);
    }

    const versionActivaId = siguienteVersionRecomendada(proyecto.versiones);

    for (const recurso of proyecto.recursos) {
      const enVersionActiva = recurso.versionId === versionActivaId;
      const idRecurso = idEnProyecto(proyecto.id, recurso.id);
      const idCapa = idEnProyecto(proyecto.id, recurso.capaId);
      padres.set(idRecurso, idCapa);
      anadirNodo(grafo, nodoRecurso(proyecto, recurso, enVersionActiva, ahora));
      if (grafo.nodos.has(idCapa)) {
        anadirArista(grafo, { de: idCapa, a: idRecurso, tipo: 'contiene', t: ahora, intensidad: 0.9 });
        registrarHijo(grafo, idCapa, idRecurso);
      }
    }

    for (const version of proyecto.versiones) {
      const idVersion = idEnProyecto(proyecto.id, version.id);
      const padreVersion = version.padreId ? idEnProyecto(proyecto.id, version.padreId) : idProy;
      padres.set(idVersion, padreVersion);
      anadirNodo(grafo, nodoVersion(proyecto, version, ahora));
      if (grafo.nodos.has(padreVersion)) {
        anadirArista(grafo, { de: padreVersion, a: idVersion, tipo: version.padreId ? 'variacion' : 'contiene', t: ahora, intensidad: version.padreId ? 0.8 : 1 });
        registrarHijo(grafo, padreVersion, idVersion);
      }
      for (const recursoId of version.ramas) {
        const idRecurso = idEnProyecto(proyecto.id, recursoId);
        if (grafo.nodos.has(idRecurso)) {
          anadirArista(grafo, { de: idVersion, a: idRecurso, tipo: 'contiene', t: ahora, intensidad: 0.7 });
          registrarHijo(grafo, idVersion, idRecurso);
        }
      }
    }

    const colaboradoresProyecto = proyecto.colaboradores.map((c) => c.id);
    for (const colaborador of proyecto.colaboradores) {
      const idCol = idEnProyecto(proyecto.id, colaborador.id);
      padres.set(idCol, idProy);
      anadirNodo(grafo, nodoColaborador(proyecto, colaborador, ahora));
      if (grafo.nodos.has(idProy)) {
        anadirArista(grafo, { de: idProy, a: idCol, tipo: 'participa', t: ahora, intensidad: 0.6 });
        registrarHijo(grafo, idProy, idCol);
      }
    }
    for (const version of proyecto.versiones) {
      const idVersion = idEnProyecto(proyecto.id, version.id);
      const cols = version.colaboradores ?? colaboradoresProyecto;
      for (const colId of cols) {
        const idCol = idEnProyecto(proyecto.id, colId);
        if (grafo.nodos.has(idVersion) && grafo.nodos.has(idCol)) {
          anadirArista(grafo, { de: idVersion, a: idCol, tipo: 'participa', t: ahora, intensidad: 0.8 });
        }
      }
    }
  }

  let siguientePaso: string | null = null;
  for (const proyecto of entrada.proyectos) {
    const recomendada = siguienteVersionRecomendada(proyecto.versiones);
    if (recomendada) {
      siguientePaso = recomendada;
      break;
    }
  }

  return { grafo, siguientePaso, huecos, padres };
}