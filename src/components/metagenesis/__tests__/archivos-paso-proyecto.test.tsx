import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  ArchivosPasoProyecto,
  carpetaEsDelPaso,
  esNuevo,
  numeroDelPaso,
  ordenarPorReciente,
} from "../archivos-paso-proyecto";

vi.mock("@/components/library/visor-archivo-capa", () => ({
  VisorArchivoCapa: ({ ruta, onCerrar }: { ruta: string; onCerrar?: () => void }) => (
    <div data-testid="visor" data-ruta={ruta}>
      <button type="button" onClick={onCerrar}>
        Cerrar visor
      </button>
    </div>
  ),
}));

const AHORA = new Date("2026-12-14T10:00:00.000Z");
const CAT1 = "1 · Películas y ensayos";
const CAT3 = "3 · Redes y piezas cortas";
const P1 = `${CAT1}/#12 · Animática`;
const P2 = `${CAT3}/#03 · Reels`;

type Carpeta = { items: Array<Record<string, unknown>>; status?: number };

function carpeta(nombre: string, ruta: string, modificado: string, extra: Record<string, unknown> = {}) {
  return { nombre, tipo: "folder", ruta, modificado, ...extra };
}
function archivo(nombre: string, ruta: string, modificado: string) {
  return { nombre, tipo: "file", ruta, modificado, tamaño: 2048 };
}

let capa: Record<string, Carpeta>;

function montarFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const ruta = decodeURIComponent(new URL(url, "http://x").searchParams.get("ruta") ?? "");
      const c = capa[ruta];
      if (!c) return { ok: true, status: 200, json: async () => ({ items: [], ruta }) };
      if (c.status && c.status !== 200) return { ok: false, status: c.status, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ items: c.items, ruta }) };
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
  window.localStorage.clear();
  capa = {
    "": {
      items: [
        carpeta("Notas de MetaGenesis", "Notas de MetaGenesis", "2026-12-14T08:00:00.000Z"),
        carpeta("0 · Índice y tablero", "0 · Índice y tablero", "2026-12-01T08:00:00.000Z"),
        carpeta(CAT1, CAT1, "2026-12-14T08:00:00.000Z"),
        carpeta(CAT3, CAT3, "2026-12-01T08:00:00.000Z"),
        archivo("LEEME.md", "LEEME.md", "2026-12-01T08:00:00.000Z"),
      ],
    },
    [CAT1]: { items: [carpeta("#12 · Animática", P1, "2026-12-14T08:00:00.000Z")] },
    [CAT3]: { items: [carpeta("#03 · Reels", P2, "2026-12-01T08:00:00.000Z")] },
    [P1]: {
      items: [
        carpeta("02 Storyboard", `${P1}/02 Storyboard`, "2026-12-14T07:00:00.000Z"),
        carpeta("03 Plan de escenas", `${P1}/03 Plan de escenas`, "2026-12-10T07:00:00.000Z"),
        carpeta("03 Storyboard", `${P1}/03 Storyboard`, "2026-12-13T07:00:00.000Z"),
        carpeta("07 Higgsfield", `${P1}/07 Higgsfield`, "2026-12-14T07:00:00.000Z"),
        carpeta("Notas de MetaGenesis", `${P1}/Notas de MetaGenesis`, "2026-12-05T07:00:00.000Z"),
      ],
    },
    [`${P1}/07 Higgsfield`]: {
      items: [
        archivo("viejo.mp4", `${P1}/07 Higgsfield/viejo.mp4`, "2026-12-01T07:00:00.000Z"),
        archivo("escena-01.mp4", `${P1}/07 Higgsfield/escena-01.mp4`, "2026-12-14T06:00:00.000Z"),
        carpeta("Tomas", `${P1}/07 Higgsfield/Tomas`, "2026-12-12T07:00:00.000Z", { conteoHijos: 2 }),
      ],
    },
    [`${P1}/07 Higgsfield/Tomas`]: {
      items: [archivo("toma-a.mp4", `${P1}/07 Higgsfield/Tomas/toma-a.mp4`, "2026-12-12T07:00:00.000Z")],
    },
    [`${P1}/03 Plan de escenas`]: { items: [archivo("plan.md", `${P1}/03 Plan de escenas/plan.md`, "2026-12-10T07:00:00.000Z")] },
    [`${P1}/03 Storyboard`]: { items: [archivo("tablero.pdf", `${P1}/03 Storyboard/tablero.pdf`, "2026-12-13T07:00:00.000Z")] },
    [`${P1}/Notas de MetaGenesis`]: { items: [] },
  };
  montarFetch();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("funciones puras", () => {
  it("numeroDelPaso y carpetaEsDelPaso", () => {
    expect(numeroDelPaso("03-plan-escenas")).toBe("03");
    expect(carpetaEsDelPaso("03 Storyboard", "03")).toBe(true);
    expect(carpetaEsDelPaso("03-plan", "03")).toBe(true);
    expect(carpetaEsDelPaso("030 Otra", "03")).toBe(false);
    expect(carpetaEsDelPaso("Notas", "03")).toBe(false);
  });

  it("esNuevo: solo los últimos 3 días", () => {
    expect(esNuevo("2026-12-12T11:00:00.000Z", AHORA.getTime())).toBe(true);
    expect(esNuevo("2026-12-10T09:00:00.000Z", AHORA.getTime())).toBe(false);
    expect(esNuevo(undefined, AHORA.getTime())).toBe(false);
    expect(esNuevo("no-es-fecha", AHORA.getTime())).toBe(false);
  });

  it("ordenarPorReciente: lo más reciente primero y lo sin fecha al final", () => {
    const o = ordenarPorReciente([
      { nombre: "b" },
      { nombre: "a", modificado: "2026-12-01T00:00:00.000Z" },
      { nombre: "c", modificado: "2026-12-05T00:00:00.000Z" },
    ]);
    expect(o.map((i) => i.nombre)).toEqual(["c", "a", "b"]);
  });
});

