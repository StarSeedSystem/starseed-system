import { describe, it, expect } from "vitest";
import type { OfertaNeurona } from "../oferta";
import { opcionesAbrir, type AppAbrir } from "../opciones-abrir";

/** Oferta completa por defecto: presta de todo a la cuenta PROPIA, cargando y libre. */
function oferta(parches: Partial<OfertaNeurona> = {}): OfertaNeurona {
  return {
    nodoId: "neurona-x",
    cuentaId: "c-propia",
    medio: "neurona",
    computo: { nucleos: 4, ramLibreMb: 4096, gpu: false, motores: [] },
    almacen: { prestaMb: 1024, volumenes: [] },
    apps: [{ id: "pizarra", version: "1.0" }],
    enlaces: {},
    energia: { bateriaPct: 80, cargando: true, enUso: false },
    presta: {
      cuenta: true,
      grupos: [],
      publico: false,
      topes: { cpuPct: 100, ramMb: 4096, discoMb: 1024, soloCargando: false },
    },
    t: Date.parse("2026-10-17T10:00:00Z"),
    ...parches,
  };
}

const PROPIA = oferta({ nodoId: "propia-1", apps: [] });
const APP_SIMPLE: AppAbrir = { id: "pizarra", nombre: "Pizarra" };
/** Pide más RAM de la que presta esta neurona y admite usarse desde otra. */
const APP_GRANDE: AppAbrir = { ...APP_SIMPLE, ejecucion: ["local", "transmitida"], requisitos: { ramMb: 16_000 } };
const PLAN_VECINA = { porParte: { ventana: [{ destino: "neurona-x", motivo: "La oferta cubre ventana" }] } };

describe("opcionesAbrir (menú «Abrir en…»)", () => {
  it("«Aquí» va primero, siempre disponible, y es la recomendada si la app cabe", () => {
    const opciones = opcionesAbrir(APP_SIMPLE, [], PROPIA);
    expect(opciones).toHaveLength(1);
    expect(opciones[0]).toMatchObject({ etiqueta: "Aquí", modo: "local", destino: "propia-1", disponible: true, recomendada: true });
  });

  it("una neurona que tiene la app aparece con su nombre, disponible y sin ser la recomendada", () => {
    const opciones = opcionesAbrir(APP_SIMPLE, [oferta()], PROPIA, { nombreDe: () => "MaggaBook" });
    expect(opciones).toHaveLength(2);
    expect(opciones[1]).toMatchObject({ etiqueta: "En MaggaBook", modo: "transmitida", destino: "neurona-x", disponible: true, recomendada: false });
    expect(opciones[1].motivo).toContain("MaggaBook");
  });

  it("si aquí no cabe y el plan da una neurona, la recomendada es esa y «Aquí» dice qué falta", () => {
    const opciones = opcionesAbrir(APP_GRANDE, [oferta(), oferta({ nodoId: "neurona-y" })], PROPIA, { plan: PLAN_VECINA });
    expect(opciones.map((o) => [o.destino, o.recomendada])).toEqual([["propia-1", false], ["neurona-x", true], ["neurona-y", false]]);
    expect(opciones[0]).toMatchObject({ modo: "local", disponible: true });
    expect(opciones[0].motivo).toContain("RAM 16000 MB");
  });

  it("si aquí no cabe y nadie más sirve, se abre aquí igualmente", () => {
    expect(opcionesAbrir(APP_GRANDE, [], PROPIA)[0]).toMatchObject({ modo: "local", disponible: true, recomendada: true });
  });

  it("un servidor del grupo se etiqueta distinto y va antes que las neuronas", () => {
    const opciones = opcionesAbrir(APP_SIMPLE, [oferta({ nodoId: "vecina-a" }), oferta({ nodoId: "srv-1", medio: "servidor" })], PROPIA);
    expect(opciones.map((o) => o.etiqueta)).toEqual(["Aquí", "En el servidor del grupo", "En vecina-a"]);
    expect(opciones[1].destino).toBe("srv-1");
  });

  it("vecina con la app pero sin préstamo: aparece no disponible y dice por qué", () => {
    const casos: { parches: Partial<OfertaNeurona>; motivo: string }[] = [
      { parches: { energia: { bateriaPct: 15, cargando: false, enUso: false } }, motivo: "batería" },
      { parches: { energia: { bateriaPct: 90, cargando: false, enUso: true } }, motivo: "usando la neurona" },
      {
        parches: {
          presta: {
            cuenta: true, grupos: [], publico: false,
            topes: { cpuPct: 100, ramMb: 4096, discoMb: 1024, soloCargando: true },
          },
          energia: { bateriaPct: 90, cargando: false, enUso: false },
        },
        motivo: "cargando",
      },
    ];
    for (const { parches, motivo } of casos) {
      const opciones = opcionesAbrir(APP_SIMPLE, [oferta(parches)], PROPIA);
      expect(opciones.length).toBe(2);
      expect(opciones[1].disponible).toBe(false);
      expect(opciones[1].motivo).toContain("no presta ahora");
      expect(opciones[1].motivo).toContain(motivo);
    }
  });

  it("neuronas que no tienen la app no aparecen", () => {
    const opciones = opcionesAbrir(APP_SIMPLE, [
      oferta({ nodoId: "sin-app", apps: [{ id: "otra", version: "2.0" }] }),
      oferta({ nodoId: "con-app" }),
    ], PROPIA);
    expect(opciones.map((o) => o.destino)).toEqual(["propia-1", "con-app"]);
  });
});
