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
  private state: "idle" | "escaped" = "idle"
  private buffer: number[] = []
  private maxTrama: number
  private pendingDiscard = false

  constructor(maxTrama = 1024) {
    this.maxTrama = maxTrama
  }

  reiniciar() {
    this.state = "idle"
    this.buffer = []
    this.pendingDiscard = false
  }

  alimentar(bytes: Uint8Array): Uint8Array[] {
    const tramas: Uint8Array[] = []
    for (const byte of bytes) {
      if (this.pendingDiscard) {
        this.pendingDiscard = false
        continue
      }

      if (byte === FLAG) {
        if (this.buffer.length > 0) {
          tramas.push(new Uint8Array(this.buffer))
        }
        this.buffer = []
        this.state = "idle"
      } else if (byte === ESC) {
        this.state = "escaped"
      } else if (this.state === "escaped") {
        const desescapado = byte ^ XOR_ESC
        if (desescapado === FLAG || desescapado === ESC) {
          this.buffer.push(desescapado)
        } else {
          // Byte inválido después de ESC: descarta y prepara para descartar el siguiente byte
          this.reiniciar()
          this.pendingDiscard = true
        }
        this.state = "idle"
      } else {
        this.buffer.push(byte)
        if (this.buffer.length > this.maxTrama) {
          this.reiniciar()
        }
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
