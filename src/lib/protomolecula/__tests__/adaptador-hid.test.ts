import { describe, expect, it, vi } from "vitest";
import { conectarHid, mapaHidPorDefecto, valorDeByte, type MapaHid } from "../adaptador-hid";
import type { FuenteControl } from "../vinculos-control";

type InformeHid = { idDispositivo: string; idInforme: number; datos: Uint8Array };
type PuertoHid = { alRecibirInforme: (cb: (informe: InformeHid) => void) => () => void };

const puertoFalso = (): { puerto: PuertoHid; emitir: (informe: InformeHid) => void; desconectar: () => void } => {
  const oyentes = new Set<(informe: InformeHid) => void>();
  return {
    puerto: { alRecibirInforme: (cb) => { oyentes.add(cb); return () => void oyentes.delete(cb); } },
    emitir: (informe) => [...oyentes].forEach((f) => f(informe)),
    desconectar: () => oyentes.clear(),
  };
};

const mapaBasico: MapaHid = {
  "controlador-1": [{ byte: 0 }, { byte: 1, invertir: true, min: 10, max: 245 }],
  "controlador-2": [{ byte: 2, min: 0, max: 255 }],
};

describe("valorDeByte: conversión pura de byte a 0..1", () => {
  it("byte 0 → 0, 255 → 1, 128 → ~0.5 con valores por defecto", () => {
    expect(valorDeByte(0, { byte: 0 })).toBe(0);
    expect(valorDeByte(255, { byte: 0 })).toBe(1);
    expect(valorDeByte(128, { byte: 0 })).toBeCloseTo(0.5, 2);
  });
  it("respeta min/max personalizados", () => {
    expect(valorDeByte(10, { byte: 0, min: 10, max: 245 })).toBe(0);
    expect(valorDeByte(245, { byte: 0, min: 10, max: 245 })).toBe(1);
    expect(valorDeByte(127, { byte: 0, min: 10, max: 245 })).toBeCloseTo(0.5, 2);
  });
  it("invertir invierte el resultado", () => {
    expect(valorDeByte(0, { byte: 0, invertir: true })).toBe(1);
    expect(valorDeByte(255, { byte: 0, invertir: true })).toBe(0);
    expect(valorDeByte(128, { byte: 0, invertir: true })).toBeCloseTo(0.5, 2);
  });
  it("recorta a 0..1 aunque el byte se salga del rango configurado", () => {
    expect(valorDeByte(-10, { byte: 0, min: 0, max: 100 })).toBe(0);
    expect(valorDeByte(200, { byte: 0, min: 0, max: 100 })).toBe(1);
  });
});

