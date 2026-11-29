import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import { AppearanceProvider } from "@/context/appearance-context";
import type { Neuron } from "@/lib/neurons/neurons";
expect.extend(matchers);

// CER1128-DISEÑO · lo nuevo de Cerebros › Neuronas: «ID y color» desde la tarjeta de este aparato, ámbitos sin repetir
// «Mis neuronas» y el plegable accesible.
const guardarId = vi.fn().mockResolvedValue({ estado: "reservado", visible: "maggamac-02" });
const renombrar = vi.fn().mockResolvedValue(true);
vi.mock("@/lib/neurons/neurons", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/neurons/neurons")>();
  return {
    ...actual,
    guardarIdUnicoEsteAparato: (id: string) => guardarId(id),
    renombrarEsteAparato: (n: string) => renombrar(n),
    comprobarIdLibreEsteAparato: vi.fn().mockResolvedValue("libre"),
    colorEsteAparato: () => "#22d3ee",
    nombreEsteAparato: () => "MacBook",
  };
});

import NeuronaTarjeta from "@/components/cerebro/neurona-tarjeta";
import NeuronasAmbitos from "@/components/cerebro/neuronas-ambitos";
import { Plegable } from "@/components/organizar/plegable";

const AHORA = Date.parse("2026-11-28T12:00:00Z");
const PERMISOS = { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true };
const APARATOS = { "sync-mac-0001": { n: "MacBook", idUnico: "maggamac", color: "#22d3ee", syncEstado: "activa", so: "macOS", ts: AHORA - 60_000 } };
const neurona = (id: string, name: string, extra: Partial<Neuron> = {}): Neuron =>
  ({ id, name, kind: "laptop", capabilities: { platform: "macOS", aparatos: APARATOS } as never, permissions: PERMISOS, online: true, ...extra });

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const envolver = (ui: React.ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

describe("Cerebros › Neuronas (CER1128-DISEÑO)", () => {
  it("la tarjeta de ESTE aparato deja cambiar el ID único y el color, y lo guarda reservándolo en la red", async () => {
    envolver(<NeuronaTarjeta neurona={neurona("n1", "Maggaboard", { isThisDevice: true })} ahora={AHORA} onAbrirFicha={vi.fn()} esteAparatoId="sync-mac-0001" />);
    const boton = screen.getByRole("button", { name: /ID y color/ });
    expect(boton).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(boton);
    expect(boton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("selector-color-aparato")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("ID único en la red"), { target: { value: "maggamac-02" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(guardarId).toHaveBeenCalledWith("maggamac-02"));
    await waitFor(() => expect(renombrar).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByTestId("identidad-este-aparato")).not.toBeInTheDocument());
  });

  it("en una neurona sin este aparato no se ofrece «ID y color»", () => {
    envolver(<NeuronaTarjeta neurona={neurona("n2", "Otra")} ahora={AHORA} onAbrirFicha={vi.fn()} esteAparatoId="sync-otro" />);
    expect(screen.queryByRole("button", { name: /ID y color/ })).not.toBeInTheDocument();
  });

  it("los ámbitos no repiten «Mis neuronas» cuando ya se ven arriba, y los nodos tienen «Abrir cerebro»", () => {
    const abrir = vi.fn();
    envolver(
      <NeuronasAmbitos
        neuronas={[neurona("n1", "Maggaboard")]}
        nodos={[{ id: "b1", name: "Cerebro de casa", scope: "account", owner: "yo", servers: [{}] }]}
        yo="yo"
        onAbrirFicha={vi.fn()}
        onAbrirNodo={abrir}
        ocultarMias
      />,
    );
    expect(screen.queryByTestId("contador-mias")).not.toBeInTheDocument();
    expect(screen.queryAllByTestId("neurona-item")).toHaveLength(0);
    const botones = screen.getAllByRole("button", { name: "Abrir cerebro" });
    fireEvent.click(botones[0]);
    expect(abrir).toHaveBeenCalledWith("b1");
  });

  it("el plegable es accesible y monta su contenido al abrirse", () => {
    render(<Plegable titulo="Avanzado" montarAlAbrir><p>Contenido pesado</p></Plegable>);
    const cab = screen.getByRole("button", { name: /Avanzado/ });
    expect(cab).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Contenido pesado")).not.toBeInTheDocument();
    fireEvent.click(cab);
    expect(cab).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Contenido pesado")).toBeVisible();
  });
});
