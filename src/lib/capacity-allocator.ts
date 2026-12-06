// src/lib/capacity-allocator.ts
// ─────────────────────────────────────────────────────────────────────────────
// Asignación de capacidad de RAM para modelos de IA. Módulo PURO: no toca
// disco, red ni procesos. Reparte un presupuesto total entre solicitudes de
// modelos con un algoritmo greedy que maximiza cuántos modelos se sirven.
// ─────────────────────────────────────────────────────────────────────────────

export interface Solicitud {
    /** Identificador del modelo que pide RAM. */
    readonly modeloId: string;
    /** RAM pedida en GB. Valores ≤ 0 o no finitos se rechazan. */
    readonly ramSolicitadaGB: number;
}

export interface DetalleAsignacion {
    /** Modelo servido al menos una vez. */
    modeloId: string;
    /** Número de solicitudes de ese modelo que se asignaron. */
    cantidad: number;
}

export interface ResultadoAsignacion {
    /** Total de solicitudes servidas. */
    asignadas: number;
    /** Total de solicitudes no servidas (inválidas o sin hueco). */
    rechazadas: number;
    /** RAM que queda libre tras el reparto (nunca negativa). */
    sobranteGB: number;
    /** Desglose por modelo servido, en orden de primera aparición. */
    detalle: DetalleAsignacion[];
}

/** Tolerancia para comparaciones de coma flotante al sumar GB. */
const TOLERANCIA_GB = 1e-9;

interface Candidata {
    /** Posición original, para desempates estables. */
    indice: number;
    modeloId: string;
    ram: number;
}

/**
 * Reparte `limiteTotalGB` entre las `solicitudes` maximizando cuántas se sirven.
 *
 * Estrategia greedy: se ordenan las solicitudes válidas de menor a mayor RAM y
 * se aceptan mientras quepan. Servir primero las peticiones pequeñas maximiza
 * el número de modelos atendidos dentro del presupuesto.
 *
 * Se rechazan (sin consumir presupuesto) las solicitudes con RAM ≤ 0, las no
 * finitas y las que por sí solas superan el límite total.
 */
export function calcularAsignacion(
    solicitudes: readonly Solicitud[],
    limiteTotalGB: number,
): ResultadoAsignacion {
    const limite = Number.isFinite(limiteTotalGB) ? Math.max(0, limiteTotalGB) : 0;

    const candidatas: Candidata[] = [];
    solicitudes.forEach((solicitud, indice) => {
        const ram = solicitud.ramSolicitadaGB;
        if (!Number.isFinite(ram) || ram <= 0 || ram > limite + TOLERANCIA_GB) {
            return;
        }
        candidatas.push({ indice, modeloId: solicitud.modeloId, ram });
    });

    candidatas.sort((a, b) => a.ram - b.ram || a.indice - b.indice);

    const asignadas = new Set<number>();
    let totalAsignado = 0;
    for (const candidata of candidatas) {
        if (totalAsignado + candidata.ram <= limite + TOLERANCIA_GB) {
            totalAsignado += candidata.ram;
            asignadas.add(candidata.indice);
        }
    }

    const conteo = new Map<string, number>();
    solicitudes.forEach((solicitud, indice) => {
        if (!asignadas.has(indice)) return;
        conteo.set(solicitud.modeloId, (conteo.get(solicitud.modeloId) ?? 0) + 1);
    });
    const detalle: DetalleAsignacion[] = Array.from(
        conteo,
        ([modeloId, cantidad]) => ({ modeloId, cantidad }),
    );

    return {
        asignadas: asignadas.size,
        rechazadas: solicitudes.length - asignadas.size,
        sobranteGB: Math.max(0, limite - totalAsignado),
        detalle,
    };
}
