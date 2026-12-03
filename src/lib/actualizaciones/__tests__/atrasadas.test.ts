import { describe, it, expect } from "vitest";
import { neuronasAtrasadas, type EstadoNeuronaActualizacion, type VersionesPorCapa } from "../atrasadas";

/** Las seis capas con versión publicada: para los casos que miran varias filas por neurona. */
const ULTIMA_SEIS: VersionesPorCapa = {
  datos: "2026.01.01", interfaz: "2026.01.01", sw: "2026.01.01", servicios: "2026.01.01", modelos: "2026.01.01", nativa: "2026.01.01"
};

/** Neurona con valores por defecto: en línea y sin versiones declaradas. */
const neurona = (extra: Partial<EstadoNeuronaActualizacion> & Pick<EstadoNeuronaActualizacion, "neuronaId" | "nombre">): EstadoNeuronaActualizacion => ({
  online: true, versiones: {}, ...extra
});

/** Los atrasos de una sola neurona. */
const filas = (n: EstadoNeuronaActualizacion, ultima: VersionesPorCapa) => neuronasAtrasadas([n], ultima);

describe("neuronasAtrasadas", () => {
  it("no aparece la neurona al día", () => {
    const atrasos = filas(neurona({ neuronaId: "a1", nombre: "Neuron A", versiones: { datos: "2026.01.01" } }), { datos: "2026.01.01" });
    expect(atrasos).toHaveLength(0);
  });

  it("ignora la capa que `ultima` no publica", () => {
    const { datos: _, ...ultimaSinDatos } = ULTIMA_SEIS;
    const atrasos = filas(neurona({ neuronaId: "a2", nombre: "Neuron B", versiones: { datos: "2025.12.01" } }), ultimaSinDatos);
    expect(atrasos).toHaveLength(5);
    expect(atrasos.some((a) => a.capa === "datos")).toBe(false);
    expect(atrasos.every((a) => a.tiene === null)).toBe(true);
  });

  it("marca la neurona con versión menor y dice qué tiene y qué debería", () => {
    const atrasos = filas(neurona({ neuronaId: "a3", nombre: "Neuron C", versiones: { datos: "2025.12.01" } }), { datos: "2026.01.01" });
    expect(atrasos).toHaveLength(1);
    expect(atrasos[0].neuronaId).toBe("a3");
    expect(atrasos[0].capa).toBe("datos");
    expect(atrasos[0].tiene).toBe("2025.12.01");
    expect(atrasos[0].deberia).toBe("2026.01.01");
  });

  it("cuenta como no declarada la versión ausente", () => {
    const atrasos = filas(neurona({ neuronaId: "a4", nombre: "Neuron D" }), { datos: "2026.01.01" });
    expect(atrasos).toHaveLength(1);
    expect(atrasos[0].tiene).toBeNull();
    expect(atrasos[0].motivo).toBe("sin-motivo");
    expect(atrasos[0].texto).toContain("no declara qué versión tiene");
  });

  it("cuenta como no declarada la versión en blanco", () => {
    const atrasos = filas(neurona({ neuronaId: "a5", nombre: "Neuron E", versiones: { datos: "  " } }), { datos: "2026.01.01" });
    expect(atrasos).toHaveLength(1);
    expect(atrasos[0].tiene).toBeNull();
    expect(atrasos[0].motivo).toBe("sin-motivo");
  });

  it("ignora la versión que va por delante de la última", () => {
    const atrasos = filas(neurona({ neuronaId: "a6", nombre: "Neuron F", versiones: { datos: "2026.02.01", interfaz: "2025.12.01" } }), { datos: "2026.01.01", interfaz: "2026.01.01" });
    expect(atrasos).toHaveLength(1);
    expect(atrasos[0].capa).toBe("interfaz");
  });

  it.each([
    ["fallo", { online: false, fallo: "sin espacio en disco", pospuestaPor: "llamada", manual: true }, "falló"],
    ["offline", { online: false, pospuestaPor: "espera-wifi", manual: true }, "no está en línea"],
    ["espera-wifi", { online: true, pospuestaPor: "espera-wifi", manual: true }, "esperando Wi-Fi"],
    ["pospuesta", { online: true, pospuestaPor: "llamada", manual: true }, "pospuesta por una llamada"],
    ["manual", { online: true, manual: true }, "en manual"]
  ] as [string, Partial<EstadoNeuronaActualizacion>, string][])(
    "prioriza el motivo «%s» sobre los demás",
    (motivo, estado, texto) => {
      const atrasos = filas(neurona({ neuronaId: "p1", nombre: "Neuron P", versiones: { datos: "2025.12.01" }, ...estado }), { datos: "2026.01.01" });
      expect(atrasos).toHaveLength(1);
      expect(atrasos[0].motivo).toBe(motivo);
      expect(atrasos[0].texto).toContain(texto);
    }
  );

  it("mantiene «offline» aunque falte la versión", () => {
    const atrasos = filas(neurona({ neuronaId: "a7", nombre: "Neuron G", online: false }), ULTIMA_SEIS);
    expect(atrasos).toHaveLength(6);
    expect(atrasos.every((a) => a.motivo === "offline")).toBe(true);
  });

  it("el texto dice la neurona, la capa y las dos versiones", () => {
    const atrasos = filas(neurona({ neuronaId: "a8", nombre: "Pixel", versiones: { interfaz: "2025.12.01" } }), { interfaz: "2026.01.01" });
    expect(atrasos[0].texto).toContain("Pixel");
    expect(atrasos[0].texto).toContain("interfaz");
    expect(atrasos[0].texto).toContain("2025.12.01");
    expect(atrasos[0].texto).toContain("2026.01.01");
  });

  it("el texto dice «sin motivo conocido» cuando no hay ninguna señal", () => {
    const atrasos = filas(neurona({ neuronaId: "a9", nombre: "Neuron H", versiones: { interfaz: "2025.12.01" } }), { interfaz: "2026.01.01" });
    expect(atrasos[0].motivo).toBe("sin-motivo");
    expect(atrasos[0].texto).toContain("sin motivo conocido");
  });

  it("ordena por nombre y luego por capa", () => {
    const atrasos = neuronasAtrasadas(
      [neurona({ neuronaId: "a11", nombre: "Neuron B", versiones: { datos: "2025.12.01", interfaz: "2025.12.01" } }), neurona({ neuronaId: "a12", nombre: "Neuron A", versiones: { datos: "2025.12.01" } })],
      { datos: "2026.01.01", interfaz: "2026.01.01" }
    );
    expect(atrasos.map((a) => `${a.nombre}/${a.capa}`)).toEqual(["Neuron A/datos", "Neuron A/interfaz", "Neuron B/datos", "Neuron B/interfaz"]);
  });

  it("desempata por id cuando dos neuronas comparten nombre", () => {
    const atrasos = neuronasAtrasadas(
      [neurona({ neuronaId: "n2", nombre: "Beta", versiones: { datos: "2025.12.01" } }), neurona({ neuronaId: "n1", nombre: "Alpha", versiones: { datos: "2025.12.01" } }), neurona({ neuronaId: "n3", nombre: "Alpha", versiones: { datos: "2025.12.01" } })],
      { datos: "2026.01.01" }
    );
    expect(atrasos.map((a) => a.neuronaId)).toEqual(["n1", "n3", "n2"]);
  });

  it("no hay filas sin neuronas ni si `ultima` no publica ninguna capa", () => {
    expect(neuronasAtrasadas([], { datos: "2026.01.01" })).toHaveLength(0);
    expect(filas(neurona({ neuronaId: "a13", nombre: "Neuron K", versiones: { datos: "2025.12.01" } }), {})).toHaveLength(0);
  });
});
