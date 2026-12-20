
/**
 * Conexiones de proyectos con canales, estaciones y recursos de la malla (cerebros, nodos, neuronas).
 */

export interface ProyectoConexion {
  proyectoId: string;
  canalId?: string;
  estacionId?: string;
  brainIds: string[];
  nodoIds: string[];
  neuronaIds: string[];
}

/**
 * Normaliza las conexiones de un proyecto.
 */
export function normalizarConexion(raw: unknown): ProyectoConexion {
  const r = (raw as Partial<ProyectoConexion>) || {};
  return {
    proyectoId: typeof r.proyectoId === "string" ? r.proyectoId : "unknown",
    canalId: typeof r.canalId === "string" ? r.canalId : undefined,
    estacionId: typeof r.estacionId === "string" ? r.estacionId : undefined,
    brainIds: Array.isArray(r.brainIds) ? r.brainIds : [],
    nodoIds: Array.isArray(r.nodoIds) ? r.nodoIds : [],
    neuronaIds: Array.isArray(r.neuronaIds) ? r.neuronaIds : [],
  };
}

/**
 * Conecta un proyecto a un recurso (brain, nodo o neurona).
 */
export function conectarRecurso(
  conexion: ProyectoConexion,
  tipo: "brain" | "nodo" | "neurona",
  id: string,
): ProyectoConexion {
  const next = { ...conexion };
  if (tipo === "brain") {
    next.brainIds = Array.from(new Set([...next.brainIds, id]));
  } else if (tipo === "nodo") {
    next.nodoIds = Array.from(new Set([...next.nodoIds, id]));
  } else if (tipo === "neurona") {
    next.neuronaIds = Array.from(new Set([...next.neuronaIds, id]));
  }
  return next;
}
