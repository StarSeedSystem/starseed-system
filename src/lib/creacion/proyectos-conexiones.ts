/**
 * Proyectos y Conexiones · Contrato PRY1218F
 * Funciones puras para conectar proyectos a canales, estaciones, cerebros, nodos y neuronas.
 */

import {
  Proyecto,
  ParticipanteProyecto,
  puedeLeer,
  puedeEscribir,
  puedeAdministrar,
  type VisibilidadProyecto,
  type RolParticipante,
} from "./proyectos-puro";

export type { Proyecto, ParticipanteProyecto, VisibilidadProyecto, RolParticipante } from "./proyectos-puro";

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

function rolANivel(rol: RolParticipante): number {
  const niveles: Record<RolParticipante, number> = {
    viewer: 1,
    editor: 3,
    admin: 4,
    owner: 4,
  };
  return niveles[rol];
}

function permisoANivel(permiso: "ver" | "comentar" | "editar" | "administrar"): number {
  const niveles: Record<"ver" | "comentar" | "editar" | "administrar", number> = {
    ver: 1,
    comentar: 2,
    editar: 3,
    administrar: 4,
  };
  return niveles[permiso];
}

function tienePermisoConexion(
  proyecto: Proyecto,
  userId: string,
  participantes: ParticipanteProyecto[],
  permisoRequerido: "ver" | "comentar" | "editar" | "administrar"
): boolean {
  if (proyecto.ownerRef.id === userId) return true;

  const participante = participantes.find((p) => p.userId === userId);
  if (!participante) {
    return proyecto.visibilidad === "publica" && permisoRequerido === "ver";
  }

  return rolANivel(participante.rol) >= permisoANivel(permisoRequerido);
}

function obtenerRolUsuario(
  proyecto: Proyecto,
  userId: string,
  participantes: ParticipanteProyecto[]
): "ver" | "comentar" | "editar" | "administrar" {
  if (proyecto.ownerRef.id === userId) return "administrar";

  const participante = participantes.find((p) => p.userId === userId);
  if (!participante) {
    return proyecto.visibilidad === "publica" ? "ver" : "administrar";
  }

  const rolMap: Record<RolParticipante, "ver" | "comentar" | "editar" | "administrar"> = {
    viewer: "ver",
    editor: "editar",
    admin: "administrar",
    owner: "administrar",
  };
  return rolMap[participante.rol];
}

/**
 * Conecta un proyecto a un canal si el usuario tiene permisos suficientes.
 * - Canal público + proyecto público: permite permiso "ver" (cualquiera en proyecto público).
 * - Canal privado: requiere permiso "editar".
 */
export function conectarCanalProyecto(
  proyecto: Proyecto,
  participantes: ParticipanteProyecto[],
  userId: string,
  canal: CanalConexion,
  estadoActual: ProyectoConexionesEstado
): ProyectoConexionesEstado {
  const esPublicoPublico = canal.tipo === "publica" && proyecto.visibilidad === "publica";
  const permisoRequerido = esPublicoPublico ? "ver" : "editar";

  if (!tienePermisoConexion(proyecto, userId, participantes, permisoRequerido)) {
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
  participantes: ParticipanteProyecto[],
  userId: string,
  canalId: string,
  estadoActual: ProyectoConexionesEstado
): ProyectoConexionesEstado {
  if (!tienePermisoConexion(proyecto, userId, participantes, "editar")) {
    return estadoActual;
  }
  return {
    ...estadoActual,
    canales: estadoActual.canales.filter((id) => id !== canalId),
  };
}

/**
 * Conecta un proyecto a una estación (pública o privada).
 * - Estación pública + proyecto público: permite permiso "ver" (cualquiera en proyecto público).
 * - Estación privada: requiere permiso "editar".
 * - Estación privada + proyecto privado: solo el dueño puede conectar.
 * - Estación privada + proyecto público: solo el dueño puede conectar (privacidad).
 */
export function conectarEstacionProyecto(
  proyecto: Proyecto,
  participantes: ParticipanteProyecto[],
  userId: string,
  estacion: EstacionConexion,
  estadoActual: ProyectoConexionesEstado
): ProyectoConexionesEstado {
  const esPublicoPublico = estacion.tipo === "publica" && proyecto.visibilidad === "publica";
  const permisoRequerido = esPublicoPublico ? "ver" : "editar";

  if (!tienePermisoConexion(proyecto, userId, participantes, permisoRequerido)) {
    return estadoActual;
  }

  // Estación privada: solo el dueño puede conectar (sea proyecto público o privado)
  if (estacion.tipo === "privada" && proyecto.ownerRef.id !== userId) {
    return estadoActual;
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
  participantes: ParticipanteProyecto[],
  userId: string,
  elemento: NeuronaNodoConexion,
  estadoActual: ProyectoConexionesEstado
): ProyectoConexionesEstado {
  if (!tienePermisoConexion(proyecto, userId, participantes, "editar")) {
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
  participantes: ParticipanteProyecto[],
  userId: string,
  estado: ProyectoConexionesEstado
): { puedeAcceder: boolean; nivelPermiso: string; capa: string } {
  const tieneAcceso = tienePermisoConexion(proyecto, userId, participantes, "ver");
  if (!tieneAcceso) {
    return { puedeAcceder: false, nivelPermiso: "ninguno", capa: estado.capaCompartida };
  }
  const rol = obtenerRolUsuario(proyecto, userId, participantes);
  return {
    puedeAcceder: true,
    nivelPermiso: proyecto.ownerRef.id === userId ? "administrar" : rol,
    capa: estado.capaCompartida,
  };
}
