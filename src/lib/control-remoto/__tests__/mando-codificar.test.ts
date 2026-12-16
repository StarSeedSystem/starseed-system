import { describe, it, expect } from "vitest";
import {
  codificarNec,
  parsearCodigoNec,
  patronInfrarrojo,
  lineaDeComando,
  paqueteDeBoton,
} from "../mando-codificar";
import type { Boton } from "../mando-modelo";

describe("codificarNec", () => {
  it("codifica NEC estándar con 67 elementos", () => {
    const resultado = codificarNec(0x00, 0x08);
    expect(resultado).toHaveLength(67);
    expect(resultado[0]).toBe(9000);
    expect(resultado[1]).toBe(4500);
    expect(resultado[66]).toBe(560);
  });

  it("bit 0 usa 560+560, bit 1 usa 560+1690", () => {
    const r = codificarNec(0x00, 0x01);
    const idxBit0 = 2 + 0 * 2;
    const idxBit1 = 2 + 8 * 2;
    expect(r[idxBit0]).toBe(560);
    expect(r[idxBit0 + 1]).toBe(560);
    expect(r[idxBit1]).toBe(560);
    expect(r[idxBit1 + 1]).toBe(1690);
  });

  it("lanza RangeError si dirección fuera de rango", () => {
    expect(() => codificarNec(256, 0x08)).toThrow(RangeError);
    expect(() => codificarNec(-1, 0x08)).toThrow(RangeError);
  });

  it("lanza RangeError si comando fuera de rango", () => {
    expect(() => codificarNec(0x00, 256)).toThrow(RangeError);
    expect(() => codificarNec(0x00, -1)).toThrow(RangeError);
  });

  it("lanza RangeError si no es entero", () => {
    expect(() => codificarNec(0.5, 0x08)).toThrow(RangeError);
    expect(() => codificarNec(0x00, 0.5)).toThrow(RangeError);
  });
});

describe("parsearCodigoNec", () => {
  it("parsea 4 dígitos hex sin prefijo", () => {
    expect(parsearCodigoNec("00FF")).toEqual({ direccion: 0x00, comando: 0xff });
  });

  it("parsea con prefijo 0x", () => {
    expect(parsearCodigoNec("0x00FF")).toEqual({ direccion: 0x00, comando: 0xff });
  });

  it("devuelve null si no son 4 dígitos hex", () => {
    expect(parsearCodigoNec("00F")).toBeNull();
    expect(parsearCodigoNec("00FG")).toBeNull();
    expect(parsearCodigoNec("")).toBeNull();
    expect(parsearCodigoNec("12345")).toBeNull();
  });
});

describe("patronInfrarrojo", () => {
  it("devuelve patrón NEC para acción IR con protocolo nec", () => {
    const accion: Boton & { tipo: "ir" } = {
      id: "test",
      etiqueta: "Test",
      tipo: "ir",
      protocolo: "nec",
      codigo: "0008",
    };
    const r = patronInfrarrojo(accion);
    expect(r).not.toBeNull();
    expect(r?.portadoraHz).toBe(38000);
    expect(r?.duraciones).toHaveLength(67);
  });

  it("devuelve null para protocolo no soportado", () => {
    const accion: Boton & { tipo: "ir" } = {
      id: "test",
      etiqueta: "Test",
      tipo: "ir",
      protocolo: "rc5",
      codigo: "0008",
    };
    expect(patronInfrarrojo(accion)).toBeNull();
  });
});

describe("lineaDeComando", () => {
  it("devuelve texto recortado con salto de línea", () => {
    const accion: Boton & { tipo: "comando" } = {
      id: "test",
      etiqueta: "Test",
      tipo: "comando",
      codigo: "  hello world  ",
    };
    expect(lineaDeComando(accion)).toBe("hello world\n");
  });

  it("devuelve null si hay caracteres de control", () => {
    const accion: Boton & { tipo: "comando" } = {
      id: "test",
      etiqueta: "Test",
      tipo: "comando",
      codigo: "hello\u0007world",
    };
    expect(lineaDeComando(accion)).toBeNull();
  });

  it("devuelve null si supera 200 caracteres", () => {
    const accion: Boton & { tipo: "comando" } = {
      id: "test",
      etiqueta: "Test",
      tipo: "comando",
      codigo: "a".repeat(201),
    };
    expect(lineaDeComando(accion)).toBeNull();
  });
});

describe("paqueteDeBoton", () => {
  it("devuelve paquete IR para botón tipo ir", () => {
    const boton: Boton = {
      id: "power",
      etiqueta: "Power",
      tipo: "ir",
      protocolo: "nec",
      codigo: "0008",
    };
    const r = paqueteDeBoton(boton);
    expect(r).not.toBeNull();
    expect(r?.tipo).toBe("ir");
    if (r?.tipo === "ir") {
      expect(r.portadoraHz).toBe(38000);
      expect(Array.isArray(r.duraciones)).toBe(true);
    }
  });

  it("devuelve paquete linea para botón tipo comando", () => {
    const boton: Boton = {
      id: "cmd",
      etiqueta: "Cmd",
      tipo: "comando",
      codigo: "ls -la",
    };
    const r = paqueteDeBoton(boton);
    expect(r).not.toBeNull();
    expect(r?.tipo).toBe("linea");
    if (r?.tipo === "linea") {
      expect(typeof r.linea).toBe("string");
    }
  });

  it("devuelve paquete tecla para botón tipo tecla", () => {
    const boton: Boton = {
      id: "enter",
      etiqueta: "Enter",
      tipo: "tecla",
      tecla: "Enter",
    };
    const r = paqueteDeBoton(boton);
    expect(r).not.toBeNull();
    expect(r?.tipo).toBe("tecla");
    if (r?.tipo === "tecla") {
      expect(r.codigo).toBe("Enter");
    }
  });

  it("devuelve paquete eje para botón tipo eje", () => {
    const boton: Boton = {
      id: "joy",
      etiqueta: "Joy",
      tipo: "eje",
      eje: "x",
    };
    const r = paqueteDeBoton(boton);
    expect(r).not.toBeNull();
    expect(r?.tipo).toBe("eje");
  });

  it("devuelve null para botón inválido", () => {
    const boton: Boton = {
      id: "bad",
      etiqueta: "Bad",
      tipo: "ir",
    };
    expect(paqueteDeBoton(boton)).toBeNull();
  });
});