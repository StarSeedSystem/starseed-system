/**
 * elector-caminos · pruebas de las funciones PÚREAS del elector único de caminos (MAL1201A).
 * Transportes SIMULADOS (solo datos): sin red, sin DOM, sin `node:*`, sin `route.ts`.
 * `globals` está en false: se importan describe/it/expect de "vitest".
 */

import { describe, it, expect } from "vitest";
import {
  planificar,
  reevaluar,
  elegirCarril,
  ordenarCarriles,
  esDirecto,
  criterioDe,
  repartirEnCarriles,
  PERMANENCIA_MS,
  type MetricasCarril,
  type PlanCaminos,
  type FuncionCamino,
} from "../elector-caminos";

const m = (lana: MetricasCarril["lana"], latenciaMs: number | null, kbps: number | null, perdida: number | null = null): MetricasCarril => ({
  lana,
  latenciaMs,
  kbps,
  perdida,
});

const asign = (plan: PlanCaminos, f: FuncionCamino) => plan.asignaciones.find((a) => a.funcion === f)!;
const primera = (plan: PlanCaminos, f: FuncionCamino) => asign(plan, f).lanas[0] ?? null;

describe("elector-caminos · principios puros", () => {
  it("esDirecto: lan-tcp es el router; el resto, directos", () => {
    expect(esDirecto("lan-tcp")).toBe(false);
    for (const l of ["awdl", "wifi-aware", "wifi-direct", "ble-l2cap", "ble-gatt"] as const) expect(esDirecto(l)).toBe(true);
  });

  it("criterioDe: entrada/órdenes/voz/apps por latencia; vídeo/archivo/internet por caudal", () => {
    for (const f of ["entrada", "ordenes", "voz", "apps"] as const) expect(criterioDe(f)).toBe("latencia");
    for (const f of ["video", "archivo", "internet"] as const) expect(criterioDe(f)).toBe("caudal");
  });

  it("ordenarCarriles: menor latencia primero; sin medir al final", () => {
    const o = ordenarCarriles([m("lan-tcp", 45, 20000), m("wifi-direct", 12, 18000), m("ble-gatt", null, 120)], "latencia");
    expect(o.map((x) => x.lana)).toEqual(["wifi-direct", "lan-tcp", "ble-gatt"]);
  });
});

describe("directo gana cuando es más rápido", () => {
  it("entrada y órdenes van por el carril directo de menor latencia", () => {
    const plan = planificar([m("wifi-direct", 12, 18000), m("lan-tcp", 45, 20000)], { ahora: 0 });
    expect(primera(plan, "entrada")).toBe("wifi-direct");
    expect(primera(plan, "ordenes")).toBe("wifi-direct");
    expect(asign(plan, "entrada").via).toBe("directo");
    expect(asign(plan, "entrada").motivo).toContain("12 ms");
  });
});

describe("el router gana y lo dice cuando es mucho mejor", () => {
  it("si el router es CLARAMENTE mejor en latencia, gana y el registro lo anota", () => {
    const plan1 = planificar([m("ble-gatt", 30, 120), m("lan-tcp", 200, 20000)], { ahora: 0 });
    expect(primera(plan1, "ordenes")).toBe("ble-gatt");
    const plan2 = reevaluar(plan1, [m("ble-gatt", 80, 120), m("lan-tcp", 10, 20000)], { ahora: PERMANENCIA_MS + 1 });
    expect(primera(plan2, "ordenes")).toBe("lan-tcp");
    expect(asign(plan2, "ordenes").via).toBe("router");
    const cambio = plan2.registro.cambios.find((c) => c.funcion === "ordenes");
    expect(cambio?.causa).toBe("router-gana-claro");
    expect(cambio?.de).toBe("ble-gatt");
    expect(cambio?.a).toBe("lan-tcp");
  });
});

