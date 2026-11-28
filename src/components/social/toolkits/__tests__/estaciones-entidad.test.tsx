import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { AppearanceProvider } from "@/context/appearance-context";
import { EstacionesEntidad } from "../estaciones-entidad";
import * as datos from "@/lib/estaciones/datos";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const wrap = (ui: React.ReactNode) => <AppearanceProvider>{ui}</AppearanceProvider>;

describe("EstacionesEntidad · básicos", () => {
  it("renderiza sin error", async () => {
    const listarSpy = vi.spyOn(datos, "listarEstaciones").mockResolvedValue([]);
    const { container } = render(wrap(<EstacionesEntidad slug="grupo-test" puedePublicar={false} />));
    await waitFor(() => expect(container.querySelector("h3")).toBeTruthy());
    expect(listarSpy).toHaveBeenCalled();
  });
});
