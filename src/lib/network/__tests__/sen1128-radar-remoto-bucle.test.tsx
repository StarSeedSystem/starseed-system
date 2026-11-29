/**
 * SEN1128 · La tableta caía en «Algo no salió como esperábamos» (React #185, «Maximum update depth exceeded») en /senales.
 *
 * Causa: `instantaneaRemota()` (getSnapshot de `useRadarRemoto`) comparaba la lista del almacén en ORDEN DE LLEGADA con
 * la instantánea anterior ORDENADA POR NOMBRE. Con 2+ neuronas cuyo resumen llegó en un orden que no es el alfabético
 * (la tableta oye a Maggabox, Maggabook y Maggaphone por la malla), cada llamada devolvía un array NUEVO: React lo toma
 * como un cambio del almacén, vuelve a pintar de forma síncrona, vuelve a leer otra referencia nueva… y corta a los 50.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { ResumenRadar } from "../radar-por-malla";
import { limpiarRadarRemoto, recibirResumen, useRadarRemoto } from "../radar-remoto-store";

function resumen(neuronId: string, nombre: string, at: number): ResumenRadar {
  return { v: 1, neuronId, nombre, at, senales: [] };
}

let pintados = 0;
function Lector() {
  pintados += 1;
  const lista = useRadarRemoto();
  return <p data-testid="lista">{lista.map((r) => r.nombre).join(",")}</p>;
}

beforeEach(() => {
  limpiarRadarRemoto();
  pintados = 0;
});
afterEach(() => cleanup());

describe("SEN1128 · useRadarRemoto con resúmenes que no llegan en orden alfabético", () => {
  it("la instantánea es la MISMA referencia mientras el almacén no cambia", async () => {
    const ahora = Date.now();
    recibirResumen(resumen("n-phone", "Maggaphone", ahora), "p2p");
    recibirResumen(resumen("n-box", "Maggabox", ahora), "p2p");
    recibirResumen(resumen("n-book", "Maggabook", ahora), "p2p");
    const { getByTestId } = render(<Lector />);
    expect(getByTestId("lista").textContent).toBe("Maggabook,Maggabox,Maggaphone");
    // Sin bucle: unos pocos pintados, no 50.
    expect(pintados).toBeLessThan(5);
  });

  it("montar con datos así no lanza «Maximum update depth exceeded»", () => {
    const ahora = Date.now();
    recibirResumen(resumen("n2", "zeta", ahora), "p2p");
    recibirResumen(resumen("n1", "beta", ahora), "p2p");
    expect(() => render(<Lector />)).not.toThrow();
    expect(pintados).toBeLessThan(5);
  });
});
