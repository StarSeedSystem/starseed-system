export interface SesionBase {
  id: string;
  nombre: string;
  anfitrion: string;
  miembros: string[];
  contenido: unknown;
  version: number;
  ramaDe?: {
    sesionId: string;
    versionOrigen: number;
  };
}

export function ramificar(
  s: SesionBase,
  nuevoId: string,
  quien: string,
  modo: "solo-yo" | "mismos-miembros",
): SesionBase {
  let contenidoCopia: unknown;
  try {
    contenidoCopia = structuredClone(s.contenido);
  } catch {
    throw new Error("Contenido no copiable");
  }

  const miembros = modo === "solo-yo" ? [quien] : Array.from(new Set([quien, ...s.miembros]));

  return {
    id: nuevoId,
    nombre: `${s.nombre} (copia)`,
    anfitrion: quien,
    miembros,
    contenido: contenidoCopia,
    version: 1,
    ramaDe: { sesionId: s.id, versionOrigen: s.version },
  };
}

export function esRamaDe(r: SesionBase, original: SesionBase): boolean {
  return r.ramaDe?.sesionId === original.id;
}

export function puedeRamificar(
  s: SesionBase,
  quien: string,
  permisos: { lectura: boolean; copiar: boolean },
): { ok: boolean; motivo?: string } {
  if (!permisos.lectura) {
    return { ok: false, motivo: "No tienes acceso a esta sesión." };
  }
  if (s.miembros.includes(quien) || permisos.copiar) {
    return { ok: true };
  }
  return { ok: false, motivo: "No tienes permiso para ramificar esta sesión." };
}

export function nombreDeCopia(nombre: string, existentes: readonly string[]): string {
  let candidato = `${nombre} (copia)`;
  let contador = 2;
  while (existentes.includes(candidato)) {
    candidato = `${nombre} (copia ${contador})`;
    contador++;
  }
  return candidato;
}
