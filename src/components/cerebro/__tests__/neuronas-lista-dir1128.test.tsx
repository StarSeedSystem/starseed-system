import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import NeuronasLista from "@/components/cerebro/neuronas-lista";
import { AppearanceProvider } from "@/context/appearance-context";
import type { Neuron } from "@/lib/neurons/neurons";
expect.extend(matchers);

const AHORA = Date.parse("2026-11-28T12:00:00Z");
const PERMISOS = { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true };

type Aparatos = Record<string, Record<string, unknown>>;

function neurona(id: string, name: string, aparatos: Aparatos = {}, extra: Partial<Neuron> = {}): Neuron {
  return {
    id,
    name,
    kind: "laptop",
    capabilities: { platform: "macOS", aparatos },
    permissions: PERMISOS,
    last_seen_at: new Date(AHORA).toISOString(),
    created_at: new Date(AHORA - 90 * 86_400_000).toISOString(),
    online: true,
    ...extra,
  };
}

function montar(neuronas: Neuron[], acciones: Partial<Parameters<typeof NeuronasLista>[0]> = {}) {
  const props = {
    onAbrirFicha: vi.fn(),
    onApagarPermisos: vi.fn(),
    onArchivar: vi.fn(),
    onFusionar: vi.fn(),
    onRenombrar: vi.fn(),
    onDesvincularAparato: vi.fn(),
    ...acciones,
  };
  render(
    <AppearanceProvider>
      <NeuronasLista neuronas={neuronas} ahora={AHORA} {...props} />
    </AppearanceProvider>,
  );
  return props;
}

afterEach(cleanup);

const APARATO_ACTIVO: Aparatos = {
  "sync-aaaaaa": {
    n: "MaggaBook",
    idUnico: "maggabook-01",
    color: "#10b981",
    equipo: "MacBook Pro",
    so: "macOS",
    ts: AHORA - 1_000,
    syncEstado: "activa",
  },
};

const APARATO_PENDIENTE: Aparatos = {
  "sync-bbbbbb": {
    n: "Pixel de bolsillo",
    idUnico: "maggapixel-01",
    color: "#a855f7",
    equipo: "Pixel 8",
    so: "Android",
    ts: AHORA - 3 * 60_000,
    syncEstado: "pendiente",
    syncPendientes: 3,
  },
};

describe("tarjeta de neurona (DIR1128A)", () => {
  it("muestra el nombre largo completo, sin truncate", () => {
    const nombre = "iseed maggadroid de bolsillo para la casa del lago";
    montar([neurona("a", nombre)]);
    const el = screen.getByText(nombre);
    expect(el).toBeInTheDocument();
    expect(el.className).not.toContain("truncate");
  });

  it("muestra el estado de sincronización con texto en cada aparato", () => {
    montar([neurona("a", "Maggaboard", { ...APARATO_ACTIVO, ...APARATO_PENDIENTE })]);
    expect(screen.getAllByTestId("aparato-fila")).toHaveLength(2);
    expect(screen.getByText("Sincronización activa")).toBeInTheDocument();
    expect(screen.getByText("Sincronización pendiente (3)")).toBeInTheDocument();
  });

  it("«Desvincular aparato» solo aparece con dos o más aparatos", () => {
    montar([neurona("a", "Uno", APARATO_ACTIVO)]);
    expect(screen.queryByRole("button", { name: /Desvincular aparato/ })).toBeNull();
    cleanup();
    montar([neurona("a", "Dos", { ...APARATO_ACTIVO, ...APARATO_PENDIENTE })]);
    expect(screen.getByRole("button", { name: /Desvincular aparato/ })).toBeInTheDocument();
  });

  it("dice «Este aparato» solo en la tarjeta de este aparato", () => {
    montar([neurona("a", "Este", {}, { isThisDevice: true }), neurona("b", "Otro", {}, { online: false })]);
    const tarjetas = screen.getAllByTestId("neurona-item");
    expect(within(tarjetas[0]).getByText("Este aparato")).toBeInTheDocument();
    expect(within(tarjetas[1]).queryByText("Este aparato")).toBeNull();
  });

  it("«Ajustes» abre la ficha y «Renombrar» llama al manejador con el nombre nuevo", () => {
    const props = montar([neurona("a", "Maggaboard")]);
    fireEvent.click(screen.getByRole("button", { name: /Ajustes/ }));
    expect(props.onAbrirFicha).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getByRole("button", { name: /Renombrar/ }));
    const input = screen.getByLabelText(/Nuevo nombre para Maggaboard/);
    fireEvent.change(input, { target: { value: "Magga nueva" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    expect(props.onRenombrar).toHaveBeenCalledWith("a", "Magga nueva");
  });

  it("muestra el @id único, el modelo y el sistema de cada aparato", () => {
    montar([neurona("a", "Maggaboard", APARATO_PENDIENTE)]);
    expect(screen.getByText("@maggapixel-01")).toBeInTheDocument();
    expect(screen.getByText("Pixel 8 · Android")).toBeInTheDocument();
  });

  it("usa una rejilla de 1, 2 y 3 columnas según el ancho", () => {
    montar([neurona("a", "Maggaboard")]);
    const ul = screen.getAllByTestId("neurona-item")[0].closest("ul");
    expect(ul?.className).toContain("grid-cols-1");
    expect(ul?.className).toContain("sm:grid-cols-2");
    expect(ul?.className).toContain("min-[1101px]:grid-cols-3");
  });
});
