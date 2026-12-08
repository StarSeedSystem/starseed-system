import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, it, expect, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { CapasCuentaPanel } from "@/components/library/capas-cuenta-panel";
import type {
  ArchivoNodo,
  CapaCuenta,
  CategoriaNodo,
  EstadoCapa,
  Insignia,
} from "@/lib/library/capas-cuenta";

const capa: CapaCuenta = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
  driveIdRaiz: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal: "Producción audiovisual · diseño",
  estado: "activa",
};

function archivo(nombre: string, insignia: Insignia, driveId: string | null = null): ArchivoNodo {
  return {
    nombre,
    rutaRelativa: `peliculas/genesis/01-guion/${nombre}`,
    insignia,
    driveId,
    mtime: null,
    enlaceDrive: driveId ? `https://drive.google.com/file/d/${driveId}/view` : null,
  };
}

const arbol: CategoriaNodo[] = [
  {
    nombre: "Películas",
    rutaRelativa: "peliculas",
    archivos: [],
    proyectos: [
      {
        nombre: "Génesis del símbolo",
        rutaRelativa: "peliculas/genesis",
        archivos: [],
        etapas: [
          {
            nombre: "01-guion",
            rutaRelativa: "peliculas/genesis/01-guion",
            archivos: [
              archivo("guion.md", "ambos", "drive-1"),
              archivo("notas.txt", "maggabox"),
              archivo("refs.md", "drive", "drive-2"),
              archivo("difiere.md", "difiere", "drive-3"),
              archivo("pendiente.md", "fuera-de-linea"),
            ],
          },
        ],
      },
    ],
  },
];

const estadoOk: EstadoCapa = {
  tipo: "ok",
  arbol,
  actualizado: "2026-12-01T10:00:00Z",
};

describe("CapasCuentaPanel · árbol e insignias", () => {
  it("muestra la cabecera, la capa y sus datos de nodo y Drive", () => {
    render(<CapasCuentaPanel capas={[capa]} estados={{ [capa.id]: estadoOk }} />);
    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
    expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText("Producción audiovisual · diseño")).toBeInTheDocument();
    expect(screen.getByText(/maggabox · capas_privadas/)).toBeInTheDocument();
    expect(screen.getByText(/Drive · 1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY/)).toBeInTheDocument();
    expect(screen.getByText("Refrescar")).toBeInTheDocument();
  });

  it("dibuja categoría, proyecto, etapa, archivos y cuenta los archivos", () => {
    render(<CapasCuentaPanel capas={[capa]} estados={{ [capa.id]: estadoOk }} />);
    expect(screen.getByText("Películas")).toBeInTheDocument();
    expect(screen.getByText("Génesis del símbolo")).toBeInTheDocument();
    expect(screen.getByText("01-guion")).toBeInTheDocument();
    expect(screen.getByText("guion.md")).toBeInTheDocument();
    expect(screen.getByText("5 archivos")).toBeInTheDocument();
  });

  it("muestra las cinco insignias honestas y el enlace de Drive", () => {
    const { container } = render(<CapasCuentaPanel capas={[capa]} estados={{ [capa.id]: estadoOk }} />);
    expect(screen.getByText("En ambos")).toBeInTheDocument();
    expect(screen.getByText("Maggabox")).toBeInTheDocument();
    expect(screen.getAllByText("Drive").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Difiere")).toBeInTheDocument();
    expect(screen.getByText("Fuera de línea")).toBeInTheDocument();
    const enlaces = container.querySelectorAll("a");
    const abrir = [...enlaces].filter((a) => a.textContent === "Abrir");
    expect(abrir).toHaveLength(3);
    expect(abrir[0].getAttribute("href")).toContain("drive.google.com");
  });
});

function esperaEstado(estado: EstadoCapa) {
  return vi.fn(() => Promise.resolve(estado));
}

describe("CapasCuentaPanel · estados honestos", () => {
  it("dice que la Maggabox está fuera de línea y que Drive no está conectado", () => {
    render(
      <CapasCuentaPanel
        capas={[capa]}
        estados={{
          [capa.id]: {
            tipo: "sin-datos",
            mensaje: "La Maggabox está fuera de línea y Drive no está conectado: no se puede leer el árbol de la capa todavía.",
          },
        }}
      />,
    );
    expect(screen.getByText(/Maggabox está fuera de línea/i)).toBeInTheDocument();
  });

  it("muestra el error legible sin fingir contenido", () => {
    render(
      <CapasCuentaPanel capas={[capa]} estados={{ [capa.id]: { tipo: "error", mensaje: "La capa no respondió." } }} />,
    );
    expect(screen.getByText("La capa no respondió.")).toBeInTheDocument();
  });

  it("muestra la carga global y no una lista vacía fingida", () => {
    render(<CapasCuentaPanel capas={[]} cargando />);
    expect(screen.getByText(/Leyendo el manifiesto de la capa/i)).toBeInTheDocument();
    expect(screen.queryByText(/aún no tiene capas registradas/i)).not.toBeInTheDocument();
  });

  it("sin capas dice que aún no hay registro", () => {
    render(<CapasCuentaPanel capas={[]} />);
    expect(screen.getByText(/aún no tiene capas registradas/i)).toBeInTheDocument();
  });

  it("con un estado en carga avisa que está leyendo", () => {
    render(<CapasCuentaPanel capas={[capa]} estados={{ [capa.id]: { tipo: "cargando" } }} />);
    expect(screen.getByText(/Leyendo el manifiesto de la capa/i)).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel · lector y refresco", () => {
  it("pide el árbol al lector cuando se lo dan y lo pinta al resolver", async () => {
    const cargarEstado = esperaEstado(estadoOk);
    render(<CapasCuentaPanel capas={[capa]} cargarEstado={cargarEstado} />);
    await waitFor(() => expect(cargarEstado).toHaveBeenCalledWith(capa));
    expect(await screen.findByText("guion.md")).toBeInTheDocument();
  });

  it("si el lector falla, muestra el error y no una lista vacía", async () => {
    const cargarEstado = vi.fn(() => Promise.reject(new Error("sin red")));
    render(<CapasCuentaPanel capas={[capa]} cargarEstado={cargarEstado} />);
    expect(await screen.findByText(/No se pudo leer la capa «Producción StarSeed»/i)).toBeInTheDocument();
  });

  it("el botón Refrescar pide releer cada capa", async () => {
    const onRefrescar = vi.fn();
    const cargarEstado = esperaEstado(estadoOk);
    render(<CapasCuentaPanel capas={[capa]} cargarEstado={cargarEstado} onRefrescar={onRefrescar} />);
    await screen.findByText("guion.md");
    const llamadasIniciales = cargarEstado.mock.calls.length;
    fireEvent.click(screen.getByText("Refrescar"));
    expect(onRefrescar).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(cargarEstado.mock.calls.length).toBeGreaterThan(llamadasIniciales));
  });
});