describe("preferir lo directo: el router no gana por poco", () => {
  it("si el router mejora solo 10 ms (<15), se queda el directo", () => {
    const plan1 = planificar([m("ble-gatt", 30, 120), m("lan-tcp", 200, 20000)], { ahora: 0 });
    const plan2 = reevaluar(plan1, [m("ble-gatt", 30, 120), m("lan-tcp", 20, 20000)], { ahora: PERMANENCIA_MS + 1 });
    expect(primera(plan2, "ordenes")).toBe("ble-gatt");
    expect(plan2.registro.cambios.find((c) => c.funcion === "ordenes")).toBeUndefined();
  });

  it("elegirCarril respeta la permanencia: no cambia antes de PERMANENCIA_MS", () => {
    const metricas = [m("wifi-direct", 12, 18000), m("lan-tcp", 45, 20000)];
    const r = elegirCarril(metricas, "latencia", { lana: "lan-tcp", desde: 0 }, PERMANENCIA_MS - 1);
    expect(r.lana).toBe("lan-tcp");
    expect(r.cambia).toBe(false);
  });
});

describe("un carril que cae no corta la sesión", () => {
  it("reevaluar salta el carril caído y sigue con el siguiente directo", () => {
    const metricas = [m("wifi-direct", 12, 18000), m("ble-l2cap", 30, 2000), m("lan-tcp", 45, 20000)];
    const plan1 = planificar(metricas, { ahora: 0 });
    expect(primera(plan1, "ordenes")).toBe("wifi-direct");
    const plan2 = reevaluar(plan1, metricas, { ahora: PERMANENCIA_MS + 1, caidas: new Set(["wifi-direct"]) });
    expect(primera(plan2, "ordenes")).toBe("ble-l2cap");
    expect(plan2.asignaciones.length).toBeGreaterThan(0);
    expect(plan2.registro.cambios.find((c) => c.funcion === "ordenes")?.causa).toBe("anterior-caido");
  });

  it("sin ningún carril vivo devuelve un plan válido (no lanza)", () => {
    const plan = planificar([m("wifi-direct", 12, 18000)], { ahora: 0, caidas: ["wifi-direct"] });
    expect(plan.asignaciones.every((a) => a.lanas.length === 0)).toBe(true);
    expect(plan.registro.anunciadas).toEqual(["wifi-direct"]);
  });
});

describe("fragmentado por dos carriles reensambla bien", () => {
  it("vídeo se trocea por dos carriles directos y los trozos reensamblan el original", () => {
    const plan = planificar([m("awdl", 8, 4000), m("wifi-direct", 12, 4000)], { ahora: 0 });
    const video = asign(plan, "video");
    expect(video.fragmentado).toBe(true);
    expect(video.lanas.length).toBe(2);
    expect(new Set(video.lanas)).toEqual(new Set(["awdl", "wifi-direct"]));

    const bytes = 1000;
    const tam = 100;
    const { trozos, porCarril } = repartirEnCarriles(bytes, tam, video.reparto);
    expect(trozos).toBe(10);
    const suma = Object.values(porCarril).reduce((s, n) => s + n, 0);
    expect(suma).toBe(trozos);

    const original = Array.from({ length: bytes }, (_, i) => i % 251);
    const trozosArr = Array.from({ length: trozos }, (_, i) => ({ i, data: original.slice(i * tam, (i + 1) * tam) }));
    const carriles = Object.keys(porCarril);
    const buzones: Record<string, typeof trozosArr> = {};
    for (const c of carriles) buzones[c] = [];
    let k = 0;
    for (const c of carriles) for (let n = 0; n < porCarril[c]; n++) buzones[c].push(trozosArr[k++]);
    const reensamblado = carriles.flatMap((c) => buzones[c]).sort((a, b) => a.i - b.i).flatMap((x) => x.data);
    expect(reensamblado).toEqual(original);
  });
});

describe("registro honesto de la sesión", () => {
  it("deja anunciados, medidos y asignaciones de todas las funciones", () => {
    const plan = planificar([m("awdl", 8, 18000), m("lan-tcp", 45, 20000)], {
      ahora: 0,
      pareja: ["mac", "maggabox"],
      anunciadas: ["lan-tcp", "awdl", "ble-l2cap"],
    });
    expect(plan.registro.pareja).toEqual(["mac", "maggabox"]);
    expect(plan.registro.anunciadas).toEqual(["awdl", "ble-l2cap", "lan-tcp"]);
    expect(plan.registro.medidos.map((x) => x.lana)).toEqual(["awdl", "lan-tcp"]);
    expect(plan.registro.asignaciones.length).toBe(7);
    expect(plan.registro.cambios).toEqual([]);
  });
});