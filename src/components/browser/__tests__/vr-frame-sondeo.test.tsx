import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { AppearanceProvider } from "@/context/appearance-context";
import * as matchers from "@testing-library/jest-dom/matchers";

expect.extend(matchers);

const sondearMock = vi.hoisted(() => ({ fn: vi.fn() }));

vi.mock("@/components/xr/shell/sondeo-navegador", () => ({
  sondearNavegador: (...args: unknown[]) => sondearMock.fn(...args),
}));

import VrArFrame from "../vr-frame";

const wrap = (ui: React.ReactNode) => <AppearanceProvider>{ui}</AppearanceProvider>;

afterEach(() => {
  cleanup();
  sondearMock.fn.mockReset();
});

describe("VrArFrame — sondeo compartido", () => {
  const propsBase = {
    url: "https://example.com",
    title: "Test Page",
    embeddable: false as const,
    onClose: vi.fn(),
  };

  it("refleja VR sí / AR no cuando el sondeo devuelve {tieneXR: true, vr: true, ar: false}", async () => {
    sondearMock.fn.mockResolvedValue({
      ua: "",
      seguro: true,
      tieneXR: true,
      vr: true,
      ar: false,
      ofreceSesion: false,
      tactil: false,
      webgl2: true,
      webgpu: false,
      instalada: false,
    });

    render(wrap(<VrArFrame {...propsBase} />));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    const badge = screen.getByText("WebXR VR");
    expect(badge).toBeInTheDocument();
    expect(screen.queryByText("WebXR AR")).not.toBeInTheDocument();
    expect(screen.getByText("Entrar en VR")).toBeInTheDocument();
  });

  it("muestra «Sin WebXR» cuando el sondeo devuelve {tieneXR: false}", async () => {
    sondearMock.fn.mockResolvedValue({
      ua: "",
      seguro: true,
      tieneXR: false,
      vr: null,
      ar: null,
      ofreceSesion: false,
      tactil: false,
      webgl2: true,
      webgpu: false,
      instalada: false,
    });

    render(wrap(<VrArFrame {...propsBase} />));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });

    expect(screen.getByText("Sin WebXR")).toBeInTheDocument();
    expect(screen.queryByText("Entrar en VR")).not.toBeInTheDocument();
    expect(screen.queryByText("Entrar en AR")).not.toBeInTheDocument();
  });

  it("no lanza cuando el sondeo rechaza", async () => {
    sondearMock.fn.mockRejectedValue(new Error("sondeo falló"));

    let error: Error | null = null;
    try {
      render(wrap(<VrArFrame {...propsBase} />));

      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
    } catch (e) {
      error = e as Error;
    }

    expect(error).toBeNull();
    expect(screen.getByText("Sin WebXR")).toBeInTheDocument();
  });
});