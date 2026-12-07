import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";
import { CapasCuentaPanel } from "@/components/library/capas-cuenta-panel";
import {
  avisosDeEstado,
  fusionarManifiestos,
  manifiestoVacio,
  normalizarManifiesto,
  registroPorDefecto,
  type ResultadoCapa,
} from "@/lib/library/capas-cuenta";

const RUTA = "Películas/Cortos/01-guion";

const nodo = normalizarManifiesto({
  archivos: [
    { ruta: `${RUTA}/guion.md`, nombre: "guion.md", sha256: "aaa" },
    { ruta: `${RUTA}/viejo.md`, nombre: "viejo.md", sha256: "1" },
    { ruta: `${RUTA}/soloNodo.md`, nombre: "soloNodo.md", sha256: "n" },
  ],
});
const drive = normalizarManifiesto({
  archivos: [
    { ruta: `${RUTA}/guion.md`, nombre: "guion.md", sha256: "aaa", enlace: "https://drive.example/guion" },
    { ruta: `${RUTA}/viejo.md`, nombre: "viejo.md", sha256: "2" },
    { ruta: `${RUTA}/soloDrive.md`, nombre: "soloDrive.md", sha256: "d" },
  ],
});

const LLENO: ResultadoCapa = {
  manifiesto: fusionarManifiestos(nodo, drive),
  nodoEnLinea: true,
  driveConectado: true,
  avisos: [],
};

let respuesta: ResultadoCapa = LLENO;

const cargar = async () => respuesta;

function montar() {
  return render(<CapasCuentaPanel registro={registroPorDefecto()} cargarCapa={cargar} />);
}

afterEach(() => {
  cleanup();
  respuesta = LLENO;
});

describe("Capas de mi cuenta · árbol vivo", () => {
  it("muestra la semilla Producción StarSeed con su canal", async () => {
    montar();
    expect(await screen.findByText("Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText("Producción audiovisual · diseño")).toBeInTheDocument();
    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
  });

  it("dibuja categorías → proyectos → etapas → archivos", async () => {
    respuesta = LLENO;
    montar();
    expect(await screen.findByText("guion.md")).toBeInTheDocument();
    expect(screen.getByText("Películas")).toBeInTheDocument();
    expect(screen.getByText("Cortos")).toBeInTheDocument();
    expect(screen.getByText("01-guion")).toBeInTheDocument();
    expect(screen.getByText("soloNodo.md")).toBeInTheDocument();
    expect(screen.getByText("soloDrive.md")).toBeInTheDocument();
  });

  it("marca las insignias Maggabox · Drive · en ambos · difiere", async () => {
    respuesta = LLENO;
    montar();
    expect(await screen.findByText("guion.md")).toBeInTheDocument();
    expect(screen.getByText("En ambos")).toBeInTheDocument();
    expect(screen.getByText("Difiere")).toBeInTheDocument();
    expect(screen.getAllByText("Maggabox").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Drive").length).toBeGreaterThan(0);
  });

  it("sin nodo pero con Drive lee el árbol de Drive y lo dice", async () => {
    respuesta = {
      manifiesto: fusionarManifiestos(null, drive),
      nodoEnLinea: false,
      driveConectado: true,
      avisos: avisosDeEstado({ nodoEnLinea: false, driveConectado: true }),
    };
    montar();
    expect(await screen.findByText("soloDrive.md")).toBeInTheDocument();
    expect(screen.getByText(/Maggabox está fuera de línea/i)).toBeInTheDocument();
    expect(screen.getAllByText("Drive").length).toBeGreaterThan(0);
  });

  it("sin Maggabox ni Drive dice qué falta y no finge una lista vacía", async () => {
    respuesta = {
      manifiesto: manifiestoVacio(),
      nodoEnLinea: false,
      driveConectado: false,
      avisos: avisosDeEstado({ nodoEnLinea: false, driveConectado: false }),
    };
    montar();
    expect(await screen.findByText(/no hay forma de leer esta capa/i)).toBeInTheDocument();
    expect(screen.getByText(/sesión de Google Drive no está conectada/i)).toBeInTheDocument();
    expect(screen.getByText(/aún no tiene archivos sincronizados/i)).toBeInTheDocument();
    expect(screen.getByText(/Maggabox fuera de línea/i)).toBeInTheDocument();
    expect(screen.getByText(/Drive sin sesión/i)).toBeInTheDocument();
  });

  it("una capa que falla se declara, no se muestra como vacía", async () => {
    const fallar = async (): Promise<ResultadoCapa> => {
      throw new Error("sin transporte");
    };
    render(<CapasCuentaPanel registro={registroPorDefecto()} cargarCapa={fallar} />);
    expect(await screen.findByText("No se pudo leer esta capa.")).toBeInTheDocument();
  });
});
