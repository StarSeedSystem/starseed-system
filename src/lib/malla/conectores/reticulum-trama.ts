export const FLAG = 0x7e;
export const ESC = 0x7d;
export const XOR_ESC = 0x20;
export const MTU_RETICULUM = 500;

export function tramar(carga: Uint8Array): Uint8Array {
  if (carga.length > MTU_RETICULUM) {
    throw new RangeError("Carga excede el MTU");
  }

  const resultado: number[] = [FLAG];
  for (const byte of carga) {
    if (byte === FLAG || byte === ESC) {
      resultado.push(ESC, byte ^ XOR_ESC);
    } else {
      resultado.push(byte);
    }
  }
  resultado.push(FLAG);
  return new Uint8Array(resultado);
}

export class DestramadorHdlc {
  private maxTrama: number;
  private buffer: number[];
  private estado: "esperando" | "dentro";
  private byteCount: number;
  private maxTramaExcedido: boolean;

  constructor(maxTrama = 1024) {
    this.maxTrama = maxTrama;
    this.buffer = [];
    this.estado = "esperando";
    this.byteCount = 0;
    this.maxTramaExcedido = false;
  }

  reiniciar(): void {
    this.buffer = [];
    this.estado = "esperando";
    this.byteCount = 0;
    this.maxTramaExcedido = false;
  }

  alimentar(bytes: Uint8Array): Uint8Array[] {
    const tramas: Uint8Array[] = [];
    let i = 0;

    while (i < bytes.length) {
      const byte = bytes[i];
      i++;

      if (this.estado === "esperando") {
        if (byte === FLAG) {
          this.estado = "dentro";
        } else {
          // En estado esperando, acumular bytes en el buffer y contar para detectar maxTrama
          if (this.byteCount < this.maxTrama) {
            this.buffer.push(byte);
            this.byteCount++;
          } else {
            this.maxTramaExcedido = true;
            this.buffer.push(byte);
            this.byteCount++;
          }
        }
      } else if (this.estado === "dentro") {
        if (byte === FLAG) {
          // Liberar trama completa si hay contenido y no excedimos maxTrama
          if (!this.maxTramaExcedido && this.byteCount > 0) {
            tramas.push(new Uint8Array(this.buffer));
          }
          this.buffer = [];
          this.byteCount = 0;
          this.maxTramaExcedido = false;
          this.estado = "esperando";
        } else if (byte === ESC) {
          this.estado = "despues_esc";
        } else {
          if (this.byteCount < this.maxTrama) {
            this.buffer.push(byte);
            this.byteCount++;
          } else {
            this.maxTramaExcedido = true;
            this.buffer.push(byte);
            this.byteCount++;
          }
        }
      } else if (this.estado === "despues_esc") {
        if (byte === 0x5E || byte === 0x5D) {
          this.buffer.push(byte);
          this.byteCount++;
          this.estado = "dentro";
        } else {
          this.reiniciar();
          i--;
        }
      }
    }

    return tramas;
  }
}

export function kissEnvolver(carga: Uint8Array, orden = 0x00, puerto = 0): Uint8Array {
  const byteOrden = (puerto << 4) | (orden & 0x0F);
  const resultado: number[] = [0xC0];

  for (const byte of carga) {
    if (byte === 0xC0) {
      resultado.push(0xDB, 0xDC);
    } else if (byte === 0xDB) {
      resultado.push(0xDB, 0xDD);
    } else {
      resultado.push(byte);
    }
  }

  resultado.push(byteOrden);
  resultado.push(0xC0);
  return new Uint8Array(resultado);
}

export function kissDesenvolver(bytes: Uint8Array): { orden: number; puerto: number; carga: Uint8Array }[] {
  const resultados: { orden: number; puerto: number; carga: Uint8Array }[] = [];
  let i = 0;
  let dentro = false;
  const bytesActual: number[] = [];

  while (i < bytes.length) {
    if (bytes[i] === 0xC0) {
      if (dentro && bytesActual.length > 0) {
        if (bytesActual.length >= 1) {
          const byteOrden = bytesActual[0];
          const numeroOrden = byteOrden & 0x0F;
          const numeroPuerto = byteOrden >> 4;
          const carga = new Uint8Array(bytesActual.slice(1));
          resultados.push({
            orden: numeroOrden,
            puerto: numeroPuerto,
            carga,
          });
        }
      }
      dentro = true;
      bytesActual.length = 0;
      i++;
    } else if (bytes[i] === 0xDB) {
      i++;
      if (i < bytes.length) {
        // byte de escape
        if (bytes[i - 1] === 0xDC) {
          // 0xDB 0xDC → secuencia de escape FEND
        }
        // 0xDB 0xDD → byte original 0xDB
        bytesActual.push(0xDB);
      }
    } else {
      bytesActual.push(bytes[i]);
      i++;
    }
  }

  // Última trama si el buffer no se cierra con FEND
  // (parser tolerante a fragmentos)
  if (dentro && bytesActual.length > 0) {
    const byteOrden = bytesActual[0];
    const numeroOrden = byteOrden & 0x0F;
    const numeroPuerto = byteOrden >> 4;
    const carga = new Uint8Array(bytesActual.slice(1));
    resultados.push({
      orden: numeroOrden,
      puerto: numeroPuerto,
      carga,
    });
  }

  return resultados;
}