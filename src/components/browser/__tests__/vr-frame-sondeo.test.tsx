import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";

vi.mock("@/components/xr/shell/sondeo-navegador", () => ({
  sondearNavegador: vi.fn(),
}));

import { sondearNavegador } from "@/components/xr/shell/sondeo-navegador";
import VrArFrame from "../vr-frame";

const propsBase = {
  url: "https://ejemplo.com",
  title: "Test",
  embeddable: false as const,
  onClose: vi.fn(),
};

const montar = (ui: React.ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("VrArFrame — sondeo de capacidades", () => {
  it("muestra VR sí / AR no cuando sondearNavegador devuelve {tieneXR: true, vr: true, ar: false}", async () => {
    (sondearNavegador as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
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

    montar(<VrArFrame {...propsBase} />);

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText("WebXR VR")).toBeInTheDocument();
    expect(screen.getByText("Entrar en VR")).toBeInTheDocument();
    expect(screen.queryByText("WebXR AR")).not.toBeInTheDocument();
    expect(screen.queryByText("Entrar en AR")).not.toBeInTheDocument();
  });

  it("muestra «Sin WebXR» cuando sondearNavegador devuelve {tieneXR: false}", async () => {
    (sondearNavegador as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ua: "",
      seguro: false,
      tieneXR: false,
      vr: false,
      ar: false,
      ofreceSesion: false,
      tactil: false,
      webgl2: false,
      webgpu: false,
      instalada: false,
    });

    montar(<VrArFrame {...propsBase} />);

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText("Sin WebXR")).toBeInTheDocument();
    expect(screen.queryByText("Entrar en VR")).not.toBeInTheDocument();
    expect(screen.queryByText("Entrar en AR")).not.toBeInTheDocument();
  });

  it("no lanza cuando sondearNavegador rechaza la promesa", async () => {
    (sondearNavegador as unknown as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("Fallo de sondeo"));

    montar(<VrArFrame {...propsBase} />);

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByText("Sin WebXR")).toBeInTheDocument();
  });
});
