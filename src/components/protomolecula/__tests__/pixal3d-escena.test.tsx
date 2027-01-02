// @vitest-environment jsdom
/**
 * Pixal3D (REP-tencentarc-pixal3d): se ofrece en la Escena 3D de la Protomolécula y «Recursos de IA» sabe
 * en qué neurona cabe. Sin red ni WebGL reales.
 */
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogoRecursos, modeloPorId } from "@/lib/recursos-ia/catalogo";
import { sugerirPlan } from "@/lib/recursos-ia/sugerencias";
import type { InventarioRecursos, NeuronaRecursos, Procesador } from "@/lib/recursos-ia/tipos";

vi.mock("@react-three/fiber", () => ({ Canvas: () => null, useFrame: vi.fn(), useThree: vi.fn() }));
vi.mock("@react-three/drei", () => ({ OrbitControls: () => null }));
vi.mock("@/components/canvas/physics/rapier-wrapper", () => ({
  usePhysicsToggle: () => ({ enabled: false, setEnabled: vi.fn() }),
  PhysicsCanvas: () => null, RigidBody: () => null, Collider: () => null,
}));

vi.mock("@/components/ui/button", () => ({ Button: () => null }));

import VistaEscena3d from "../atomo-escena3d";

const soltar = (archivo: File) => {
  const zona = screen.getByTestId("escena3d");
  const evento = createEvent.drop(zona);
  Object.defineProperty(evento, "dataTransfer", { value: { types: ["Files"], files: [archivo] } });
  fireEvent(zona, evento);
  return evento;
};

describe("Pixal3D en la Escena 3D", () => {
  const revocar = vi.fn();
  const pedir = vi.fn(async (_url: string) => new Response(new Blob(["x"], { type: "image/png" })));
  beforeEach(() => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.stubGlobal("fetch", pedir);
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as never);
    Object.assign(URL, { createObjectURL: () => "blob:foto", revokeObjectURL: revocar });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("soltar una foto abre «Crear en 3D» con ella puesta, sin enviar nada, y la libera al cerrar", async () => {
    const { unmount } = render(<VistaEscena3d atomoId="a" valores={{}} />);
    await screen.findByRole("button", { name: "Crear en 3D desde una foto" }, { timeout: 15_000 });
    expect(pedir).not.toHaveBeenCalled();
    expect(soltar(new File(["x"], "taza.png", { type: "image/png" })).defaultPrevented).toBe(true);
    await screen.findByText("Elegida: taza.png");
    expect(screen.getByText(/Destino: Protomolécula/)).toBeTruthy();
    expect(pedir.mock.calls.map((c) => c[0]).filter((u) => /hf\.space|huggingface/.test(String(u)))).toEqual([]);
    expect(revocar).not.toHaveBeenCalled();
    unmount();
    expect(revocar).toHaveBeenCalledWith("blob:foto");
  }, 20_000);

  it("si no es una foto, lo dice y no abre nada", async () => {
    render(<VistaEscena3d atomoId="a" valores={{}} />);
    soltar(new File(["x"], "nota.txt", { type: "text/plain" }));
    expect(screen.getByText(/suelta una foto PNG, JPEG o WebP/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Pixal3D en Recursos de IA", () => {
  const neurona = (id: string, esEsta: boolean, p: Partial<Procesador>): NeuronaRecursos => ({
    id, nombre: id, online: true, esEsta, vias: [esEsta ? "local" : "malla-local"],
    procesadores: [{ id: `${id}:gpu`, neuronaId: id, tipo: "gpu", nombre: id, aceleradores: [], runtimes: [], via: esEsta ? "local" : "malla-local", disponible: true, fuente: "detectado", ...p }],
    almacenes: [{ id: `${id}:interno`, tipo: "neurona-local", etiqueta: `Disco de ${id}`, neuronaId: id, totalGb: 1000, libreGb: 500, tipoDisco: "nvme", via: esEsta ? "local" : "malla-local", persistente: true, privado: true, disponible: true, fuente: "detectado" }],
  });
  const MAC = neurona("mac", true, { so: "macOS 26.3", arquitectura: "arm64", ramGb: 8, memoriaUnificada: true, aceleradores: ["metal"] });
  const pc = (vramGb: number) => neurona("pc", false, { so: "Linux", arquitectura: "x86_64", ramGb: 64, vramGb, aceleradores: ["cuda"] });
  const plan = (neuronas: NeuronaRecursos[]) => {
    const inv: InventarioRecursos = { generado: "2027-01-02", estaNeuronaId: "mac", neuronas, almacenesSueltos: [], procesadoresSueltos: [], avisos: [] };
    return sugerirPlan(inv, catalogoRecursos(), { capacidades: ["3d"], alcance: { tipo: "perfil", id: "yo", visibilidad: "privada" } });
  };

  it("desde la Mac se sugiere la neurona con NVIDIA y se pregunta antes de descargar, con su tamaño", () => {
    const r = plan([MAC, pc(16)]);
    expect(r.sugerencias.map((s) => [s.modelo.id, s.procesador.neuronaId])).toEqual([["pixal3d", "pc"]]);
    expect(r.preguntas.map((q) => q.texto).join(" ")).toMatch(/¿Descargo Pixal3D \(.*46/);
  });

  it("donde no cabe se explica el motivo, no se promete", () => {
    for (const r of [plan([MAC]), plan([MAC, pc(6)])]) {
      expect(r.sugerencias).toEqual([]);
      expect(r.sinOpcion[0]?.motivo).toMatch(/TRELLIS|Pixal3D/);
    }
    expect(modeloPorId("pixal3d")?.disco.verificado).toBe(false);
  });
});
