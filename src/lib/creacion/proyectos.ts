/**
 * Centro de Creación · Modelo de Proyectos (§4.5)
 * Privado/público, dueño, participantes con rol y permisos, fechas e hitos, tipo, ajustes,
 * vínculos tipados, diseños vinculados, presentación, áreas de trabajo con pizarras e integración con OpenProject.
 */

import type { ProyectoOpenProject, PaqueteOpenProject } from "../proyectos/openproject";

export type VisibilidadProyecto = "privado" | "publico";
export type TipoProyecto = "personal" | "compartido" | "organizacional" | "federativo";
export type RolParticipante = "administrador" | "editor" | "comentarista" | "lector";
export type PermisoProyecto = "ver" | "comentar" | "editar" | "administrar";

export type EntidadDuenoTipo = "perfil" | "pagina" | "grupo" | "federativa" | "area_politica" | "educacion" | "cultura";

export interface DuenoProyecto {
  id: string;
  tipo: EntidadDuenoTipo;
  nombre: string;
}

export interface ParticipanteProyecto {
  usuarioId: string;
  nombre: string;
  rol: RolParticipante;
  permisos: PermisoProyecto[];
}

export interface HitoProyecto {
  id: string;
  titulo: string;
  fecha: string;
  completado: boolean;
}

export type TipoVinculo = 
  | "pagina" 
  | "mensaje" 
  | "publicacion" 
  | "app" 
  | "archivo" 
  | "biblioteca" 
  | "carpeta" 
  | "canal" 
  | "estacion" 
  | "cerebro" 
  | "nodo" 
  | "neurona";

export interface VinculoProyecto {
  id: string;
  tipo: TipoVinculo;
  recursoId: string;
  titulo: string;
  url?: string;
}

export interface AreaTrabajoProyecto {
  id: string;
  nombre: string;
  pizarraIds: string[];
  responsableId?: string;
}

export type TipoPresentacionProyecto = "pagina_propia" | "app" | "por_defecto";

export interface Proyecto {
  id: string;
  titulo: string;
  descripcion: string;
  visibilidad: VisibilidadProyecto;
  tipo: TipoProyecto;
  dueno: DuenoProyecto;
  participantes: ParticipanteProyecto[];
  fechas: {
    inicio: string;
    fin: string;
    hitos: HitoProyecto[];
  };
  ajustes: Record<string, unknown>;
  vinculos: VinculoProyecto[];
  disenosVinculadosIds: string[];
  presentacion: {
    tipo: TipoPresentacionProyecto;
    destinoId?: string;
  };
  areasDeTrabajo: AreaTrabajoProyecto[];
  openProjectId?: string;
}

export const PERMISOS_POR_ROL: Record<RolParticipante, PermisoProyecto[]> = {
  administrador: ["ver", "comentar", "editar", "administrar"],
  editor: ["ver", "comentar", "editar"],
  comentarista: ["ver", "comentar"],
  lector: ["ver"],
};

export function tienePermisoProyecto(
  proyecto: Readonly<Proyecto>,
  usuarioId: string,
  permiso: PermisoProyecto,
): boolean {
  if (proyecto.visibilidad === "publico" && permiso === "ver") {
    return true;
  }
  if (proyecto.dueno.id === usuarioId && proyecto.dueno.tipo === "perfil") {
    return true;
  }
  const participante = proyecto.participantes.find((p) => p.usuarioId === usuarioId);
  if (!participante) return false;
  return participante.permisos.includes(permiso) || (
    permiso === "comentar" && participante.permisos.includes("editar")
  ) || (
    permiso === "ver" && participante.permisos.some((p) => ["comentar", "editar", "administrar"].includes(p))
  );
}

export function crearProyecto(datos: {
  id: string;
  titulo: string;
  descripcion?: string;
  visibilidad?: VisibilidadProyecto;
  tipo?: TipoProyecto;
  dueno: DuenoProyecto;
  inicio: string;
  fin: string;
}): Proyecto {
  return {
    id: datos.id,
    titulo: datos.titulo,
    descripcion: datos.descripcion ?? "",
    visibilidad: datos.visibilidad ?? "privado",
    tipo: datos.tipo ?? "personal",
    dueno: datos.dueno,
    participantes: [
      {
        usuarioId: datos.dueno.id,
        nombre: datos.dueno.nombre,
        rol: "administrador",
        permisos: [...PERMISOS_POR_ROL.administrador],
      },
    ],
    fechas: {
      inicio: datos.inicio,
      fin: datos.fin,
      hitos: [],
    },
    ajustes: {},
    vinculos: [],
    disenosVinculadosIds: [],
    presentacion: {
      tipo: "por_defecto",
    },
    areasDeTrabajo: [],
  };
}

export function sincronizarProyectoOpenProject(
  proyecto: Readonly<Proyecto>,
  opProject: Readonly<ProyectoOpenProject>,
  paquetes: readonly PaqueteOpenProject[] = [],
): Proyecto {
  const hitosActualizados: HitoProyecto[] = [
    ...proyecto.fechas.hitos,
    ...paquetes.map((p) => ({
      id: `op-${p.id}`,
      titulo: p.asunto ?? `Paquete ${p.id}`,
      fecha: p.fin ?? proyecto.fechas.fin,
      completado: p.estado?.toLowerCase().includes("cerrado") || p.porcentaje === 100,
    })),
  ];

  return {
    ...proyecto,
    titulo: opProject.nombre ?? proyecto.titulo,
    descripcion: opProject.descripcion ?? proyecto.descripcion,
    visibilidad: opProject.publico ? "publico" : proyecto.visibilidad,
    openProjectId: opProject.id,
    fechas: {
      ...proyecto.fechas,
      hitos: hitosActualizados,
    },
  };
}
