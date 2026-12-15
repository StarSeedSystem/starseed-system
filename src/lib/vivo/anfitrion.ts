/*
 * ═══════════════════════════════════════════════════════════════════════════
 * StarSeed OS · Vivo · Reemplazo de anfitrión con latido y época
 * (SES1214A · BKL1214 · método Co-op Anything, MIT).
 * ═══════════════════════════════════════════════════════════════════════════
 * Módulo PURO: reloj inyectado, sin red, sin disco, sin procesos.
 * ═══════════════════════════════════════════════════════════════════════════
 */

export const LATIDO_MS = 5_000;
export const CAIDO_MS = 15_000;
export const MAX_CAMBIOS = 3;
export const VENTANA_CAMBIOS_MS = 300_000;

export interface EstadoAnfitrion {
    anfitrion: string;
    epoca: number;
    ultimoLatido: number;
    cambios: number[];
}

export function latido(e: EstadoAnfitrion, quien: string, ahora: number): EstadoAnfitrion {
    if (quien !== e.anfitrion) return e;
    return { ...e, ultimoLatido: ahora };
}

export function anfitrionCaido(e: EstadoAnfitrion, ahora: number): boolean {
    return ahora - e.ultimoLatido >= CAIDO_MS;
}

export function candidatoRelevo(
    miembros: readonly { id: string; desde: number; enLinea: boolean }[],
    e: EstadoAnfitrion,
): string | null {
    const candidatos = miembros
        .filter((m) => m.enLinea && m.id !== e.anfitrion)
        .sort((a, b) => a.desde - b.desde || a.id.localeCompare(b.id));
    return candidatos[0]?.id ?? null;
}

export function intentarRelevo(
    e: EstadoAnfitrion,
    propuesto: string,
    epocaEsperada: number,
    ahora: number,
): { ok: true; estado: EstadoAnfitrion } | { ok: false; motivo: "epoca-vieja" | "no-caido" | "limite-cambios" } {
    if (epocaEsperada !== e.epoca) return { ok: false, motivo: "epoca-vieja" };
    if (!anfitrionCaido(e, ahora)) return { ok: false, motivo: "no-caido" };
    const cambiosEnVentana = e.cambios.filter((t) => ahora - t < VENTANA_CAMBIOS_MS);
    if (cambiosEnVentana.length >= MAX_CAMBIOS) return { ok: false, motivo: "limite-cambios" };
    const nuevosCambios = [...cambiosEnVentana, ahora];
    return {
        ok: true,
        estado: {
            anfitrion: propuesto,
            epoca: e.epoca + 1,
            ultimoLatido: ahora,
            cambios: nuevosCambios,
        },
    };
}

export function textoRelevo(nombre: string): string {
    return `${nombre} ahora dirige la sesión.`;
}
