// @vitest-environment jsdom
/** «Rig automático»: el taller, la Biblioteca y el registro de neuronas son dobles; sin red. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RigAutomatico } from "../rig-automatico";
import { rutaDe } from "@/lib/creacion/registro";
import type { NeuronaTaller } from "@/lib/avatares/adaptadores/reparto-taller";

const ID = "a".repeat(32);
const json = (c: unknown, status = 200) => new Response(JSON.stringify(c), { status });
const caps = (nvidia: boolean) => ({
  requisitos: nvidia ? ["cpu", "cuda-8gb"] : ["cpu"], a1: false, recursos: null,
  hierro: { gpu: nvidia ? "nvidia" : "apple", ramGB: 16, vramGB: nvidia ? 12 : null, blender: false },
  // Instant Meshes está listo: aun así no se debe remallar el modelo de la persona.
  motores: { "instant-meshes": { listo: true, motivo: null }, unirig: nvidia ? { listo: true, motivo: null } : { listo: false, motivo: "UniRig necesita CUDA (NVIDIA de 8 GB o más)." } },
});
const PC: NeuronaTaller = { id: "pc-estudio", cuenta: "m", ofrecidaPor: [], carga: 0, viva: true, hierro: { gpu: "nvidia", ramGB: 32, vramGB: 12, blender: true, permiteEspacioHf: false, claveExterna: false } };
const LISTA = { id: ID, estado: "lista", etapas: ["riggear"], etapa: null, progreso: 100, motivo: null, resultado: { archivo: "riggear.glb", formato: "glb", bytes: 4, sha256: "0" }, procedencia: [{ etapa: "riggear", herramienta: "unirig", licencia: "MIT", uso: "libre" }] };

function montar(nvidia: boolean, neuronas: readonly NeuronaTaller[] | null = []) {
  const buscar = vi.fn(async (url: string, init?: RequestInit) =>
    url.endsWith("/capacidades") ? json(caps(nvidia)) : init?.method === "POST" ? json(LISTA, 202) : new Response(new Uint8Array([103, 108, 84, 70])));
  const guardar = vi.fn(async () => ({ ok: true as const, ref: "biblioteca:m1" }));
  const conexion = { url: "/api/avatares/taller", token: "x", buscar };
  const leer = async () => neuronas, medir = async () => 1.5;
  render(<RigAutomatico conexion={conexion} guardar={guardar} leerNeuronas={leer} medirModelos={medir} />);
  return { buscar, guardar };
}
afterEach(cleanup);

describe("RigAutomatico", () => {
  it("se encuentra desde el Centro de Creación y no pregunta nada hasta abrirlo", () => {
    expect(rutaDe("rig-automatico")).toBe("/escena#rig-automatico");
    expect(montar(true).buscar).not.toHaveBeenCalled();
  });

  it("con NVIDIA: dice cuánto ocupa, pide solo el esqueleto y guarda el resultado con su procedencia", async () => {
    const { buscar, guardar } = montar(true);
    fireEvent.click(screen.getByRole("button", { name: "Rig automático" }));
    const campo = await screen.findByLabelText(/Modelo de este aparato/);
    expect(document.body.textContent).toMatch(/unos 1,5 GB/);
    const archivo = new File([new Uint8Array([1, 2])], "zorro.glb");
    archivo.arrayBuffer = async () => new Uint8Array([1, 2]).buffer;
    fireEvent.change(campo, { target: { files: [archivo] } });
    fireEvent.click(screen.getByRole("button", { name: "Poner esqueleto" }));
    await screen.findByText(/está en tu Biblioteca, listo para animar/);
    const cuerpo = JSON.parse(String(buscar.mock.calls.find((c) => c[1]?.method === "POST")?.[1]?.body)) as { plan: { pasos: { etapa: string; saltada: boolean; motor: { id: string } | null }[] }; entrada: { nombre: string } };
    expect(cuerpo.entrada.nombre).toBe("zorro.glb");
    expect(cuerpo.plan.pasos.filter((p) => !p.saltada && p.motor && p.etapa !== "animar").map((p) => p.motor?.id)).toEqual(["unirig"]);
    expect(guardar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "zorro (con esqueleto)", procedencia: [expect.objectContaining({ herramienta: "unirig", licencia: "MIT" })] }));
  });

  it("sin NVIDIA: dice por qué y qué equipo de la red sí puede", async () => {
    montar(false, [PC]);
    fireEvent.click(screen.getByRole("button", { name: "Rig automático" }));
    expect(await screen.findByText(/UniRig necesita CUDA/)).toBeTruthy();
    expect(screen.getByText(/El equipo «pc-estudio» de tu red/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Poner esqueleto" })).toBeNull();
  });

  it("sin ningún equipo que pueda, lo explica", async () => {
    montar(false, []);
    fireEvent.click(screen.getByRole("button", { name: "Rig automático" }));
    expect(await screen.findByText(/Ningún equipo encendido de tu red/)).toBeTruthy();
  });
});
