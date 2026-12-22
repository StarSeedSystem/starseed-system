/**
 * Pruebas de la ruta POST/GET /api/neurons/hermione/sync-chats (PSE1220A).
 * Sesión obligatoria: sin usuario → 401; con usuario → funciones reciben uid.
 * neuronId de otra cuenta → 403; userId en body se ignora.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

// Usar vi.hoisted para que las funciones estén disponibles en el mock hoisted
const { mockListHermioneConversations, mockRegisterHermioneChatEverywhere, mockBackfillHermesChatsToNeuron, mockBackfillAllHermesNeurons, mockGetUser } = vi.hoisted(() => ({
  mockListHermioneConversations: vi.fn(),
  mockRegisterHermioneChatEverywhere: vi.fn(),
  mockBackfillHermesChatsToNeuron: vi.fn(),
  mockBackfillAllHermesNeurons: vi.fn(),
  mockGetUser: vi.fn(),
}));

vi.mock("@/lib/aurora/hermione-server", () => ({
  listHermioneConversations: mockListHermioneConversations,
  registerHermioneChatEverywhere: mockRegisterHermioneChatEverywhere,
  backfillHermesChatsToNeuron: mockBackfillHermesChatsToNeuron,
  backfillAllHermesNeurons: mockBackfillAllHermesNeurons,
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: mockGetUser,
    },
  }),
}));

import { GET, POST } from "../route";

let mockUser: { id: string } | null = null;

function peticion(
  cuerpo: unknown,
  opts: { pathname?: string; headers?: Record<string, string> } = {}
) {
  const { pathname = "/api/neurons/hermione/sync-chats", headers = {} } = opts;
  const body = cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined;
  const request = new Request(`http://x${pathname}`, {
    method: "POST",
    body,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
  const nextUrl = new URL(request.url);
  // Create a proper NextRequest-like object that preserves the body stream
  return Object.assign(request, {
    nextUrl: { pathname: nextUrl.pathname },
    text: async () => body ?? "",
  }) as unknown as NextRequest;
}

function peticionGet(opts: { pathname?: string; headers?: Record<string, string> } = {}) {
  const { pathname = "/api/neurons/hermione/sync-chats", headers = {} } = opts;
  const request = new Request(`http://x${pathname}`, {
    method: "GET",
    headers,
  });
  const nextUrl = new URL(request.url);
  return Object.assign(request, {
    nextUrl: { pathname: nextUrl.pathname },
  }) as unknown as NextRequest;
}

beforeEach(() => {
  vi.resetAllMocks();
  mockUser = null;
  mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
});

describe("POST /api/neurons/hermione/sync-chats", () => {
  it("sin sesión devuelve 401 y no llama a funciones de hermione-server", async () => {
    mockUser = null;
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const r = await POST(peticion(undefined));
    expect(r.status).toBe(401);
    expect(mockListHermioneConversations).not.toHaveBeenCalled();
    expect(mockRegisterHermioneChatEverywhere).not.toHaveBeenCalled();
    expect(mockBackfillHermesChatsToNeuron).not.toHaveBeenCalled();
    expect(mockBackfillAllHermesNeurons).not.toHaveBeenCalled();
  });

  it("con sesión y { index: true } llama a listHermioneConversations con uid de la sesión", async () => {
    mockUser = { id: "u-456" };
    mockGetUser.mockResolvedValue({ data: { user: mockUser }, error: null });
    mockListHermioneConversations.mockResolvedValue([{ convId: "c-1", name: "Chat 1" }]);

    const r = await POST(peticion({ index: true }));
    expect(r.status).toBe(200);
    expect(mockListHermioneConversations).toHaveBeenCalledWith("u-456");
    expect(mockListHermioneConversations).toHaveBeenCalledTimes(1);
  });

  it("con sesión y { convId, name } llama a registerHermioneChatEverywhere con uid de la sesión", async () => {
    mockUser = { id: "u-789" };
    mockGetUser.mockResolvedValue({ data: { user: mockUser }, error: null });
    mockRegisterHermioneChatEverywhere.mockResolvedValue(3);

    const r = await POST(peticion({ convId: "c-1", name: "Chat Test" }));
    expect(r.status).toBe(200);
    expect(mockRegisterHermioneChatEverywhere).toHaveBeenCalledWith("u-789", "c-1", "Chat Test");
  });

  it("con sesión y { neuronId } llama a backfillHermesChatsToNeuron con uid de la sesión", async () => {
    mockUser = { id: "u-abc" };
    mockGetUser.mockResolvedValue({ data: { user: mockUser }, error: null });
    mockBackfillHermesChatsToNeuron.mockResolvedValue({ added: 5, authorized: true });

    const r = await POST(peticion({ neuronId: "n-101" }));
    expect(r.status).toBe(200);
    expect(mockBackfillHermesChatsToNeuron).toHaveBeenCalledWith("u-abc", "n-101");
    const data = await r.json();
    expect(data.ok).toBe(true);
    expect(data.added).toBe(5);
  });

  it("con sesión y sin body llama a backfillAllHermesNeurons con uid de la sesión", async () => {
    mockUser = { id: "u-def" };
    mockGetUser.mockResolvedValue({ data: { user: mockUser }, error: null });
    mockBackfillAllHermesNeurons.mockResolvedValue(10);

    const r = await POST(peticion(undefined));
    expect(r.status).toBe(200);
    expect(mockBackfillAllHermesNeurons).toHaveBeenCalledWith("u-def");
  });

  it("con Bearer token válido en Authorization header autentica correctamente", async () => {
    mockUser = { id: "u-bearer" };
    mockGetUser
      .mockResolvedValueOnce({ data: { user: null }, error: null }) // cookie check
      .mockResolvedValueOnce({ data: { user: mockUser }, error: null }); // token check

    mockListHermioneConversations.mockResolvedValue([]);

    const r = await POST(
      peticion({ index: true }, { headers: { Authorization: "Bearer valid-token" } })
    );
    expect(r.status).toBe(200);
    expect(mockListHermioneConversations).toHaveBeenCalledWith("u-bearer");
  });
});

describe("GET /api/neurons/hermione/sync-chats", () => {
  it("sin sesión devuelve 401 y no llama a funciones de hermione-server", async () => {
    mockUser = null;
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });

    const r = await GET(peticionGet());
    expect(r.status).toBe(401);
    expect(mockListHermioneConversations).not.toHaveBeenCalled();
  });

  it("con sesión llama a listHermioneConversations con uid de la sesión", async () => {
    mockUser = { id: "u-get" };
    mockGetUser.mockResolvedValue({ data: { user: mockUser }, error: null });
    mockListHermioneConversations.mockResolvedValue([{ convId: "c-1", name: "Chat 1" }]);

    const r = await GET(peticionGet());
    expect(r.status).toBe(200);
    expect(mockListHermioneConversations).toHaveBeenCalledWith("u-get");
  });
});

describe("backfillHermesChatsToNeuron con neuronId de otra cuenta", () => {
  it("devuelve 403 cuando la neurona no pertenece al usuario de la sesión", async () => {
    mockUser = { id: "u-owner" };
    mockGetUser.mockResolvedValue({ data: { user: mockUser }, error: null });
    // backfillHermesChatsToNeuron devuelve { added: 0, authorized: false } cuando neuron.owner !== uid
    mockBackfillHermesChatsToNeuron.mockResolvedValue({ added: 0, authorized: false });

    const r = await POST(peticion({ neuronId: "n-other-account" }));
    expect(r.status).toBe(403);
    expect(mockBackfillHermesChatsToNeuron).toHaveBeenCalledWith("u-owner", "n-other-account");
    const data = await r.json();
    expect(data.ok).toBe(false);
    expect(data.error).toBe("La neurona no pertenece a esta cuenta.");
  });
});

describe("userId en el body se ignora", () => {
  it("no usa userId del body, usa el de la sesión", async () => {
    mockUser = { id: "u-session" };
    mockGetUser.mockResolvedValue({ data: { user: mockUser }, error: null });
    mockListHermioneConversations.mockResolvedValue([]);

    const r = await POST(peticion({ index: true, userId: "u-malicious" }));
    expect(r.status).toBe(200);
    expect(mockListHermioneConversations).toHaveBeenCalledWith("u-session");
    expect(mockListHermioneConversations).not.toHaveBeenCalledWith("u-malicious");
  });
});