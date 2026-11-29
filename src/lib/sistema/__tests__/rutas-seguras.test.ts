import { describe, expect, it } from "vitest";
import {
  VIGENCIA_FALLO_MS,
  destinoSeguro,
  marcarRutaFallida,
  registrarRutaVisitada,
  rutasFallidas,
  ultimaRutaBuena,
  type AlmacenRutas,
} from "../rutas-seguras";

function memoria(): AlmacenRutas {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}

describe("SEN1128 · rutas seguras", () => {
  it("«Seguir sin esta página» lleva a la última ruta que no es la caída", () => {
    const alm = memoria();
    registrarRutaVisitada("/mensajes", alm);
    registrarRutaVisitada("/escritorios?x=1", alm);
    registrarRutaVisitada("/senales", alm);
    marcarRutaFallida("/senales", 1000, alm);
    expect(ultimaRutaBuena("/senales", 1000, alm)).toBe("/escritorios");
  });

  it("no ofrece una ruta que también cayó hace poco", () => {
    const alm = memoria();
    registrarRutaVisitada("/dashboard", alm);
    registrarRutaVisitada("/senales", alm);
    marcarRutaFallida("/dashboard", 1000, alm);
    marcarRutaFallida("/senales", 1000, alm);
    expect(ultimaRutaBuena("/senales", 1000, alm)).toBeNull();
  });

  it("si el panel también cae, el destino seguro deja de ser el panel (sin bucle)", () => {
    const alm = memoria();
    expect(destinoSeguro("/senales", 1000, alm)).toBe("/dashboard");
    marcarRutaFallida("/dashboard", 1000, alm);
    expect(destinoSeguro("/dashboard", 1000, alm)).toBe("/escritorios");
    expect(destinoSeguro("/senales", 1000, alm)).toBe("/escritorios");
  });

  it("un fallo viejo caduca y la ruta vuelve a ofrecerse", () => {
    const alm = memoria();
    marcarRutaFallida("/dashboard", 1000, alm);
    expect(rutasFallidas(1000 + VIGENCIA_FALLO_MS + 1, alm).has("/dashboard")).toBe(false);
  });

  it("sin almacenamiento no lanza", () => {
    expect(() => registrarRutaVisitada("/a", null)).not.toThrow();
    expect(ultimaRutaBuena("/a", 1, null)).toBeNull();
    expect(destinoSeguro("/a", 1, null)).toBe("/dashboard");
  });
});
