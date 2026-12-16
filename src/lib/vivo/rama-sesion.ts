export interface SesionBase {
    id: string;
    nombre: string;
    anfitrion: string;
    miembros: string[];
    contenido: unknown;
    version: number;
    ramaDe?: { sesionId: string; versionOrigen: number };
}

function generarNombreUnico(nombreOriginal: string, existentes: readonly string[]): string {
    const baseSinAccentos = nombreOriginal.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const baseSinPuntal = baseSinAccentos.replace(/[¡¿.]/g, "").trim();
    const base = baseSinPuntal.replace(/\s+/g, " ");

    const sinParen = base.replace(/\s*\([^)]*\)$/, "").trim();

    const candidatos = new Set<string>(existentes);
    let nombre = `${sinParen} (copia)`;
    let contador = 2;

    while (candidatos.has(nombre)) {
        nombre = `${sinParen} (copia ${contador})`;
        contador++;
    }

    return nombre;
}

export function nombreDeCopia(nombre: string, existentes: readonly string[]): string {
    return generarNombreUnico(nombre, existentes);
}

export function puedeRamificar(
    s: SesionBase,
    quien: string,
    permisos: { lectura: boolean; copiar: boolean },
): { ok: boolean; motivo?: string } {
    if (!permisos.lectura) {
        return { ok: false, motivo: "No tienes acceso a esta sesión." };
    }
    const esMiembro = s.miembros.includes(quien);
    if (esMiembro || permisos.copiar) {
        return { ok: true };
    }
    return { ok: false, motivo: "No tienes permiso para copiar esta sesión." };
}

function clonarContenido(contenido: unknown): unknown {
    try {
        return structuredClone(contenido);
    } catch {
        throw new Error("Contenido no copiable");
    }
}

export function ramificar(
    s: SesionBase,
    nuevoId: string,
    quien: string,
    modo: "solo-yi" | "mismos-miembros",
): SesionBase {
    const contenidoClonado = clonarContenido(s.contenido);

    const nombreNueva = `${s.nombre} (copia)`;

    const miembrosNueva =
        modo === "solo-yi"
            ? [quien]
            : [quien, ...s.miembros.filter((m) => m !== quien)];

    return {
        id: nuevoId,
        nombre: nombreNueva,
        anfitrion: quien,
        miembros: miembrosNueva,
        contenido: contenidoClonado,
        version: 1,
        ramaDe: { sesionId: s.id, versionOrigen: s.version },
    };
}

export function esRamaDe(r: SesionBase, original: SesionBase): boolean {
    if (!r.ramaDe) return false;
    return r.ramaDe.sesionId === original.id && r.ramaDe.versionOrigen === original.version;
}