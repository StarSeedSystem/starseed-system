import { render, screen, cleanup } from "@testing-library/react";
import { describe, it, expect, afterEach } from "vitest";
import { CapasCuentaPanel } from "@/components/library/capas-cuenta-panel";
import {
  insigniaDe,
  labelInsignia,
  colorInsignia,
  arbolDesdeManifiesto,
  CAPA_PRODUCCION_STARSEED,
  capasPorDefecto,
} from "@/lib/library/capas-cuenta";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";

const renderWithAppearance = (ui: React.ReactElement) =>
  render(<AppearanceProvider>{ui}</AppearanceProvider>);

afterEach(() => {
  cleanup();
});

const archivoMaggabox = {
  id: "a1",
  nombre: "guion.md",
  tipo: "Markdown",
  origen: "maggabox" as const,
  estado: "en-linea" as const,
};
const archivoDrive = {
  id: "a2",
  nombre: "ficha.pdf",
  tipo: "PDF",
  origen: "drive" as const,
  estado: "en-linea" as const,
  enlaceDrive: "https://drive.google.com/file/d/xyz",
};
const archivoAmbos = {
  id: "a3",
  nombre: "poster.png",
  tipo: "Imagen",
  origen: "ambos" as const,
  estado: "en-linea" as const,
};
const archivoDifiere = {
  id: "a4",
  nombre: "notas.txt",
  tipo: "Texto",
  origen: "drive" as const,
  estado: "difiere" as const,
};
const archivoFuera = {
  id: "a5",
  nombre: "borrador.md",
  tipo: "Markdown",
  origen: "maggabox" as const,
  estado: "fuera-de-linea" as const,
};

const arbol = {
  capa: CAPA_PRODUCCION_STARSEED,
  categorias: [
    {
      id: "cat-1",
      nombre: "Preproducción",
      proyectos: [
        {
          id: "proy-1",
          nombre: "Corto anuncio",
          etapas: [
            {
              id: "etapa-1",
              nombre: "Guion",
              archivos: [archivoMaggabox, archivoDrive],
            },
            {
              id: "etapa-2",
              nombre: "Referencias",
              archivos: [archivoAmbos, archivoDifiere, archivoFuera],
            },
          ],
        },
      ],
    },
  ],
  actualizado: "2026-12-08T00:00:00Z",
  fuente: "nodo" as const,
};

describe("capas-cuenta-panel - insignias (puras)", () => {
  it("insigniaDe devuelve 'maggabox' para archivo solo en el nodo", () => {
    expect(insigniaDe(archivoMaggabox)).toBe("maggabox");
  });

  it("insigniaDe devuelve 'drive' para archivo solo de Drive", () => {
    expect(insigniaDe(archivoDrive)).toBe("drive");
  });

  it("insigniaDe devuelve 'ambos' cuando está en nodo y Drive", () => {
    expect(insigniaDe(archivoAmbos)).toBe("ambos");
  });

  it("insigniaDe devuelve 'difiere' cuando las versiones difieren", () => {
    expect(insigniaDe(archivoDifiere)).toBe("difiere");
  });

  it("insigniaDe devuelve 'fuera-de-linea' cuando el nodo no responde", () => {
    expect(insigniaDe(archivoFuera)).toBe("fuera-de-linea");
  });

  it("labelInsignia devuelve textos en español con acentos", () => {
    expect(labelInsignia("maggabox")).toBe("Maggabox");
    expect(labelInsignia("drive")).toBe("Drive");
    expect(labelInsignia("ambos")).toBe("En ambos");
    expect(labelInsignia("difiere")).toBe("Difiere");
    expect(labelInsignia("fuera-de-linea")).toBe("Fuera de línea");
  });

  it("colorInsignia devuelve una clase de Tailwind por insignia", () => {
    expect(typeof colorInsignia("maggabox")).toBe("string");
    expect(colorInsignia("fuera-de-linea")).toContain("rose");
  });
});

describe("capas-cuenta-panel - árbol desde manifiesto (puro)", () => {
  it("arbolDesdeManifiesto construye categorías, proyectos y etapas", () => {
    const categorias = arbol.categorias;
    const resultado = arbolDesdeManifiesto(
      { actualizado: "2026-12-08T00:00:00Z", arbol: { categorias }, capa: CAPA_PRODUCCION_STARSEED },
      CAPA_PRODUCCION_STARSEED,
    );
    expect(resultado.capa.id).toBe("produccion-starseed");
    expect(resultado.categorias).toHaveLength(1);
    expect(resultado.categorias[0].nombre).toBe("Preproducción");
    expect(resultado.categorias[0].proyectos).toHaveLength(1);
    expect(resultado.categorias[0].proyectos[0].etapas).toHaveLength(2);
    expect(resultado.categorias[0].proyectos[0].etapas[0].archivos).toHaveLength(2);
  });

  it("arbolDesdeManifiesto sin manifiesto devuelve árbol vacío con error honesto", () => {
    const arbol = arbolDesdeManifiesto(null, CAPA_PRODUCCION_STARSEED);
    expect(arbol.categorias).toHaveLength(0);
    expect(arbol.fuente).toBe("ninguna");
    expect(arbol.error).toBeTruthy();
  });
});

describe("capas-cuenta-panel - semilla", () => {
  it("capasPorDefecto incluye Producción StarSeed", () => {
    const capas = capasPorDefecto();
    expect(capas).toHaveLength(1);
    expect(capas[0].nombre).toBe("Producción StarSeed");
    expect(capas[0].nodo).toBe("maggabox");
    expect(capas[0].driveCarpetaRaizId).toBe("1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY");
  });
});

describe("capas-cuenta-panel - renderizado", () => {
  it("muestra el árbol de la capa con insignias de cada archivo", () => {
    renderWithAppearance(
      <CapasCuentaPanel capas={[CAPA_PRODUCCION_STARSEED]} arbol={arbol} />,
    );
    expect(screen.getAllByText("Producción StarSeed").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Preproducción")).toBeInTheDocument();
    expect(screen.getByText("Corto anuncio")).toBeInTheDocument();
    expect(screen.getByText("Guion")).toBeInTheDocument();
    expect(screen.getByText("guion.md")).toBeInTheDocument();
    expect(screen.getByText("ficha.pdf")).toBeInTheDocument();
    expect(screen.getByText("Maggabox")).toBeInTheDocument();
    expect(screen.getByText("Drive")).toBeInTheDocument();
    expect(screen.getByText("En ambos")).toBeInTheDocument();
    expect(screen.getByText("Difiere")).toBeInTheDocument();
    expect(screen.getByText("Fuera de línea")).toBeInTheDocument();
  });

  it("muestra estado honesto cuando no hay manifiesto (sin lista vacía fingida)", () => {
    renderWithAppearance(
      <CapasCuentaPanel
        capas={[CAPA_PRODUCCION_STARSEED]}
        arbol={{ capa: CAPA_PRODUCCION_STARSEED, categorias: [], actualizado: "2026-12-08T00:00:00Z", fuente: "ninguna" }}
      />,
    );
    expect(screen.getByText(/no se pudo leer el árbol de la capa/i)).toBeInTheDocument();
  });

  it("muestra mensaje cuando la cuenta no tiene capas registradas", () => {
    renderWithAppearance(<CapasCuentaPanel capas={[]} arbol={null} />);
    expect(screen.getByText(/no tiene capas registradas/i)).toBeInTheDocument();
  });
});
