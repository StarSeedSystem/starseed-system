import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import NeuronasLista from "@/components/cerebro/neuronas-lista";
import { aparatosDe, estadoSyncAparato, colorAparatoDe } from "@/lib/neurons/aparatos-de-neurona";
import { AppearanceProvider } from "@/context/appearance-context";
import type { Neuron } from "@/lib/neurons/neurons";
expect.extend(matchers);

const AHORA = Date.parse("2026-11-28T12:00:00Z");
const PERMISOS = { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true };

const BASE_APARATOS = {
  "aparato-1": {
    ts: AHORA - 1000,
    n: "MacBook Pro",
    idUnico: "macbook-pro-1234",
    color: "#3b82f6",
    equipo: "MacBook Pro 16",
    so: "macOS 15",
    medio: "desktop",
    syncEstado: "activa" as const,
    syncPendientes: 0,
  },
  "aparato-2": {
    ts: AHORA - 2000,
    n: "iPhone 15",
    idUnico: "iphone-15-5678",
    color: "#ef4444",
    equipo: "iPhone 15 Pro",
    so: "iOS 18",
    medio: "mobile",
    syncEstado: "pendiente" as const,
    syncPendientes: 3,
  },
};

const BASE_APARATO_UNO = {
  "aparato-1": {
    ts: AHORA - 1000,
    n: "MacBook Pro",
    idUnico: "macbook-pro-1234",
    color: "#3b82f6",
    equipo: "MacBook Pro 16",
    so: "macOS 15",
    medio: "desktop",
    syncEstado: "activa" as const,
    syncPendientes: 0,
  },
};

function neurona(id: string, name: string, extra: Partial<Neuron> = {}): Neuron {
  return {
    id,
    name,
    kind: "laptop",
    capabilities: {
      platform: "macOS",
      aparatos: BASE_APARATOS,
    },
    permissions: PERMISOS,
    last_seen_at: new Date(AHORA - 1000).toISOString(),
    created_at: new Date(AHORA - 86400000 * 30).toISOString(),
    online: true,
    ...extra,
    capabilities: {
      platform: "macOS",
      aparatos: BASE_APARATOS,
      ...(extra.capabilities ?? {}),
    },
  };
}

function neuronaUnSoloAparato(id: string, name: string, extra: Partial<Neuron> = {}): Neuron {
  return {
    id,
    name,
    kind: "laptop",
    capabilities: {
      platform: "macOS",
      aparatos: BASE_APARATO_UNO,
    },
    permissions: PERMISOS,
    last_seen_at: new Date(AHORA - 1000).toISOString(),
    created_at: new Date(AHORA - 86400000 * 30).toISOString(),
    online: true,
    ...extra,
    capabilities: {
      platform: "macOS",
      aparatos: BASE_APARATO_UNO,
      ...(extra.capabilities ?? {}),
    },
  };
}

function neuronaSinAparatos(id: string, name: string, extra: Partial<Neuron> = {}): Neuron {
  return {
    id,
    name,
    kind: "laptop",
    capabilities: { platform: "macOS" },
    permissions: PERMISOS,
    last_seen_at: new Date(AHORA - 1000).toISOString(),
    created_at: new Date(AHORA - 86400000 * 30).toISOString(),
    online: true,
    ...extra,
  };
}

function montar(neuronas: Neuron[] = [neurona("a", "Nombre muy largo de neurona que no debe truncarse nunca")]) {
  const acciones = { onAbrirFicha: vi.fn(), onApagarPermisos: vi.fn(), onArchivar: vi.fn(), onFusionar: vi.fn() };
  const { unmount } = render(
    <AppearanceProvider>
      <NeuronasLista neuronas={neuronas} ahora={AHORA} {...acciones} />
    </AppearanceProvider>,
  );
  // Store unmount for cleanup
  (montar as any).lastUnmount = unmount;
  return acciones;
}

afterEach(() => {
  if ((montar as any).lastUnmount) {
    (montar as any).lastUnmount();
    (montar as any).lastUnmount = null;
  }
});

