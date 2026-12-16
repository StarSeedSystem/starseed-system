import { describe, expect, it } from "vitest";
import { AJUSTES_ENJAMBRE_POR_DEFECTO, CLAVE_AJUSTES_ENJAMBRE } from "../politica";
import { cambiarAjuste, cargarAjustes, guardarAjustes, restablecerAjustes, resumenAjustes, type AlmacenTexto } from "../ajustes-guardados";

class AlmacenMemoria implements AlmacenTexto {
  private readonly datos = new Map<string, string>();

  leer(clave: string): string | null {
    return this.datos.get(clave) ?? null;
  }

  escribir(clave: string, valor: string): void {
    this.datos.set(clave, valor);
  }
}

describe("ajustes guardados del enjambre", () => {
  it("sin ajustes guardados devuelve los valores por defecto", () => {
    expect(cargarAjustes(new AlmacenMemoria())).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
  });

  it("guarda los ajustes corregidos y los recupera sin cambios", () => {
    const almacen = new AlmacenMemoria();
    const guardados = guardarAjustes(almacen, {
      ...AJUSTES_ENJAMBRE_POR_DEFECTO,
      rol: "sembradora-ocasional",
      bateriaMinPct: 500,
      maxSubidas: 3,
    });

    expect(guardados.rol).toBe("sembradora-ocasional");
    expect(guardados.bateriaMinPct).toBe(20);
    expect(guardados.maxSubidas).toBe(3);
    expect(cargarAjustes(almacen)).toEqual(guardados);
  });

  it("cambia un ajuste, lo guarda y corrige valores fuera de rango", () => {
    const almacen = new AlmacenMemoria();
    guardarAjustes(almacen, AJUSTES_ENJAMBRE_POR_DEFECTO);

    const cambiado = cambiarAjuste(almacen, "rol", "sembradora-ocasional");
    expect(cambiado.rol).toBe("sembradora-ocasional");
    expect(cargarAjustes(almacen).rol).toBe("sembradora-ocasional");

    const corregido = cambiarAjuste(almacen, "bateriaMinPct", 500);
    expect(corregido.bateriaMinPct).toBe(20);
    expect(cargarAjustes(almacen).bateriaMinPct).toBe(20);
  });

  it("restablece los ajustes y vuelve a guardar los valores por defecto", () => {
    const almacen = new AlmacenMemoria();
    guardarAjustes(almacen, { ...AJUSTES_ENJAMBRE_POR_DEFECTO, rol: "solo-recolectar" });

    const restablecidos = restablecerAjustes(almacen);
    expect(restablecidos).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
    expect(cargarAjustes(almacen)).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
  });

  it("resume los ajustes reales en frases legibles y sin vacíos", () => {
    const resumen = resumenAjustes({
      ...AJUSTES_ENJAMBRE_POR_DEFECTO,
      rol: "sembradora-ocasional",
      usarRedMedida: true,
      horarioPublico: { desdeH: 8, hastaH: 20 },
    });

    expect(resumen.length).toBeGreaterThan(0);
    expect(resumen.every((frase) => frase.trim().length > 0)).toBe(true);
    expect(resumen.join(" ")).toContain("Sembradora ocasional");
    expect(resumen.join(" ")).toContain("datos medidos");
    expect(resumen.join(" ")).toContain("08:00");
  });

  it("un JSON inválido o un almacén roto devuelve los valores por defecto", () => {
    const invalido = new AlmacenMemoria();
    invalido.escribir(CLAVE_AJUSTES_ENJAMBRE, "{ roto");
    expect(cargarAjustes(invalido)).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);

    const roto: AlmacenTexto = {
      leer: () => { throw new Error("almacén roto"); },
      escribir: () => { throw new Error("almacén roto"); },
    };
    expect(cargarAjustes(roto)).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
    expect(() => guardarAjustes(roto, AJUSTES_ENJAMBRE_POR_DEFECTO)).not.toThrow();
    expect(guardarAjustes(roto, AJUSTES_ENJAMBRE_POR_DEFECTO)).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
  });
});
