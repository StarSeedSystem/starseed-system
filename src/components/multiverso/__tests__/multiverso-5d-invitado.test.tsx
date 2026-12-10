/**
 * Multiverso 5D sin sesión: el universo público nunca puede quedarse en «0 cuerpos».
 * Antes, si `auth.getUser()` no devolvía usuario, el bus de Ramas 4D no arrancaba y la
 * perspectiva «Yo» (la de por defecto) mostraba 0 cuerpos, aunque hubiera nodos públicos.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ getUser: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));
vi.mock("@/components/ramas4d/escena-ramas", () => ({ default: () => <div data-testid="escena-ramas" /> }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({ auth: { getUser: h.getUser } }),
}));
vi.mock("@/lib/realtime/realtime", () => ({ onTableChange: () => () => undefined }));
vi.mock("@/lib/ramas4d/plantillas/todas", async (original) => {
  const real = await original<typeof import("@/lib/ramas4d/plantillas/todas")>();
  return {
    ...real,
    fuentesDelMultiverso: async () => [
      {
        id: "prueba",
        capa: "prueba",
        leer: async () => ({
          nodos: new Map([
            [
              "pub:1",
              {
                id: "pub:1",
                tipo: "obra",
                titulo: "Obra pública",
                formato: "texto",
                ref: "/x/1",
                alcance: "publico" as const,
                dueno: "sistema",
                capas: ["prueba"],
                t_creado: 1000,
                t_actividad: 2000,
                peso: 1,
                etiquetas: [],
              },
            ],
          ]),
          aristas: [],
        }),
        suscribir: () => () => undefined,
      },
    ],
  };
});

import Multiverso5D from "../multiverso-5d";

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (consulta: string) => ({
    matches: false,
    media: consulta,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }),
});

afterEach(() => {
  cleanup();
  h.getUser.mockReset();
});

describe("Multiverso 5D sin sesión", () => {
  it("enseña lo público en vez de quedarse en 0 cuerpos", async () => {
    h.getUser.mockResolvedValue({ data: { user: null } });
    render(<Multiverso5D />);
    expect(await screen.findByText(/1 cuerpos/)).toBeTruthy();
    expect(screen.queryByText(/^0 cuerpos/)).toBeNull();
  });
});
