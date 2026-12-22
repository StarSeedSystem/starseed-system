import { describe, expect, it } from "vitest";
import {
  estimarSegundos,
  recomendarMedio,
  textoSugerirCable,
  Candidato,
} from "../recomendar-medio";

describe("estimarSegundos", () => {
  it("calcula el tiempo estimado en segundos", () => {
    expect(estimarSegundos(1_000_000_000, 1_000)).toBe(8);
  });

  it("devuelve mínimo 0.1", () => {
    expect(estimarSegundos(1_000, 1_000_000)).toBe(0.1);
    expect(estimarSegundos(1, 1_000_000)).toBe(0.1);
    expect(estimarSegundos(0, 1_000_000)).toBe(0.1);
  });

  it("devuelve Infinity si mbps es 0 o negativo", () => {
    expect(estimarSegundos(1_000_000, 0)).toBe(Infinity);
    expect(estimarSegundos(1_000_000, -100)).toBe(Infinity);
  });
});

describe("recomendarMedio", () => {
  const candidatos: readonly any[] = [
    { medio: "cable", mbpsEfectivos: 600, disponible: true, medido: true, costoDatos: false },
    { medio: "lan", mbpsEfectivos: 100, disponible: true, medido: true, costoDatos: false },
    { medio: "internet", mbpsEfectivos: 50, disponible: true, medido: true, costoDatos: false },
    { medio: "bluetooth", mbpsEfectivos: 3, disponible: true, medido: true, costoDatos: false },
    { medio: "rele", mbpsEfectivos: 1, disponible: true, medido: true, costoDatos: false },
  ];

  it("elige el medio más rápido", () => {
    const r = recomendarMedio(1_000_000_000, candidatos);
    expect(r).not.toBeNull();
    expect(r!.medio).toBe("cable");
  });

  it("filtra candidatos no disponibles", () => {
    const conDisponible: readonly Candidato[] = [
      { medio: "cable", mbpsEfectivos: 600, disponible: true, medido: true, costoDatos: false },
      { medio: "internet", mbpsEfectivos: 50, disponible: false, medido: true, costoDatos: false },
    ];
    const r = recomendarMedio(1_000_000_000, conDisponible);
    expect(r!.medio).toBe("cable");
  });

  it("excluye costoDatos salvo permitirDatosMoviles", () => {
    const conDatos: readonly Candidato[] = [
      { medio: "internet", mbpsEfectivos: 100, disponible: true, medido: true, costoDatos: true },
      { medio: "lan", mbpsEfectivos: 50, disponible: true, medido: true, costoDatos: false },
    ];
    const r1 = recomendarMedio(1_000_000_000, conDatos);
    expect(r1!.medio).toBe("lan");

    const r2 = recomendarMedio(1_000_000, conDatos, { permitirDatosMoviles: true });
    expect(r2!.medio).toBe("internet");
  });

  it("devuelve null si no hay candidatos disponibles", () => {
    const sinDisponible: readonly Candidato[] = [
      { medio: "internet", mbpsEfectivos: 50, disponible: false, medido: true, costoDatos: false },
    ];
    const r = recomendarMedio(1_000_000_000, sinDisponible);
    expect(r).toBeNull();
  });

  it("prefiere medido sobre no medido en empate", () => {
    const empate: readonly Candidato[] = [
      { medio: "cable", mbpsEfectivos: 600, disponible: true, medido: false, costoDatos: false },
      { medio: "lan", mbpsEfectivos: 600, disponible: true, medido: true, costoDatos: false },
    ];
    const r = recomendarMedio(1_000_000_000, empate);
    expect(r!.medio).toBe("lan");
  });

  it("en empate de medido, prefiere orden cable > lan > internet > rele > bluetooth", () => {
    const empateVelocidad: readonly Candidato[] = [
      { medio: "bluetooth", mbpsEfectivos: 100, disponible: true, medido: true, costoDatos: false },
      { medio: "cable", mbpsEfectivos: 100, disponible: true, medido: true, costoDatos: false },
    ];
    const r = recomendarMedio(1_000_000_000, empateVelocidad);
    expect(r!.medio).toBe("cable");
  });

  it("establece sugerirCable cuando corresponde", () => {
    // 2 GiB = 2 * 1024^3 = 2147483648 bytes
    // Con cable a 600 Mbps: ~28.6 segundos
    // Con Bluetooth a 3 Mbps: ~5726 segundos = 95 minutos, > 120 segundos
    // Cable no disponible, bluetooth es el mejor pero se podría usar cable
    const Grandes: readonly Candidato[] = [
      { medio: "bluetooth", mbpsEfectivos: 3, disponible: true, medido: true, costoDatos: false },
      { medio: "cable", mbpsEfectivos: 600, disponible: false, medido: true, costoDatos: false },
    ];
    const r = recomendarMedio(2_147_483_648, Grandes);
    expect(r!.medio).toBe("bluetooth");
    expect(r!.sugerirCable).toBe(true);
  });

  it("no sugiere cable si el medio elegido ya es cable", () => {
    const conCable: readonly Candidato[] = [
      { medio: "cable", mbpsEfectivos: 600, disponible: true, medido: true, costoDatos: false },
      { medio: "internet", mbpsEfectivos: 50, disponible: true, medido: true, costoDatos: false },
    ];
    const r = recomendarMedio(2_147_483_648, conCable);
    expect(r!.medio).toBe("cable");
    expect(r!.sugerirCable).toBe(false);
  });

  it("genera motivo en español con formato legible de tiempo", () => {
    // 1 GB a 100 Mbps = 80 segundos = 1 minuto
    const r = recomendarMedio(1_000_000_000, [
      { medio: "lan", mbpsEfectivos: 100, disponible: true, medido: true, costoDatos: false },
    ]);
    expect(r!.motivo).toBe("Por la red local: ~1 min.");
  });

  it("genera motivo con segundos para tiempos menores a 1 minuto", () => {
    const r = recomendarMedio(1_000_000, [
      { medio: "cable", mbpsEfectivos: 50, disponible: true, medido: true, costoDatos: false },
    ]);
    // 1 MB a 50 Mbps: (1e6 * 8) / (50 * 1e6) = 0.0016 s, mínimo 0.1 s
    // Pero con 10 MB: (10e6 * 8) / (50 * 1e6) = 1.6 s → ~2 s
    const r2 = recomendarMedio(10_000_000, [
      { medio: "cable", mbpsEfectivos: 50, disponible: true, medido: true, costoDatos: false },
    ]);
    expect(r2!.motivo).toBe("Por cable: ~2 s.");
  });
});

describe("textoSugerirCable", () => {
  it("devuelve el texto cuando sugerirCable es true", () => {
    const r = { medio: "bluetooth" as const, segundos: 5726, motivo: "", sugerirCable: true };
    expect(textoSugerirCable(r)).toBe("Conecta un cable USB o Ethernet entre ambos aparatos para ir más rápido.");
  });

  it("devuelve null cuando sugerirCable es false", () => {
    const r = { medio: "cable" as const, segundos: 30, motivo: "", sugerirCable: false };
    expect(textoSugerirCable(r)).toBeNull();
  });
});