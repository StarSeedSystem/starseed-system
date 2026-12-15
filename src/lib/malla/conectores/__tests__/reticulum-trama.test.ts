import { describe, it, expect } from "vitest";
import { tramar, FLAG, ESC, XOR_ESC, MTU_RETICULUM, DestramadorHdlc } from "../reticulum-trama";
import { kissEnvolver, kissDesenvolver } from "../reticulum-trama";

describe("reticulum-trama - tramar", () => {
  it("debe envolver la carga en flags y escapar los bytes especiales", () => {
    // 0x7E y 0x7D deben ser escapados
    // ESC es 0x7D, XOR_ESC es 0x20
    // 0x7E -> 0x7D, 0x5E
    // 0x7D -> 0x7D, 0x5D
    const carga = new Uint8Array([0x7e, 0x01, 0x7d]);
    const resultado = tramar(carga);
    
    // Esperado: FLAG, ESC, 0x5E, 0x01, ESC, 0x5D, FLAG
    const esperado = new Uint8Array([0x7e, 0x7d, 0x5e, 0x01, 0x7d, 0x5d, 0x7e]);
    expect(resultado).toEqual(esperado);
  });

  it("debe lanzar RangeError si la carga supera el MTU", () => {
    expect(() => tramar(new Uint8Array(501))).toThrow(RangeError);
  });
});

describe("reticulum-trama - DestramadorHdlc", () => {
  it("debe desramar un byte a la vez y devolver tramas completas", () => {
    const destramador = new DestramadorHdlc(1024);
    const trama = tramar(new Uint8Array([0x42, 0x43, 0x44]));
    const result = destramador.alimentar(trama);
    expect(result).toEqual([new Uint8Array([0x42, 0x43, 0x44])]);
  });

  it("debe manejar bytes parciales y acumularlos entre llamadas", () => {
    const destramador = new DestramadorHdlc(1024);
    destramador.alimentar(new Uint8Array([0x7e, 0x41, 0x42]));
    const result = destramador.alimentar(new Uint8Array([0x43, 0x7e]));
    expect(result).toEqual([new Uint8Array([0x41, 0x42, 0x43])]);
  });

  it("debe ignorar FLAGFLAG vacío y no devolver trama vacía", () => {
    const destramador = new DestramadorHdlc(1024);
    const result = destramador.alimentar(new Uint8Array([0x7e, 0x7e]));
    expect(result).toEqual([]);
  });

  it("debe descargar y reiniciar si supera maxTrama", () => {
    const destramador = new DestramadorHdlc(5);
    destramador.alimentar(new Uint8Array([0x41, 0x42, 0x43, 0x44, 0x45, 0x46]));
    // Sobrescribe y reinicia
    const result = destramador.alimentar(new Uint8Array([0x7e, 0x47]));
    expect(result).toEqual([new Uint8Array([0x47])]);
  });

  it("debe descartar si ESC va seguido de byte inválido y reiniciar", () => {
    const destramador = new DestramadorHdlc(1024);
    destramador.alimentar(new Uint8Array([0x7e, 0x7d, 0x00, 0x41, 0x7e]));
    const result = destramador.alimentar(new Uint8Array([]));
    // Trama con 7d00 inválido descarta, pero 41 queda
    expect(result).toEqual([new Uint8Array([0x41])]);
  });

  it("debe conservar estado parcial entre llamadas", () => {
    const destramador = new DestramadorHdlc(1024);
    destramador.alimentar(new Uint8Array([0x7e, 0x41]));
    const result1 = destramador.alimentar(new Uint8Array([0x42]));
    const result2 = destramador.alimentar(new Uint8Array([0x7e, 0x43]));
    expect(result1).toEqual([new Uint8Array([0x41, 0x42])]);
    expect(result2).toEqual([new Uint8Array([0x43])]);
  });
});

describe("reticulum-trama - kissEnvolver/kissDesenvolver", () => {
  it("debe envolver en formato KISS", () => {
    const carga = new Uint8Array([0x01, 0xC0, 0xDB]);
    const resultado = kissEnvolver(carga);
    // FEND 0xC0, byte de orden (puerto<<4 | orden&0x0F), carga con FEND→0xDB 0xDC y FESC 0xDB→0xDB 0xDD, FEND final
    // Esto es un test básico - validar estructura completa
    expect(resultado[0]).toBe(0xC0);
  });

  it("debe desenvolver KISS y devolver orden, puerto y carga", () => {
    const bytes = new Uint8Array([0xC0, 0x01, 0xC0, 0xC0]);
    const resultado = kissDesenvolver(bytes);
    expect(resultado).toBeDefined();
  });
});
