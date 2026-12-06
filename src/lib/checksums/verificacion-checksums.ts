export interface ResultadoVerificacion {
  mensaje_id: string;
  checksum_generado: string;
  checksum_verificado: string | null;
  alterado: boolean;
  diferencia_bytes: number | null;
  tiempo_verificacion_ms: number;
}

export interface MensajeConChecksum {
  mensaje_id?: string;
  integridad_checksums?: string;
  [key: string]: unknown;
}

export function generarChecksum(mensaje: MensajeConChecksum): Promise<string> {
  const mensajeSinChecksum: MensajeConChecksum = { ...mensaje };
  delete mensajeSinChecksum.integridad_checksums;
  const contenido = JSON.stringify(mensajeSinChecksum, Object.keys(mensajeSinChecksum).sort());
  const encoder = new TextEncoder();
  const data = encoder.encode(contenido);
  const hashBuffer = crypto.subtle.digest('SHA-256', data);
  return hashBuffer.then(buffer => {
    const hashArray = Array.from(new Uint8Array(buffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  });
}

export function verificarChecksum(mensaje: MensajeConChecksum): Promise<ResultadoVerificacion> {
  const startTime = performance.now();
  const id = mensaje.mensaje_id ?? 'sin-id';
  const checksumOriginal = mensaje.integridad_checksums ?? null;

  return generarChecksum(mensaje).then(checksumGenerado => {
    const tiempoVerificacion = performance.now() - startTime;
    const alterado = checksumOriginal !== null && checksumOriginal !== checksumGenerado;
    const diferenciaBytes = alterado ? Math.abs((checksumOriginal?.length ?? 0) - checksumGenerado.length) : null;

    return {
      mensaje_id: id,
      checksum_generado: checksumGenerado,
      checksum_verificado: checksumOriginal,
      alterado,
      diferencia_bytes: diferenciaBytes,
      tiempo_verificacion_ms: Math.round(tiempoVerificacion * 100) / 100
    };
  });
}