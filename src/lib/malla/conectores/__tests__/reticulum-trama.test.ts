import { describe, it, expect } from "vitest";
import { tramar, DestramadorHdlc, kissEnvolver, kissDesenvolver, MTU_RETICULUM } from "../reticulum-trama";

// Generador determinista (xorshift32) con semilla propia: sin dependencias.
function generador(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s;
  };
}

function cargaAleatoria(rng: () => number, longitud: number): Uint8Array {
  const carga = new Uint8Array(longitud > 0 ? longitud : 1);
  for (let i = 0; i < longitud; i++) {
    carga[i] = rng() & 0xff;
  }
  return carga;
}

describe("reticulum-trama", () => {
  it("tramar: escapa correctamente FLAG y ESC", () => {
    const carga = new Uint8Array([0x7e, 0x01, 0x7d]);
    const tramada = tramar(carga);
    expect(Array.from(tramada)).toEqual([0x7e, 0x7d, 0x5e, 0x01, 0x7d, 0x5d, 0x7e]);
  });

  it("DestramadorHdlc: destrama correctamente", () => {
    const destramador = new DestramadorHdlc();
    const tramada = new Uint8Array([0x7e, 0x7d, 0x5e, 0x01, 0x7d, 0x5d, 0x7e]);
    const tramas = destramador.alimentar(tramada);
    expect(tramas).toHaveLength(1);
    expect(tramas[0]).toEqual(new Uint8Array([0x7e, 0x01, 0x7d]));
  });

  it("DestramadorHdlc: maneja byte a byte", () => {
    const destramador = new DestramadorHdlc();
    const tramada = new Uint8Array([0x7e, 0x7d, 0x5e, 0x01, 0x7d, 0x5d, 0x7e]);
    let tramas: Uint8Array[] = [];
    for (const b of tramada) {
      tramas = tramas.concat(destramador.alimentar(new Uint8Array([b])));
    }
    expect(tramas).toHaveLength(1);
    expect(tramas[0]).toEqual(new Uint8Array([0x7e, 0x01, 0x7d]));
  });

  it("tramar: lanza RangeError si supera MTU_RETICULUM", () => {
    const carga = new Uint8Array(MTU_RETICULUM + 1);
    expect(() => tramar(carga)).toThrow(RangeError);
  });

  it("tramar: acepta carga exactamente de MTU_RETICULUM", () => {
    const carga = new Uint8Array(MTU_RETICULUM);
    const tramada = tramar(carga);
    expect(tramada[0]).toBe(0x7e);
    expect(tramada[tramada.length - 1]).toBe(0x7e);
  });

  it("ida y vuelta con 200 cargas aleatorias deterministas", () => {
    const rng = generador(0x5eed);
    const destramador = new DestramadorHdlc();
    for (let i = 0; i < 200; i++) {
      const longitud = Math.max(1, rng() % 100);
      const carga = cargaAleatoria(rng, longitud);
      const tramada = tramar(carga);
      const tramas = destramador.alimentar(tramada);
      expect(tramas).toHaveLength(1);
      expect(Array.from(tramas[0])).toEqual(Array.from(carga));
    }
  });

  it("DestramadorHdlc: destramar byte a byte da lo mismo que en bloque", () => {
    const rng = generador(0xcafe);
    const byteABaja = new DestramadorHdlc();
    const enBloque = new DestramadorHdlc();
    const numTram = 10;
    for (let i = 0; i < numTram; i++) {
      const longitud = Math.max(1, rng() % 50);
      const carga = cargaAleatoria(rng, longitud);
      const tramada = tramar(carga);
      // En bloque
      enBloque.alimentar(tramada);
      // Byte a byte
      for (const b of tramada) {
        byteABaja.alimentar(new Uint8Array([b]));
      }
    }
    // Flush with FLAG
    const bloques = enBloque.alimentar(new Uint8Array([0x7e]));
    const aBytes = byteABaja.alimentar(new Uint8Array([0x7e]));
    expect(aBytes).toEqual(bloques);
  });

  it("DestramadorHdlc: FLAG repetido no genera trama vacía", () => {
    const destramador = new DestramadorHdlc();
    const tramas = destramador.alimentar(new Uint8Array([0x7e, 0x7e, 0x7e, 0x01, 0x02, 0x7e]));
    expect(tramas).toHaveLength(1);
    expect(Array.from(tramas[0])).toEqual([0x01, 0x02]);
  });

  it("DestramadorHdlc: trama gigante se descarta y el siguiente paquete bueno se recupera", () => {
    const destramador = new DestramadorHdlc(16);
    const gigante = new Uint8Array([0x7e, ...new Array(20).fill(0x41), 0x7e]);
    destramador.alimentar(gigante);
    const buena = tramar(new Uint8Array([0x11, 0x22]));
    const tramas = destramador.alimentar(buena);
    expect(tramas).toHaveLength(1);
    expect(Array.from(tramas[0])).toEqual([0x11, 0x22]);
  });

  it("DestramadorHdlc: ESC seguido de byte inválido descarta y recupera", () => {
    const destramador = new DestramadorHdlc();
    const mala = new Uint8Array([0x7e, 0x7d, 0x41, 0x41, 0x7e]);
    expect(destramador.alimentar(mala)).toHaveLength(0);
    const buena = tramar(new Uint8Array([0x33]));
    const tramas = destramador.alimentar(buena);
    expect(tramas).toHaveLength(1);
    expect(Array.from(tramas[0])).toEqual([0x33]);
  });

  it("DestramadorHdlc: conserva estado parcial entre llamadas", () => {
    const destramador = new DestramadorHdlc();
    const tramada = tramar(new Uint8Array([0xde, 0xad, 0xbe, 0xef]));
    const tramas1 = destramador.alimentar(tramada.slice(0, 3));
    expect(tramas1).toHaveLength(0);
    const tramas2 = destramador.alimentar(tramada.slice(3));
    expect(tramas2).toHaveLength(1);
    expect(Array.from(tramas2[0])).toEqual([0xde, 0xad, 0xbe, 0xef]);
  });

  it("DestramadorHdlc: reiniciar limpia el estado parcial", () => {
    const destramador = new DestramadorHdlc();
    const tramada = tramar(new Uint8Array([0xaa, 0xbb]));
    destramador.alimentar(tramada.slice(0, 2));
    destramador.reiniciar();
    // Después de reiniciar, los datos nuevos deben procesarse limpio
    const tramas = destramador.alimentar(tramada.slice(2));
    // Después de reiniciar, buffer está vacío; [0xbb, 0x7e] forma una trama completa
    expect(tramas).toHaveLength(1);
    expect(Array.from(tramas[0])).toEqual([0xbb]);
  });

  it("KISS: envuelve y desenvuelve", () => {
    const carga = new Uint8Array([0xC0, 0xDB, 0x01]);
    const envuelta = kissEnvolver(carga, 0x01, 0x02);
    const resultado = kissDesenvolver(envuelta);
    expect(resultado).toHaveLength(1);
    expect(resultado[0].orden).toBe(0x01);
    expect(resultado[0].puerto).toBe(0x02);
    expect(resultado[0].carga).toEqual(carga);
  });

  it("KISS: FEND se codifica como FESC TFEND", () => {
    const envuelta = kissEnvolver(new Uint8Array([0xC0]));
    expect(Array.from(envuelta)).toEqual([0xC0, 0x00, 0xDB, 0xDC, 0xC0]);
  });

  it("KISS: FESC se codifica como FESC TFESC", () => {
    const envuelta = kissEnvolver(new Uint8Array([0xDB]));
    expect(Array.from(envuelta)).toEqual([0xC0, 0x00, 0xDB, 0xDD, 0xC0]);
  });

  it("KISS: byte de orden combina puerto y orden", () => {
    const envuelta = kissEnvolver(new Uint8Array([]), 0x03, 0x02);
    expect(Array.from(envuelta)).toEqual([0xC0, 0x23, 0xC0]);
  });

  it("KISS: ida y vuelta con 100 cargas aleatorias", () => {
    const rng = generador(0x1155);
    for (let i = 0; i < 100; i++) {
      const longitud = Math.max(1, rng() % 120);
      const carga = cargaAleatoria(rng, longitud);
      const orden = rng() & 0x0f;
      const puerto = rng() & 0x0f;
      const envuelta = kissEnvolver(carga, orden, puerto);
      const resultado = kissDesenvolver(envuelta);
      expect(resultado).toHaveLength(1);
      expect(resultado[0].orden).toBe(orden);
      expect(resultado[0].puerto).toBe(puerto);
      expect(Array.from(resultado[0].carga)).toEqual(Array.from(carga));
    }
  });

  it("KISS: desenvuelve varias tramas seguidas", () => {
    const a = kissEnvolver(new Uint8Array([0x01]), 0x00, 0);
    const b = kissEnvolver(new Uint8Array([0x02, 0x03]), 0x01, 0);
    const resultado = kissDesenvolver(new Uint8Array([...a, ...b]));
    expect(resultado).toHaveLength(2);
    expect(resultado[0].carga).toEqual(new Uint8Array([0x01]));
    expect(resultado[1].orden).toBe(0x01);
    expect(resultado[1].carga).toEqual(new Uint8Array([0x02, 0x03]));
  });
});
