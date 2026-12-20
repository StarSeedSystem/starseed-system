import { describe, it, expect } from "vitest";
import {
  codificarNec,
  parsearCodigoNec,
  patronInfrarrojo,
  lineaDeComando,
  paqueteDeBoton,
} from "../mando-codificar";
import { Boton } from "../mando-modelo";

describe("mando-codificar", () => {
  describe("codificarNec", () => {
    it("codifica NEC estándar con 67 valores", () => {
      const duraciones = codificarNec(0x00, 0x08);
      expect(duraciones.length).toBe(67);
    });

    it("empieza con cabecera 9000 espacio 4500", () => {
      const duraciones = codificarNec(0x00, 0x08);
      expect(duraciones[0]).toBe(9000);
      expect(duraciones[1]).toBe(4500);
    });

    it("termina con terminador 560", () => {
      const duraciones = codificarNec(0x00, 0x08);
      expect(duraciones[duraciones.length - 1]).toBe(560);
    });

    it("bit 0 usa pulso 560 + espacio 560", () => {
      const duraciones = codificarNec(0x00, 0x00);
      const bit0Index = 2;
      expect(duraciones[bit0Index]).toBe(560);
      expect(duraciones[bit0Index + 1]).toBe(560);
    });

    it("bit 1 usa pulso 560 + espacio 1690", () => {
      const duraciones = codificarNec(0x01, 0x00);
      const bit1Index = 2;
      expect(duraciones[bit1Index]).toBe(560);
      expect(duraciones[bit1Index + 1]).toBe(1690);
    });

    it("lanza RangeError si dirección no es 0..255", () => {
      expect(() => codificarNec(256, 0x08)).toThrow(RangeError);
      expect(() => codificarNec(-1, 0x08)).toThrow(RangeError);
    });

    it("lanza RangeError si comando no es 0..255", () => {
      expect(() => codificarNec(0x00, 256)).toThrow(RangeError);
      expect(() => codificarNec(0x00, -1)).toThrow(RangeError);
    });

    it("lanza RangeError si valores no son enteros", () => {
      expect(() => codificarNec(0.5, 0x08)).toThrow(RangeError);
      expect(() => codificarNec(0x00, 0.5)).toThrow(RangeError);
    });

    it("codifica correctamente 32 bits LSB primero: dirección, ~dirección, comando, ~comando", () => {
      const duraciones = codificarNec(0x01, 0x02);
      expect(duraciones.length).toBe(67);
      const bits: number[] = [];
      for (let i = 2; i < 66; i += 2) {
        bits.push(duraciones[i + 1] === 560 ? 0 : 1);
      }
      expect(bits.length).toBe(32);
      const address = bits.slice(0, 8).reduce((acc, b, i) => acc | (b << i), 0);
      const addressInv = bits.slice(8, 16).reduce((acc, b, i) => acc | (b << i), 0);
      const command = bits.slice(16, 24).reduce((acc, b, i) => acc | (b << i), 0);
      const commandInv = bits.slice(24, 32).reduce((acc, b, i) => acc | (b << i), 0);
      expect(address).toBe(0x01);
      expect(addressInv).toBe(0xfe);
      expect(command).toBe(0x02);
      expect(commandInv).toBe(0xfd);
    });
  });

  describe("parsearCodigoNec", () => {
    it("acepta 4 dígitos hex con 0x", () => {
      const r = parsearCodigoNec("0x00FF");
      expect(r).toEqual({ direccion: 0x00, comando: 0xff });
    });

    it("acepta 4 dígitos hex sin 0x", () => {
      const r = parsearCodigoNec("AACC");
      expect(r).toEqual({ direccion: 0xaa, comando: 0xcc });
    });

    it("devuelve null para formato inválido", () => {
      expect(parsearCodigoNec("0x00F")).toBeNull();
      expect(parsearCodigoNec("0x00FFF")).toBeNull();
      expect(parsearCodigoNec("GGGG")).toBeNull();
      expect(parsearCodigoNec("")).toBeNull();
      expect(parsearCodigoNec("0xGGGG")).toBeNull();
    });
  });

  describe("patronInfrarrojo", () => {
    it("devuelve patrón para protocolo NEC", () => {
      const accion: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "ir", protocolo: "nec", codigo: "0x0008" },
      };
      const r = patronInfrarrojo(accion);
      expect(r).not.toBeNull();
      expect(r?.portadoraHz).toBe(38000);
      expect(r?.duraciones.length).toBe(67);
    });

    it("devuelve null para protocolo no soportado", () => {
      const accion: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "ir", protocolo: "rc5", codigo: "0x0008" },
      };
      expect(patronInfrarrojo(accion)).toBeNull();
    });

    it("devuelve null si falta código", () => {
      const accion: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "ir", protocolo: "nec", codigo: "0x0000" },
      };
      expect(patronInfrarrojo(accion)).toBeNull();
    });
  });

  describe("lineaDeComando", () => {
    it("devuelve texto con salto de línea", () => {
      const accion: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "comando", texto: "encender\n" },
      };
      const r = lineaDeComando(accion);
      expect(r).toBe("encender\n");
    });

    it("recorta espacios y añade salto de línea", () => {
      const accion: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "comando", texto: "  imprimir  " },
      };
      const r = lineaDeComando(accion);
      expect(r).toBe("imprimir\n");
    });

    it("devuelve null si hay caracteres de control", () => {
      const accion: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "comando", texto: "test\u0007" },
      };
      expect(lineaDeComando(accion)).toBeNull();
    });

    it("devuelve null si supera 200 caracteres", () => {
      const accion: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "comando", texto: "a".repeat(201) },
      };
      expect(lineaDeComando(accion)).toBeNull();
    });

    it("devuelve null si falta código", () => {
      const accion: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "comando", texto: "" },
      };
      expect(lineaDeComando(accion)).toBeNull();
    });
  });

  describe("paqueteDeBoton", () => {
    it("devuelve paquete IR para botón tipo ir", () => {
      const boton: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "ir", protocolo: "nec", codigo: "0x0008" },
      };
      const r = paqueteDeBoton(boton);
      expect(r).not.toBeNull();
      expect(r?.tipo).toBe("ir");
      if (r?.tipo === "ir") {
        expect(r.portadoraHz).toBe(38000);
        expect(Array.isArray(r.duraciones)).toBe(true);
      }
    });

    it("devuelve paquete línea para botón tipo comando", () => {
      const boton: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "comando", texto: "encender" },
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
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "tecla", codigo: "Enter" },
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
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "eje", eje: "x", min: 0, max: 10 },
      };
      const r = paqueteDeBoton(boton);
      expect(r).not.toBeNull();
      expect(r?.tipo).toBe("eje");
    });

    it("devuelve null para tipo desconocido", () => {
      const boton: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "otro" as any },
      } as any;
      expect(paqueteDeBoton(boton)).toBeNull();
    });

    it("devuelve null si falta código en botón IR", () => {
      const boton: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "ir", protocolo: "nec", codigo: "0x0000" },
      };
      expect(paqueteDeBoton(boton)).toBeNull();
    });

    it("devuelve null si falta tecla en botón tecla", () => {
      const boton: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "tecla" },
      };
      expect(paqueteDeBoton(boton)).toBeNull();
    });

    it("devuelve null si falta eje en botón eje", () => {
      const boton: Boton = {
        id: "test",
        etiqueta: "Test",
        accion: { tipo: "eje", min: 0, max: 10 },
      };
      expect(paqueteDeBoton(boton)).toBeNull();
    });
  });
});