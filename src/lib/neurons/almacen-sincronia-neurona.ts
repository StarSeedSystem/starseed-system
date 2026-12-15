export interface AlmacenTexto {
  leer(k: string): string | null;
  escribir(k: string, v: string): void;
  borrar?(k: string): void;
}

export const claveSync = (neuronaId: string, aparatoId: string) =>
  `starseed.neurona-sync.v1.${neuronaId}.${aparatoId}`;

export const MAX_COLA = 500;
export const MAX_CONFLICTOS = 100;
export const MAX_BYTES = 512 * 1024;

export interface EstadoNeuronaSync {
  neuronaId: string;
  aparatoId: string;
  cola: any[];
  conflictos: any[];
}

export function crearEstadoNeuronaSync(neuronaId: string, aparatoId: string): EstadoNeuronaSync {
  return { neuronaId, aparatoId, cola: [], conflictos: [] };
}

export function guardarEstadoSync(a: AlmacenTexto, e: EstadoNeuronaSync): boolean {
  const recortado = {
    ...e,
    cola: Array.isArray(e.cola) ? e.cola.slice(-MAX_COLA) : [],
    conflictos: Array.isArray(e.conflictos) ? e.conflictos.slice(-MAX_CONFLICTOS) : [],
  };
  const json = JSON.stringify(recortado);
  if (json.length <= MAX_BYTES) {
    try {
      a.escribir(claveSync(recortado.neuronaId, recortado.aparatoId), json);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function cargarEstadoSync(
  a: AlmacenTexto,
  neuronaId: string,
  aparatoId: string
): EstadoNeuronaSync {
  const raw = a.leer(claveSync(neuronaId, aparatoId));
  if (!raw) {
    return crearEstadoNeuronaSync(neuronaId, aparatoId);
  }
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return crearEstadoNeuronaSync(neuronaId, aparatoId);
  }
  if (parsed.neuronaId !== neuronaId || parsed.aparatoId !== aparatoId) {
    return crearEstadoNeuronaSync(neuronaId, aparatoId);
  }
  parsed.cola = parsed.cola ?? [];
  parsed.conflictos = parsed.conflictos ?? [];
  if (Array.isArray(parsed.cola)) {
    parsed.cola = parsed.cola.slice(-MAX_COLA);
  }
  if (Array.isArray(parsed.conflictos)) {
    parsed.conflictos = parsed.conflictos.slice(0, MAX_CONFLICTOS);
  }
  return {
    neuronaId: parsed.neuronaId || neuronaId,
    aparatoId: parsed.aparatoId || aparatoId,
    cola: parsed.cola,
    conflictos: parsed.conflictos,
  };
}

export function olvidarEstadoSync(a: AlmacenTexto, neuronaId: string, aparatoId: string): void {
  try {
    a.borrar?.(claveSync(neuronaId, aparatoId));
  } catch {
    // no hacer nada
  }
}
