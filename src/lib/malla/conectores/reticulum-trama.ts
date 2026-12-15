export const FLAG = 0x7e
export const ESC = 0x7d
export const XOR_ESC = 0x20
export const MTU_RETICULUM = 500

export function tramar(carga: Uint8Array): Uint8Array {
  if (carga.length > MTU_RETICULUM) {
    throw new RangeError(`Carga excede MTU_RETICULUM de ${MTU_RETICULUM} bytes`)
  }

  const escapados: number[] = []
  for (let i = 0; i < carga.length; i++) {
    const byte = carga[i]
    if (byte === FLAG || byte === ESC) {
      escapados.push(ESC, byte ^ XOR_ESC)
    } else {
      escapados.push(byte)
    }
  }

  const resultado = new Uint8Array(1 + escapados.length + 1)
  resultado[0] = FLAG
  for (let i = 0; i < escapados.length; i++) {
    resultado[1 + i] = escapados[i]
  }
  resultado[resultado.length - 1] = FLAG
  return resultado
}

export class DestramadorHdlc {
  private maxTrama: number
  private buffer: number[]
  private enTrama: boolean
  private escapando: boolean

  constructor(maxTrama = 1024) {
    this.maxTrama = maxTrama
    this.buffer = []
    this.enTrama = false
    this.escapando = false
  }

  reiniciar(): void {
    this.buffer = []
    this.enTrama = false
    this.escapando = false
  }

  alimentar(bytes: Uint8Array): Uint8Array[] {
    const tramas: Uint8Array[] = []

    for (let i = 0; i < bytes.length; i++) {
      const byte = bytes[i]

      if (!this.enTrama) {
        if (byte === FLAG) {
          this.enTrama = true
          this.buffer = []
          this.escapando = false
        }
        continue
      }

      if (byte === FLAG) {
        if (this.buffer.length > 0) {
          tramas.push(new Uint8Array(this.buffer))
        }
        this.reiniciar()
        continue
      }

      if (this.escapando) {
        this.escapando = false
        if (byte === 0x5e) {
          this.agregar(FLAG)
        } else if (byte === 0x5d) {
          this.agregar(ESC)
        } else {
          this.reiniciar()
        }
        continue
      }

      if (byte === ESC) {
        this.escapando = true
        continue
      }

      this.agregar(byte)
    }

    return tramas
  }

  private agregar(byte: number): void {
    if (this.buffer.length >= this.maxTrama) {
      this.reiniciar()
      return
    }
    this.buffer.push(byte)
  }
}

export function kissEnvolver(carga: Uint8Array, orden = 0x00, puerto = 0): Uint8Array {
  const fend = 0xc0
  const fesc = 0xdb

  // byte de orden: ((puerto << 4) | (orden & 0x0F))
  const byteOrden = (puerto << 4) | (orden & 0x0f)

  // Construir resultado paso a paso
  const partes: number[] = []

  // FEND inicial
  partes.push(fend)

  // byte de orden
  partes.push(byteOrden)

  // carga con escape
  for (let i = 0; i < carga.length; i++) {
    const c = carga[i]
    if (c === fend) {
      partes.push(fesc, 0xdc) // FEND -> FESC + 0xDC
    } else if (c === fesc) {
      partes.push(fesc, 0xdd) // FESC -> FESC + 0xDD
    } else {
      partes.push(c)
    }
  }

  // FEND final
  partes.push(fend)

  return new Uint8Array(partes)
}

export function kissDesenvolver(bytes: Uint8Array): { orden: number; puerto: number; carga: Uint8Array }[] {
  const fend = 0xc0
  const fesc = 0xdb
  const resultados: { orden: number; puerto: number; carga: Uint8Array }[] = []

  if (bytes.length === 0) {
    return resultados
  }

  // Dividir el buffer por FEND para obtener bloques de datos
  const bloques: number[][] = []
  let bloqueActual: number[] = []
  let enBandera = false

  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i]

    if (byte === fend) {
      if (enBandera) {
        // FEND de cierre - guardar bloque actual si tiene contenido
        if (bloqueActual.length > 0) {
          bloques.push(bloqueActual)
        }
        enBandera = false
        bloqueActual = []
      } else {
        // FEND de inicio - comenzar nuevo bloque
        enBandera = true
        bloqueActual = []
      }
    } else if (enBandera) {
      // Estamos dentro de un marco, acumular bytes
      bloqueActual.push(byte)
    }
  }

  // Procesar cada bloque
  for (const bloque of bloques) {
    if (bloque.length < 1) continue

    // Primer byte es el byte de orden
    const byteOrden = bloque[0]
    const puerto = byteOrden >> 4
    const orden = byteOrden & 0x0f

    // Resto es la carga (con posible escape)
    const cargaBytes = bloque.slice(1)
    const carga: number[] = []

    // Des-escapar
    for (let i = 0; i < cargaBytes.length; i++) {
      const c = cargaBytes[i]
      if (c === fesc && i + 1 < cargaBytes.length) {
        const siguiente = cargaBytes[i + 1]
        if (siguiente === 0xdc) {
          carga.push(0xc0)
          i++
        } else if (siguiente === 0xdd) {
          carga.push(0xdb)
          i++
        } else {
          // Byte inválido después de FESC, lo incluimos tal cual
          carga.push(c)
        }
      } else {
        carga.push(c)
      }
    }

    resultados.push({ orden, puerto, carga: new Uint8Array(carga) })
  }

  return resultados
}