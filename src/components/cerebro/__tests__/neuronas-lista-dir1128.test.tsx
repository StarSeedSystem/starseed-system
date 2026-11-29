import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import NeuronasLista from "@/components/cerebro/neuronas-lista";
import { AppearanceProvider } from "@/context/appearance-context";
import type { Neuron } from "@/lib/neurons/neurons";

expect.extend(matchers);

const AHORA = Date.parse("2026-11-29T12:00:00Z");
const DIA_MS = 86_400_000;
const PERMISOS = { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true };

type Aparatos = NonNullable<Neuron["capabilities"]["aparatos"]>;

function neurona(
  id: string,
  name: string,
  aparatos: Aparatos,
  extra: Partial<Neuron> = {},
): Neuron {
  return {
    id,
    name,
    kind: "laptop",
    capabilities: { platform: "macOS", aparatos },
    permissions: PERMISOS,
    last_seen_at: new Date(AHORA).toISOString(),
    created_at: new Date(AHORA - 90 * DIA_MS).toISOString(),
    online: true,
    ...extra,
  };
}

const NOMBRE_LARGO = "Maggaboard de la mesa del estudio principal de Maggasukha";
const DOS_APARATOS: Neuron = neurona(
  "a",
  NOMBRE_LARGO,
  {
    "aparato-mac": {
      n: "MacBook de Maggasukha",
      idUnico: "magga-mac",
      color: "#38bdf8",
      so: "macOS",
      equipo: "MacBook Pro",
      syncEstado: "activa",
      ts: AHORA,
    },
    "aparato-movil": {
      n: "Móvil de bolsillo",
      idUnico: "magga-movil",
      color: "#f472b6",
      so: "Android",
      equipo: "Pixel",
      syncPendientes: 2,
      ts: AHORA,
    },
  },
  { isThisDevice: true },
);

const UN_APARATO: Neuron = neurona("sola", "Neurona de un solo aparato", {
  "aparato-unico": {
    n: "MacBook de Maggasukha",
    idUnico: "magga-mac",
    color: "#38bdf8",
    so: "macOS",
    equipo: "MacBook Pro",
    syncEstado: "activa",
    ts: AHORA,
  },
});

const TRES_APARATOS: Neuron = neurona(
  "tres",
  "Neurona con tres aparatos",
  {
    ...(DOS_APARATOS.capabilities.aparatos ?? {}),
    "aparato-tableta": {
      n: "Tableta del salón",
      idUnico: "magga-tab",
      color: "#a78bfa",
      so: "iPadOS",
      equipo: "iPad",
      ts: AHORA - DIA_MS,
    },
  },
  { isThisDevice: false },
);

function montar(neuronas: Neuron[], extras: { onRenombrar?: (id: string, nombre: string) => void; onDesvincularAparato?: (id: string) => void } = {}) {
  const acciones = {
    onAbrirFicha: vi.fn(),
    onApagarPermisos: vi.fn(),
    onArchivar: vi.fn(),
    onFusionar: vi.fn(),
    onRenombrar: vi.fn(),
    onDesvincularAparato: vi.fn(),
    ...extras,
  };
  render(
    <AppearanceProvider>
      <NeuronasLista neuronas={neuronas} ahora={AHORA} {...acciones} />
    </AppearanceProvider>,
  );
  return acciones;
}

afterEach(cleanup);

describe("CER1128A · tarjetas de neurona legibles y administrables", () => {
  it("muestra el nombre largo completo, sin truncate", () => {
    montar([DOS_APARATOS]);
    const nombre = screen.getByText(NOMBRE_LARGO);
    expect(nombre).toBeInTheDocument();
    expect(nombre.className).not.toContain("truncate");
    expect(nombre.className).toContain("break-words");
  });
  it("la tarjeta de este aparato lo dice", () => {
    montar([DOS_APARATOS]);
    const tarjeta = screen.getByTestId("neurona-item");
    expect(within(tarjeta).getByText("Este aparato")).toBeInTheDocument();
    expect(within(tarjeta).getByText("En línea")).toBeInTheDocument();
  });
  it("cada aparato muestra su estado de sincronización con texto", () => {
    montar([TRES_APARATOS]);
    expect(screen.getByText("Sincronización activa")).toBeInTheDocument();
    expect(screen.getByText("Pendiente (2)")).toBeInTheDocument();
    expect(screen.getByText("Sin enlace")).toBeInTheDocument();
  });
  it("cada aparato enseña su @id y su modelo y sistema", () => {
    montar([DOS_APARATOS]);
    expect(screen.getByText("@magga-mac")).toBeInTheDocument();
    expect(screen.getByText("@magga-movil")).toBeInTheDocument();
    expect(screen.getByText("MacBook Pro · macOS")).toBeInTheDocument();
    expect(screen.getByText("Pixel · Android")).toBeInTheDocument();
  });
  it("no ofrece «Desvincular aparato» cuando la neurona tiene uno solo", () => {
    montar([UN_APARATO]);
    expect(screen.queryByRole("button", { name: /Desvincular aparato/ })).toBeNull();
  });
  it("ofrece «Desvincular aparato» con dos o más y avisa al panel", () => {
    const acc = montar([DOS_APARATOS]);
    fireEvent.click(screen.getByRole("button", { name: /Desvincular aparato/ }));
    expect(acc.onDesvincularAparato).toHaveBeenCalledWith("a");
  });
  it("«Ajustes» abre la ficha de la neurona", () => {
    const acc = montar([UN_APARATO]);
    fireEvent.click(screen.getByRole("button", { name: "Ajustes" }));
    expect(acc.onAbrirFicha).toHaveBeenCalledWith("sola");
  });
  it("«Renombrar» abre un campo y guarda el nombre nuevo", () => {
    const acc = montar([UN_APARATO]);
    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }));
    const campo = screen.getByLabelText("Nuevo nombre para Neurona de un solo aparato");
    fireEvent.change(campo, { target: { value: "Neurona renombrada" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(acc.onRenombrar).toHaveBeenCalledWith("sola", "Neurona renombrada");
  });
});
