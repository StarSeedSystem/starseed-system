/**
 * Pruebas de la página Edificios (EDI1205B · fase E2): edificios por defecto, crear un piso, el grafo
 * con sus vínculos y el tablero 2D que pinta datos reales de una fuente inyectada (o dice que no hay).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() } }));

import EdificiosPagina from "../edificios-pagina";
import PisoTablero from "../piso-tablero";
import PisosGrafo from "../pisos-grafo";
import { agregarPiso, agregarVinculo, crearEdificio } from "@/lib/edificios/modelo";
import { obtenerFuente } from "@/lib/edificios/fuentes";
import { AppearanceProvider } from "@/context/appearance-context";
import type { ReactNode } from "react";
import type { Piso, CarpetaDinamica } from "@/lib/edificios/tipos";

const conApariencia = (nodo: ReactNode) => <AppearanceProvider>{nodo}</AppearanceProvider>;
/** jsdom no trae matchMedia. */
function definirMatchMedia(reducido: boolean) {
  const listener = () => undefined;
  Object.defineProperty(window, "matchMedia", {
    configurable: true, writable: true,
    value: (consulta: string) => ({
      matches: reducido && consulta.includes("prefers-reduced-motion"), media: consulta,
      addEventListener: listener, removeEventListener: listener,
    }),
  });
}

const PISO_DESARROLLO: Piso = {
  id: "piso-prueba", edificioId: "edf-prueba", nombre: "Enjambre", funcion: "desarrollo",
  descripcion: "", carpetas: [], archivos: [], piezas: [],
  permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
  asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "agentes" },
  vista: "2d", creadoEn: 1, actualizadoEn: 1,
};

const carpetaDocs = (formato = "tabla"): CarpetaDinamica => ({
  id: "carp-documentos", pisoId: "piso-prueba", nombre: "Documentos",
  fuente: "local-documentos", formato, creadoEn: 1,
});

function montarTablero(carpetas: CarpetaDinamica[]) {
  const fuente = obtenerFuente("local-documentos");
  if (!fuente) throw new Error("Falta la fuente local-documentos");
  return render(
    conApariencia(
      <PisoTablero
        piso={{ ...PISO_DESARROLLO, carpetas }}
        fuentesDisponibles={[fuente]}
        onActualizarPiso={() => undefined}
        modoEco={false}
      />
    )
  );
}

beforeEach(() => { localStorage.clear(); definirMatchMedia(false); vi.clearAllMocks(); });
afterEach(() => { cleanup(); });

describe("Edificios · página en 2D", () => {
  it("muestra los tres edificios por defecto de la cuenta", async () => {
    render(conApariencia(<EdificiosPagina />));
    expect(await screen.findByText(/Tus edificios \(3\)/)).toBeTruthy();
    for (const nombre of ["MetaGenesis", "Genesis", "PoliGenesis"]) {
      expect(screen.getAllByText(nombre).length).toBeGreaterThan(0);
    }
  });

  it("crea un piso y lo deja ver como nodo del grafo del edificio activo", async () => {
    render(conApariencia(<EdificiosPagina />));
    await screen.findByText(/Tus edificios \(3\)/);
    fireEvent.click(screen.getByRole("button", { name: /Añadir piso/ }));
    fireEvent.change(screen.getByPlaceholderText("Nombre del piso"), { target: { value: "Piso de prueba" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear piso" }));
    expect(await screen.findByRole("button", { name: "Seleccionar piso Piso de prueba" })).toBeTruthy();
  });

  it("el grafo enseña los vínculos entre pisos además de los nodos", async () => {
    const base = crearEdificio({ nombre: "Edificio de prueba", dueno: "u1", ambito: "libre" }, 1);
    const conPisos = agregarPiso(
      agregarPiso(base, { nombre: "Piso A", funcion: "contenidos" }, 2),
      { nombre: "Piso B", funcion: "nodos" },
      3
    );
    const [pisoA, pisoB] = conPisos.pisos;
    const conVinculo = agregarVinculo(
      conPisos,
      { tipo: "contiene", origen: { tipo: "piso", id: pisoA.id }, destino: { tipo: "piso", id: pisoB.id } },
      4
    );
    const { container } = render(
      conApariencia(
        <PisosGrafo edificio={conVinculo} pisoSeleccionadoId={null} onPisoSeleccionado={vi.fn()} onCrearVinculo={vi.fn()} onEliminarVinculo={vi.fn()} modoEco={false} />
      )
    );
    expect(screen.getByRole("button", { name: "Seleccionar piso Piso A" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Seleccionar piso Piso B" })).toBeTruthy();
    await waitFor(() => expect(container.querySelector("svg text")?.textContent).toBe("contiene"));
  });

  it("el tablero pinta los datos reales de la fuente inyectada", async () => {
    localStorage.setItem(
      "starseed.documentos",
      JSON.stringify([{ id: "doc-1", nombre: "Contrato E2", tipo: "md", actualizadoEn: 1_700_000_000_000 }])
    );
    montarTablero([carpetaDocs()]);
    expect(await screen.findByText("Contrato E2")).toBeTruthy();
    expect(screen.getByText("Datos actuales")).toBeTruthy();
  });

  it("sin datos en la fuente lo dice en vez de inventarlos", async () => {
    localStorage.removeItem("starseed.documentos");
    montarTablero([carpetaDocs()]);
    expect(await screen.findByText("No hay datos para mostrar")).toBeTruthy();
    expect(screen.getAllByText("Sin datos").length).toBeGreaterThan(0);
  });
});
