import { describe, expect, it } from "vitest";
import { cargarAjustes, guardarAjustes, cambiarAjuste, restablecerAjustes, resumenAjustes } from "../ajustes-guardados";
import { AJUSTES_ENJAMBRE_POR_DEFECTO } from "../politica";
import type { AlmacenTexto } from "../ajustes-guardados";

class AlmacenMemoria implements AlmacenTexto {
  private datos: Record<string, string> = {};
  leer(k: string): string | null { return this.datos[k] ?? null; }
  escribir(k: string, v: string): void { this.datos[k] = v; }
}

describe("ajustes-guardados", () => {
  it("carga por defecto si no hay nada", () => {
    const a = new AlmacenMemoria();
    expect(cargarAjustes(a)).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
  });

  it("guarda y carga", () => {
    const a = new AlmacenMemoria();
    const ajustes = { ...AJUSTES_ENJAMBRE_POR_DEFECTO, maxSubidas: 10 };
    guardarAjustes(a, ajustes);
    expect(cargarAjustes(a).maxSubidas).toBe(10);
  });

  it("cambia un ajuste", () => {
    const a = new AlmacenMemoria();
    cambiarAjuste(a, "maxSubidas", 5);
    expect(cargarAjustes(a).maxSubidas).toBe(5);
  });

  it("restablece ajustes", () => {
    const a = new AlmacenMemoria();
    cambiarAjuste(a, "maxSubidas", 5);
    restablecerAjustes(a);
    expect(cargarAjustes(a)).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
  });

  it("genera resumen", () => {
    const aj = { ...AJUSTES_ENJAMBRE_POR_DEFECTO, maxSubidas: 12 };
    const resumen = resumenAjustes(aj);
    expect(resumen).toContain("Subida máxima: 12 a la vez");
    expect(resumen).toContain("Sembrar a mis neuronas");
  });

  it("maneja almacén que lanza", () => {
    const a: AlmacenTexto = {
      leer: () => { throw new Error(); },
      escribir: () => { throw new Error(); },
    };
    expect(() => cargarAjustes(a)).not.toThrow();
    expect(cargarAjustes(a)).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
    expect(() => guardarAjustes(a, AJUSTES_ENJAMBRE_POR_DEFECTO)).not.toThrow();
  });
});
