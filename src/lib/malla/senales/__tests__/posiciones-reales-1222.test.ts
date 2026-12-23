/**
 * RAD1222 · cada aparato donde está de verdad: ubicación compartida por el canal privado de la cuenta, enlaces
 * Bluetooth y de red local abiertos ahora, y sin fiarse de coordenadas viejas o dentro de su margen de error.
 */
import { describe, expect, it } from "vitest";
import { AHORA, aparato } from "@/lib/senales/__fixtures__/vivo";
import { agruparPorAparato } from "@/lib/network/agrupar-por-aparato";
import { colocarAparatos, medidasDeGrupo, type ContextoMedidas } from "../agrupar-aparatos";
import { estimarPosicion, radioDe } from "../posiciones-radar";

const YO = { lat: 19.4326, lon: -99.1332, precisionM: 10, t: AHORA };
const alNorte = (m: number, extra = {}) => ({ lat: YO.lat + m / 111_195, lon: YO.lon, precisionM: 10, t: AHORA, ...extra });
const grupos = agruparPorAparato([aparato("tableta", { label: "Maggaboard" })], { miNeuronaId: "yo", ahora: AHORA }).filter((g) => !g.esYo);
const colocar = (ctx: ContextoMedidas) => colocarAparatos(grupos, undefined, { miGps: YO, ahora: AHORA, ...ctx });

describe("posición real de las neuronas de la cuenta", () => {
  it("la ubicación que comparte por el canal privado la coloca a su distancia y rumbo", () => {
    const { posiciones: [p], centro } = colocar({ posiciones: { tableta: alNorte(500) } });
    expect(p.fuente).toBe("gps");
    expect(p.distanciaM).toBeCloseTo(500, 0);
    expect(p.anguloMedido).toBe(true);
    expect(p.x).toBeCloseTo(centro.x, 0); // al norte = arriba
    expect(p.y).toBeLessThan(centro.y);
  });

  it("sin mi ubicación, la suya no sirve para colocarla y no se inventa", () => {
    const [p] = colocar({ miGps: null, posiciones: { tableta: alNorte(500) } }).posiciones;
    expect(p.fuente).not.toBe("gps");
  });

  it("un enlace Bluetooth o de red local abierto la pone cerca, no en el borde de la red", () => {
    for (const medio of ["ble", "wifi"] as const) {
      const [p] = colocar({ enlacesDirectos: [{ neurona: "tableta", medio, rttMs: 12 }] }).posiciones;
      expect(p.fuente).toBe("red local");
      expect(p.radio).toBeLessThan(radioDe({ fuente: "rssi", distanciaM: 100, rttMs: null, saltos: null }));
      expect(p.detalle).toMatch(/no una medida/);
      expect(p.rttMs).toBe(12);
    }
  });

  it("el enlace P2P por la misma red local de la malla también cuenta; por internet, no", () => {
    const id = grupos[0].antenas[0].senal.id;
    const con = (clase: "p2p-red-local" | "p2p-internet") => medidasDeGrupo(grupos[0], { enlaces: new Map([[id, { latenciaMs: 9, clase }]]) });
    expect(con("p2p-red-local").enlaceLocal).toBe("wifi");
    expect(con("p2p-internet").enlaceLocal).toBeUndefined();
  });

  it("más cerca que el margen de error: manda el enlace directo; sin él, se avisa de que el rumbo no se sabe", () => {
    const pos = { tableta: alNorte(8) };
    expect(colocar({ posiciones: pos, enlacesDirectos: [{ neurona: "tableta", medio: "wifi", rttMs: 5 }] }).posiciones[0].fuente).toBe("red local");
    const [p] = colocar({ posiciones: pos }).posiciones;
    expect(p.fuente).toBe("gps");
    expect(p.anguloMedido).toBe(false);
    expect(p.detalle).toMatch(/rumbo no se sabe/);
  });

  it("una coordenada vieja que contradice a un enlace directo de ahora pierde; una reciente, no", () => {
    const enlacesDirectos = [{ neurona: "tableta", medio: "ble" as const, rttMs: 20 }];
    const vieja = { tableta: alNorte(8000, { t: AHORA - 3_600_000 }) };
    expect(colocar({ posiciones: vieja, enlacesDirectos }).posiciones[0].fuente).toBe("red local");
    expect(colocar({ posiciones: vieja }).posiciones[0].detalle).toMatch(/Última posición conocida, medida hace 1 h/);
    expect(colocar({ posiciones: { tableta: alNorte(8000) }, enlacesDirectos }).posiciones[0].fuente).toBe("gps");
  });

  it("una coordenada de hace más de un día no coloca a nadie", () => {
    expect(colocar({ posiciones: { tableta: alNorte(500, { t: AHORA - 25 * 3_600_000 }) } }).posiciones[0].fuente).not.toBe("gps");
  });

  it("la potencia recibida manda sobre el alcance típico del enlace", () => {
    expect(estimarPosicion({ id: "a", tipoRadio: "ble", rssiDbm: -65, enlaceLocal: "ble" }, {}).fuente).toBe("rssi");
  });
});
