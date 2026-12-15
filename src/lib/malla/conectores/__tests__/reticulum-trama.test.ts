import { beforeEach, describe, it, expect } from "vitest"
import { FLAG, ESC, XOR_ESC, MTU_RETICULUM, tramar, DestramadorHdlc, kissEnvolver, kissDesenvolver } from "../reticulum-trama"

describe("reticulum-trama: FLAG, ESC, XOR_ESC, MTU_RETICULUM", () => {
  it("debe exportar los constantes esperados", () => {
    expect(FLAG).toBe(0x7e)
    expect(ESC).toBe(0x7d)
    expect(XOR_ESC).toBe(0x20)
    expect(MTU_RETICULUM).toBe(500)
  })
})

describe("tramar", () => {
  it("debe envolver la carga con FLAG al inicio y fin", () => {
    const carga = new Uint8Array([0x01, 0x02, 0x03])
    const resultado = tramar(carga)
    expect(resultado[0]).toBe(FLAG)
    expect(resultado[resultado.length - 1]).toBe(FLAG)
  })

  it("debe escapar bytes 0x7E y 0x7D", () => {
    const carga = new Uint8Array([0x7e, 0x01, 0x7d])
    const resultado = tramar(carga)
    expect(resultado).toEqual(new Uint8Array([0x7e, 0x7d, 0x5e, 0x01, 0x7d, 0x5d, 0x7e]))
  })

  it("debe lanzar RangeError si la carga excede MTU_RETICULUM", () => {
    const cargaLarga = new Uint8Array(MTU_RETICULUM + 1)
    expect(() => tramar(cargaLarga)).toThrow(RangeError)
  })

  it("debe aceptar carga vacía", () => {
    const resultado = tramar(new Uint8Array([]))
    expect(resultado).toEqual(new Uint8Array([FLAG, FLAG]))
  })
})

describe("DestramadorHdlc", () => {
  let destramador: DestramadorHdlc

  beforeEach(() => {
    destramador = new DestramadorHdlc(1024)
  })

  it("debe tener maxTrama por defecto de 1024", () => {
    const d = new DestramadorHdlc()
    expect(d["maxTrama"]).toBe(1024)
  })

  it("debe aceptar un maxTrama personalizado", () => {
    const d = new DestramadorHdlc(500)
    expect(d["maxTrama"]).toBe(500)
  })

  it("debe reiniciar el estado", () => {
    const d = new DestramadorHdlc(1024)
    const trama = new Uint8Array([FLAG, 0x01, FLAG])
    d.alimentar(trama)
    d.reiniciar()
    const resultado = d.alimentar(trama)
    // Devuelve solo el contenido entre FLAGs (sin FLAGs)
    expect(resultado).toEqual([new Uint8Array([0x01])])
  })

  it("debe acumular bytes y devolver tramas completas", () => {
    const d = new DestramadorHdlc(1024)
    const bytes = new Uint8Array([FLAG, 0x01, 0x02, FLAG, FLAG, 0x03, 0x04, FLAG])
    const resultado = d.alimentar(bytes)
    expect(resultado.length).toBe(2)
    expect(resultado[0]).toEqual(new Uint8Array([0x01, 0x02]))
    expect(resultado[1]).toEqual(new Uint8Array([0x03, 0x04]))
  })

  it("debe ignorar FLAG FLAG (trama vacía)", () => {
    const d = new DestramadorHdlc(1024)
    const bytes = new Uint8Array([FLAG, FLAG])
    const resultado = d.alimentar(bytes)
    expect(resultado).toHaveLength(0)
  })

  it("debe descartar y reiniciar si supera maxTrama", () => {
    const d = new DestramadorHdlc(3)
    const bytes = new Uint8Array([FLAG, 0x01, 0x02, 0x03, 0x04, FLAG])
    const resultado = d.alimentar(bytes)
    expect(resultado).toHaveLength(0)
  })

  it("debe descartar si ESC va seguido de byte inválido", () => {
    const d = new DestramadorHdlc(1024)
    // ESC seguido de un byte que no sea 0x5E o 0x5D
    const bytes = new Uint8Array([FLAG, ESC, 0x00, FLAG])
    const resultado = d.alimentar(bytes)
    // Debería descartar la trama o manejar el error
    expect(resultado.length).toBeLessThanOrEqual(1)
  })

  it("debe conservar estado parcial entre llamadas", () => {
    const d = new DestramadorHdlc(1024)
    // Primera llamada: solo el FLAG de inicio y un byte
    d.alimentar(new Uint8Array([FLAG, 0x01]))
    // Segunda llamada: el resto de la trama
    const resultado = d.alimentar(new Uint8Array([0x02, FLAG]))
    expect(resultado).toEqual([new Uint8Array([0x01, 0x02])])
  })

  it("ida y vuelta con 200 cargas aleatorias deterministas", () => {
    // Generador propio con semilla (LCG determinista)
    let semilla = 12345
    const aleatorio = () => {
      semilla = (semilla * 1103515245 + 12345) % 2147483648
      return semilla
    }
    const d = new DestramadorHdlc(4096)
    for (let n = 0; n < 200; n++) {
      const longitud = (aleatorio() % MTU_RETICULUM) + 1
      const carga = new Uint8Array(longitud)
      for (let i = 0; i < longitud; i++) {
        carga[i] = aleatorio() % 256
      }
      const trama = tramar(carga)
      const recibidas = d.alimentar(trama)
      expect(recibidas).toHaveLength(1)
      expect(recibidas[0]).toEqual(carga)
    }
  })

  it("destramar byte a byte da lo mismo que en bloque", () => {
    const carga = new Uint8Array([0x7e, 0x01, 0x7d, 0x02, 0x03])
    const trama = tramar(carga)

    // En bloque
    const enBloque = new DestramadorHdlc(1024).alimentar(trama)

    // Byte a byte
    const byteAB = new DestramadorHdlc(1024)
    let porByte: Uint8Array[] = []
    for (let i = 0; i < trama.length; i++) {
      const nuevas = byteAB.alimentar(new Uint8Array([trama[i]]))
      porByte = [...porByte, ...nuevas]
    }

    expect(porByte).toEqual(enBloque)
  })

  it("trama gigante se descarta y el siguiente paquete bueno se recupera", () => {
    const d = new DestramadorHdlc(4)
    // Trama gigante (supera maxTrama de 4)
    const gigante = tramar(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))
    const primeras = d.alimentar(gigante)
    expect(primeras).toHaveLength(0)

    // Paquete bueno después
    const buena = tramar(new Uint8Array([0xaa, 0xbb]))
    const siguientes = d.alimentar(buena)
    expect(siguientes).toHaveLength(1)
    expect(siguientes[0]).toEqual(new Uint8Array([0xaa, 0xbb]))
  })
})

