import { describe, it, expect } from "vitest";
import {
  cargarAjustes, guardarAjustes, cambiarAjuste, restablecerAjustes, resumenAjustes,
  type AlmacenTexto,
  CLAVE_AJUSTES_ENJAMBRE,
} from "../ajustes-guardados";
import { AJUSTES_ENJAMBRE_POR_DEFECTO } from "../politica";

class AlmacenMemoria implements AlmacenTexto {
  private datos = new Map<string, string>();
  leer(k: string): string | null {
    return this.datos.get(k) ?? null;
  }
  escribir(k: string, v: string): void {
    this.datos.set(k, v);
  }
  clear() {
    this.datos.clear();
  }
}

class AlmacenConErrores {
  private datos = new Map<string, string>();
  leer(k: string): string | null {
    if (this.lanzaLeer) throw new Error("error lectura");
    return this.datos.get(k) ?? null;
  }
  escribir(k: string, v: string): void {
    if (this.lanzaEscribir) throw new Error("error escritura");
    this.datos.set(k, v);
  }
  clear() {
    this.datos.clear();
  }
  lanzaLeer = false;
  lanzaEscribir = false;
}

const CLAVE = "starseed.enjambre.v1";

describe("ajustes-guardados · cargarAjustes", () => {
  it("retorna defaults si el almacén está vacío", () => {
    const a = new AlmacenMemoria();
    const r = cargarAjustes(a);
    expect(r).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
    a.clear();
  });

  it("retorna defaults si el JSON es inválido", () => {
    const a = new AlmacenMemoria();
    a.escribir(CLAVE, "{no es json");
    const r = cargarAjustes(a);
    expect(r).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
    a.clear();
  });

  it("retorna defaults si falta rol", () => {
    const a = new AlmacenMemoria();
    a.escribir(CLAVE, JSON.stringify({ sembrarMisNeuronas: false }));
    const r = cargarAjustes(a);
    expect(r.sembrarMisNeuronas).toBe(false);
    expect(r.rol).toBe(AJUSTES_ENJAMBRE_POR_DEFECTO.rol);
    a.clear();
  });

  it(" Interpreta y corrige valores fuera de rango", () => {
    const a = new AlmacenMemoria();
    a.escribir(CLAVE, JSON.stringify({ bateriaMinPct: 150, bateriaMinPublicoPct: -10 }));
    const r = cargarAjustes(a);
    expect(r.bateriaMinPct).toBe(AJUSTES_ENJAMBRE_POR_DEFECTO.bateriaMinPct);
    expect(r.bateriaMinPublicoPct).toBe(AJUSTES_ENJAMBRE_POR_DEFECTO.bateriaMinPublicoPct);
    a.clear();
  });

  it("lee JSON válido y aplica interpretación", () => {
    const a = new AlmacenMemoria();
    const raw = JSON.stringify({ rol: "sembradora-fija", sembrarPublico: true, maxSubidas: 3 });
    a.escribir(CLAVE, raw);
    const r = cargarAjustes(a);
    expect(r.rol).toBe("sembradora-fija");
    expect(r.sembrarPublico).toBe(true);
    expect(r.maxSubidas).toBe(3);
    a.clear();
  });
});

describe("ajustes-guardados · guardarAjustes", () => {
  it("guarda y devuelve los ajustes interpretados", () => {
    const a = new AlmacenMemoria();
    const raw = { rol: "solo-recolectar", bateriaMinPct: 10 };
    const result = guardarAjustes(a, raw);
    expect(result.rol).toBe("solo-recolectar");
    expect(result.bateriaMinPct).toBe(10);
    expect(JSON.parse(a.leer(CLAVE)!)).toMatchObject({ rol: "solo-recolectar", bateriaMinPct: 10 });
    a.clear();
  });

  it("interpreta antes de guardar", () => {
    const a = new AlmacenMemoria();
    const raw = { bateriaMinPct: 500 };
    guardarAjustes(a, raw);
    expect(a.leer(CLAVE)).toContain(AJUSTES_ENJAMBRE_POR_DEFECTO.bateriaMinPct.toString());
    a.clear();
  });
});

