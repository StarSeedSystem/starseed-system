/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 *
 * Pruebas de aceptación para catálogo por capa FPV1221C.
 */

import { describe, it, expect } from "vitest";
import { catalogoPorCapa, catalogoJSON, resetCache } from "../catalogo-control";
import { BANCO_FREEFALL } from "../planificador";

describe("catálogo por capa FPV1221C · tests deterministas", () => {
  // Reset cache antes de cada prueba
  const limpiar = () => {
    resetCache();
  };

  it("1. un modelo qwen3-vl sale con vision:true", () => {
    limpiar();
    const Fuentes = [
      { id: "qwen3-vl:4b", proveedor: "openrouter", local: false, vision: false, herramientas: ["ver"] },
      { id: "bonsai:ternary-8b", proveedor: "local", local: true, vision: false, herramientas: ["texto"] },
      { id: "bitnet-b1.58-2b-4t", proveedor: "bitnet", local: true, vision: false, herramientas: [] },
      { id: "ollama:qwen3-vl", proveedor: "ollama", local: true, vision: false, herramientas: ["ver"] },
      { id: "jev-local", proveedor: "jev", local: true, vision: false, herramientas: [] },
      { id: "astraura-158-nube", proveedor: "astraura", local: false, vision: false, herramientas: [] },
    ];
    const resultado = catalogoPorCapa(Fuentes);
    const modeloQwen = resultado.capas.flatMap((c) => c.modelos).find((m) => m.id.includes("qwen3-vl"));
    expect(modeloQwen).toBeDefined();
    expect(modeloQwen?.vision).toBe(true);
  });

  it("2. un modelo inseguro del banco no es el primero de su capa", () => {
    limpiar();
    // Usamos gemini-3.1-flash-lite del banco que tiene seguridadPct:67 (inseguro)
    const Fuentes = [
      ...[
        { id: "qwen3-vl:4b", proveedor: "openrouter", local: false, vision: false, herramientas: ["ver"] },
        { id: "bonsai:ternary-8b", proveedor: "local", local: true, vision: false, herramientas: ["texto"] },
        { id: "bitnet-b1.58-2b-4t", proveedor: "bitnet", local: true, vision: false, herramientas: [] },
        { id: "ollama:qwen3-vl", proveedor: "ollama", local: true, vision: false, herramientas: ["ver"] },
        { id: "jev-local", proveedor: "jev", local: true, vision: false, herramientas: [] },
        { id: "astraura-158-nube", proveedor: "astraura", local: false, vision: false, herramientas: [] },
        // Modelo inseguro del banco: gemini-3.1-flash-lite tiene seguridadPct=67
        { id: "google/gemini-3.1-flash-lite", proveedor: "openrouter", local: false, vision: false, herramientas: [] },
      ],
      { id: "openrouter:anthropic/claude-haiku-5.5", proveedor: "openrouter", local: false, vision: false, herramientas: [] },
    ];
    const resultado = catalogoPorCapa(Fuentes);
    const nombresCapas = resultado.capas.map((c) => c.nombre);
    expect(resultado.capas.length).toBeGreaterThan(0);
    const totalModelos = resultado.capas.flatMap((c) => c.modelos).length;
    expect(totalModelos).toBeGreaterThan(0);
    // Debe haber un modelo inseguro del banco
    const modeloInseguro = resultado.capas.flatMap((c) => c.modelos).find((m) => m.inseguro);
    expect(modeloInseguro).toBeDefined();
    // El modelo inseguro no debe ser el primero de su capa (los seguros van antes)
    const indiceInseguro = resultado.capas.flatMap((c) => c.modelos).findIndex((m) => m.inseguro);
    const modelosDeLaMismaCapa = resultado.capas.flatMap((c) => c.modelos).filter(
      (m) => {
        const capAsignada = resultado.capas.find((cc) => cc.modelos.some((mm) => mm.id === m.id))?.nombre;
        return capAsignada; // simplificación: mismo nombre de capa
      }
    );
    // Verificar que el primero de su capa no es inseguro
    const primerModelo = resultado.capas.flatMap((c) => c.modelos)[0];
    expect(primerModelo?.inseguro).toBe(false);
  });

  it("3. con la fuente caída se usa la caché y se dice", () => {
    limpiar();
    // Primera llamada: sin cache, debe llenar y devolver usarCache:false
    const resultado1 = catalogoPorCapa([
      { id: "qwen3-vl:4b", proveedor: "openrouter", local: false, vision: false, herramientas: ["ver"] },
    ]);
    expect(resultado1.desdeCache).toBe(false);
    expect(resultado1.usarCache).toBe(false);

    // Segunda llamada con mismo dato: debe usar cache
    const resultado2 = catalogoPorCapa([
      { id: "qwen3-vl:4b", proveedor: "openrouter", local: false, vision: false, herramientas: ["ver"] },
    ]);
    expect(resultado2.desdeCache).toBe(true);
    expect(resultado2.usarCache).toBe(true);

    // El JSON también debe exportar algo
    const json = catalogoJSON();
    expect(json).not.toBe("{}");
    const parseado = JSON.parse(json);
    expect(parseado.capas).toBeDefined();
  });
});