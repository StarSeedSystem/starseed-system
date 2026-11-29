import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import AppError from "../(app)/error";
import { AppearanceProvider } from "@/context/appearance-context";
import { marcarRutaFallida, registrarRutaVisitada } from "@/lib/sistema/rutas-seguras";

vi.mock("@/lib/control-remoto/aviso-fallo-remoto", async (orig) => {
  const real = await orig<typeof import("@/lib/control-remoto/aviso-fallo-remoto")>();
  return { ...real, registrarYAvistarFallo: async () => undefined };
});

describe("SEN1128 · la tarjeta de error ofrece salidas que no estén rotas", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("«Seguir sin esta página» vuelve a la última ruta que funcionó", async () => {
    registrarRutaVisitada("/mensajes");
    registrarRutaVisitada("/senales");
    render(
      <AppearanceProvider>
        <AppError error={new Error("Maximum update depth exceeded")} reset={() => undefined} rutaActual="/senales" />
      </AppearanceProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("seguir-sin-pagina").getAttribute("href")).toBe("/mensajes"));
    expect(screen.getByTestId("ir-al-panel").getAttribute("href")).toBe("/dashboard");
  });

  it("si el panel también cayó, «Ir al panel» no vuelve a él", async () => {
    marcarRutaFallida("/dashboard");
    render(
      <AppearanceProvider>
        <AppError error={new Error("otra")} reset={() => undefined} rutaActual="/dashboard" />
      </AppearanceProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("ir-al-panel").getAttribute("href")).toBe("/escritorios"));
    expect(screen.queryByTestId("seguir-sin-pagina")).toBeNull();
  });
});
