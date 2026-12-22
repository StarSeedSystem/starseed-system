/**
 * PTE1222C · Las neuronas de una cuenta se filtran EN la consulta.
 * Antes se leían 50 neuronas de todas las cuentas y se filtraba después: con más de 50 en
 * total, las de la cuenta podían quedar fuera sin aviso. Supabase se sustituye por una
 * tabla en memoria que aplica `eq` antes que `limit`, igual que PostgREST.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Fila = Record<string, unknown>;

/** Lo que estas dos funciones usan del constructor de consultas de Supabase. */
interface Consulta {
  select: () => Consulta;
  or: () => Consulta;
  eq: (col: string, valor: unknown) => Consulta;
  in: (col: string, valores: unknown[]) => Consulta;
  limit: (n: number) => Consulta;
  update: (c: Fila) => Consulta;
  then: (ok: (r: { data: Fila[]; error: null }) => unknown) => Promise<unknown>;
}

const { tablas } = vi.hoisted(() => ({ tablas: {} as Record<string, Record<string, unknown>[]> }));

vi.mock("@supabase/supabase-js", () => {
  const consulta = (tabla: string) => {
    const filtros: Array<(f: Fila) => boolean> = [];
    let tope = Infinity;
    let cambios: Fila | null = null;
    const resolver = () => {
      const filas = (tablas[tabla] ?? []).filter((f) => filtros.every((pasa) => pasa(f))).slice(0, tope);
      if (cambios) for (const f of filas) Object.assign(f, cambios);
      return { data: structuredClone(filas), error: null };
    };
    const q: Consulta = {
      select: () => q,
      or: () => q,
      eq: (col: string, valor: unknown) => (filtros.push((f) => f[col] === valor), q),
      in: (col: string, valores: unknown[]) => (filtros.push((f) => valores.includes(f[col])), q),
      limit: (n: number) => ((tope = n), q),
      update: (c: Fila) => ((cambios = c), q),
      then: (ok) => Promise.resolve(resolver()).then(ok),
    };
    return q;
  };
  return { createClient: () => ({ from: consulta }) };
});

import { backfillAllHermesNeurons, registerHermioneChatEverywhere } from "../hermione-server";

const neurona = (id: string, owner: string, capabilities: Fila = { hermesInstalled: true }): Fila => ({
  id,
  owner,
  capabilities,
});

const chatsDe = (id: string) =>
  (tablas.neuron_devices.find((f) => f.id === id)?.capabilities as Fila | undefined)?.hermesChats;

beforeEach(() => {
  // 60 neuronas ajenas por delante: más que el tope de 50 de la consulta.
  tablas.neuron_devices = [
    ...Array.from({ length: 60 }, (_, i) => neurona(`ajena-${i}`, "otra-cuenta")),
    neurona("mia-1", "mi-cuenta"),
    neurona("mia-2", "mi-cuenta"),
    neurona("mia-apagada", "mi-cuenta", { hermesInstalled: true, hermioneSync: false }),
    neurona("mia-sin-hermes", "mi-cuenta", {}),
  ];
  tablas.astraura_messages = [
    { chat_id: "c-1", user_id: "mi-cuenta" },
    { chat_id: "c-2", user_id: "mi-cuenta" },
  ];
  tablas.aurora_conversations = [
    { id: "c-1", title: "Huerto" },
    { id: "c-2", title: "Taller" },
  ];
});

const comprobarIntactas = () => {
  for (let i = 0; i < 60; i++) expect(chatsDe(`ajena-${i}`)).toBeUndefined();
  expect(chatsDe("mia-apagada")).toBeUndefined();
  expect(chatsDe("mia-sin-hermes")).toBeUndefined();
};

describe("neuronas de la cuenta con más de 50 neuronas en total", () => {
  it("registerHermioneChatEverywhere llega a todas las de la cuenta y a ninguna ajena", async () => {
    expect(await registerHermioneChatEverywhere("mi-cuenta", "c-1", "Huerto")).toBe(2);
    expect(chatsDe("mia-1")).toEqual({ "c-1": "Huerto" });
    expect(chatsDe("mia-2")).toEqual({ "c-1": "Huerto" });
    comprobarIntactas();
  });

  it("backfillAllHermesNeurons llega a todas las de la cuenta y a ninguna ajena", async () => {
    const todos = { "c-1": "Huerto", "c-2": "Taller" };
    expect(await backfillAllHermesNeurons("mi-cuenta")).toBe(4);
    expect(chatsDe("mia-1")).toEqual(todos);
    expect(chatsDe("mia-2")).toEqual(todos);
    comprobarIntactas();
  });
});
