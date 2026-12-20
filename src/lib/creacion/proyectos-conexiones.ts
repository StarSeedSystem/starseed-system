/**
 * Proyectos y Conexiones · Contrato PRY1218F
 * Funciones puras para conectar proyectos a canales, estaciones, cerebros, nodos y neuronas.
 */

import { Proyecto, Participante, tienePermiso } from "./proyectos";

export interface EstacionConexion {
  id: string;
  nombre: string;
  tipo: "publica" | "privada";
  activo: boolean;
}

export interface CanalConexion {
  id: string;
  nombre: string;
  tipo: "publica" | "privada";
  grupoId?: string;
}

export interface NeuronaNodoConexion {
  id: string;
  tipo: "nodo" | "neurona" | "cerebro";
  nombre: string;
}

export interface ProyectoConexionesEstado {
  proyectoId: string;
  canales: string[]; // ids de canales conectados
  estaciones: string[]; // ids de estaciones conectadas
  cerebros: string[]; // ids de cerebros de contexto
  nodosNeuronas: string[]; // ids de nodos o neuronas
  permisoCompartir: "ver" | "comentar" | "editar" | "administrar";
  capaCompartida: "local" | "starseed" | "external";
}

/**
 * Conecta un proyecto a un canal si el usuario tiene permisos suficientes.
 */
export function conectarCanalProyecto(
  proyecto: Proyecto,
  participantes: Participante[],
  userId: string,
  canal: CanalConexion,
  estadoActual: ProyectoConexionesEstado
): ProyectoConexionesEstado {
  if (!tienePermiso(proyecto, userId, participantes, "editar")) {
    return estadoActual;
  }
  if (estadoActual.canales.includes(canal.id)) {
    return estadoActual;
  }
  return {
    ...estadoActual,
    canales: [...estadoActual.canales, canal.id],
  };
}

/**
 * Desconecta un proyecto de un canal.
 */
export function desconectarCanalProyecto(
  proyecto: Proyecto,
  participantes: Participante[],
  userId: string,
  canalId: string,
  estadoActual: ProyectoConexionesEstado
): ProyectoConexionesEstado {
  if (!tienePermiso(proyecto, userId, participantes, "editar")) {
    return estadoActual;
  }
  return {
    ...estadoActual,
    canales: estadoActual.canales.filter((id) => id !== canalId),
  };
}

/**
 * Conecta un proyecto a una estación (pública o privada).
 */
export function conectarEstacionProyecto(
  proyecto: Proyecto,
  participantes: Participante[],
  userId: string,
  estacion: EstacionConexion,
  estadoActual: ProyectoConexionesEstado
): ProyectoConexionesEstado {
  if (!tienePermiso(proyecto, userId, participantes, "editar")) {
    return estadoActual;
  }
  if (estacion.tipo === "privada" && proyecto.visibilidad === "público") {
    // Restricción: proyecto público no debe enlazar estación estrictamente privada sin ser dueño
    if (proyecto.duenoId !== userId) {
      return estadoActual;
    }
  }
  if (estadoActual.estaciones.includes(estacion.id)) {
    return estadoActual;
  }
  return {
    ...estadoActual,
    estaciones: [...estadoActual.estaciones, estacion.id],
  };
}

/**
 * Vincula un proyecto con cerebros de contexto, nodos o neuronas.
 */
export function vincularCerebroNodoProyecto(
  proyecto: Proyecto,
  participantes: Participante[],
  userId: string,
  elemento: NeuronaNodoConexion,
  estadoActual: ProyectoConexionesEstado
): ProyectoConexionesEstado {
  if (!tienePermiso(proyecto, userId, participantes, "editar")) {
    return estadoActual;
  }
  const claveLista = elemento.tipo === "cerebro" ? "cerebros" : "nodosNeuronas";
  const listaActual = estadoActual[claveLista];
  if (listaActual.includes(elemento.id)) {
    return estadoActual;
  }
  return {
    ...estadoActual,
    [claveLista]: [...listaActual, elemento.id],
  };
}

/**
 * Comprueba qué se comparte y con qué permiso para un usuario.
 */
export function evaluarAccesoConexion(
  proyecto: Proyecto,
  participantes: Participante[],
  userId: string,
  estado: ProyectoConexionesEstado
): { puedeAcceder: boolean; nivelPermiso: string; capa: string } {
  const tieneAcceso = tienePermiso(proyecto, userId, participantes, "ver");
  if (!tieneAcceso) {
    return { puedeAcceder: false, nivelPermiso: "ninguno", capa: estado.capaCompartida };
  }
  const rol = participantes.find((p) => p.userId === userId)?.rol || (proyecto.visibilidad === "público" ? "ver" : "administrar");
  return {
    puedeAcceder: true,
    nivelPermiso: proyecto.duenoId === userId ? "administrar" : rol,
    capa: estado.capaCompartida,
  };
}
