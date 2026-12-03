import { describe, it, expect } from "vitest";
import { validarEstructura } from "../validar-structura";

describe("validarEstructura", () => {
  it("debe devolver válido=true para un objeto con todas las claves y tipos correctos", () => {
    const objeto = { nombre: "Ana", edad: 30, activo: true };
    const esquema = {
      requeridas: ["nombre", "edad", "activo"],
      tipos: { nombre: "string", edad: "number", activo: "boolean" },
    };
    const resultado = validarEstructura(objeto, esquema);
    expect(resultado.valido).toBe(true);
    expect(resultado.errores).toEqual([]);
  });

  it("debe devolver errores cuando falta una clave requerida", () => {
    const objeto = { nombre: "Ana" };
    const esquema = {
      requeridas: ["nombre", "edad", "activo"],
      tipos: { nombre: "string", edad: "number", activo: "boolean" },
    };
    const resultado = validarEstructura(objeto, esquema);
    expect(resultado.valido).toBe(false);
    expect(resultado.errores).toContain("Falta la clave requerida: edad");
    expect(resultado.errores).toContain("Falta la clave requerida: activo");
  });

  it("debe devolver errores cuando el tipo de dato es incorrecto", () => {
    const objeto = { edad: "treinta", activo: true };
    const esquema = {
      requeridas: ["edad", "activo"],
      tipos: { edad: "number", activo: "boolean" },
    };
    const resultado = validarEstructura(objeto, esquema);
    expect(resultado.valido).toBe(false);
    expect(resultado.errores).toContain('Tipo incorrecto para "edad": esperado "number", got "string"');
  });
});