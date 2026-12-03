/**
 * ESTADO DE VOZ COMPARTIDO (para evitar ciclos de dependencia)
 * ─────────────────────────────────────────────────────────────────────────────
 * Módulo puro que gestiona el estado de habla simultánea.
 * Importado por voz-habla.ts y voz-unica.ts.
 */

export interface VozDisponible {
    id: string;
    nombre: string;
    lang: string;
}

export interface EstadoVoz {
    activa: VozDisponible | null;
    cola: string[];
    cancelado: boolean;
    alTerminar: ((ok: boolean) => void) | null;
}

let estado: EstadoVoz = {
    activa: null,
    cola: [],
    cancelado: false,
    alTerminar: null,
};

export function getEstado(): EstadoVoz {
    return estado;
}

export function setEstado(nuevo: EstadoVoz): void {
    estado = nuevo;
}

export function resetearEstado(): void {
    estado = {
        activa: null,
        cola: [],
        cancelado: false,
        alTerminar: null,
    };
}