describe("conectarHid: adapta informes HID a cambios de control", () => {
  it("dispositivo sin mapa se ignora", () => {
    const { puerto, emitir } = puertoFalso();
    const cambios: { fuente: FuenteControl; valor: number }[] = [];
    const des = conectarHid(puerto, (f, v) => cambios.push({ fuente: f, valor: v }), mapaBasico);
    emitir({ idDispositivo: "desconocido", idInforme: 1, datos: new Uint8Array([100]) });
    expect(cambios).toHaveLength(0);
    des();
  });

  it("byte fuera de rango de datos se ignora", () => {
    const { puerto, emitir } = puertoFalso();
    const cambios: { fuente: FuenteControl; valor: number }[] = [];
    const des = conectarHid(puerto, (f, v) => cambios.push({ fuente: f, valor: v }), { "dev": [{ byte: 5 }] });
    emitir({ idDispositivo: "dev", idInforme: 1, datos: new Uint8Array([1, 2, 3]) });
    expect(cambios).toHaveLength(0);
    des();
  });

  it("emite fuente hid con dispositivo y byte, valor normalizado 0..1", () => {
    const { puerto, emitir } = puertoFalso();
    const cambios: { fuente: FuenteControl; valor: number }[] = [];
    const des = conectarHid(puerto, (f, v) => cambios.push({ fuente: f, valor: v }), { "dev": [{ byte: 0 }] });
    emitir({ idDispositivo: "dev", idInforme: 1, datos: new Uint8Array([0]) });
    emitir({ idDispositivo: "dev", idInforme: 2, datos: new Uint8Array([255]) });
    emitir({ idDispositivo: "dev", idInforme: 3, datos: new Uint8Array([128]) });
    expect(cambios).toHaveLength(3);
    expect(cambios[0]).toMatchObject({ fuente: { tipo: "hid", dispositivo: "dev", byte: 0 }, valor: 0 });
    expect(cambios[1]).toMatchObject({ fuente: { tipo: "hid", dispositivo: "dev", byte: 0 }, valor: 1 });
    expect(cambios[2].valor).toBeCloseTo(0.5, 1);
    des();
  });

  it("invertir funciona: 0 → 1, 255 → 0", () => {
    const { puerto, emitir } = puertoFalso();
    const cambios: { fuente: FuenteControl; valor: number }[] = [];
    const des = conectarHid(puerto, (f, v) => cambios.push({ fuente: f, valor: v }), { "dev": [{ byte: 0, invertir: true }] });
    emitir({ idDispositivo: "dev", idInforme: 1, datos: new Uint8Array([0]) });
    emitir({ idDispositivo: "dev", idInforme: 2, datos: new Uint8Array([255]) });
    expect(cambios[0].valor).toBe(1);
    expect(cambios[1].valor).toBe(0);
    des();
  });

  it("min/max personalizados: 10 → 0, 245 → 1", () => {
    const { puerto, emitir } = puertoFalso();
    const cambios: { fuente: FuenteControl; valor: number }[] = [];
    const des = conectarHid(puerto, (f, v) => cambios.push({ fuente: f, valor: v }), { "dev": [{ byte: 0, min: 10, max: 245 }] });
    emitir({ idDispositivo: "dev", idInforme: 1, datos: new Uint8Array([10]) });
    emitir({ idDispositivo: "dev", idInforme: 2, datos: new Uint8Array([245]) });
    expect(cambios[0].valor).toBe(0);
    expect(cambios[1].valor).toBe(1);
    des();
  });

  it("umbral 0.01: cambios menores no emiten", () => {
    const { puerto, emitir } = puertoFalso();
    const cambios: { fuente: FuenteControl; valor: number }[] = [];
    const des = conectarHid(puerto, (f, v) => cambios.push({ fuente: f, valor: v }), { "dev": [{ byte: 0 }] });
    emitir({ idDispositivo: "dev", idInforme: 1, datos: new Uint8Array([100]) });
    emitir({ idDispositivo: "dev", idInforme: 2, datos: new Uint8Array([101]) }); // ~0.004 cambio
    emitir({ idDispositivo: "dev", idInforme: 3, datos: new Uint8Array([105]) }); // ~0.02 cambio
    expect(cambios).toHaveLength(2);
    des();
  });

  it("dos dispositivos distintos no se mezclan", () => {
    const { puerto, emitir } = puertoFalso();
    const cambios: { fuente: FuenteControl; valor: number }[] = [];
    const des = conectarHid(puerto, (f, v) => cambios.push({ fuente: f, valor: v }), {
      "dev1": [{ byte: 0 }],
      "dev2": [{ byte: 0 }],
    });
    emitir({ idDispositivo: "dev1", idInforme: 1, datos: new Uint8Array([100]) });
    emitir({ idDispositivo: "dev2", idInforme: 1, datos: new Uint8Array([200]) });
    expect(cambios).toHaveLength(2);
    expect((cambios[0].fuente as { tipo: "hid"; dispositivo: string }).dispositivo).toBe("dev1");
    expect((cambios[1].fuente as { tipo: "hid"; dispositivo: string }).dispositivo).toBe("dev2");
    des();
  });

  it("desconectar llama a la baja del puerto y no llegan más informes", () => {
    const { puerto, emitir, desconectar } = puertoFalso();
    const cambios: { fuente: FuenteControl; valor: number }[] = [];
    const des = conectarHid(puerto, (f, v) => cambios.push({ fuente: f, valor: v }), { "dev": [{ byte: 0 }] });
    emitir({ idDispositivo: "dev", idInforme: 1, datos: new Uint8Array([100]) });
    des();
    emitir({ idDispositivo: "dev", idInforme: 2, datos: new Uint8Array([200]) });
    expect(cambios).toHaveLength(1);
    // la desconexión del puerto también limpia
    desconectar();
    emitir({ idDispositivo: "dev", idInforme: 3, datos: new Uint8Array([50]) });
    expect(cambios).toHaveLength(1);
  });

  it("múltiples bytes por dispositivo: cada uno emite su propia fuente", () => {
    const { puerto, emitir } = puertoFalso();
    const cambios: { fuente: FuenteControl; valor: number }[] = [];
    const des = conectarHid(puerto, (f, v) => cambios.push({ fuente: f, valor: v }), { "dev": [{ byte: 0 }, { byte: 1 }] });
    emitir({ idDispositivo: "dev", idInforme: 1, datos: new Uint8Array([100, 200]) });
    expect(cambios).toHaveLength(2);
    expect((cambios[0].fuente as { tipo: "hid"; byte: number }).byte).toBe(0);
    expect((cambios[1].fuente as { tipo: "hid"; byte: number }).byte).toBe(1);
    des();
  });

  it("mapaHidPorDefecto está vacío y no lanza", () => {
    expect(mapaHidPorDefecto).toEqual({});
    const { puerto, emitir } = puertoFalso();
    const cambios: { fuente: FuenteControl; valor: number }[] = [];
    const des = conectarHid(puerto, (f, v) => cambios.push({ fuente: f, valor: v }), mapaHidPorDefecto);
    emitir({ idDispositivo: "cualquiera", idInforme: 1, datos: new Uint8Array([100]) });
    expect(cambios).toHaveLength(0);
    des();
  });
});
