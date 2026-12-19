/**
 * Diario puro del historial universal de acciones del OS.
 * Registra: cambio de ruta, ventana abierta/cerrada, sección, y acción reversible.
 * Cada acción reversible puede traer `deshacer()` y `rehacer()`.
 * Operaciones: registrar, atras, deshacer, rehacer, con tope de tamaño y sin duplicar entradas seguidas iguales.
 */

export type TipoAccion = "ruta" | "ventana" | "seccion" | "accion";

export interface AccionBase {
  tipo: TipoAccion;
  etiqueta: string;
  datos: Record<string, unknown>;
  timestamp: number;
}

export interface AccionReversible extends AccionBase {
  tipo: "accion";
  deshacer: () => void;
  rehacer?: () => void;
}

export type Accion = AccionBase | AccionReversible;

export type EntradaHistorial = Accion;

export type AccionEntrada = Omit<AccionBase, "timestamp"> & {
  deshacer?: () => void;
  rehacer?: () => void;
};

export interface HistorialAcciones {
  registrar: (accion: AccionEntrada) => void;
  atras: () => EntradaHistorial | null;
  deshacer: () => void;
  rehacer: () => void;
  obtenerTodo: () => EntradaHistorial[];
  obtenerActual: () => EntradaHistorial | null;
  limpiar: () => void;
}

export interface ConfigHistorial {
  tope: number;
}

function sonIguales(a: Accion, b: Accion): boolean {
  if (a.tipo !== b.tipo) return false;
  if (a.etiqueta !== b.etiqueta) return false;
  const keysA = Object.keys(a.datos).sort();
  const keysB = Object.keys(b.datos).sort();
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => a.datos[k] === b.datos[k]);
}

function esReversible(accion: Accion): accion is AccionReversible {
  return accion.tipo === "accion" && "deshacer" in accion;
}

export function crearHistorialAcciones(config: ConfigHistorial): HistorialAcciones {
  const { tope } = config;
  const entradas: EntradaHistorial[] = [];
  let indiceActual = -1;
  let pilaRehacer: AccionReversible[] = [];

  function recortar() {
    while (entradas.length > tope) {
      entradas.shift();
      if (indiceActual > 0) indiceActual--;
    }
  }

  function registrar(accion: AccionEntrada) {
    const nueva: EntradaHistorial = {
      ...accion,
      timestamp: Date.now(),
    } as EntradaHistorial;

    if (entradas.length > 0) {
      const ultima = entradas[entradas.length - 1];
      if (sonIguales(ultima, nueva)) {
        return;
      }
    }

    if (indiceActual < entradas.length - 1) {
      entradas.splice(indiceActual + 1);
    }

    entradas.push(nueva);
    indiceActual = entradas.length - 1;
    recortar();

    pilaRehacer = [];
  }

  function atras(): EntradaHistorial | null {
    if (indiceActual <= 0) return null;
    const anterior = entradas[indiceActual - 1];
    entradas.splice(indiceActual - 1, 1);
    indiceActual--;
    recortar();
    return anterior;
  }

  function deshacer() {
    if (indiceActual < 0) return;
    const actual = entradas[indiceActual];
    if (!esReversible(actual)) return;
    actual.deshacer();
    if (actual.rehacer) {
      pilaRehacer.push(actual);
    }
  }

  function rehacer() {
    if (pilaRehacer.length === 0) return;
    const accion = pilaRehacer.pop()!;
    accion.rehacer?.();
  }

  function obtenerTodo(): EntradaHistorial[] {
    return [...entradas];
  }

  function obtenerActual(): EntradaHistorial | null {
    if (indiceActual < 0 || indiceActual >= entradas.length) return null;
    return entradas[indiceActual];
  }

  function limpiar() {
    entradas.length = 0;
    indiceActual = -1;
    pilaRehacer = [];
  }

  return {
    registrar,
    atras,
    deshacer,
    rehacer,
    obtenerTodo,
    obtenerActual,
    limpiar,
  };
}
