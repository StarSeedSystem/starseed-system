import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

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

function archivo(
  parcial: Partial<ArchivoNodo> & Pick<ArchivoNodo, "nombre" | "rutaRelativa">,
): ArchivoNodo {
  return { insignia: "maggabox", driveId: null, mtime: null, enlaceDrive: null, ...parcial };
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
              archivo({
                nombre: "guion.md",
                rutaRelativa: "peliculas/genesis/01-guion/guion.md",
                insignia: "ambos",
                driveId: "drive-1",
                enlaceDrive: "https://drive.google.com/file/d/drive-1/view",
              }),
            ],
          },
        ],
      },
    ],
  },
  {
    nombre: "Explicativos",
    rutaRelativa: "explicativos",
    proyectos: [],
    archivos: [
      archivo({
        nombre: "refs.md",
        rutaRelativa: "explicativos/refs.md",
        insignia: "drive",
        driveId: "drive-2",
        enlaceDrive: "https://drive.google.com/file/d/drive-2/view",
      }),
    ],
  },
];

const estadoOk: EstadoCapa = { tipo: "ok", arbol, actualizado: "2026-12-01T10:00:00Z" };

describe("CapasCuentaPanel · árbol vivo", () => {
  it("muestra el título, la descripción y el puntero de la capa", () => {
    render(<CapasCuentaPanel capas={[capa]} estados={{ [capa.id]: estadoOk }} />);
    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
    expect(screen.getByText(/El árbol vivo de Producción StarSeed/)).toBeInTheDocument();
    expect(screen.getByText("Producción audiovisual · diseño")).toBeInTheDocument();
    expect(screen.getByText(/maggabox · capas_privadas\/maggasukha\/produccion-starseed/)).toBeInTheDocument();
    expect(screen.getByText(/Drive · 1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY/)).toBeInTheDocument();
  });

  it("pinta categorías, proyectos, etapas, archivos y el total", () => {
    render(<CapasCuentaPanel capas={[capa]} estados={{ [capa.id]: estadoOk }} />);
    expect(screen.getByText("2 archivos")).toBeInTheDocument();
    expect(screen.getByText("Películas")).toBeInTheDocument();
    expect(screen.getByText("Génesis del símbolo")).toBeInTheDocument();
    expect(screen.getByText("01-guion")).toBeInTheDocument();
    expect(screen.getByText("guion.md")).toBeInTheDocument();
    expect(screen.getByText("Explicativos")).toBeInTheDocument();
    expect(screen.getByText("refs.md")).toBeInTheDocument();
    expect(screen.getByText("En ambos")).toBeInTheDocument();
    expect(screen.getAllByText("Drive").length).toBeGreaterThan(1);
  });

  it("traduce las cinco insignias a su etiqueta legible", () => {
    const insignias: Insignia[] = ["maggabox", "drive", "ambos", "difiere", "fuera-de-linea"];
    const arbolInsignias: CategoriaNodo[] = [
      {
        nombre: "Raíz",
        rutaRelativa: "raiz",
        proyectos: [],
        archivos: insignias.map((insignia, i) =>
          archivo({ nombre: `a${i}.md`, rutaRelativa: `raiz/a${i}.md`, insignia }),
        ),
      },
    ];
    render(
      <CapasCuentaPanel
        capas={[capa]}
        estados={{ [capa.id]: { tipo: "ok", arbol: arbolInsignias, actualizado: null } }}
      />,
    );
    expect(screen.getByText("Maggabox")).toBeInTheDocument();
    expect(screen.getByText("En ambos")).toBeInTheDocument();
    expect(screen.getByText("Difiere")).toBeInTheDocument();
    expect(screen.getByText("Fuera de línea")).toBeInTheDocument();
    expect(screen.getAllByText("Drive").length).toBeGreaterThan(1);
  });
});

describe("CapasCuentaPanel · estados honestos", () => {
  it("sin datos explica qué falta y no finge una lista vacía", () => {
    const estado: EstadoCapa = {
      tipo: "sin-datos",
      mensaje: "La Maggabox está fuera de línea y Drive no está conectado.",
    };
    render(<CapasCuentaPanel capas={[capa]} estados={{ [capa.id]: estado }} />);
    expect(screen.getByText(/La Maggabox está fuera de línea/)).toBeInTheDocument();
    expect(screen.queryByText("Tu cuenta aún no tiene capas registradas.")).not.toBeInTheDocument();
  });

  it("propaga el error de lectura con su mensaje", () => {
    render(
      <CapasCuentaPanel
        capas={[capa]}
        estados={{ [capa.id]: { tipo: "error", mensaje: "Sesión de Drive caducada." } }}
      />,
    );
    expect(screen.getByText("Sesión de Drive caducada.")).toBeInTheDocument();
  });

  it("con la capa cargando no muestra el mensaje de «sin capas»", () => {
    render(<CapasCuentaPanel capas={[]} cargando />);
    expect(screen.getByText(/Leyendo el manifiesto de la capa/)).toBeInTheDocument();
    expect(screen.queryByText("Tu cuenta aún no tiene capas registradas.")).not.toBeInTheDocument();
  });

  it("sin capas registradas lo dice en claro", () => {
    render(<CapasCuentaPanel capas={[]} />);
    expect(screen.getByText("Tu cuenta aún no tiene capas registradas.")).toBeInTheDocument();
  });

  it("refrescar avisa a la página", () => {
    const onRefrescar = vi.fn();
    render(
      <CapasCuentaPanel
        capas={[capa]}
        estados={{ [capa.id]: estadoOk }}
        onRefrescar={onRefrescar}
      />,
    );
    fireEvent.click(screen.getByText("Refrescar"));
    expect(onRefrescar).toHaveBeenCalledTimes(1);
  });
});

describe("CapasCuentaPanel · lector inyectado", () => {
  it("pide el árbol con cargarEstado cuando la página no lo pasa resuelto", async () => {
    const cargarEstado = vi.fn(async () => estadoOk);
    render(<CapasCuentaPanel capas={[capa]} cargarEstado={cargarEstado} />);
    expect(await screen.findByText("guion.md")).toBeInTheDocument();
    expect(cargarEstado).toHaveBeenCalledWith(capa);
    expect(screen.getByText("En ambos")).toBeInTheDocument();
  });
});
