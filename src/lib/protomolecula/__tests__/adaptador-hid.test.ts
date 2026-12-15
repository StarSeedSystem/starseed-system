import { describe, expect, it } from "vitest";
import { conectarHid, mapaHidPorDefecto, valorDeByte, type InformeHid, type MapaHid } from "../adaptador-hid";

/* NO hay dispositivo HID real: el puerto se simula aquí, como el acceso MIDI en adaptador-midi.test.ts. */
type Oyente = (informe: InformeHid) => void;
const puertoSimulado = () => {
  const oyentes = new Set<Oyente>();
  let bajas = 0;
  return {
    oyentes,
    bajas: () => bajas,
    enviar: (idDispositivo: string, datos: number[], idInforme = 1) =>
      oyentes.forEach((f) => f({ idDispositivo, idInforme, datos: Uint8Array.from(datos) })),
    alRecibirInforme: (cb: Oyente) => {
      oyentes.add(cb);
      return () => {
        oyentes.delete(cb);
        bajas++;
      };
    },
  };
};

describe("valorDeByte: byte crudo → 0..1", () => {
  it("255 → 1, 0 → 0, 128 → ≈0,5, con min 0 y max 255 por omisión y recorte fuera de rango", () => {
    expect(valorDeByte(255, {})).toBe(1);
    expect(valorDeByte(0, {})).toBe(0);
    expect(valorDeByte(128, {})).toBeCloseTo(0.5, 2);
    expect(valorDeByte(300, {})).toBe(1);
    expect(valorDeByte(-5, {})).toBe(0);
  });
  it("min y max propios, invertir y configuración degenerada sin NaN", () => {
    expect(valorDeByte(100, { min: 50, max: 150 })).toBeCloseTo(0.5, 9);
    expect(valorDeByte(255, { invertir: true })).toBe(0);
    expect(valorDeByte(0, { invertir: true })).toBe(1);
    expect(valorDeByte(128, { invertir: true })).toBeCloseTo(0.5, 2);
    expect(valorDeByte(10, { min: 100, max: 100 })).toBe(0);
  });
});

describe("conectarHid", () => {
  it("normaliza cada informe con el mapa de su dispositivo y emite fuente hid", () => {
    const p = puertoSimulado();
    const mapa: MapaHid = { "ped-1": [{ byte: 3 }, { byte: 5, invertir: true }] };
    const vistas: Array<[string, number, number]> = [];
    conectarHid(p, (fuente, valor) => {
      if (fuente.tipo === "hid") vistas.push([fuente.dispositivo, fuente.byte, valor]);
    }, mapa);
    p.enviar("ped-1", [0, 0, 0, 255, 0, 0]);
    p.enviar("ped-1", [0, 0, 0, 0, 0, 255]);
    expect(vistas).toEqual([
      ["ped-1", 3, 1],
      ["ped-1", 5, 1],
      ["ped-1", 3, 0],
      ["ped-1", 5, 0],
    ]);
  });
  it("un cambio de 0,01 o menos respecto al último emitido no emite", () => {
    const p = puertoSimulado();
    const vistas: number[] = [];
    conectarHid(p, (_f, v) => vistas.push(v), { d: [{ byte: 0 }] });
    p.enviar("d", [128]);
    p.enviar("d", [130]);
    p.enviar("d", [131]);
    expect(vistas.map((v) => Number(v.toFixed(4)))).toEqual([0.502, 0.5137]);
  });
  it("dispositivo sin mapa y byte fuera de datos: no emite ni lanza", () => {
    const p = puertoSimulado();
    const vistas: number[] = [];
    conectarHid(p, (_f, v) => vistas.push(v), { d: [{ byte: 2 }, { byte: -1 }, { byte: 1.5 }] });
    expect(() => p.enviar("otro", [255, 255, 255])).not.toThrow();
    expect(() => p.enviar("d", [255])).not.toThrow();
    expect(() => p.enviar("d", [0, 0, 128])).not.toThrow();
    expect(vistas).toHaveLength(1);
    expect(vistas[0]).toBeCloseTo(0.5, 2);
  });
  it("desconectar llama a la baja del puerto y ya no se escucha nada", () => {
    const p = puertoSimulado();
    const desconectar = conectarHid(p, () => {}, { d: [{ byte: 0 }] });
    expect(p.oyentes.size).toBe(1);
    desconectar();
    expect(p.bajas()).toBe(1);
    expect(p.oyentes.size).toBe(0);
    expect(() => p.enviar("d", [255])).not.toThrow();
  });
  it("dos dispositivos distintos llevan su propio estado y no se mezclan", () => {
    const p = puertoSimulado();
    const mapa: MapaHid = { a: [{ byte: 0 }], b: [{ byte: 0 }] };
    const vistas: Array<[string, number]> = [];
    conectarHid(p, (fuente, valor) => {
      if (fuente.tipo === "hid") vistas.push([fuente.dispositivo, valor]);
    }, mapa);
    p.enviar("a", [128]);
    p.enviar("b", [255]);
    p.enviar("a", [129]);
    p.enviar("b", [254]);
    expect(vistas.map(([d, v]) => [d, Number(v.toFixed(4))])).toEqual([["a", 0.502], ["b", 1]]);
  });
  it("mapaHidPorDefecto está vacío y con él no se emite nada", () => {
    expect(mapaHidPorDefecto).toEqual({});
    const p = puertoSimulado();
    const vistas: number[] = [];
    conectarHid(p, (_f, v) => vistas.push(v));
    p.enviar("cualquiera", [255]);
    expect(vistas).toEqual([]);
  });
});
