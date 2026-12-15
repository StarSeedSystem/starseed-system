import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import { anadirNodo, anadirArista, crearGrafo, type Nodo, type Grafo4D } from "@/lib/ramas4d/modelo";
import { filtrarPorFacetas, type SeleccionFacetas } from "@/lib/ramas4d/facetas";
import { ListaAccesible } from "@/components/ramas4d/lista-accesible";

function nodo(
  id: string,
  dueno: string,
  alcance: Nodo["alcance"] = "publico",
  tipo: Nodo["tipo"] = "archivo",
  formato: Nodo["formato"] = "texto",
  etiquetas: string[] = []
): Nodo {
  return {
    id,
    tipo,
    titulo: id,
    formato,
    ref: `/x/${id}`,
    alcance,
    dueno,
    capas: [],
    t_creado: Date.now(),
    t_actividad: Date.now(),
    peso: 1,
    etiquetas,
  };
}

function grafoSimple(): Grafo4D {
  const g = crearGrafo();
  anadirNodo(g, nodo("raiz", "yo", "publico", "carpeta", "texto"));
  anadirNodo(g, nodo("hijo1", "yo", "publico", "archivo", "texto"));
  anadirNodo(g, nodo("hijo2", "yo", "publico", "archivo", "imagen"));
  anadirArista(g, { de: "raiz", a: "hijo1", tipo: "contiene", t: 1, intensidad: 1 });
  anadirArista(g, { de: "raiz", a: "hijo2", tipo: "contiene", t: 1, intensidad: 1 });
  g.ramas.set("raiz", ["hijo1", "hijo2"]);
  return g;
}

async function expandirRaiz() {
  const raizItem = screen.getByRole("treeitem", { name: /raiz/i });
  fireEvent.keyDown(raizItem, { key: "ArrowRight" });
  await waitFor(() => expect(raizItem).toHaveAttribute("aria-expanded", "true"));
  return raizItem;
}

describe("ListaAccesible", () => {
  it("pinta 3 treeitems con aria-level 1 y 2 para grafo de 3 nodos (1 raíz, 2 hijos)", async () => {
    const g = grafoSimple();
    render(<ListaAccesible grafo={g} seleccionadoId={null} onSeleccionar={vi.fn()} />);

    const tree = screen.getByRole("tree");
    expect(tree).toBeInTheDocument();

    // Inicialmente solo la raíz está visible (colapsada)
    const raizItem = screen.getByRole("treeitem", { name: /raiz/i });
    expect(raizItem).toHaveAttribute("aria-level", "1");
    expect(raizItem).toHaveAttribute("aria-expanded", "false");

    // Al expandir, aparecen los 3 treeitems
    await expandirRaiz();

    // Usar queries específicas por nombre para evitar coincidir con el texto anidado del padre
    const raizExpanded = screen.getByRole("treeitem", { name: /raiz/i });
    expect(raizExpanded).toHaveAttribute("aria-expanded", "true");
    expect(raizExpanded).toHaveAttribute("aria-level", "1");

    const hijo1Item = screen.getByRole("treeitem", { name: /hijo1/i });
    expect(hijo1Item).toHaveAttribute("aria-level", "2");

    const hijo2Item = screen.getByRole("treeitem", { name: /hijo2/i });
    expect(hijo2Item).toHaveAttribute("aria-level", "2");

    // Verificar que hay 3 treeitems en total
    const treeItems = screen.getAllByRole("treeitem");
    expect(treeItems).toHaveLength(3);
  });

  it("ArrowDown mueve el foco al hijo", async () => {
    const g = grafoSimple();
    const onSeleccionar = vi.fn();
    render(<ListaAccesible grafo={g} seleccionadoId={null} onSeleccionar={onSeleccionar} />);

    const raizItem = screen.getByRole("treeitem", { name: /raiz/i });
    raizItem.focus();
    expect(raizItem).toHaveFocus();

    // Expandir primero para que el hijo exista en el DOM
    await expandirRaiz();

    fireEvent.keyDown(raizItem, { key: "ArrowDown" });

    const hijo1Item = await screen.findByRole("treeitem", { name: /hijo1/i });
    expect(hijo1Item).toHaveFocus();
  });

  it("ArrowRight sobre nodo con hijos lo expande (aria-expanded=true) y ArrowLeft lo colapsa", async () => {
    const g = grafoSimple();
    render(<ListaAccesible grafo={g} seleccionadoId={null} onSeleccionar={vi.fn()} />);

    const raizItem = screen.getByRole("treeitem", { name: /raiz/i });
    expect(raizItem).toHaveAttribute("aria-expanded", "false");

    fireEvent.keyDown(raizItem, { key: "ArrowRight" });
    await waitFor(() => expect(raizItem).toHaveAttribute("aria-expanded", "true"));

    const hijo1Item = await screen.findByRole("treeitem", { name: /hijo1/i });
    expect(hijo1Item).toBeInTheDocument();

    fireEvent.keyDown(raizItem, { key: "ArrowLeft" });
    await waitFor(() => expect(raizItem).toHaveAttribute("aria-expanded", "false"));
    expect(screen.queryByRole("treeitem", { name: /hijo1/i })).not.toBeInTheDocument();
  });

  it("Enter llama onSeleccionar con el id", async () => {
    const g = grafoSimple();
    const onSeleccionar = vi.fn();
    render(<ListaAccesible grafo={g} seleccionadoId={null} onSeleccionar={onSeleccionar} />);

    const raizItem = screen.getByRole("treeitem", { name: /raiz/i });
    raizItem.focus();
    fireEvent.keyDown(raizItem, { key: "Enter" });

    expect(onSeleccionar).toHaveBeenCalledWith("raiz");
  });

  it("con facetas que excluyen un nodo, ese nodo no aparece", async () => {
    const g = grafoSimple();
    const facetas: SeleccionFacetas = { formato: ["texto"] };
    const onSeleccionar = vi.fn();
    render(<ListaAccesible grafo={g} seleccionadoId={null} onSeleccionar={onSeleccionar} facetas={facetas} />);

    // Expandir para ver los hijos
    await expandirRaiz();

    // Con filtro formato=texto, raiz (texto) e hijo1 (texto) deberían aparecer, hijo2 (imagen) no
    expect(screen.getByRole("treeitem", { name: /raiz/i })).toBeInTheDocument();
    expect(screen.getByRole("treeitem", { name: /hijo1/i })).toBeInTheDocument();
    expect(screen.queryByRole("treeitem", { name: /hijo2/i })).not.toBeInTheDocument();
  });

  it("un grafo vacío muestra el texto 'Todavía no hay nada que mostrar'", () => {
    const g = crearGrafo();
    render(<ListaAccesible grafo={g} seleccionadoId={null} onSeleccionar={vi.fn()} />);

    expect(screen.getByText("Todavía no hay nada que mostrar")).toBeInTheDocument();
  });
});