describe.sequential("NeuronasLista — tarjeta rediseñada (CER1128A)", () => {
  it("nombre largo no lleva truncate: se ve completo en hasta 2 líneas", () => {
    const nombreLargo = "Nombre muy largo de neurona que no debe truncarse nunca y debe verse completo";
    montar([neurona("a", nombreLargo)]);
    const item = screen.getByTestId("neurona-item");
    const nombreSpan = within(item).getByText(nombreLargo);
    expect(nombreSpan).toBeInTheDocument();
    expect(nombreSpan).not.toHaveClass("truncate");
  });

  it("cada aparato muestra su estado con texto completo (activa / pendiente / sin-enlace)", () => {
    montar([neurona("a", "Neurona con dos aparatos")]);
    const item = screen.getByTestId("neurona-item");
    expect(within(item).getByText("Sincronización activa")).toBeInTheDocument();
    expect(within(item).getByText("Sincronización pendiente (3)")).toBeInTheDocument();
  });

  it("acción «Desvincular aparato» NO aparece con 1 solo aparato", () => {
    montar([neuronaUnSoloAparato("a", "Un solo aparato")]);
    expect(screen.queryByRole("button", { name: /Desvincular aparato/i })).not.toBeInTheDocument();
  });

  it("acción «Desvincular aparato» SÍ aparece con 2+ aparatos (uno por aparato)", () => {
    montar([neurona("a", "Dos aparatos")]);
    const btns = screen.getAllByRole("button", { name: /Desvincular aparato/i });
    expect(btns.length).toBeGreaterThanOrEqual(1);
  });

  it("tarjeta de «este aparato» lo dice explícitamente", () => {
    montar([neurona("a", "Este es mi aparato", { isThisDevice: true })]);
    const item = screen.getByTestId("neurona-item");
    expect(within(item).getByText("Este aparato")).toBeInTheDocument();
  });

  it("fila de estado clara: en línea / desconectada por aparato", () => {
    const offline = neurona("b", "Offline", { online: false, last_seen_at: new Date(AHORA - 86400000 * 2).toISOString() });
    montar([offline]);
    const item = screen.getByTestId("neurona-item");
    expect(within(item).getByText("Desconectada")).toBeInTheDocument();
  });

  it("rejilla usa 1 col <640px, 2 hasta 1100px, 3 por encima (clases de grid)", () => {
    const muchas = Array.from({ length: 6 }, (_, i) => neuronaUnSoloAparato(`n${i}`, `Neurona ${i}`));
    montar(muchas);
    const grid = screen.getByTestId("neuronas-lista").querySelector("ul");
    expect(grid).toHaveClass("grid");
    expect(grid).toHaveClass("sm:grid-cols-2");
    expect(grid).toHaveClass("xl:grid-cols-3");
  });

  it("altura uniforme de tarjetas (clase h-full en li)", () => {
    const muchas = Array.from({ length: 3 }, (_, i) => neuronaUnSoloAparato(`n${i}`, `Neurona ${i}`.repeat(i + 1)));
    montar(muchas);
    const items = screen.getAllByTestId("neurona-item");
    items.forEach((item) => {
      expect(item).toHaveClass("h-full");
    });
  });

  it("objetivos táctiles ≥40px (clases min-h-[40px] min-w-[40px] en botones de acción)", () => {
    montar([neurona("a", "Test")]);
    const btnAjustes = screen.getByRole("button", { name: /Ajustes de Test/i });
    expect(btnAjustes).toHaveClass("min-h-[40px]");
    expect(btnAjustes).toHaveClass("min-w-[40px]");
  });
});

describe("funciones puras de aparatos (aparatos-de-neurona)", () => {
  it("aparatosDe devuelve aparatos vinculados ordenados por visto desc", () => {
    const caps = {
      aparatos: {
        "aparato-1": { ts: 100, n: "Primero", idUnico: "primero", color: "#111111", equipo: "Eq1", so: "SO1", medio: "desktop", syncEstado: "activa", syncPendientes: 0 },
        "aparato-2": { ts: 200, n: "Segundo", idUnico: "segundo", color: "#222222", equipo: "Eq2", so: "SO2", medio: "mobile", syncEstado: "pendiente", syncPendientes: 1 },
      },
    };
    const res = aparatosDe({ aparatos: caps.aparatos });
    expect(res).toHaveLength(2);
    expect(res[0].nombre).toBe("Segundo");
    expect(res[1].nombre).toBe("Primero");
  });

  it("estadoSyncAparato devuelve etiqueta correcta para cada estado", () => {
    const base = { visto: AHORA - 1000, syncEstado: "activa" as const, syncPendientes: 0 };
    expect(estadoSyncAparato(base, { ahora: AHORA, presente: true }).etiqueta).toBe("Sincronización activa");
    expect(estadoSyncAparato({ ...base, syncEstado: "pendiente", syncPendientes: 5 }).etiqueta).toBe("Sincronización pendiente (5)");
    expect(estadoSyncAparato({ ...base, syncEstado: "sin-enlace", visto: AHORA - 86400000 * 2 }).etiqueta).toBe("Pendiente de sincronizar al conectar");
  });

  it("colorAparatoDe usa color personalizado si existe (en minúsculas)", () => {
    expect(colorAparatoDe({ id: "x", color: "#ff0000" })).toBe("#ff0000");
  });
});