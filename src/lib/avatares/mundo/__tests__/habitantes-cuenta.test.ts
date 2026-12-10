/**
 * Lectura de habitantes del mundo con fuentes que no responden: el mundo no puede quedarse
 * «Poblando el mundo…» para siempre. Cada fuente tiene un tope de tiempo y, al agotarse, se
 * sigue con lo que ya se sabe (personalidades locales) y se avisa.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { TIEMPO_MAXIMO_FUENTE_MS, leerHabitantesDeCuenta } from "../habitantes-cuenta";

afterEach(() => {
  vi.useRealTimers();
});

describe("leerHabitantesDeCuenta con una fuente colgada", () => {
  it("no espera sin fin: devuelve las personalidades locales y lo avisa", async () => {
    vi.useFakeTimers();
    const lectura = leerHabitantesDeCuenta({
      personalidades: () => [{ id: "p1", name: "Astra" }],
      entidades: () => new Promise(() => undefined),
      agentesGrupo: () => [],
      botsDeEntidad: async () => [],
      cuentaId: async () => "u1",
    });
    await vi.advanceTimersByTimeAsync(TIEMPO_MAXIMO_FUENTE_MS + 50);
    const r = await lectura;
    expect(r.agentes.some((a) => a.idOrigen === "p1")).toBe(true);
    expect(r.avisos.join(" ")).toMatch(/tardó demasiado|no se pudieron leer tus grupos y páginas/i);
  });
});
