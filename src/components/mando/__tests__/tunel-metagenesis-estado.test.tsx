import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { TunelMetaGenesisEstado } from "../tunel-metagenesis-estado";

const nativoFetch = globalThis.fetch;

describe("TunelMetaGenesisEstado", () => {
  let llamadas: { url: string; init?: RequestInit }[] = [];

  beforeEach(() => {
    llamadas.length = 0;
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      llamadas.push({ url, init });

      if (url.includes("/api/mando/tunel-metagenesis")) {
        return {
          ok: true,
          json: async () => ({
            cargado: true,
            pid: 12345,
            ultimasLineas: [
              "Línea 1 https://ejemplo.trycloudflare.com",
              "Línea 2 sin URL",
              "Línea 3 https://otro.trycloudflare.com/path",
            ],
            medidoEn: new Date().toISOString(),
          }),
        } as Response;
      }

      return {
        ok: true,
        json: async () => ({}),
      } as Response;
    };
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = nativoFetch;
    vi.clearAllMocks();
  });

  it("muestra estado de carga inicialmente", async () => {
    render(<TunelMetaGenesisEstado />);
    expect(screen.getByText(/Cargando estado del túnel/i)).toBeInTheDocument();
  });

  it("muestra túnel activo cuando el servicio está cargado", async () => {
    render(<TunelMetaGenesisEstado />);

    await screen.findByText(/Túnel de MetaGenesis: activo \(pid \d+\)/i);

    expect(await screen.findByText(/Línea 1 \[túnel\]/i)).toBeInTheDocument();
    expect(await screen.findByText(/Línea 2 sin URL/i)).toBeInTheDocument();
    expect(await screen.findByText(/Línea 3 \[túnel\]/i)).toBeInTheDocument();
  });

  it("muestra túnel activo cuando el servicio está cargado (sin URLs trycloudflare)", async () => {
    const data = {
      cargado: true,
      pid: 12345,
      ultimasLineas: ["Linea 1", "Linea 2"],
      medidoEn: new Date().toISOString(),
    };
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/mando/tunel-metagenesis")) {
        return {
          ok: true,
          json: () => Promise.resolve(data),
        } as Response;
      }
      return {
        ok: true,
        json: () => Promise.resolve({}),
      } as Response;
    };

    render(<TunelMetaGenesisEstado />);
    expect(screen.getByText(/Cargando estado del túnel/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/Túnel de MetaGenesis: activo \(pid 12345\)/i)).toBeInTheDocument();
      expect(screen.getByText(/últimas líneas:/i)).toBeInTheDocument();
      expect(screen.getByText("Linea 1")).toBeInTheDocument();
      expect(screen.getByText("Linea 2")).toBeInTheDocument();
    });
  });

  it("muestra túnel parado cuando el servicio no está cargado", async () => {
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      llamadas.push({ url, init });

      if (url.includes("/api/mando/tunel-metagenesis")) {
        return {
          ok: true,
          json: async () => ({
            cargado: false,
            pid: null,
            ultimasLineas: [],
            medidoEn: new Date().toISOString(),
          }),
        } as Response;
      }

      return {
        ok: true,
        json: async () => ({}),
      } as Response;
    };

    render(<TunelMetaGenesisEstado />);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    expect(screen.getByText(/Túnel de MetaGenesis: parado/i)).toBeInTheDocument();
  });

  it("no muestra la sección de últimas líneas cuando el túnel está parado", async () => {
    globalThis.fetch = async () =>
      ({
        ok: true,
        json: async () => ({ cargado: false, pid: null, ultimasLineas: [], medidoEn: new Date().toISOString() }),
      }) as Response;

    render(<TunelMetaGenesisEstado />);
    await screen.findByText(/Túnel de MetaGenesis: parado/i);
    expect(screen.queryByText(/últimas líneas:/i)).not.toBeInTheDocument();
  });

  it("muestra el encabezado «Últimas líneas» solo cuando hay líneas y conserva la ruta tras [túnel]", async () => {
    render(<TunelMetaGenesisEstado />);

    await screen.findByText(/Túnel de MetaGenesis: activo \(pid \d+\)/i);
    expect(screen.getByText(/Últimas líneas:/i)).toBeInTheDocument();
    expect(await screen.findByText(/Línea 3 \[túnel\]\/path/i)).toBeInTheDocument();

    cleanup();

    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      llamadas.push({ url: String(input), init });
      return {
        ok: true,
        json: async () => ({
          cargado: false,
          pid: null,
          ultimasLineas: [],
          medidoEn: new Date().toISOString(),
        }),
      } as Response;
    };

    render(<TunelMetaGenesisEstado />);
    await screen.findByText(/Túnel de MetaGenesis: parado/i);
    expect(screen.queryByText(/últimas líneas:/i)).not.toBeInTheDocument();
  });

  it("tachar URLs trycloudflare en las líneas del cliente", async () => {
    const data = {
      cargado: true,
      pid: 12345,
      ultimasLineas: [
        "Visita https://mi-tunel.trycloudflare.com",
        "Otro https://otro.trycloudflare.com/path",
        "Sin cambio: https://example.com",
      ],
      medidoEn: new Date().toISOString(),
    };
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/mando/tunel-metagenesis")) {
        return {
          ok: true,
          json: () => Promise.resolve(data),
        } as Response;
      }
      return {
        ok: true,
        json: () => Promise.resolve({}),
      } as Response;
    };

    render(<TunelMetaGenesisEstado />);

    await waitFor(() => {
      expect(screen.getByText(/Túnel de MetaGenesis: activo \(pid 12345\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Últimas líneas:/i)).toBeInTheDocument();
    });

    expect(screen.getByText("Visita [túnel]")).toBeInTheDocument();
    expect(screen.getByText("Otro [túnel]/path")).toBeInTheDocument();
    expect(screen.getByText("Sin cambio: https://example.com")).toBeInTheDocument();
  });

  it("realiza fetch cada 60 segundos cuando el componente está visible", async () => {
    vi.useFakeTimers();

    render(<TunelMetaGenesisEstado />);

    await act(async () => {
      await Promise.resolve();
    });

    let llamadasIniciales = llamadas.length;
    expect(llamadasIniciales).toBeGreaterThanOrEqual(1);

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });

    let llamadasDespues30s = llamadas.length;
    expect(llamadasDespues30s).toBe(llamadasIniciales);

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });

    let llamadasDespues60s = llamadas.length;
    expect(llamadasDespues60s).toBe(llamadasIniciales + 1);

    vi.useRealTimers();
  });

  it("no realiza fetch cuando la página no está visible", async () => {
    vi.useFakeTimers();

    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });

    render(<TunelMetaGenesisEstado />);

    await act(async () => {
      await Promise.resolve();
    });

    let llamadasIniciales = llamadas.length;

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    let llamadasDespuesEspera = llamadas.length;
    expect(llamadasDespuesEspera).toBe(llamadasIniciales);

    vi.useRealTimers();
  });
});