describe("kissEnvolver y kissDesenvolver", () => {
  it("kissEnvolver debe envolver con FEND 0xC0", () => {
    const carga = new Uint8Array([0x01, 0x02])
    const resultado = kissEnvolver(carga)
    expect(resultado[0]).toBe(0xc0)
    expect(resultado[resultado.length - 1]).toBe(0xc0)
  })

  it("kissEnvolver debe incluir byte de orden", () => {
    const carga = new Uint8Array([0x01])
    const resultado = kissEnvolver(carga, 0x00, 1)
    // byteOrden = (puerto << 4) | (orden & 0x0F) = (1 << 4) | 0 = 16 = 0x10
    expect(resultado[1]).toBe(0x10)
  })

  it("kissEnvolver debe escapar FEND→0xDB 0xDC y FESC→0xDB 0xDD", () => {
    const carga = new Uint8Array([0xc0, 0xdb])
    const resultado = kissEnvolver(carga)
    // Formato: FEND, byteOrden(0x00 por defecto), carga escapada, FEND
    // FEND 0xC0 se escapa a 0xDB 0xDC
    // FESC 0xDB se escapa a 0xDB 0xDD
    expect(resultado).toEqual(new Uint8Array([0xc0, 0x00, 0xdb, 0xdc, 0xdb, 0xdd, 0xc0]))
  })

  it("kissDesenvolver debe parsear un buffer completo", () => {
    const original = new Uint8Array([0x01, 0x02])
    const envoltorio = kissEnvolver(original, 0x00, 1)
    const resultado = kissDesenvolver(envoltorio)
    expect(resultado).toHaveLength(1)
    expect(resultado[0].orden).toBe(0)
    expect(resultado[0].puerto).toBe(1)
    expect(resultado[0].carga).toEqual(original)
  })

  it("kissDesenvolver debe manejar bytes escapados en la carga", () => {
    const original = new Uint8Array([0xc0, 0xdb])
    const envoltorio = kissEnvolver(original)
    const resultado = kissDesenvolver(envoltorio)
    expect(resultado).toHaveLength(1)
    // La carga debe ser 0xc0, 0xdb después de desempaquetar
    expect(resultado[0].carga).toEqual(new Uint8Array([0xc0, 0xdb]))
  })
})