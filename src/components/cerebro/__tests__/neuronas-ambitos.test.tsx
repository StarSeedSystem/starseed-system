import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import NeuronasAmbitos from "@/components/cerebro/neuronas-ambitos";
import { AppearanceProvider } from "@/context/appearance-context";
import type { Neuron } from "@/lib/neurons/neurons";
import type { NodoFuente } from "@/lib/cerebros/ambitos-neuronas";
expect.extend(matchers);

const PERMISOS = { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true };
const N: Neuron[] = [{ id: "n1", name: "Maggaboard", kind: "laptop", capabilities: { platform: "macOS" } as never, permissions: PERMISOS, online: true }];
const NODOS: NodoFuente[] = [
  { id: "b1", name: "Mi cuenta", scope: "account", owner: "yo", servers: [{}] },
  { id: "b3", name: "Grupo huerto", scope: "group", owner: "yo" },
];
afterEach(cleanup);
const montar = (nodos: NodoFuente[] | null) =>
  render(<AppearanceProvider><NeuronasAmbitos neuronas={N} nodos={nodos} yo="yo" onAbrirFicha={vi.fn()} /></AppearanceProvider>);

describe("NeuronasAmbitos (CER1128C)", () => {
  it("muestra las cuatro secciones con su contador", () => {
    montar(NODOS);
    expect(screen.getByRole("button", { name: /Mis neuronas/ })).toBeInTheDocument();
    expect(screen.getByTestId("contador-mias")).toHaveTextContent("1");
    expect(screen.getByTestId("contador-nodosPrivados")).toHaveTextContent("1");
    expect(screen.getByTestId("contador-publicasAdministro")).toHaveTextContent("1");
    expect(screen.getByTestId("contador-publicasParticipo")).toHaveTextContent("0");
  });

  it("vacío honesto por sección con qué hacer", () => {
    montar(NODOS);
    expect(screen.getByTestId("vacio-publicasParticipo")).toHaveTextContent(/Cuando un grupo, comunidad o página te dé acceso/);
  });

  it("sin fuente de nodos lo dice en vez de inventar", () => {
    montar(null);
    expect(screen.getByTestId("vacio-nodosPrivados")).toHaveTextContent(/No se pudieron leer tus nodos/);
    expect(screen.queryAllByTestId("nodo-item")).toHaveLength(0);
  });

  it("las secciones se pliegan y se despliegan", () => {
    montar(NODOS);
    const b = screen.getByRole("button", { name: /Mis nodos privados/ });
    expect(b).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(b);
    expect(b).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Mi cuenta")).toBeNull();
  });

  it("una sola búsqueda filtra las cuatro secciones y abre las que coinciden", () => {
    montar(NODOS);
    fireEvent.change(screen.getByLabelText("Buscar en todos los ámbitos"), { target: { value: "HUERTO" } });
    expect(screen.getByText("Grupo huerto")).toBeInTheDocument();
    expect(screen.getByTestId("contador-nodosPrivados")).toHaveTextContent("0");
    expect(screen.getByRole("button", { name: /Mis nodos privados/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: /Públicas que administro/ })).toHaveAttribute("aria-expanded", "true");
  });
});
