import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { CapasCuentaPanel } from "@/components/library/capas-cuenta-panel";
import type { EstadoCapa } from "@/lib/library/capas-cuenta";

const renderConApariencia = (ui: ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

function estadoListo(): EstadoCapa {
  return {
    capa: {
      id: "produccion-starseed",
      nombre: "Producción StarSeed",
      nodo: "maggabox",
      ruta: "capas_privadas/maggasukha/produccion-starseed",
      rutaManifiesto: "capas_privadas/maggasukha/produccion-starseed/manifiesto.json",
      driveFolderId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
      canal: "Producción audiovisual · diseño",
      estado: "activa",
      actualizado: null,
    },
    manifiesto: {
      version: 1,
      capa_id: "produccion-starseed",
      capa_nombre: "Producción StarSeed",
      actualizado: "2026-12-01T00:00:00.000Z",
      entradas: [
        { nombre: "guion.md", ruta_relativa: "peliculas/Proyecto A/01-guion/guion.md", drive_id: null, sha256: "sha-1", size_bytes: 10, mtime: "2026-12-01T00:00:00.000Z", origen: "ambos" as const, tipo: "archivo" as const },
      ],
    },
    arbol: [
      {
        id: "categoria-peliculas",
        nombre: "peliculas",
        ruta: "peliculas",
        tipo: "categoria" as const,
        hijos: [
          {
            id: "proyecto-a",
            nombre: "Proyecto A",
            ruta: "peliculas/Proyecto A",
            tipo: "proyecto" as const,
            hijos: [
              {
                id: "etapa-01-guion",
                nombre: "01-guion",
                ruta: "peliculas/Proyecto A/01-guion",
                tipo: "etapa" as const,
                archivo: {
                  nombre: "guion.md",
                  ruta: "peliculas/Proyecto A/01-guion/guion.md",
                  insignia: "ambos" as const,
                  driveId: null as string | null,
                  sha256: "sha-1" as string,
                  sizeBytes: 10 as number,
                  mtime: "2026-12-01T00:00:00.000Z" as string,
                  tipo: "archivo" as const,
                  ausenteDesde: null as string | null,
                  origen: "ambos" as const,
                },
                hijos: [],
              },
            ],
          },
        ],
      },
    ],
    totalArchivos: 1,
    nodoEnLinea: true,
    driveEnLinea: true,
    aviso: null,
  };
}

function estadoSinNodo(): EstadoCapa {
  return {
    ...estadoListo(),
    nodoEnLinea: false,
    driveEnLinea: false,
    aviso: "El nodo «maggabox» está fuera de línea y no hay sesión de Drive.",
    arbol: [],  // sin árbol cuando el nodo no está en línea
  };
}

function estadoSinDrive(): EstadoCapa {
  return {
    ...estadoListo(),
    driveEnLinea: false,
    aviso: "Sin sesión de Drive: se muestra lo que hay en el nodo.",
    arbol: estadoListo().arbol,  // árbol sigue visible desde Drive
  };
}

beforeEach(() => {
  if (typeof window !== "undefined") {
    window.matchMedia =
      window.matchMedia ||
      (() =>
        ({
          matches: false,
          media: "",
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as unknown as MediaQueryList);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

describe("CapasCuentaPanel · renderiza correctamente", () => {
  it("muestra título y descripción", () => {
    renderConApariencia(<CapasCuentaPanel capas={[estadoListo()]} />);
    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
  });

  it("muestra la capa con árbol", () => {
    renderConApariencia(<CapasCuentaPanel capas={[estadoListo()]} />);
    expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText("peliculas")).toBeInTheDocument();
  });

  it("muestra botón Actualizar", () => {
    renderConApariencia(<CapasCuentaPanel capas={[estadoListo()]} />);
    expect(screen.getByText("Actualizar")).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel · estados honestos", () => {
  it("muestra estado de carga cuando capas vacío y cargando", () => {
    renderConApariencia(<CapasCuentaPanel capas={[]} cargando />);
    expect(screen.getByText(/Leyendo las capas de tu cuenta/i)).toBeInTheDocument();
  });

  it("renderiza sin capas sin fingir vacío", () => {
    const { container } = renderConApariencia(<CapasCuentaPanel capas={[]} />);
    const heading = container.querySelector("h2");
    expect(heading).toBeInTheDocument();
  });
});