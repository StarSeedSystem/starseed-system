import { createHash } from "node:crypto";

export interface ResultadoChecksum {
    mensaje_id: string;
    checksum_generado: string;
    checksum_verificado: string;
    alterado: boolean;
    diferencia_bytes: number;
    tiempo_verificacion_ms: number;
}

export interface MensajeConId {
    id: string;
    [key: string]: unknown;
    integridad_checksums?: string;
}

/**
 * Ordena las claves de un objeto recursivamente y lo serializa a JSON.
 * Esto garantiza un checksum determinista independientemente del orden de propiedades.
 */
function sortedStringify(obj: unknown): string {
    if (obj === null || typeof obj !== "object") {
        return JSON.stringify(obj);
    }
    if (Array.isArray(obj)) {
        return JSON.stringify(obj.map(sortedStringify));
    }
    const record = obj as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    const result: Record<string, unknown> = {};
    for (const key of sortedKeys) {
        result[key] = sortedStringify(record[key]);
    }
    return JSON.stringify(result);
}

export function generarChecksum(mensaje: MensajeConId): { resultado: ResultadoChecksum; mensajeConChecksum: MensajeConId } {
    const mensajeId = mensaje.id;
    const contenidoSerializado = sortedStringify(mensaje);
    const checksum = createHash("sha256").update(contenidoSerializado).digest("hex");

    const mensajeConChecksum: MensajeConId = {
        ...mensaje,
        integridad_checksums: checksum,
    };

    const resultado: ResultadoChecksum = {
        mensaje_id: mensajeId,
        checksum_generado: checksum,
        checksum_verificado: checksum,
        alterado: false,
        diferencia_bytes: 0,
        tiempo_verificacion_ms: 0,
    };

    return { resultado, mensajeConChecksum };
}

export function verificarChecksum(mensaje: MensajeConId): ResultadoChecksum {
    const mensajeId = mensaje.id;
    const checksumAlmacenado = mensaje.integridad_checksums;
    const tiempoInicio = performance.now();

    // Remover el checksum y serializar el contenido restante con orden determinista
    const { integridad_checksums: _, ...contenidoSinChecksum } = mensaje;
    const contenidoSerializado = sortedStringify(contenidoSinChecksum);
    const checksumComputado = createHash("sha256").update(contenidoSerializado).digest("hex");

    const tiempoFin = performance.now();
    const tiempoVerificacion = tiempoFin - tiempoInicio;

    let alterado = false;
    let diferenciaBytes = 0;

    if (checksumAlmacenado !== undefined && checksumAlmacenado !== checksumComputado) {
        alterado = true;
        diferenciaBytes = 1;
    }

    return {
        mensaje_id: mensajeId,
        checksum_generado: checksumComputado,
        checksum_verificado: checksumAlmacenado ?? checksumComputado,
        alterado,
        diferencia_bytes: diferenciaBytes,
        tiempo_verificacion_ms: tiempoVerificacion,
    };
}