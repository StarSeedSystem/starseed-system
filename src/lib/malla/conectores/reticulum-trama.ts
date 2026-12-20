/**
 * reticulum-trama — tramado y destramado HDLC simplificado para Reticulum
 * sobre serie/RNode/Bluetooth. FLAG 0x7E, ESC 0x7D, byte escapado XOR 0x20.
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Puro: sin red ni DOM.
 */

export const FLAG = 0x7e
export const ESC = 0x7d
export const XOR_ESC = 0x20
export const MTU_RETICULUM = 500

export function tramar(carga: Uint8Array): Uint8Array {
  if (carga.length > MTU_RETICULUM) {
    throw new RangeError("Carga supera MTU_RETICULUM")
  }

  const parts: number[] = [FLAG]

  for (const byte of carga) {
    if (byte === FLAG || byte === ESC) {
      parts.push(ESC)
      parts.push(byte ^ XOR_ESC)
    } else {
      parts.push(byte)
    }
  }

  parts.push(FLAG)

  return new Uint8Array(parts)
}

export class DestramadorHdlc {
  /**
   * (SIM1220-D9) «descartando» = la trama en curso ya no vale (se pasó del tope o trajo un ESC inválido): se tira
   * todo hasta el siguiente FLAG. Antes se reiniciaba a mitad y la COLA de la trama salía como una trama «válida»
   * truncada (80 B con tope 64 → 15 B; 1 500 B con 1 024 → ~475 B), un paquete fantasma para `leerPaquete`.
   */
  private state: "idle" | "escaped" | "descartando" = "idle"
  private buffer: number[] = []
  private maxTrama: number

  constructor(maxTrama = 1024) {
    this.maxTrama = maxTrama
  }

  reiniciar() {
    this.state = "idle"
    this.buffer = []
  }

  /** (SIM1220-D9) Tira la trama en curso y no acepta nada hasta el siguiente FLAG. */
  private descartarHastaFlag() {
    this.buffer = []
    this.state = "descartando"
  }

  alimentar(bytes: Uint8Array): Uint8Array[] {
    const tramas: Uint8Array[] = []
    for (const byte of bytes) {
      if (byte === FLAG) {
        // Un FLAG cierra la trama (o termina el descarte) y abre la siguiente.
        if (this.state !== "descartando" && this.buffer.length > 0) {
          tramas.push(new Uint8Array(this.buffer))
        }
        this.buffer = []
        this.state = "idle"
      } else if (this.state === "descartando") {
        continue
      } else if (byte === ESC) {
        this.state = "escaped"
      } else if (this.state === "escaped") {
        const desescapado = byte ^ XOR_ESC
        if (desescapado === FLAG || desescapado === ESC) {
          this.buffer.push(desescapado)
          this.state = "idle"
        } else {
          // Byte inválido después de ESC: la trama entera está dañada (SIM1220-D9: antes se descartaba un byte más y
          // el resto salía como trama).
          this.descartarHastaFlag()
          continue
        }
      } else {
        this.buffer.push(byte)
      }
      if (this.buffer.length > this.maxTrama) {
        this.descartarHastaFlag()
      }
    }
    return tramas
  }
}

export function kissEnvolver(carga: Uint8Array, orden = 0x00, puerto = 0): Uint8Array {
  const FEND = 0xC0
  const FESC = 0xDB
  const TFEND = 0xDC
  const TFESC = 0xDD

  const res: number[] = [FEND, (puerto << 4) | (orden & 0x0F)]

  for (const byte of carga) {
    if (byte === FEND) {
      res.push(FESC, TFEND)
    } else if (byte === FESC) {
      res.push(FESC, TFESC)
    } else {
      res.push(byte)
    }
  }
  res.push(FEND)
  return new Uint8Array(res)
}

export function kissDesenvolver(bytes: Uint8Array): { orden: number; puerto: number; carga: Uint8Array }[] {
  const FEND = 0xC0
  const FESC = 0xDB
  const TFEND = 0xDC
  const TFESC = 0xDD

  const res: { orden: number; puerto: number; carga: Uint8Array }[] = []
  let i = 0
  
  while (i < bytes.length) {
    if (bytes[i] === FEND) {
      i++
      if (i >= bytes.length) break
      
      const control = bytes[i++]
      const puerto = (control >> 4) & 0x0F
      const orden = control & 0x0F
      
      const carga: number[] = []
      while (i < bytes.length && bytes[i] !== FEND) {
        if (bytes[i] === FESC) {
          i++
          if (bytes[i] === TFEND) carga.push(FEND)
          else if (bytes[i] === TFESC) carga.push(FESC)
          i++
        } else {
          carga.push(bytes[i++])
        }
      }
      res.push({ orden, puerto, carga: new Uint8Array(carga) })
      i++
    } else {
      i++
    }
  }
  return res
}
