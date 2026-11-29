// Réplica 2+1 del almacén: dos copias en medios de clase distinta y una fuera
// del origen. Dos carpetas del mismo disco cuentan como una sola copia.
// Módulo puro: sin disco, sin red.

export type ClaseMedio = "disco-interno" | "disco-externo" | "nube" | "neurona";

export interface CopiaAlmacen {
  id: string;
  /** Identificador del medio físico (un disco, una cuenta de nube…). */
  medio: string;
  clase: ClaseMedio;
  /** Aparato donde vive la copia. */
  dispositivo: string;
  verificada: boolean;
  esOrigen: boolean;
}

export interface EstadoReplica {
  cumple: boolean;
  nivel: "ninguna" | "unica" | "insuficiente" | "cumple";
  mediosDistintos: number;
  motivo: string;
}

export interface PermisoBorrado {
  permitido: boolean;
  motivo: string;
}

/** La principal es la copia de origen; sin ella, la primera verificada. */
export function clasificarPrincipal(copias: CopiaAlmacen[]): CopiaAlmacen | null {
  return copias.find((c) => c.esOrigen) ?? copias.find((c) => c.verificada) ?? null;
}

/** Una copia por medio físico: dos carpetas del mismo disco no suman. */
function porMedio(copias: CopiaAlmacen[]): CopiaAlmacen[] {
  const vistos = new Map<string, CopiaAlmacen>();
  for (const c of copias) if (!vistos.has(c.medio)) vistos.set(c.medio, c);
  return [...vistos.values()];
}

export function estadoReplica(copias: CopiaAlmacen[]): EstadoReplica {
  const buenas = porMedio(copias.filter((c) => c.verificada));
  const n = buenas.length;
  if (n === 0) {
    return { cumple: false, nivel: "ninguna", mediosDistintos: 0, motivo: "No hay copia verificada." };
  }
  if (n === 1) {
    return { cumple: false, nivel: "unica", mediosDistintos: 1, motivo: "Solo hay un medio: falta una réplica." };
  }
  if (new Set(buenas.map((c) => c.clase)).size < 2) {
    return { cumple: false, nivel: "insuficiente", mediosDistintos: n, motivo: "Los medios son de la misma clase." };
  }
  const principal = clasificarPrincipal(copias);
  if (!principal || !buenas.some((c) => c.dispositivo !== principal.dispositivo)) {
    return { cumple: false, nivel: "insuficiente", mediosDistintos: n, motivo: "Falta una copia fuera del origen." };
  }
  return { cumple: true, nivel: "cumple", mediosDistintos: n, motivo: "Cumple 2+1." };
}

export function puedeBorrar(
  copia: CopiaAlmacen,
  copias: CopiaAlmacen[],
  fijado: boolean,
): PermisoBorrado {
  if (fijado) return { permitido: false, motivo: "El archivo está fijado." };
  if (clasificarPrincipal(copias)?.id === copia.id) {
    return { permitido: false, motivo: "Es la copia principal." };
  }
  const otras = copias.filter((c) => c.id !== copia.id && c.medio !== copia.medio);
  if (otras.length === 0) {
    return { permitido: false, motivo: "No hay otra copia en un medio distinto." };
  }
  if (!otras.some((c) => c.verificada)) {
    return { permitido: false, motivo: "La otra copia no está verificada." };
  }
  return { permitido: true, motivo: "Hay otra copia verificada en otro medio." };
}
