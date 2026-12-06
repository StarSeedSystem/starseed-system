/**
 * Verificación de integridad de mensajes mediante checksums criptográficos SHA-256.
 *
 * Funciones puras (entrada → salida) sin red, sin disco, sin procesos lanzados.
 */

export type ResultadoVerificacion = {
    /** Identificador del mensaje verificado. */
    mensaje_id: string;
    /** Checksum calculado del mensaje recibido (sin el campo integridad_checksums). */
    checksum_generado: string;
    /** Checksum original que venía en el campo integridad_checksums. */
    checksum_verificado: string;
    /** true si el mensaje fue alterado tras generar el checksum. */
    alterado: boolean;
    /** Diferencia en bytes entre el mensaje original y el verificado (0 si son iguales). */
    diferencia_bytes: number;
    /** Tiempo que tardó la verificación en milisegundos. */
    tiempo_verificacion_ms: number;
};

type MensajeConChecksum = Record<string, unknown> & {
    integridad_checksums?: string;
    id?: string;
};

/**
 * Calcula el checksum SHA-256 de un mensaje en formato JSON.
 * Serializa el mensaje de forma determinista (claves ordenadas) para garantizar
 * que el mismo objeto siempre produce el mismo hash.
 */
export async function generarChecksum(mensaje: Record<string, unknown>): Promise<string> {
    const jsonCanonico = JSON.stringify(mensaje, Object.keys(mensaje).sort());
    const encoder = new TextEncoder();
    const datos = encoder.encode(jsonCanonico);
    const hashBuffer = await crypto.subtle.digest("SHA-256", datos);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Adjunta el checksum SHA-256 al mensaje como campo `integridad_checksums`.
 * Devuelve una copia del mensaje con el checksum incluido.
 */
export async function adjuntarChecksum(mensaje: Record<string, unknown>): Promise<MensajeConChecksum> {
    const checksum = await generarChecksum(mensaje);
    return {
        ...mensaje,
        integridad_checksums: checksum,
    };
}

/**
 * Verifica la integridad de un mensaje comparando su checksum actual
 * con el almacenado en el campo `integridad_checksums`.
 */
export async function verificarChecksum(mensaje: Record<string, unknown>): Promise<ResultadoVerificacion> {
    const inicio = performance.now();

    const mensajeRecibido = mensaje as MensajeConChecksum;
    const checksumOriginal = mensajeRecibido.integridad_checksums ?? "";
    const mensajeId = (mensajeRecibido.id as string) ?? "desconocido";

    // Crear copia sin el campo de checksum para recalcular
    const { integridad_checksums: _omitido, ...mensajeSinChecksum } = mensajeRecibido;

    const checksumCalculado = await generarChecksum(mensajeSinChecksum);
    const alterado = checksumCalculado !== checksumOriginal;

    // Calcular diferencia en bytes entre JSONs
    const jsonOriginal = JSON.stringify(mensajeSinChecksum, Object.keys(mensajeSinChecksum).sort());
    const jsonConChecksum = JSON.stringify(mensajeRecibido, Object.keys(mensajeRecibido).sort());
    const diferenciaBytes = Math.abs(jsonConChecksum.length - jsonOriginal.length);

    const fin = performance.now();

    return {
        mensaje_id: mensajeId,
        checksum_generado: checksumCalculado,
        checksum_verificado: checksumOriginal,
        alterado,
        diferencia_bytes: alterado ? diferenciaBytes : 0,
        tiempo_verificacion_ms: fin - inicio,
    };
}