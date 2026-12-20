// Ramificar o duplicar una sesión en vivo sin perder el original.
// Módulo PURO: sin red, sin disco, sin mutar la entrada.

export interface SesionBase {
  id: string;
  nombre: string;
  anfitrion: string;
  miembros: string[];
  contenido: unknown;
  version: number;
  ramaDe?: { sesionId: string; versionOrigen: number };
}

export type ModoRama = "solo-yo" | "mismos-miembros";

/** Crea una rama independiente de la sesión. El original no cambia. */
export function ramificar(
  s: SesionBase,
  nuevoId: string,
  quien: string,
  modo: ModoRama,
): SesionBase {
  let contenido: unknown;
  try {
    contenido = structuredClone(s.contenido);
  } catch {
    throw new Error("Contenido no copiable");
  }
  const miembros =
    modo === "solo-yo"
      ? [quien]
      : [quien, ...s.miembros.filter((m) => m !== quien)].filter(
          (m, i, todos) => todos.indexOf(m) === i,
        );
  return {
    id: nuevoId,
    nombre: `${s.nombre} (copia)`,
    anfitrion: quien,
    miembros,
    contenido,
    version: 1,
    ramaDe: { sesionId: s.id, versionOrigen: s.version },
  };
}

/** Indica si `r` nació de `original`. */
export function esRamaDe(r: SesionBase, original: SesionBase): boolean {
  return r.ramaDe?.sesionId === original.id;
}

/** Decide si `quien` puede ramificar la sesión con esos permisos. */
export function puedeRamificar(
  s: SesionBase,
  quien: string,
  permisos: { lectura: boolean; copiar: boolean },
): { ok: boolean; motivo?: string } {
  if (!permisos.lectura) {
    return { ok: false, motivo: "No tienes acceso a esta sesión." };
  }
  if (s.miembros.includes(quien) || permisos.copiar) return { ok: true };
  return { ok: false, motivo: "No tienes permiso para copiar esta sesión." };
}

/** «X (copia)», «X (copia 2)», … sin chocar con los nombres existentes. */
export function nombreDeCopia(
  nombre: string,
  existentes: readonly string[],
): string {
  const usados = new Set(existentes);
  const primero = `${nombre} (copia)`;
  if (!usados.has(primero)) return primero;
  let n = 2;
  while (usados.has(`${nombre} (copia ${n})`)) n += 1;
  return `${nombre} (copia ${n})`;
}
