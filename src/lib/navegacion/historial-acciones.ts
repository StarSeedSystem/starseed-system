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
  /** ¿Queda alguna acción reversible por deshacer? (DCK1220A) */
  puedeDeshacer: () => boolean;
  puedeRehacer: () => boolean;
  /** Etiqueta de lo que se desharía / reharía ahora, o null. */
  etiquetaDeshacer: () => string | null;
  etiquetaRehacer: () => string | null;
  /** Avisa cuando cambia lo que se puede deshacer o rehacer. Devuelve la baja. */
  suscribir: (fn: () => void) => () => void;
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
  return accion.tipo === "accion" && typeof (accion as Partial<AccionReversible>).deshacer === "function";
}

export function crearHistorialAcciones(config: ConfigHistorial): HistorialAcciones {
  const { tope } = config;
  const entradas: EntradaHistorial[] = [];
  let indiceActual = -1;
  // (DCK1220A) Las acciones reversibles van en su PROPIA pila. Antes «deshacer» miraba solo la
  // última entrada del diario, y cada cambio de ruta se apunta encima: en la práctica el botón
  // del dock nunca encontraba nada que deshacer, y pulsarlo dos veces repetía la misma acción.
  let pilaDeshacer: AccionReversible[] = [];
  let pilaRehacer: AccionReversible[] = [];
  const oyentes = new Set<() => void>();
  function avisar() {
    for (const fn of oyentes) {
      try { fn(); } catch { /* un oyente roto no frena a los demás */ }
    }
  }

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

    // Navegar no borra lo que se puede rehacer; una acción reversible nueva abre otra rama.
    if (esReversible(nueva)) {
      pilaDeshacer.push(nueva);
      while (pilaDeshacer.length > tope) pilaDeshacer.shift();
      pilaRehacer = [];
      avisar();
    }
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
    const accion = pilaDeshacer.pop();
    if (!accion) return;
    accion.deshacer();
    if (accion.rehacer) pilaRehacer.push(accion);
    avisar();
  }

  function rehacer() {
    const accion = pilaRehacer.pop();
    if (!accion) return;
    accion.rehacer?.();
    pilaDeshacer.push(accion);
    avisar();
  }

  function suscribir(fn: () => void) {
    oyentes.add(fn);
    return () => { oyentes.delete(fn); };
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
    pilaDeshacer = [];
    pilaRehacer = [];
    avisar();
  }

  return {
    registrar,
    atras,
    deshacer,
    rehacer,
    puedeDeshacer: () => pilaDeshacer.length > 0,
    puedeRehacer: () => pilaRehacer.length > 0,
    etiquetaDeshacer: () => pilaDeshacer[pilaDeshacer.length - 1]?.etiqueta ?? null,
    etiquetaRehacer: () => pilaRehacer[pilaRehacer.length - 1]?.etiqueta ?? null,
    suscribir,
    obtenerTodo,
    obtenerActual,
    limpiar,
  };
}