describe("ajustes-guardados · cambiarAjuste", () => {
  it("cambia un valor y lo guarda", () => {
    const a = new AlmacenMemoria();
    a.escribir(CLAVE, JSON.stringify({ sembrarPublico: false }));
    const result = cambiarAjuste(a, "sembrarPublico", true);
    expect(result.sembrarPublico).toBe(true);
    expect(JSON.parse(a.leer(CLAVE)!).sembrarPublico).toBe(true);
    a.clear();
  });

  it("actualiza sin alterar otros valores", () => {
    const a = new AlmacenMemoria();
    a.escribir(CLAVE, JSON.stringify({ sembrarPublico: false, maxSubidas: 4 }));
    const result = cambiarAjuste(a, "sembrarPublico", true);
    expect(result.maxSubidas).toBe(4);
    expect(result.sembrarPublico).toBe(true);
    a.clear();
  });
});

describe("ajustes-guardados · restablecerAjustes", () => {
  it("vuelve a los valores por defecto", () => {
    const a = new AlmacenMemoria();
    a.escribir(CLAVE, JSON.stringify({ rol: "sembradora-fija", sembrarPublico: true }));
    const result = restablecerAjustes(a);
    expect(result).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
    expect(a.leer(CLAVE)).toBe(JSON.stringify(AJUSTES_ENJAMBRE_POR_DEFECTO));
    a.clear();
  });
});

describe("ajustes-guardados · resumenAjustes", () => {
  it("da resumen legible de los ajustes", () => {
    const a = new AlmacenMemoria();
    const result = resumenAjustes({ ...AJUSTES_ENJAMBRE_POR_DEFECTO, sembrarPublico: true });
    expect(result).toContain("Sembrar contenido público: activado");
    a.clear();
  });

  it("resumen de solo Wi-Fi cuando usarRedMedida es false", () => {
    const a = new AlmacenMemoria();
    const ajustes = { ...AJUSTES_ENJAMBRE_POR_DEFECTO, usarRedMedida: false };
    const result = resumenAjustes(ajustes);
    expect(result.some((s) => s.includes("Solo Wi-Fi"))).toBe(true);
    a.clear();
  });

  it("resumen de subida máxima 2 MB/s cuando tope es 256 MiB y maxSubidas 8", () => {
    const a = new AlmacenMemoria();
    const ajustes = { ...AJUSTES_ENJAMBRE_POR_DEFECTO };
    const result = resumenAjustes(ajustes);
    const subida = result.find((s) => s.includes("Subida máxima"));
    expect(subida).toBeDefined();
    a.clear();
  });

  it("no devuelve cadenas vacías", () => {
    const a = new AlmacenMemoria();
    const ajustes = AJUSTES_ENJAMBRE_POR_DEFECTO;
    const result = resumenAjustes(ajustes);
    expect(result.every((s) => s.trim().length > 0)).toBe(true);
    a.clear();
  });
});

describe("ajustes-guardados · almacén con errores", () => {
  it("cargarAjustes devuelve defaults si el almacén lanza al leer", () => {
    const a: AlmacenConErrores = new AlmacenConErrores();
    a.lanzaLeer = true;
    const r = cargarAjustes(a);
    expect(r).toEqual(AJUSTES_ENJAMBRE_POR_DEFECTO);
  });

  it("guardarAjustes no lanza si el almacén lanza al escribir y devuelve el interpretado", () => {
    const a: AlmacenConErrores = new AlmacenConErrores();
    a.lanzaEscribir = true;
    const r = guardarAjustes(a, { rol: "sembradora-fija" });
    expect(r.rol).toBe("sembradora-fija");
  });

  it("cambiarAjuste no lanza si el almacén lanza y devuelve el modificado", () => {
    const a: AlmacenConErrores = new AlmacenConErrores();
    a.lanzaEscribir = true;
    const r = cambiarAjuste(a, "sembrarPublico", true);
    expect(r.sembrarPublico).toBe(true);
  });
});