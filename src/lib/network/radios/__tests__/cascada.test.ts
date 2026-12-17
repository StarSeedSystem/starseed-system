import { describe, expect, it } from "vitest";
import {
  aMatriz, añadirFila, azarSemilla, crearCascada, detalleCasilla, ETIQUETA_SIMULACION, FUENTE_SIMULACION, lecturasDeSenales, lecturasSimuladas,
} from "../cascada";
import type { LecturaEspectro } from "../tipos";
import type { SenalEspectro } from "@/lib/senales/espectro/tipos";

const T = 1_800_000_000_000;
const lec = (p: Partial<LecturaEspectro> = {}): LecturaEspectro => ({
  frecuenciaKhz: 2437000, anchoKhz: 20000, potenciaDbm: -55, fuente: "escaneo de prueba", medidoEn: T, origen: "medida", ...p,
});
const cfg = { modo: "real" as const, desdeKhz: 2400000, hastaKhz: 2500000, resolucionKhz: 1000 };

describe("cascada real: solo lo medido", () => {
  it("crea 100 casillas y rechaza rangos o resoluciones inválidos y mapas gigantes", () => {
    expect(crearCascada(cfg)!.frecuenciasKhz).toHaveLength(100);
    expect(crearCascada({ ...cfg, hastaKhz: 100 })).toBeNull();
    expect(crearCascada({ ...cfg, resolucionKhz: 0 })).toBeNull();
    expect(crearCascada({ ...cfg, resolucionKhz: 0.001 })).toBeNull();
    expect(crearCascada({ ...cfg, desdeKhz: NaN })).toBeNull();
  });
  it("pinta la lectura en sus casillas, con el hueco como null y sin interpolar", () => {
    let c = crearCascada(cfg)!;
    c = añadirFila(c, [lec()], T);
    const v = aMatriz(c).valores[0];
    expect(v.filter((x) => x !== null).length).toBeGreaterThan(5);
    expect(v[0]).toBeNull();
    expect(v[99]).toBeNull();
    expect(aMatriz(c).simulada).toBe(false);
    expect(aMatriz(c).etiqueta).toBeNull();
  });
  it("rechaza lo simulado, lo declarado, lo sin fuente, lo sin hora y lo sin potencia, y lo cuenta", () => {
    let c = crearCascada(cfg)!;
    c = añadirFila(c, [lec({ origen: "simulada" }), lec({ origen: "declarada" }), lec({ fuente: "" }), lec({ medidoEn: null }), lec({ potenciaDbm: null })], T);
    expect(c.filas[0].potenciaDbm.every((x) => x === null)).toBe(true);
    expect(c.descartadas.reduce((s, d) => s + d.cantidad, 0)).toBe(5);
  });
  it("fuera de rango se descarta; en el borde se recorta", () => {
    let c = crearCascada(cfg)!;
    c = añadirFila(c, [lec({ frecuenciaKhz: 5000000 }), lec({ frecuenciaKhz: 2400000, anchoKhz: 10000 })], T);
    expect(c.descartadas.some((d) => /fuera del rango/.test(d.motivo))).toBe(true);
    expect(c.filas[0].potenciaDbm[0]).not.toBeNull();
  });
  it("guarda la potencia máxima de cada casilla y su fuente", () => {
    let c = crearCascada(cfg)!;
    c = añadirFila(c, [lec({ potenciaDbm: -80, fuente: "A" }), lec({ potenciaDbm: -40, fuente: "B" })], T);
    const i = c.frecuenciasKhz.findIndex((f) => f >= 2437000);
    expect(c.filas[0].potenciaDbm[i]).toBe(-40);
    expect(detalleCasilla(c, 0, i)).toMatchObject({ potenciaDbm: -40, fuente: "B", t: T, simulada: false });
  });
  it("es inmutable y respeta filasMax descartando lo más viejo", () => {
    const c0 = crearCascada({ ...cfg, filasMax: 3 })!;
    let c = c0;
    for (let k = 0; k < 5; k++) c = añadirFila(c, [lec()], T + k * 1000);
    expect(c0.filas).toHaveLength(0);
    expect(c.filas).toHaveLength(3);
    expect(c.filas[0].t).toBe(T + 2000);
  });
  it("detalleCasilla fuera de rango = null; casilla vacía = sin fuente ni hora", () => {
    const c = añadirFila(crearCascada(cfg)!, [lec()], T);
    expect(detalleCasilla(c, 9, 0)).toBeNull();
    expect(detalleCasilla(c, 0, -1)).toBeNull();
    expect(detalleCasilla(c, 0, 0)).toMatchObject({ potenciaDbm: null, fuente: null, t: null });
  });
});

