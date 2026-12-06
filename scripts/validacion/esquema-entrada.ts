import { describe, it, expect } from "vitest";

export type TipoPrimitivo = "string" | "number" | "boolean" | "null" | "undefined";

export interface EsquemaCampo {
  tipo: TipoPrimitivo;
  obligatorio?: boolean;
  min?: number;
  max?: number;
  email?: boolean;
}

export type Esquema = Record<string, EsquemaCampo>;

export interface ResultadoValidacion {
  valido: boolean;
  errores: string[];
}

export function validarDatos(entrada: unknown, esquema: Esquema): ResultadoValidacion {
  const errores: string[] = [];

  if (typeof entrada !== "object" || entrada === null) {
    return { valido: false, errores: ["La entrada debe ser un objeto"] };
  }

  const obj = entrada as Record<string, unknown>;

  for (const [campo, reglas] of Object.entries(esquema)) {
    const valor = obj[campo];
    const esObligatorio = reglas.obligatorio !== false;

    if (valor === undefined || valor === null) {
      if (esObligatorio) {
        errores.push(`El campo "${campo}" es obligatorio`);
      }
      continue;
    }

    const tipoReal = typeof valor;
    if (tipoReal !== reglas.tipo) {
      errores.push(`El campo "${campo}" debe ser de tipo ${reglas.tipo}, se recibió ${tipoReal}`);
      continue;
    }

    if (reglas.tipo === "number") {
      const num = valor as number;
      if (reglas.min !== undefined && num < reglas.min) {
        errores.push(`El campo "${campo}" debe ser mayor o igual a ${reglas.min}`);
      }
      if (reglas.max !== undefined && num > reglas.max) {
        errores.push(`El campo "${campo}" debe ser menor o igual a ${reglas.max}`);
      }
    }

    if (reglas.tipo === "string" && reglas.email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(valor as string)) {
        errores.push(`El campo "${campo}" debe ser un email válido`);
      }
    }
  }

  return { valido: errores.length === 0, errores };
}

describe("validarDatos", () => {
  it("valida datos correctos con tipos primitivos, rangos y email", () => {
    const esquema: Esquema = {
      nombre: { tipo: "string", obligatorio: true },
      edad: { tipo: "number", obligatorio: true, min: 0, max: 120 },
      email: { tipo: "string", obligatorio: true, email: true },
      activo: { tipo: "boolean", obligatorio: false },
    };

    const entrada = {
      nombre: "Ana",
      edad: 25,
      email: "ana@ejemplo.com",
      activo: true,
    };

    const resultado = validarDatos(entrada, esquema);
    expect(resultado.valido).toBe(true);
    expect(resultado.errores).toHaveLength(0);
  });

  it("rechaza tipos incorrectos", () => {
    const esquema: Esquema = {
      nombre: { tipo: "string", obligatorio: true },
      edad: { tipo: "number", obligatorio: true },
    };

    const entrada = {
      nombre: 123,
      edad: "veinte",
    };

    const resultado = validarDatos(entrada, esquema);
    expect(resultado.valido).toBe(false);
    expect(resultado.errores).toContain('El campo "nombre" debe ser de tipo string, se recibió number');
    expect(resultado.errores).toContain('El campo "edad" debe ser de tipo number, se recibió string');
  });

  it("rechaza valores fuera de rango y email inválido", () => {
    const esquema: Esquema = {
      edad: { tipo: "number", obligatorio: true, min: 18, max: 99 },
      email: { tipo: "string", obligatorio: true, email: true },
    };

    const entrada = {
      edad: 15,
      email: "no-es-email",
    };

    const resultado = validarDatos(entrada, esquema);
    expect(resultado.valido).toBe(false);
    expect(resultado.errores).toContain('El campo "edad" debe ser mayor o igual a 18');
    expect(resultado.errores).toContain('El campo "email" debe ser un email válido');
  });
});