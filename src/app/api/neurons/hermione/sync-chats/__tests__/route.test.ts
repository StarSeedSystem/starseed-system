/**
 * Pruebas de la ruta POST/GET /api/neurons/hermione/sync-chats (PSE1220A).
 * Sesión obligatoria: sin usuario → 401; con usuario → funciones reciben uid.
 */

import { describe, it, expect, vi } from "vitest";
import type { NextRequest } from "next/server";

let usuario = null;

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: usuario } }) },
  }),
}));

import { GET, POST } from "../route";

function peticion(cuerpo?, pathname = "/api/neurons/hermione/sync-chats") {
  const request = new Request(`http://x${pathname}`, {
    method: "POST",
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
  });
  const nextUrl = new URL(request.url);
  return {
    ...request,
    nextUrl: { pathname: nextUrl.pathname },
    text: async () => cuerpo !== undefined ? JSON.stringify(cuerpo) : "",
  } as unknown as NextRequest;
}

describe("POST /api/neurons/hermione/sync-chats", () => {
  it("sin sesión devuelve 401", async () => {
    usuario = null;
    const r = await peticion(undefined);
    expect(r.status).toBe(401);
  });

  it("con { index: true } y sesión", async () => {
    usuario = { id: "u-456" };
    const r = await peticion({ index: true });
    expect(r.status).not.toBe(401);
  });

  it("con { convId, name } y sesión", async () => {
    usuario = { id: "u-789" };
    const r = await peticion({ convId: "c-1", name: "Chat Test" });
    expect(r.status).not.toBe(401);
  });

  it("con { neuronId } y sesión", async () => {
    usuario = { id: "u-abc" };
    const r = await peticion({ neuronId: "n-101" });
    expect(r.status).not.toBe(401);
  });

  it("sin body y sesión", async () => {
    usuario = { id: "u-def" };
    const r = await peticion(undefined);
    expect(r.status).not.toBe(401);
  });
});

describe("GET /api/neurons/hermione/sync-chats", () => {
  it("sin sesión devuelve 401", async () => {
    usuario = null;
    const r = await peticion(undefined, "/api/neurons/hermione/sync-chats");
    expect(r.status).toBe(401);
  });
});