describe("cascada de simulación: etiquetada y separada", () => {
  const sim = () => crearCascada({ ...cfg, modo: "simulacion" })!;
  it("lleva la etiqueta de simulación y solo admite lecturas simuladas", () => {
    let c = sim();
    expect(c.etiqueta).toBe(ETIQUETA_SIMULACION);
    c = añadirFila(c, [lec()], T);
    expect(c.filas[0].potenciaDbm.every((x) => x === null)).toBe(true);
    expect(c.descartadas[0].motivo).toMatch(/no se mezcla/);
  });
  it("las lecturas generadas son simuladas, con la fuente «SIMULACIÓN», y con la misma semilla salen iguales", () => {
    const c = sim();
    const a = lecturasSimuladas(c, T, 42), b = lecturasSimuladas(c, T, 42), d = lecturasSimuladas(c, T, 43);
    expect(a).toEqual(b);
    expect(a).not.toEqual(d);
    for (const l of a) { expect(l.origen).toBe("simulada"); expect(l.fuente).toBe(FUENTE_SIMULACION); }
    const lleno = añadirFila(c, a, T);
    expect(lleno.filas[0].potenciaDbm.some((x) => x !== null)).toBe(true);
    expect(aMatriz(lleno).simulada).toBe(true);
    expect(detalleCasilla(lleno, 0, lleno.filas[0].potenciaDbm.findIndex((x) => x !== null))!.simulada).toBe(true);
  });
  it("la simulación nunca entra en una cascada real (ni al revés)", () => {
    const real = añadirFila(crearCascada(cfg)!, lecturasSimuladas(sim(), T, 1), T);
    expect(real.filas[0].potenciaDbm.every((x) => x === null)).toBe(true);
  });
  it("el generador de azar es reproducible y está en [0,1)", () => {
    const a = azarSemilla(7), b = azarSemilla(7);
    for (let i = 0; i < 20; i++) { const x = a(); expect(x).toBe(b()); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); }
  });
});

describe("adaptador desde el espectrómetro", () => {
  const senal = (p: Partial<SenalEspectro>): SenalEspectro => ({
    id: "s", medio: "wifi", banda: "2.4", frecuenciaKhz: 2437000, anchoKhz: 20000, fuerzaDbm: -60, calidad: null, origen: "medida",
    capa: "externa", fuente: "escaneo", medidoEn: T, zona: null, compatibles: [], ...p,
  });
  it("conserva fuente, hora y origen y omite señales sin frecuencia o sin fuerza", () => {
    const l = lecturasDeSenales([senal({}), senal({ frecuenciaKhz: null }), senal({ fuerzaDbm: null }), senal({ origen: "declarada" })]);
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ fuente: "escaneo", medidoEn: T, origen: "medida", potenciaDbm: -60 });
    expect(l[1].origen).toBe("declarada");
  });
  it("una señal declarada no se pinta en la cascada real", () => {
    const c = añadirFila(crearCascada(cfg)!, lecturasDeSenales([senal({ origen: "declarada" })]), T);
    expect(c.filas[0].potenciaDbm.every((x) => x === null)).toBe(true);
  });
});
