// @vitest-environment jsdom
/**
 * Contexto de sesión del Multiverso 5D: la perspectiva «Yo» se centra en la SESIÓN LOCAL, sin esperar
 * la petición a `/auth/v1/user` ni quedarse vacía si esa llamada falla o llega tarde.
 */
import { describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  getSession: vi.fn(),
  getUser: vi.fn(),
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => undefined } } })),
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: h.getSession, getUser: h.getUser, onAuthStateChange: h.onAuthStateChange },
  }),
}));
vi.mock("@/lib/network/identidad-dispositivo", () => ({ neuronDeviceIdActual: () => "n1" }));

import { useContexto } from "../multiverso-5d";

describe("contexto de sesión del Multiverso", () => {
  it("usa la sesión local aunque getUser (red) no devuelva usuario: «Yo» no queda en 0 cuerpos", async () => {
    h.getSession.mockResolvedValue({ data: { session: { user: { id: "u1" } } } });
    h.getUser.mockResolvedValue({ data: { user: null } });
    const { result } = renderHook(() => useContexto());
    await waitFor(() => expect(result.current?.uid).toBe("u1"));
    expect(result.current?.neuronaId).toBe("n1");
  });

  it("sin sesión deja un contexto comprobado (uid vacío): se ve el universo público, no null", async () => {
    h.getSession.mockResolvedValue({ data: { session: null } });
    const { result } = renderHook(() => useContexto());
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current?.uid).toBe("");
  });
});
