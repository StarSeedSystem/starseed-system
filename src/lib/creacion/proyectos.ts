/**
 * Proyectos · Sistema de Creación (Parte 1)
 *
 * Definición del modelo `Proyecto` siguiendo el contrato de PRY1218A-d1.
 * Funciones puras para comprobación de permisos y gestión de la estructura.
 */

import { ProyectoConexion, normalizarConexion, conectarRecurso } from "./proyectos-conexiones";
import { Sala } from "../salas/sala";

export type Visibilidad = "privado" | "público";

export interface Proyecto {
  id: string;
  duenoId: string;
  nombre: string;
  visibilidad: Visibilidad;
  esCompartido: boolean;
  tipo: string;
  fechaCreacion: string;
  conexion?: ProyectoConexion;
}

/**
 * Conecta un proyecto a un recurso, actualizando su estado de conexión.
 */
export function conectarProyectoARecurso(
  proyecto: Proyecto,
  tipo: "brain" | "nodo" | "neurona",
  id: string
): Proyecto {
  const conexion = normalizarConexion(proyecto.conexion || { proyectoId: proyecto.id });
  return {
    ...proyecto,
    conexion: conectarRecurso(conexion, tipo, id),
  };
}

export interface Participante {
  userId: string;
  rol: "ver" | "comentar" | "editar" | "administrar";
}

/**
 * Comprueba si un usuario tiene permiso para realizar una acción sobre un proyecto.
 * Funciones puras.
 */
export function tienePermiso(
  proyecto: Proyecto,
  userId: string,
  participantes: Participante[],
  permisoRequerido: Participante["rol"]
): boolean {
  if (proyecto.duenoId === userId) return true;

  const participante = participantes.find((p) => p.userId === userId);
  if (!participante) return proyecto.visibilidad === "público" && permisoRequerido === "ver";

  const niveles: Record<Participante["rol"], number> = {
    ver: 1,
    comentar: 2,
    editar: 3,
    administrar: 4,
  };

  return niveles[participante.rol] >= niveles[permisoRequerido];
}
