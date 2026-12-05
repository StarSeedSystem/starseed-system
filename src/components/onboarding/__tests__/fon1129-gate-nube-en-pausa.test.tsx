/** FON1129 · El portero real: con la nube en pausa NO reabre la bienvenida a quien ya la completó. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { esperarCondicion, esperarElemento } from "@/lib/testing/utils";

const { nube } = vi.hoisted(() => ({ nube: { perfil: { data: null as unknown, error: null as unknown }, estado: { data: null as unknown, error: null as unknown } } }));

vi.mock("next/navigation", () => ({ usePathname: () => "/escritorios" }));
vi.mock("@/lib/onboarding/director-rito", () => ({ etapaActual: () => "bienvenida" }));
vi.mock("@/components/onboarding/onboarding-wizard", () => ({ default: () => <div data-testid="bienvenida">Bienvenida</div> }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: "u1", email: "a@b.c" } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    from: (tabla: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => (tabla === "profiles" ? nube.perfil : nube.estado) }) }) }),
  }),
}));

import { OnboardingGate } from "@/components/onboarding/onboarding-gate";
import { recordarFinalizacionLocal } from "@/lib/onboarding/cerrar-bienvenida";

const pausa = { data: null, error: { message: "Payment Required", status: 402 } };
beforeEach(() => { window.localStorage.clear(); nube.perfil = { data: null, error: null }; nube.estado = { data: null, error: null }; });
afterEach(cleanup);

describe("OnboardingGate · nube en pausa", () => {
  it("lecturas en pausa y sin marca local: no se muestra", async () => {
    nube.perfil = pausa; nube.estado = pausa;
    render(<OnboardingGate />);
    await esperarCondicion(() => screen.queryByTestId("bienvenida") === null);
    expect(screen.queryByTestId("bienvenida")).toBeNull();
  });

  it("lecturas en pausa con la marca local de completada: no se muestra", async () => {
    recordarFinalizacionLocal("u1", window.localStorage);
    nube.perfil = pausa; nube.estado = pausa;
    render(<OnboardingGate />);
    await esperarCondicion(() => screen.queryByTestId("bienvenida") === null);
    expect(screen.queryByTestId("bienvenida")).toBeNull();
  });

  it("la nube contesta «completada»: no se muestra y se apunta la marca local", async () => {
    nube.perfil = { data: { handle: "x" }, error: null }; nube.estado = { data: { completed: true, skipped: false }, error: null };
    render(<OnboardingGate />);
    await esperarCondicion(() => screen.queryByTestId("bienvenida") === null);
    expect(screen.queryByTestId("bienvenida")).toBeNull();
    expect(window.localStorage.getItem("starseed.bienvenida.completada.v1")).toContain("u1");
  });

  it("cuenta que SE SABE nueva (sin perfil ni estado, sin error): sí se muestra", async () => {
    render(<OnboardingGate />);
    await esperarElemento(() => screen.getByTestId("bienvenida"));
  });
});
