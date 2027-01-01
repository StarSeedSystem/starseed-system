import { beforeEach, describe, expect, it, vi } from "vitest";

/** Base falsa: anota escrituras y falla en las `tabla:operación` que se le digan. */
const bd = vi.hoisted(() => ({
  fallan: new Set<string>(),
  datos: {} as Record<string, unknown[]>,
  escrituras: [] as { tabla: string; op: string; valores: Record<string, unknown> }[],
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "yo" } } }) },
    from: (tabla: string) => {
      let op = "select";
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "ilike", "limit"]) q[m] = () => q;
      for (const m of ["update", "upsert", "insert"]) {
        q[m] = (valores: Record<string, unknown>) => {
          op = m;
          bd.escrituras.push({ tabla, op, valores });
          return q;
        };
      }
      q.then = (res: (v: unknown) => unknown) =>
        Promise.resolve(
          bd.fallan.has(`${tabla}:${op}`)
            ? { data: null, error: { message: `falla ${tabla}` } }
            : { data: bd.datos[tabla] ?? [], error: null },
        ).then(res);
      return q;
    },
  }),
}));
vi.mock("@/lib/mail/direccion-publica", () => ({
  asegurarDireccionPublica: async () => ({ ok: false, motivo: "sin-dominio" }),
}));

import { ejecutarClaim } from "@/lib/onboarding/claim-profile";
import { claimProfile } from "@/lib/onboarding/onboarding";

const entrada = { fullName: "Ana Sol", handle: "ana_sol" };
const vieja = { id: "i1", handle: "x9", email_handle: "x9", address: "x9@star.seed" };
const tablas = () => bd.escrituras.map((e) => e.tabla);

beforeEach(() => {
  bd.fallan.clear();
  bd.escrituras.length = 0;
  bd.datos = { starseed_identities: [vieja] };
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("claimProfile", () => {
  it("aplica todo en orden y sin dominio público no deja pendientes", async () => {
    const r = await claimProfile(entrada);
    expect(r.ok).toBe(true);
    expect(tablas()).toEqual(["profiles", "os_profiles", "starseed_identities", "account_emails"]);
    expect(r.estado).toMatchObject({ completo: true, pendientes: [], fallos: [] });
    expect(r.estado?.omitidos).toEqual([{ paso: "direccion-publica", motivo: "sin-dominio" }]);
  });

  it("si falla el perfil no escribe nada más y devuelve el error", async () => {
    bd.fallan.add("profiles:upsert");
    const r = await claimProfile(entrada);
    expect(r).toMatchObject({ ok: false, error: "falla profiles" });
    expect(tablas()).toEqual(["profiles"]);
    expect(r.estado?.aplicados).toEqual([]);
  });

  it("si falla el espejo público lo declara pendiente y el reintento lo completa", async () => {
    bd.fallan.add("os_profiles:upsert");
    const r = await claimProfile(entrada);
    expect(r.ok).toBe(true);
    expect(r.estado).toMatchObject({ completo: false, pendientes: ["perfil-publico"] });
    bd.fallan.clear();
    expect((await claimProfile(entrada)).estado?.completo).toBe(true);
  });

  it("si falla el correo interno devuelve la identidad a su dirección anterior", async () => {
    bd.fallan.add("account_emails:update");
    const r = await claimProfile(entrada);
    const { id: _id, ...anterior } = vieja;
    expect(bd.escrituras.at(-1)).toEqual({ tabla: "starseed_identities", op: "update", valores: anterior });
    expect(r.estado?.deshechos).toEqual(["identidad"]);
    expect(r.estado?.pendientes).toEqual(["identidad", "correo-interno", "direccion-publica"]);
  });

  it("si falla la identidad no toca el correo", async () => {
    bd.fallan.add("starseed_identities:update");
    const r = await claimProfile(entrada);
    expect(tablas()).not.toContain("account_emails");
    expect(r.estado?.pendientes).toContain("correo-interno");
  });

  it("una dirección de otra persona se omite: no es un fallo ni algo que reintentar", async () => {
    bd.datos.account_emails = [{ id: "e1", user_id: "otra" }];
    const r = await claimProfile(entrada);
    expect(tablas()).toEqual(["profiles", "os_profiles"]);
    expect(r.estado).toMatchObject({ completo: true, fallos: [] });
  });
});

describe("ejecutarClaim", () => {
  it("si no puede deshacer, el paso sigue constando como aplicado y lo dice", async () => {
    const e = await ejecutarClaim([
      { id: "a", ejecutar: async () => ({ estado: "aplicado" }), deshacer: async () => { throw new Error("sin red"); } },
      { id: "b", siFallaDeshacer: ["a"], ejecutar: async () => { throw new Error("no"); } },
    ]);
    expect(e).toMatchObject({ aplicados: ["a"], deshechos: [], pendientes: ["b"] });
    expect(e.fallos).toContainEqual({ paso: "a", error: "No se pudo deshacer: sin red" });
  });
});
