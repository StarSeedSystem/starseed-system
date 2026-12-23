import { describe, expect, it } from "vitest";
import { comoAbrir } from "../modos-app";
import { appsDeMisNeuronas, idDeApp, ofertasDeMisNeuronas, planDeVentana, type NeuronaDeMalla } from "../ofertas-malla";

const CATALOGO = [{ id: "editor", name: "Editor" }];
const YO = { cuentaId: "c1", miId: "tableta", t: 0 };
const neurona = (id: string, extra: Partial<NeuronaDeMalla> = {}): NeuronaDeMalla => ({
  syncDeviceId: id, nombre: id.toUpperCase(), esEsteDispositivo: false, enlace: { estado: "conectado", latenciaMs: 20 }, ...extra,
});
const catalogos = new Map([["mac", { apps: ["Editor.app", "Final Cut"], nucleos: 8 }], ["linux", { apps: ["Editor"] }], ["tableta", { apps: ["Editor"] }]]);

function montar(neuronas: NeuronaDeMalla[]) {
  const apps = appsDeMisNeuronas(neuronas, catalogos, CATALOGO);
  return { apps, ofertas: ofertasDeMisNeuronas(neuronas, catalogos, apps, YO) };
}

describe("neuronas reales como ofertas del lanzador", () => {
  it("la misma app del catálogo comparte id; otra recibe uno propio", () => {
    expect(idDeApp("Editor.app", CATALOGO)).toBe("editor");
    expect(idDeApp("Final Cut", CATALOGO)).toBe("remota:final cut");
  });

  it("solo cuentan las conectadas que no son este aparato", () => {
    const { apps } = montar([neurona("mac"), neurona("linux", { enlace: { estado: "sin-conexion" } }), neurona("tableta", { esEsteDispositivo: true })]);
    expect(apps.map((a) => [a.id, a.destino, a.neurona])).toEqual([["editor", "mac", "MAC"], ["remota:final cut", "mac", "MAC"]]);
  });

  it("el plan elige la neurona que tiene la app y está cerca de quien la pide", () => {
    const { ofertas } = montar([neurona("mac"), neurona("linux", { enlace: { estado: "conectado", latenciaMs: 900 } })]);
    const plan = planDeVentana("editor", ofertas, YO);
    expect(plan.porParte.ventana.map((v) => v.destino)).toEqual(["mac"]);
    expect(planDeVentana("no-esta", ofertas, YO).porParte.ventana).toEqual([]);
  });

  it("sin latencia medida no se recomienda", () => {
    const { ofertas } = montar([neurona("mac", { enlace: { estado: "conectado" } })]);
    expect(planDeVentana("editor", ofertas, YO).porParte.ventana).toEqual([]);
  });

  it("con ese plan, una app que aquí no cabe se propone transmitida desde la Mac", () => {
    const { ofertas } = montar([neurona("mac")]);
    const aqui = { ...ofertas[0], nodoId: "tableta", apps: [] };
    expect(comoAbrir({ id: "editor", ejecucion: ["local", "transmitida"], requisitos: { ramMb: 16_000 } }, aqui, planDeVentana("editor", ofertas, YO)))
      .toMatchObject({ modo: "transmitida", destino: "mac" });
  });
});