describe("ArchivosPasoProyecto", () => {
  it("elige por defecto el proyecto más reciente y lo recuerda en localStorage", async () => {
    render(<ArchivosPasoProyecto etapaActiva="07-higgsfield" />);
    const selector = await screen.findByLabelText("Seleccionar proyecto");
    expect(selector).toHaveValue(P1);
    const opciones = Array.from(selector.querySelectorAll("option")).map((o) => o.textContent ?? "");
    expect(opciones[0]).toContain("#12 · Animática");
    expect(opciones[1]).toContain("#03 · Reels");

    fireEvent.change(selector, { target: { value: P2 } });
    expect(window.localStorage.getItem("metagenesis-proyecto-seleccionado")).toBe(P2);
  });

  it("respeta la elección guardada y sobrevive a un localStorage que falla", async () => {
    window.localStorage.setItem("metagenesis-proyecto-seleccionado", P2);
    const { unmount } = render(<ArchivosPasoProyecto etapaActiva="07-higgsfield" />);
    expect(await screen.findByLabelText("Seleccionar proyecto")).toHaveValue(P2);
    unmount();

    const roto = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    render(<ArchivosPasoProyecto etapaActiva="07-higgsfield" />);
    expect(await screen.findByLabelText("Seleccionar proyecto")).toHaveValue(P1);
    roto.mockRestore();
  });

  it("el paso 07 lista sus archivos y subcarpetas, lo más reciente primero, con «nuevo» en lo reciente", async () => {
    render(<ArchivosPasoProyecto etapaActiva="07-higgsfield" />);
    await screen.findByText("escena-01.mp4");
    const nombres = screen
      .getAllByRole("button", { name: /^Abrir (carpeta|archivo) / })
      .map((b) => b.getAttribute("aria-label"));
    expect(nombres).toEqual([
      "Abrir archivo escena-01.mp4",
      "Abrir carpeta Tomas",
      "Abrir carpeta Notas de MetaGenesis", // la carpeta virtual de notas del proyecto, con su fecha
      "Abrir archivo viejo.mp4",
    ]);
    // «nuevo»: escena-01 (hoy) y Tomas (hace 2 días), no viejo.mp4
    expect(screen.getAllByText("nuevo")).toHaveLength(2);
  });

  it("entra en una subcarpeta y vuelve con las migas", async () => {
    render(<ArchivosPasoProyecto etapaActiva="07-higgsfield" />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir carpeta Tomas" }));
    expect(await screen.findByText("toma-a.mp4")).toBeInTheDocument();
    expect(screen.queryByText("escena-01.mp4")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Paso 07" }));
    expect(await screen.findByText("escena-01.mp4")).toBeInTheDocument();
  });

  it("abre un archivo en el visor de la app y se puede cerrar", async () => {
    render(<ArchivosPasoProyecto etapaActiva="07-higgsfield" />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir archivo escena-01.mp4" }));
    const visor = await screen.findByTestId("visor");
    expect(visor).toHaveAttribute("data-ruta", `${P1}/07 Higgsfield/escena-01.mp4`);
    fireEvent.click(screen.getByRole("button", { name: "Cerrar visor" }));
    await waitFor(() => expect(screen.queryByTestId("visor")).not.toBeInTheDocument());
  });

  it("el paso 03 junta las dos carpetas «03 …»", async () => {
    render(<ArchivosPasoProyecto etapaActiva="03-plan-escenas" />);
    expect(await screen.findByText("plan.md")).toBeInTheDocument();
    expect(screen.getByText("tablero.pdf")).toBeInTheDocument();
    // Y la carpeta virtual de notas del proyecto
    expect(screen.getByRole("button", { name: "Abrir carpeta Notas de MetaGenesis" })).toBeInTheDocument();
  });

  it("un paso sin carpetas muestra «Este paso aún no tiene archivos»", async () => {
    render(<ArchivosPasoProyecto etapaActiva="05-referencias" />);
    // Las notas existen en este proyecto, así que quitamos esa carpeta para el caso vacío.
    cleanup();
    capa[P1] = { items: [carpeta("07 Higgsfield", `${P1}/07 Higgsfield`, "2026-12-14T07:00:00.000Z")] };
    render(<ArchivosPasoProyecto etapaActiva="05-referencias" />);
    expect(await screen.findByText("Este paso aún no tiene archivos")).toBeInTheDocument();
  });

  it("muestra el estado de carga mientras busca proyectos", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    render(<ArchivosPasoProyecto etapaActiva="07-higgsfield" />);
    expect(screen.getByText("Cargando proyectos…")).toBeInTheDocument();
  });

  it("401 en el proyecto: «Inicia sesión como dueño de la capa»", async () => {
    capa[P1] = { items: [], status: 401 };
    render(<ArchivosPasoProyecto etapaActiva="07-higgsfield" />);
    expect(await screen.findByText("Inicia sesión como dueño de la capa")).toBeInTheDocument();
  });

  it("403 en la raíz de la capa: «Inicia sesión como dueño de la capa»", async () => {
    capa = { "": { items: [], status: 403 } };
    render(<ArchivosPasoProyecto etapaActiva="07-higgsfield" />);
    expect(await screen.findByText("Inicia sesión como dueño de la capa")).toBeInTheDocument();
  });

  it("las dianas de carpetas y archivos miden al menos 44 px y son botones", async () => {
    render(<ArchivosPasoProyecto etapaActiva="07-higgsfield" />);
    const boton = await screen.findByRole("button", { name: "Abrir archivo escena-01.mp4" });
    expect(boton.className).toContain("min-h-[44px]");
    expect(boton.className).toContain("cursor-pointer");
  });
});
