/**
 * PTE1222B · Quién puede escribir en una neurona por las rutas de Hermione.
 * Sesión de la cuenta dueña, o firma del puente local, que solo vale para SU neurona.
 * Cubre sync-capabilities y la acción { neuronId } de sync-chats, que comparten la firma.
 * Supabase se sustituye por tablas en memoria: se comprueba qué filas cambian de verdad.
 */
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CABECERA_FIRMA_PUENTE,
  CABECERA_NEURONA,
  CABECERA_T,
  firmarPuente,
} from "@/lib/neurons/firma-puente";

type Fila = Record<string, unknown>;
type Respuesta<T> = { data: T; error: { message: string } | null };

/** Lo que estas rutas usan del constructor de consultas de Supabase. */
interface Consulta {
  select: () => Consulta;
  or: () => Consulta;
  eq: (col: string, valor: unknown) => Consulta;
  in: (col: string, valores: unknown[]) => Consulta;
  limit: (n: number) => Consulta;
  update: (c: Fila) => Consulta;
  maybeSingle: () => Promise<Respuesta<Fila | null>>;
  then: (ok: (r: Respuesta<Fila[]>) => unknown) => Promise<unknown>;
}

const { tablas, estado, getUser } = vi.hoisted(() => ({
  tablas: {} as Record<string, Record<string, unknown>[]>,
  estado: { averiada: false },
  getUser: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => {
  const consulta = (tabla: string) => {
    const filtros: Array<(f: Fila) => boolean> = [];
    let tope = Infinity;
    let cambios: Fila | null = null;
    const resolver = (): Respuesta<Fila[]> => {
      if (estado.averiada) return { data: [], error: { message: "sin conexión" } };
      const filas = (tablas[tabla] ?? []).filter((f) => filtros.every((pasa) => pasa(f))).slice(0, tope);
      if (cambios) for (const f of filas) Object.assign(f, cambios);
      return { data: structuredClone(filas), error: null };
    };
    const q: Consulta = {
      select: () => q,
      or: () => q,
      eq: (col, valor) => (filtros.push((f) => f[col] === valor), q),
      in: (col, valores) => (filtros.push((f) => valores.includes(f[col])), q),
      limit: (n) => ((tope = n), q),
      update: (c) => ((cambios = c), q),
      maybeSingle: async () => {
        const { data, error } = resolver();
        return { data: data[0] ?? null, error };
      },
      then: (ok) => Promise.resolve(resolver()).then(ok),
    };
    return q;
  };
  return { createClient: () => ({ from: consulta }) };
});

vi.mock("@/utils/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));

import { POST as postCapacidades } from "../route";
import { POST as postChats } from "../../sync-chats/route";

const CAPACIDADES = "/api/neurons/hermione/sync-capabilities";
const CHATS = "/api/neurons/hermione/sync-chats";

let secreto = "";

const pedir = (ruta: string, cuerpo: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost${ruta}`, {
    method: "POST",
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    headers: { "Content-Type": "application/json", ...headers },
  });

/** Petición firmada por `neuronId`, como la manda el puente local. */
const pedirFirmada = (ruta: string, neuronId: string, cuerpo: unknown, haceS = 0) => {
  const t = Math.floor(Date.now() / 1000) - haceS;
  const texto = cuerpo === undefined ? "" : JSON.stringify(cuerpo);
  return pedir(ruta, cuerpo, {
    [CABECERA_NEURONA]: neuronId,
    [CABECERA_T]: String(t),
    [CABECERA_FIRMA_PUENTE]: firmarPuente({ neuronId, ruta, cuerpo: texto, t }, secreto),
  });
};

const conSesion = (id: string) => getUser.mockResolvedValue({ data: { user: { id } }, error: null });

const capacidadesDe = (id: string) =>
  (tablas.neuron_devices.find((f) => f.id === id)?.capabilities ?? {}) as Fila;
/** Neuronas que tienen escrita esa clave en sus capacidades. */
const neuronasCon = (clave: string) =>
  tablas.neuron_devices.map((f) => String(f.id)).filter((id) => capacidadesDe(id)[clave]);

const neurona = (id: string, owner: string, capabilities: Fila = { hermesInstalled: true }): Fila => ({
  id,
  owner,
  capabilities,
});

beforeEach(() => {
  secreto = randomBytes(32).toString("hex");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:54321");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", secreto);
  estado.averiada = false;
  getUser.mockReset().mockResolvedValue({ data: { user: null }, error: null });
  tablas.neuron_devices = [
    // Más neuronas ajenas que el tope de la consulta, por delante de las propias.
    ...Array.from({ length: 60 }, (_, i) => neurona(`ajena-${i}`, "otra-cuenta")),
    neurona("mia-1", "mi-cuenta"),
    neurona("mia-2", "mi-cuenta", { servesPersonalities: ["hermione"] }),
    neurona("mia-sin-hermes", "mi-cuenta", {}),
  ];
  tablas.astraura_messages = [
    { chat_id: "c-1", user_id: "mi-cuenta" },
    { chat_id: "c-ajeno", user_id: "otra-cuenta" },
  ];
  tablas.aurora_conversations = [
    { id: "c-1", title: "Huerto" },
    { id: "c-ajeno", title: "Privado" },
  ];
});

afterEach(() => vi.unstubAllEnvs());

describe("sync-capabilities", () => {
  const conCapacidades = () => neuronasCon("hermesCapabilities");

  it("sin sesión ni firma responde 401 y no escribe", async () => {
    expect((await postCapacidades(pedir(CAPACIDADES, { neuronId: "mia-1" }))).status).toBe(401);
    expect((await postCapacidades(pedir(CAPACIDADES, undefined))).status).toBe(401);
    expect(conCapacidades()).toEqual([]);
  });

  it("con sesión escribe en una neurona propia y responde 403 con una ajena o inexistente", async () => {
    conSesion("mi-cuenta");
    const r = await postCapacidades(pedir(CAPACIDADES, { neuronId: "mia-1" }));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, updated: 1 });
    expect((await postCapacidades(pedir(CAPACIDADES, { neuronId: "ajena-0" }))).status).toBe(403);
    expect((await postCapacidades(pedir(CAPACIDADES, { neuronId: "no-existe" }))).status).toBe(403);
    expect(conCapacidades()).toEqual(["mia-1"]);
  });

  it("con sesión y sin neuronId llega a todas las propias con Hermes y a ninguna ajena", async () => {
    conSesion("mi-cuenta");
    const r = await postCapacidades(pedir(CAPACIDADES, undefined));
    expect(await r.json()).toEqual({ ok: true, updated: 2 });
    expect(conCapacidades()).toEqual(["mia-1", "mia-2"]);
  });

  it("acepta la sesión por Bearer", async () => {
    getUser.mockImplementation(async (token?: string) => ({
      data: { user: token === "vale" ? { id: "mi-cuenta" } : null },
      error: null,
    }));
    const pedirCon = (token: string) =>
      postCapacidades(pedir(CAPACIDADES, { neuronId: "mia-1" }, { Authorization: `Bearer ${token}` }));
    expect((await pedirCon("no-vale")).status).toBe(401);
    expect((await pedirCon("vale")).status).toBe(200);
  });

  it("la firma escribe en la neurona que firma", async () => {
    const r = await postCapacidades(pedirFirmada(CAPACIDADES, "mia-1", { neuronId: "mia-1" }));
    expect(await r.json()).toEqual({ ok: true, updated: 1 });
    expect(conCapacidades()).toEqual(["mia-1"]);
  });

  it("la firma no vale para otra neurona, ni para todas, ni caducada, ni sin registrar", async () => {
    const respuesta = async (firmante: string, cuerpo: unknown, haceS = 0) =>
      (await postCapacidades(pedirFirmada(CAPACIDADES, firmante, cuerpo, haceS))).status;
    expect(await respuesta("mia-1", { neuronId: "mia-2" })).toBe(401);
    expect(await respuesta("mia-1", undefined)).toBe(401);
    expect(await respuesta("mia-1", { neuronId: "mia-1" }, 400)).toBe(401);
    expect(await respuesta("sin-registrar", { neuronId: "sin-registrar" })).toBe(404);
    expect(conCapacidades()).toEqual([]);
  });

  it("si no se puede leer la dueña responde 503, no 403", async () => {
    conSesion("mi-cuenta");
    estado.averiada = true;
    expect((await postCapacidades(pedir(CAPACIDADES, { neuronId: "mia-1" }))).status).toBe(503);
    expect((await postCapacidades(pedir(CAPACIDADES, undefined))).status).toBe(503);
  });
});

describe("sync-chats con firma del puente", () => {
  it("lleva a la neurona firmada los chats de su dueña y solo esos", async () => {
    const cuerpo = { neuronId: "mia-1", userId: "otra-cuenta" };
    const r = await postChats(pedirFirmada(CHATS, "mia-1", cuerpo));
    expect(await r.json()).toEqual({ ok: true, added: 1 });
    expect(capacidadesDe("mia-1").hermesChats).toEqual({ "c-1": "Huerto" });
    expect(neuronasCon("hermesChats")).toEqual(["mia-1"]);
  });

  it("las demás acciones y las demás neuronas siguen pidiendo sesión", async () => {
    const cuerpos = [
      { index: true, neuronId: "mia-1" },
      { convId: "c-1", name: "Otro", neuronId: "mia-1" },
      { neuronId: "mia-2" },
      undefined,
    ];
    for (const cuerpo of cuerpos) {
      expect((await postChats(pedirFirmada(CHATS, "mia-1", cuerpo))).status).toBe(401);
    }
    // Una firma hecha para la otra ruta no sirve aquí.
    const ajena = pedirFirmada(CAPACIDADES, "mia-1", { neuronId: "mia-1" });
    const cruzada = pedir(CHATS, { neuronId: "mia-1" }, Object.fromEntries(ajena.headers));
    expect((await postChats(cruzada)).status).toBe(401);
    expect(neuronasCon("hermesChats")).toEqual([]);
  });

  it("una neurona sin registrar da 404 y una avería de lectura da 503", async () => {
    const firmada = (id: string) => postChats(pedirFirmada(CHATS, id, { neuronId: id }));
    expect((await firmada("sin-registrar")).status).toBe(404);
    estado.averiada = true;
    expect((await firmada("mia-1")).status).toBe(503);
  });
});
