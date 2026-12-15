/**
 * Rama de sesión en vivo (SES1214C · BKL1214).
 *
 * Permite ramificar/duplicar una sesión compartida para continuarla por separado
 * sin perder la original. Módulo PURO: sin red, sin disco, sin `node:*`.
 */

export interface SesionBase {
    id: string;
    nombre: string;
    anfitrion: string;
    miembros: string[];
    contenido: unknown;
    version: number;
    ramaDe?: { sesionId: string; versionOrigen: number };
}

export function ramificar(
    s: SesionBase,
    nuevoId: string,
    quien: string,
    modo: "solo-yo" | "mismos-miembros"
): SesionBase {
    let contenidoCopia: unknown;
    try {
        contenidoCopia = structuredClone(s.contenido);
    } catch {
        throw new Error("Contenido no copiable");
    }

    const miembrosNuevos =
        modo === "solo-yo"
            ? [quien]
            : [quien, ...s.miembros.filter((m) => m !== quien)];

    return {
        id: nuevoId,
        nombre: `${s.nombre} (copia)`,
        anfitrion: quien,
        miembros: miembrosNuevos,
        contenido: contenidoCopia,
        version: 1,
        ramaDe: { sesionId: s.id, versionOrigen: s.version },
    };
}

export function esRamaDe(r: SesionBase, original: SesionBase): boolean {
    if (!r.ramaDe) return false;
    return r.ramaDe.sesionId === original.id && r.ramaDe.versionOrigen === original.version;
}

export function puedeRamificar(
    s: SesionBase,
    quien: string,
    permisos: { lectura: boolean; copiar: boolean }
): { ok: boolean; motivo?: string } {
    if (!permisos.lectura) {
        return { ok: false, motivo: "No tienes acceso a esta sesión." };
    }

    const esMiembro = s.miembros.includes(quien);
    if (!esMiembro && !permisos.copiar) {
        return { ok: false, motivo: "No eres miembro de esta sesión y no tienes permiso para copiarla." };
    }

    return { ok: true };
}

export function nombreDeCopia(
    nombre: string,
    existentes: readonly string[]
): string {
    const base = `${nombre} (copia)`;
    if (!existentes.includes(base)) return base;

    let n = 2;
    while (true) {
        const candidato = `${nombre} (copia ${n})`;
        if (!existentes.includes(candidato)) return candidato;
        n++;
    }
}
