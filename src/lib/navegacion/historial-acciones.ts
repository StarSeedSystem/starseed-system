/**
 * Diario puro del historial de acciones del OS.
 * Registra navegación, ventanas, secciones y acciones reversibles.
 * Sin DOM, sin red: solo tipos y funciones puras.
 */

export type TipoAccion = "navegacion" | "ventana" | "seccion" | "accion";

export type AccionVentana = "abrir" | "cerrar";

export interface AccionReversible {
  deshacer: () => unknown;
  rehacer: () => unknown;
}

export interface EntradaHistorialBase {
  id: string;
  tipo: TipoAccion;
  etiqueta: string;
  timestamp: number;
}

export interface EntradaNavegacion extends EntradaHistorialBase {
  tipo: "navegacion";
  ruta: string;
}

export interface EntradaVentana extends EntradaHistorialBase {
  tipo: "ventana";
  ventanaId: string;
  accionVentana: AccionVentana;
}

export interface EntradaSeccion extends EntradaHistorialBase {
  tipo: "seccion";
  seccion: string;
}

export interface EntradaAccion extends EntradaHistorialBase, AccionReversible {
  tipo: "accion";
}

export type EntradaHistorial =
  | EntradaNavegacion
  | EntradaVentana
  | EntradaSeccion
  | EntradaAccion;

export interface EstadoHistorial {
  entradas: EntradaHistorial[];
  posicionActual: number;
  pilaRehacer: EntradaAccion[];
  indicesDeshechos: Set<number>;
}

export interface ConfigHistorial {
  tope: number;
}

export interface HistorialAcciones {
  estado: EstadoHistorial;
  config: ConfigHistorial;
}

function generarId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function entradasIguales(a: EntradaHistorial, b: EntradaHistorial): boolean {
  if (a.tipo !== b.tipo) return false;
  if (a.etiqueta !== b.etiqueta) return false;

  switch (a.tipo) {
    case "navegacion":
      return (a as EntradaNavegacion).ruta === (b as EntradaNavegacion).ruta;
    case "ventana":
      return (
        (a as EntradaVentana).ventanaId === (b as EntradaVentana).ventanaId &&
        (a as EntradaVentana).accionVentana === (b as EntradaVentana).accionVentana
      );
    case "seccion":
      return (a as EntradaSeccion).seccion === (b as EntradaSeccion).seccion;
    case "accion":
      // Para acciones, no deduplicar automáticamente: cada acción del usuario es distinta
      // aunque tenga la misma etiqueta, porque sus funciones deshacer/rehacer son únicas
      return false;
  }
}

export function crearHistorialAcciones(config: Partial<ConfigHistorial> = {}): HistorialAcciones {
  return {
    estado: {
      entradas: [],
      posicionActual: -1,
      pilaRehacer: [],
      indicesDeshechos: new Set(),
    },
    config: {
      tope: config.tope ?? 100,
    },
  };
}

export function registrarAccion(
  historial: HistorialAcciones,
  accion: Omit<EntradaHistorial, "id" | "timestamp">
): void {
  const { estado, config } = historial;

  // No duplicar entradas seguidas iguales
  const ultima = estado.entradas[estado.posicionActual];
  const nuevaEntrada = { ...accion, id: generarId(), timestamp: Date.now() } as EntradaHistorial;

  if (ultima && entradasIguales(ultima, nuevaEntrada)) {
    return;
  }

  // Si estamos en medio del historial (tras un atras), truncar el futuro
  if (estado.posicionActual < estado.entradas.length - 1) {
    estado.entradas = estado.entradas.slice(0, estado.posicionActual + 1);
    // Ajustar indicesDeshechos: eliminar los que ya no existen
    const nuevaLongitud = estado.entradas.length;
    for (const idx of [...estado.indicesDeshechos]) {
      if (idx >= nuevaLongitud) estado.indicesDeshechos.delete(idx);
    }
  }

  // Nueva acción borra la pila de rehacer y los índices deshechos
  estado.pilaRehacer = [];
  estado.indicesDeshechos.clear();

  estado.entradas.push(nuevaEntrada);
  estado.posicionActual = estado.entradas.length - 1;

  // Respetar tope
  if (estado.entradas.length > config.tope) {
    const exceso = estado.entradas.length - config.tope;
    estado.entradas = estado.entradas.slice(exceso);
    estado.posicionActual = estado.entradas.length - 1;
    // Los índices se desplazan, reconstruir el set
    estado.indicesDeshechos.clear();
  }
}

export function atras(historial: HistorialAcciones): EntradaHistorial | null {
  const { estado } = historial;

  if (estado.entradas.length === 0) {
    return null;
  }

  const ultimaEntrada = estado.entradas[estado.entradas.length - 1];

  // Si es una ventana abriéndose, siempre se puede "volver atrás" (cerrarla)
  const esVentanaAbriendo =
    ultimaEntrada.tipo === "ventana" && ultimaEntrada.accionVentana === "abrir";

  // Si es navegación o sección y es la única entrada, no se puede ir atrás
  if (!esVentanaAbriendo && estado.entradas.length === 1) {
    return null;
  }

  // Quitar la entrada actual (la más reciente)
  const indiceEliminado = estado.entradas.length - 1;
  const entradaEliminada = estado.entradas.pop()!;
  estado.posicionActual = estado.entradas.length - 1;

  // Si la entrada eliminada era una acción reversible, la guardamos para posible rehacer
  if (entradaEliminada.tipo === "accion") {
    estado.pilaRehacer.unshift(entradaEliminada as EntradaAccion);
  }

  // Limpiar índices deshechos que ya no existen
  if (estado.indicesDeshechos.has(indiceEliminado)) {
    estado.indicesDeshechos.delete(indiceEliminado);
  }

  // Devolver la nueva entrada actual (la anterior), o la eliminada si era ventana y ahora está vacío
  if (estado.entradas.length > 0) {
    return estado.entradas[estado.posicionActual];
  } else {
    // Historial vacío: devolver la que se eliminó (para ventana)
    return entradaEliminada;
  }
}

export function deshacer(historial: HistorialAcciones): unknown {
  const { estado } = historial;

  // Buscar la última acción reversible que NO esté ya deshecha
  // Iterar desde el final hacia el principio
  for (let i = estado.entradas.length - 1; i >= 0; i--) {
    if (estado.indicesDeshechos.has(i)) continue;
    const entrada = estado.entradas[i];
    if (entrada.tipo === "accion" && "deshacer" in entrada) {
      const resultado = entrada.deshacer();
      // Marcar como deshecha y mover a pila de rehacer
      estado.indicesDeshechos.add(i);
      estado.pilaRehacer.unshift(entrada as EntradaAccion);
      // console.log('deshacer: returning', resultado, 'from index', i);
      return resultado;
    }
  }

  return null;
}

export function rehacer(historial: HistorialAcciones): unknown {
  const { estado } = historial;

  if (estado.pilaRehacer.length === 0) {
    return null;
  }

  const entrada = estado.pilaRehacer.shift()!;
  const resultado = entrada.rehacer();

  // Encontrar el índice de esta entrada en el historial y quitarlo de deshechos
  const indice = estado.entradas.findIndex((e) => e === entrada);
  if (indice >= 0) {
    estado.indicesDeshechos.delete(indice);
  }

  return resultado;
}

export function obtenerEstado(historial: HistorialAcciones): EstadoHistorial {
  return {
    entradas: [...historial.estado.entradas],
    posicionActual: historial.estado.posicionActual,
    pilaRehacer: [...historial.estado.pilaRehacer],
    indicesDeshechos: new Set([...historial.estado.indicesDeshechos]),
  };
}