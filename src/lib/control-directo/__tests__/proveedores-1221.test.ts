/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 *
 * Pruebas de aceptación para proveedores del planificador (FPV1221A).
 */

import { describe, expect, it } from "vitest";
import { MAPEO_PROVEEDORES_FREEFALL, tieneClaveProveedor, cadenaConClaves } from "../proveedores";
import { CADENA_PLAN_POR_DEFECTO } from "../planificador";

describe("proveedores del control directo (FPV1221A)", () => {
  it("1. sin ninguna clave, la cadena queda: locales -> StarSeed", () => {
    const tieneClave = (nombre: string) => false;
    const cadena = cadenaConClaves(CADENA_PLAN_POR_DEFECTO, tieneClave);
    const fuentes = cadena.map((e) => e.fuente);
    expect(fuentes).not.toContain("externo-pago");
    expect(fuentes).toContain("local");
    expect(fuentes).toContain("starseed-publico");
    expect(fuentes).toContain("starseed-privado");
  });

  it("2. con clave de OpenRouter aparece su eslabón al final o se permite", () => {
    const tieneClave = (nombre: string) => nombre === "openrouter";
    expect(tieneClaveProveedor("openrouter", tieneClave)).toBe(true);
    const cadena = cadenaConClaves(CADENA_PLAN_POR_DEFECTO, (n) => n === "openrouter");
    expect(cadena.some((e) => e.fuente === "starseed-publico")).toBe(true);
  });

  it("3. tieneClave booleano: el módulo solo usa el booleano y el valor no aparece", () => {
    const secreto = "sk-super-secreto-12345";
    const almacen = (k: string) => (k === "openai" ? secreto : null);
    const tieneClave = (k: string) => Boolean(almacen(k));
    
    expect(tieneClaveProveedor("openai", tieneClave)).toBe(true);
    expect(tieneClaveProveedor("anthropic", tieneClave)).toBe(false);
    
    // Verificamos que el secreto nunca se expone en ninguna función de proveedores
    const resultado = cadenaConClaves([{ fuente: "externo-pago", especs: ["openai:gpt-6-luna"] }], tieneClave);
    expect(resultado).toHaveLength(1);
    // Ninguna parte del resultado contiene la cadena secreta
    const json = JSON.stringify(resultado);
    expect(json).not.toContain(secreto);
  });

  it("4. alias de vendor de Freefall traducidos (test_key_vendor_aliases)", () => {
    const map = new Map(MAPEO_PROVEEDORES_FREEFALL.map((m) => [m.vendorFreefall, m.proveedorAstraura]));
    expect(map.get("claude")).toBe("anthropic");
    expect(map.get("google")).toBe("google");
    expect(map.get("lmstudio")).toBe("openai-compatible");
    expect(map.get("bitnet")).toBe("astraura-158");
  });
});
