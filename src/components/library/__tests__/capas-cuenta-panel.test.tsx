import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import { AppearanceProvider } from "@/context/appearance-context";
import { CapasCuentaPanel } from "@/components/library/capas-cuenta-panel";
import {
  crearPunteroProduccionStarSeed,
  estadoCapaLista,
  estadoCapaSinDrive,
  estadoCapaSinNodo,
  type CapaCuenta,
  type ManifiestoCapa,
} from "@/lib/library/capas-cuenta";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const manifiesto: ManifiestoCapa = {
  version: 7,
  actualizadoEn: "2026-12-01T10:00:00Z",
  categorias: [
    {
      id: "cat-1",
      nombre: "Películas",
      proyectos: [
        {
          id: "proj-1",
          nombre: "Génesis del símbolo",
          etapas: [
            {
              id: "etapa-1",
              nombre: "01-guion",
              archivos: [
                { id: "a-1", nombre: "guion.md", tamaño: 2048, mtime: "2026-11-15T10:00:00Z", origen: "ambos", driveId: "d-1", maggaboxRuta: "01-guion/guion.md", enlaceDrive: "https://drive.google.com/file/d/d-1" },
                { id: "a-2", nombre: "notas.txt", tamaño: 10, mtime: "2026-11-15T10:00:00Z", origen: "maggabox", maggaboxRuta: "01-guion/notas.txt" },
                { id: "a-3", nombre: "refs.md", tamaño: 512, mtime: "2026-11-15T10:00:00Z", origen: "drive", driveId: "d-3" },
                { id: "a-4", nombre: "storyboard.png", tamaño: 4096, mtime: "2026-11-15T10:00:00Z", origen: "difiere", driveId: "d-4", maggaboxRuta: "01-guion/storyboard.png" },
                { id: "a-5", nombre: "pendiente.docx", tamaño: 0, mtime: "", origen: "fuera-de-linea" },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const puntero = crearPunteroProduccionStarSeed("uid-test");

const capaLista: CapaCuenta = estadoCapaLista(puntero, manifiesto);

const renderPanel = (props: ComponentProps<typeof CapasCuentaPanel>) =>
  render(
    <AppearanceProvider>
      <CapasCuentaPanel {...props} />
    </AppearanceProvider>,
  );

const expandir = (nombre: string) =>
  fireEvent.click(screen.getByRole("button", { name: `Expandir ${nombre}` }));

describe("CapasCuentaPanel · estructura del árbol", () => {
  it("muestra el encabezado y la leyenda de insignias", () => {
    renderPanel({ capas: [capaLista] });
    expect(screen.getByRole("region", { name: "Capas de mi cuenta" })).toBeInTheDocument();
    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
    expect(screen.getByText(/Maggabox · Drive · En ambos · Difiere · Fuera de línea/)).toBeInTheDocument();
  });

  it("despliega categoría → proyecto → etapa → archivos con sus estadísticas", () => {
    renderPanel({ capas: [capaLista] });

    expect(screen.getByText("Películas")).toBeInTheDocument();
    expect(screen.getByText("Génesis del símbolo")).toBeInTheDocument();
    expect(screen.getByText("1 cat.")).toBeInTheDocument();
    expect(screen.getByText("1 proj.")).toBeInTheDocument();
    expect(screen.getByText("1 etapas")).toBeInTheDocument();
    expect(screen.getAllByText("5 archivos").length).toBeGreaterThan(0);
    expect(screen.getByText("v7")).toBeInTheDocument();

    expandir("Génesis del símbolo");
    expandir("01-guion");

    expect(screen.getByText("guion.md")).toBeInTheDocument();
    expect(screen.getByText("notas.txt")).toBeInTheDocument();
    expect(screen.getByText("refs.md")).toBeInTheDocument();
    expect(screen.getByText("storyboard.png")).toBeInTheDocument();
    expect(screen.getByText("pendiente.docx")).toBeInTheDocument();
  });

  it("pinta la insignia correcta para cada origen", () => {
    renderPanel({ capas: [capaLista] });
    expandir("Génesis del símbolo");
    expandir("01-guion");

    expect(screen.getByText("En ambos")).toBeInTheDocument();
    expect(screen.getByText("Maggabox")).toBeInTheDocument();
    expect(screen.getByText("Drive")).toBeInTheDocument();
    expect(screen.getByText("Difiere")).toBeInTheDocument();
    expect(screen.getByText("Fuera de línea")).toBeInTheDocument();
  });

  it("abre un archivo por la interfaz pública y enlaza a Drive", () => {
    const onAbrirArchivo = vi.fn();
    renderPanel({ capas: [capaLista], onAbrirArchivo });
    expandir("Génesis del símbolo");
    expandir("01-guion");

    fireEvent.click(screen.getByRole("button", { name: "guion.md" }));
    expect(onAbrirArchivo).toHaveBeenCalledTimes(1);
    expect(onAbrirArchivo.mock.calls[0][0]).toMatchObject({ id: "a-1", nombre: "guion.md" });

    const enlace = screen.getByRole("link", { name: "Abrir guion.md en Drive" });
    expect(enlace).toHaveAttribute("href", "https://drive.google.com/file/d/d-1");
  });

  it("filtra por búsqueda y avisa cuando no coincide nada", () => {
    renderPanel({ capas: [capaLista] });

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar en capas de la cuenta" }), {
      target: { value: "notas" },
    });
    expect(screen.getByText("notas.txt")).toBeInTheDocument();
    expect(screen.queryByText("guion.md")).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar en capas de la cuenta" }), {
      target: { value: "inexistente" },
    });
    expect(screen.getByText("Ningún archivo coincide con la búsqueda.")).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel · estados honestos", () => {
  it("al cargar muestra un aviso de lectura, nunca una lista vacía fingida", () => {
    renderPanel({ capas: [], cargando: true });
    expect(screen.getByText("Leyendo las capas de tu cuenta…")).toBeInTheDocument();
    expect(screen.queryByText("No hay capas registradas para esta cuenta todavía.")).not.toBeInTheDocument();
  });

  it("sin capas registradas explica qué falta y cómo se siembra", () => {
    renderPanel({ capas: [] });
    expect(screen.getByText("No hay capas registradas para esta cuenta todavía.")).toBeInTheDocument();
    expect(screen.getByText(/capa semilla «Producción StarSeed»/)).toBeInTheDocument();
  });

  it("con el nodo fuera de línea lo dice y permite reintentar", () => {
    const onRefrescar = vi.fn();
    renderPanel({ capas: [estadoCapaSinNodo(puntero)], onRefrescar });
    expect(screen.getByText("Nodo fuera de línea: Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText(/no está en línea/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
    expect(onRefrescar).toHaveBeenCalledTimes(1);
  });

  it("con Drive caducado lo dice en lugar de inventar archivos", () => {
    renderPanel({ capas: [estadoCapaSinDrive(puntero)] });
    expect(screen.getByText("Drive no disponible: Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText(/sesión de Drive ha caducado/)).toBeInTheDocument();
    expect(screen.queryByText("guion.md")).not.toBeInTheDocument();
  });

  it("el botón Actualizar del encabezado pide refrescar la capa", () => {
    const onRefrescar = vi.fn();
    renderPanel({ capas: [capaLista], onRefrescar });
    fireEvent.click(screen.getByRole("button", { name: /Actualizar/ }));
    expect(onRefrescar).toHaveBeenCalledTimes(1);
  });
});
