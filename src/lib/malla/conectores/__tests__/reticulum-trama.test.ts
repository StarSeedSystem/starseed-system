import { describe, it, expect } from "vitest";
import {
  FLAG,
  ESC,
  XOR_ESC,
  MTU_RETICULUM,
  tramar,
  DestramadorHdlc,
  kissEnvolver,
  kissDesenvolver,
} from "../reticulum-trama";

describe("reticulum-trama", () => {
  it("debe tramar correctamente y escapar FLAG y ESC", () => {
    const carga = new Uint8Array([0x7e, 0x01, 0x7d]);
    const resultado = tramar(carga);
    expect(Array.from(resultado)).toEqual([0x7e, 0x7d, 0x5e, 0x01, 0x7d, 0x5d, 0x7e]);
  });

  it("debe lanzar RangeError si la carga supera el MTU", () => {
    const cargaGrande = new Uint8Array(MTU_RETICULUM + 1);
    expect(() => tramar(cargaGrande)).toThrow(RangeError);
  });

  it("debe destramar correctamente incluyendo alimentacion byte a byte", () => {
    const carga = new Uint8Array([0x10, 0x20, 0x30]);
    const tramada = tramar(carga);

    const destramador = new DestramadorHdlc();
    const tramas = destramador.alimentar(tramada);
    expect(tramas.length).toBe(1);
    expect(Array.from(tramas[0])).toEqual(Array.from(carga));
  });

  it("debe ignorar tramas vacias con FLAGs consecutivos", () => {
    const destramador = new DestramadorHdlc();
    const tramas = destramador.alimentar(new Uint8Array([FLAG, FLAG, FLAG]));
    expect(tramas.length).toBe(0);
  });

  it("debe descartar trama gigante y recuperar el siguiente paquete bueno", () => {
    const destramador = new DestramadorHdlc(5); // max 5 bytes
    const tramaGigante = tramar(new Uint8Array(10));
    const cargaBuena = new Uint8Array([0x01, 0x02]);
    const tramaBuena = tramar(cargaBuena);

    const datosCompletos = new Uint8Array([...tramaGigante, ...tramaBuena]);
    const tramas = destramador.alimentar(datosCompletos);

    expect(tramas.length).toBe(1);
    expect(Array.from(tramas[0])).toEqual(Array.from(cargaBuena));
  });

  it("debe hacer ida y vuelta determinista con 200 cargas aleatorias", () => {
    // Generador determinista simple (LCG)
    let seed = 12345;
    const randomByte = () => {
      seed = (seed * 1103515245 + 12345) % 0x7fffffff;
      return seed % 256;
    };

    const destramador = new DestramadorHdlc();
    for (let i = 0; i < 200; i++) {
      const len = 1 + (seed % 50);
      const carga = new Uint8Array(len);
      for (let j = 0; j < len; j++) {
        carga[j] = randomByte();
      }
      const tramada = tramar(carga);
      const tramas = destramador.alimentar(tramada);
      expect(tramas.length).toBe(1);
      expect(Array.from(tramas[0])).toEqual(Array.from(carga));
    }
  });

  it("debe envolver y desenvolver KISS correctamente con bytes 0xC0 y 0xDB", () => {
    const carga = new Uint8Array([0xc0, 0xdb, 0xff, 0x00]);
    const envuelto = kissEnvolver(carga, 0x03, 0x01);
    const desenuelto = kissDesenvolver(envuelto);

    expect(desenuelto.length).toBe(1);
    expect(desenuelto[0].orden).toBe(0x03);
    expect(desenuelto[0].puerto).toBe(0x01);
    expect(Array.from(desenuelto[0].carga)).toEqual(Array.from(carga));
  });
});
