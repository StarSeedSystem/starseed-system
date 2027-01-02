// @vitest-environment jsdom
/** «Rig automático»: el taller, la Biblioteca y el registro de neuronas son dobles inyectados; sin red. */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { removeSaved, saveResource } from "@/lib/library-store";
import { RigAutomatico } from "../rig-automatico";
import type { NeuronaTaller } from "@/lib/avatares/adaptadores/reparto-taller";

const ID = "a".repeat(32);
const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status });
const caps = (nvidia: boolean) => ({
  requisitos: nvidia ? ["cpu", "cuda-8gb"] : ["cpu"], a1: false, recursos: null,
  hierro: { gpu: nvidia ? "nvidia" : "apple", ramGB: 16, vramGB: nvidia ? 12 : null, blender: false },
  motores: { unirig: nvidia ? { listo: true, motivo: null } : { listo: false, motivo: "UniRig necesita CUDA (NVIDIA de 8 GB o más)." } },
});
const PC: NeuronaTaller = { id: "pc-estudio", cuenta: "m", ofrecidaPor: [], carga: 0, viva: true, hierro: { gpu: "nvidia", ramGB: 32, vramGB: 12, blender: true, permiteEspacioHf: false, claveExterna: false } };
const LISTA = { id: ID, estado: "lista", etapas: ["riggear"], etapa: null, progreso: 100, motivo: null, resultado: { archivo: "riggear.glb", formato: "glb", bytes: 4, sha256: "0" }, procedencia: [{ etapa: "riggear", herramienta: "unirig", licencia: "MIT", uso: "libre" }] };

function montar(nvidia: boolean, alEncargar: () => Response = () => json(LISTA, 202)) {
  const buscar = vi.fn(async (url: string, init?: RequestInit) =>
    url.endsWith("/capacidades") ? json(caps(nvidia)) : init?.method === "POST" ? alEncargar() : new Response(new Uint8Array([103, 108, 84, 70])));
  const guardar = vi.fn(async () => ({ ok: true as const, ref: "biblioteca:m1" }));
  const conexion = { url: "/api/avatares/taller", token: "x", buscar };
  const leer = async () => [PC], medir = async () => 1.5;
  render(<RigAutomatico conexion={conexion} guardar={guardar} leerNeuronas={leer} medirModelos={medir} />);
  return { buscar, guardar };
}
async function ponerEsqueleto() {
  fireEvent.click(screen.getByRole("button", { name: "Rig automático" }));
  const campo = await screen.findByLabelText(/Modelo de este aparato/);
  const archivo = new File([new Uint8Array([1, 2])], "zorro.glb");
  archivo.arrayBuffer = async () => new Uint8Array([1, 2]).buffer;
  fireEvent.change(campo, { target: { files: [archivo] } });
  fireEvent.click(screen.getByRole("button", { name: "Poner esqueleto" }));
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); removeSaved("lobo"); });

describe("RigAutomatico", () => {
  it("no pregunta nada hasta que la persona lo abre", () => {
    expect(montar(true).buscar).not.toHaveBeenCalled();
  });

  it("con NVIDIA: dice cuánto ocupa, envía el modelo y guarda el resultado con su procedencia", async () => {
    const { buscar, guardar } = montar(true);
    await ponerEsqueleto();
    expect(document.body.textContent).toMatch(/unos 1,5 GB/);
    await screen.findByText(/está en tu Biblioteca, listo para animar/);
    const cuerpo = JSON.parse(String(buscar.mock.calls.find((c) => c[1]?.method === "POST")?.[1]?.body)) as { entrada: { nombre: string } };
    expect(cuerpo.entrada.nombre).toBe("zorro.glb");
    expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "zorro (con esqueleto)", procedencia: [expect.objectContaining({ herramienta: "unirig", licencia: "MIT" })] }));
  });

  it("si el taller frena el trabajo, enseña su motivo y no guarda nada", async () => {
    const { guardar } = montar(true, () => json({ motivo: "La neurona va con batería." }, 503));
    await ponerEsqueleto();
    expect(await screen.findByText("La neurona va con batería.")).toBeTruthy();
    expect(guardar).not.toHaveBeenCalled();
  });

  it("una descarga lenta de la Biblioteca no pisa el archivo elegido después", async () => {
    saveResource({ id: "lobo", kind: "modelo-3d", title: "Lobo", url: "https://x.test/lobo.glb" });
    let llega: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((ok) => { llega = ok; })));
    montar(true);
    fireEvent.click(screen.getByRole("button", { name: "Rig automático" }));
    fireEvent.change(await screen.findByLabelText(/O de tu Biblioteca/), { target: { value: "lobo" } });
    fireEvent.change(screen.getByLabelText(/Modelo de este aparato/), { target: { files: [new File(["x"], "zorro.glb")] } });
    await act(async () => { llega(new Response("glTF")); await new Promise((ok) => setTimeout(ok, 20)); });
    expect(screen.getByText("Elegido: zorro.glb")).toBeTruthy();
  });

  it("sin NVIDIA: dice por qué y qué equipo de la red sí puede", async () => {
    montar(false);
    fireEvent.click(screen.getByRole("button", { name: "Rig automático" }));
    expect(await screen.findByText(/UniRig necesita CUDA/)).toBeTruthy();
    expect(screen.getByText(/El equipo «pc-estudio» de tu red/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Poner esqueleto" })).toBeNull();
  });
});
