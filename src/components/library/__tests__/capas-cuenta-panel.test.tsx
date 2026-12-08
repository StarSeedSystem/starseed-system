import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { CapasCuentaPanel } from "@/components/library/capas-cuenta-panel";
import type { CapaCuenta, ManifiestoCapa, PunteroCapa } from "@/lib/library/capas-cuenta";

const renderConApariencia = (ui: ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

const puntero: PunteroCapa = {
  id: "capa-produccion-uid-1",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
  driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canalMetaGenesis: "Producción audiovisual · diseño",
  versionManifiesto: 1,
  actualizadoEn: "2026-12-01T10:00:00Z",
};

const manifiesto: ManifiestoCapa = {
  version: 1,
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
                {
                  id: "arch-1",
                  nombre: "guion.md",
                  tamaño: 2048,
                  mtime: "2026-11-15T10:00:00Z",
                  origen: "ambos",
                  driveId: "drive-1",
                  maggaboxRuta: "01-guion/guion.md",
                  enlaceDrive: "https://drive.google.com/file/d/drive-1",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "cat-2",
      nombre: "Explicativos",
      proyectos: [
        {
          id: "proj-2",
          nombre: "OS Overview",
          etapas: [
            {
              id: "etapa-2",
              nombre: "05-referencias",
              archivos: [
                { id: "arch-2", nombre: "refs.md", tamaño: 512, mtime: "", origen: "drive", driveId: "drive-2" },
                { id: "arch-3", nombre: "notas.txt", tamaño: 10, mtime: "", origen: "maggabox", maggaboxRuta: "notas.txt" },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const capaLista: CapaCuenta = { puntero, manifiesto, estado: "listo" };
const capaSinNodo: CapaCuenta = {
  puntero,
  manifiesto: null,
  estado: "sin-nodo",
  error: "El nodo maggabox no está en línea. La capa se leerá desde Drive cuando esté disponible.",
};
const capaSinDrive: CapaCuenta = {
  puntero,
  manifiesto: null,
  estado: "sin-drive",
  error: "La sesión de Drive ha caducado. Reconecta Drive para ver los archivos de la nube.",
};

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

describe("CapasCuentaPanel · estado listo", () => {
  it("muestra el título, la descripción y el buscador", () => {
    renderConApariencia(<CapasCuentaPanel capas={[capaLista]} />);
    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
    expect(screen.getByText(/sincronizado desde la Maggabox y Drive/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Buscar en capas…")).toBeInTheDocument();
  });

  it("muestra la capa con sus estadísticas y categorías", () => {
    renderConApariencia(<CapasCuentaPanel capas={[capaLista]} />);
    expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText("2 cat.")).toBeInTheDocument();
    expect(screen.getByText("2 proj.")).toBeInTheDocument();
    expect(screen.getByText("2 etapas")).toBeInTheDocument();
    expect(screen.getByText("3 archivos")).toBeInTheDocument();
    expect(screen.getByText("Películas")).toBeInTheDocument();
    expect(screen.getByText("Explicativos")).toBeInTheDocument();
  });

  it("al buscar revela el archivo con su insignia y oculta lo demás", () => {
    renderConApariencia(<CapasCuentaPanel capas={[capaLista]} />);
    fireEvent.change(screen.getByPlaceholderText("Buscar en capas…"), { target: { value: "guion" } });
    expect(screen.getByText("guion.md")).toBeInTheDocument();
    expect(screen.getByText("En ambos")).toBeInTheDocument();
    expect(screen.queryByText("Explicativos")).not.toBeInTheDocument();
  });

  it("abre el archivo con el callback al pulsarlo", () => {
    const onAbrirArchivo = vi.fn();
    renderConApariencia(<CapasCuentaPanel capas={[capaLista]} onAbrirArchivo={onAbrirArchivo} />);
    fireEvent.change(screen.getByPlaceholderText("Buscar en capas…"), { target: { value: "guion" } });
    fireEvent.click(screen.getByText("guion.md"));
    expect(onAbrirArchivo).toHaveBeenCalledTimes(1);
    expect(onAbrirArchivo.mock.calls[0][0].nombre).toBe("guion.md");
  });

  it("distingue las insignias Maggabox, Drive y Fuera de línea", () => {
    const manifiestoOrigenes: ManifiestoCapa = {
      version: 2,
      actualizadoEn: "2026-12-02T10:00:00Z",
      categorias: [
        {
          id: "cat-o",
          nombre: "Orígenes",
          proyectos: [
            {
              id: "proj-o",
              nombre: "Variantes",
              etapas: [
                {
                  id: "etapa-o",
                  nombre: "01-copias",
                  archivos: [
                    { id: "a-nodo", nombre: "solo-nodo.md", tamaño: 1, mtime: "", origen: "maggabox", maggaboxRuta: "solo-nodo.md" },
                    { id: "a-drive", nombre: "solo-drive.md", tamaño: 2, mtime: "", origen: "drive", driveId: "d-2" },
                    { id: "a-fuera", nombre: "sin-fuente.md", tamaño: 3, mtime: "", origen: "fuera-de-linea" },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    renderConApariencia(<CapasCuentaPanel capas={[{ puntero, manifiesto: manifiestoOrigenes, estado: "listo" }]} />);
    fireEvent.change(screen.getByPlaceholderText("Buscar en capas…"), { target: { value: "solo" } });
    expect(screen.getByText("Maggabox")).toBeInTheDocument();
    expect(screen.getByText("Drive")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Buscar en capas…"), { target: { value: "sin-fuente" } });
    expect(screen.getByText("Fuera de línea")).toBeInTheDocument();
  });

  it("marca «Difiere» cuando las dos copias no coinciden", () => {
    const manifiestoDifiere: ManifiestoCapa = {
      version: 1,
      actualizadoEn: "2026-12-01T10:00:00Z",
      categorias: [
        {
          id: "cat-d",
          nombre: "Conflictos",
          proyectos: [
            {
              id: "proj-d",
              nombre: "Copia divergente",
              etapas: [
                {
                  id: "etapa-d",
                  nombre: "01-copias",
                  archivos: [
                    {
                      id: "arch-d",
                      nombre: "difiere.txt",
                      tamaño: 100,
                      mtime: "2026-12-01T10:00:00Z",
                      origen: "difiere",
                      driveId: "drive-difiere",
                      maggaboxRuta: "test/difiere.txt",
                      sha256: "maggabox-sha",
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    renderConApariencia(<CapasCuentaPanel capas={[{ puntero, manifiesto: manifiestoDifiere, estado: "listo" }]} />);
    fireEvent.change(screen.getByPlaceholderText("Buscar en capas…"), { target: { value: "difiere" } });
    expect(screen.getByText("Difiere")).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel · estados honestos", () => {
  it("muestra nodo fuera de línea y reintenta", () => {
    const onRefrescar = vi.fn();
    renderConApariencia(<CapasCuentaPanel capas={[capaSinNodo]} onRefrescar={onRefrescar} />);
    expect(screen.getByText(/Nodo fuera de línea/i)).toBeInTheDocument();
    expect(screen.getByText(/no está en línea/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText(/Reintentar/i));
    expect(onRefrescar).toHaveBeenCalledTimes(1);
  });

  it("muestra Drive no disponible", () => {
    renderConApariencia(<CapasCuentaPanel capas={[capaSinDrive]} onRefrescar={() => {}} />);
    expect(screen.getByText(/Drive no disponible/i)).toBeInTheDocument();
    expect(screen.getByText(/sesión de Drive ha caducado/i)).toBeInTheDocument();
  });

  it("muestra carga global y no una lista vacía fingida", () => {
    renderConApariencia(<CapasCuentaPanel capas={[]} cargando />);
    expect(screen.getByText(/Leyendo las capas de tu cuenta/i)).toBeInTheDocument();
    expect(screen.queryByText(/No hay capas registradas/i)).not.toBeInTheDocument();
  });

  it("muestra el estado de carga de una capa concreta", () => {
    const capaCargando: CapaCuenta = { puntero, manifiesto: null, estado: "cargando" };
    renderConApariencia(<CapasCuentaPanel capas={[capaCargando]} />);
    expect(screen.getByText(/Cargando Producción StarSeed/i)).toBeInTheDocument();
  });

  it("sin capas explica qué falta, sin fingir vacío", () => {
    renderConApariencia(<CapasCuentaPanel capas={[]} />);
    expect(screen.getByText(/No hay capas registradas/i)).toBeInTheDocument();
    expect(screen.getByText(/se crea al sincronizar desde la Maggabox o Drive/i)).toBeInTheDocument();
  });
});
