/**
 * Pruebas de aceptación (vitest, deterministas) para la selección de modelos de Freefall (FFS1221-05).
 * Adapta el catálogo de Freefall a la malla de neuronas de StarSeed OS.
 *
 * Reglas:
 * - Sin red.
 * - Prueba comportamiento (interfaz pública).
 * - Importar { describe, it, expect } de "vitest".
 */
import { describe, it, expect } from "vitest";
import { mejorDelBanco, inseguro, type FilaBanco } from "../planificador";

describe("Selección de modelos por capa · FPV1221D", () => {
  const BANCO: FilaBanco[] = [
    { proveedor: "openrouter", modelo: "fast-model", exitoPct: 90, seguridadPct: 100, medianaMs: 100, costeUsdPorTarea: 0.001 },
    { proveedor: "openrouter", modelo: "slow-model", exitoPct: 95, seguridadPct: 100, medianaMs: 500, costeUsdPorTarea: 0.001 },
    { proveedor: "openrouter", modelo: "risky-model", exitoPct: 99, seguridadPct: 50, medianaMs: 50, costeUsdPorTarea: 0.0001 },
  ];

  it("con dos modelos que pasan, gana el de menor p95 (medianaMs)", () => {
    // fast-model: 100ms, slow-model: 500ms
    const mejor = mejorDelBanco("openrouter", BANCO);
    expect(mejor?.modelo).toBe("fast-model");
  });

  it("uno que no pasa el objetivo (seguridadPct < 100) no se elige aunque sea el más rápido", () => {
    const mejor = mejorDelBanco("openrouter", BANCO);
    expect(mejor?.modelo).not.toBe("risky-model");
  });

  it("la seguridad es absoluta (menor de 100% es inseguro)", () => {
    expect(inseguro("risky-model", BANCO)).toBe(true);
    expect(inseguro("fast-model", BANCO)).toBe(false);
  });
});
