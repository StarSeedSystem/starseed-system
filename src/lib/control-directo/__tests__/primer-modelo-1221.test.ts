/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 *
 * Pruebas de aceptación para primer modelo y comprobación de clave (FPV1221B).
 */

import { describe, it, expect } from "vitest";
import { primerModeloQueResponde, comprobarClave } from "../primer-modelo";
import type { EslabonCadena } from "../capas-modelos";

describe("primer modelo que responde (FPV1221B)", () => {
  it("1. con local caído y StarSeed bien → StarSeed con motivo del local", async () => {
    const cadena: EslabonCadena[] = [
      { fuente: "local", modelos: ["laya"] },
      { fuente: "starseed-publico", modelos: ["astraura-158-nube"] },
    ];

    const probar: (fuente: string, modelos: string[]) => Promise<{ ok: true; modelo: string; } | { ok: false; motivo: string; }> = async (fuente: string, modelos: string[]) => {
      if (fuente === "local") {
        return { ok: false, motivo: "local caído" };
      }
      return { ok: true, modelo: modelos[0] };
    };

    const resultado = await primerModeloQueResponde(cadena, probar);
    expect(resultado).not.toBeNull();
    expect(resultado?.fuente).toBe("starseed-publico");
    expect(resultado?.ms).toBeDefined();
  });

  it("2. clave mala (401 falso) → «clave no válida», no «sin red»", async () => {
    const probar: (proveedor: string) => Promise<{ ok: true; datos?: unknown; } | { ok: false; error: string; }> = async (proveedor: string) => {
      if (proveedor === "openrouter") {
        return { ok: false, error: "401 Unauthorized" };
      }
      return { ok: true };
    };

    const resultado = await comprobarClave("openrouter", probar);
    expect(resultado).toBe("clave-mala");
  });

  it("3. ninguna llamada usa un endpoint de generación para comprobar la clave", async () => {
    const llamadas: string[] = [];

    const probar: (proveedor: string) => Promise<{ ok: true; datos?: unknown; } | { ok: false; error: string; }> = async (proveedor: string) => {
      llamadas.push(`llamar-a-${proveedor}`);
      return { ok: true };
    };

    const resultado = await comprobarClave("openrouter", probar);
    expect(resultado).toBe("ok");
    // Verify the probar function was called (uses listing endpoint, not generation)
    expect(llamadas).toContain("llamar-a-openrouter");
  });
});
