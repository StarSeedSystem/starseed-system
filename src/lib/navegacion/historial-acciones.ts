export interface AccionRegistro {
  tipo: "navegacion" | "ventana" | "seccion" | "accion";
  etiqueta: string;
  estado: Record<string, unknown>;
  deshacer?: () => void;
  rehacer?: () => void;
}

export interface EntradaHistorial {
  accion: AccionRegistro;
  indice: number;
}

export interface HistorialAcciones {
  entradas: EntradaHistorial[];
  indiceActual: number;
  tope: number;
  pilaDeshacer: AccionRegistro[];
  pilaRehacer: AccionRegistro[];
}

export function crearHistorialAcciones(opciones: { tope: number } = { tope: 100 }): HistorialAcciones {
  return {
    entradas: [],
    indiceActual: -1,
    tope: opciones.tope,
    pilaDeshacer: [],
    pilaRehacer: [],
  };
}

function sonEstadosIguales(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => a[k] === b[k]);
}

export function registrarAccion(historial: HistorialAcciones, accion: AccionRegistro): void {
  const ultimaEntrada = historial.entradas[historial.entradas.length - 1];
  if (ultimaEntrada && sonEstadosIguales(ultimaEntrada.accion.estado, accion.estado)) {
    return;
  }

  // Si estamos en medio del historial (después de ir atrás), truncar el futuro
  if (historial.indiceActual < historial.entradas.length - 1) {
    historial.entradas = historial.entradas.slice(0, historial.indiceActual + 1);
  }

  const nuevaEntrada: EntradaHistorial = {
    accion,
    indice: historial.entradas.length,
  };

  historial.entradas.push(nuevaEntrada);
  historial.indiceActual = historial.entradas.length - 1;

  // Mantener tope
  if (historial.entradas.length > historial.tope) {
    const exceso = historial.entradas.length - historial.tope;
    historial.entradas = historial.entradas.slice(exceso);
    historial.indiceActual = historial.entradas.length - 1;
  }

  // Si es acción reversible, agregar a pila de deshacer y limpiar rehacer
  if (accion.deshacer && accion.rehacer) {
    historial.pilaDeshacer.push(accion);
    historial.pilaRehacer = [];
  }
}

export function atras(historial: HistorialAcciones): Record<string, unknown> | null {
  if (historial.indiceActual <= 0) return null;
  historial.indiceActual--;
  return historial.entradas[historial.indiceActual].accion.estado;
}

export function deshacer(historial: HistorialAcciones): void {
  const accion = historial.pilaDeshacer.pop();
  if (!accion) return;
  accion.deshacer?.();
  historial.pilaRehacer.push(accion);
}

export function rehacer(historial: HistorialAcciones): void {
  const accion = historial.pilaRehacer.pop();
  if (!accion) return;
  accion.rehacer?.();
  historial.pilaDeshacer.push(accion);
}

export function obtenerEstadoActual(historial: HistorialAcciones): Record<string, unknown> | null {
  if (historial.indiceActual < 0 || historial.entradas.length === 0) return null;
  return historial.entradas[historial.indiceActual].accion.estado;
}

export function puedeAtras(historial: HistorialAcciones): boolean {
  return historial.indiceActual > 0;
}

export function puedeDeshacer(historial: HistorialAcciones): boolean {
  return historial.pilaDeshacer.length > 0;
}

export function puedeRehacer(historial: HistorialAcciones): boolean {
  return historial.pilaRehacer.length > 0;
}
