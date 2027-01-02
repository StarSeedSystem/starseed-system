// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CanvasBlock } from "@/lib/canvas/canvas";

const est = vi.hoisted(() => ({ lienzo: null as unknown, guardados: [] as unknown[], uid: "yo", enviados: [] as unknown[] }));
vi.mock("@/lib/consumo/usuario", () => ({ uidActual: async () => est.uid }));
vi.mock("@/lib/canvas/canvas", () => ({
  getCanvas: async () => est.lienzo,
  saveCanvas: async (c: unknown) => { est.guardados.push(c); est.lienzo = c; return true; },
  defaultBlock: (kind: string, i: number) => ({ id: `n${i}`, kind, x: 0, y: 0, w: 200, h: 120, title: kind, data: {} }),
}));
vi.mock("@/lib/messages/dm", () => ({
  listThreads: async () => [{ id: "h1", title: "Huerto", memberIds: [] }],
  sendMessage: async (id: string, m: unknown) => { est.enviados.push([id, m]); return { id: "m1" }; },
  softDeleteMessage: async (id: string) => id === "m1",
}));

import { crearTareaBot, enviarMensaje, EVENTO_PIZARRA_BOT, operarPizarra, recordarEnBoveda, type DetallePizarraBot } from "../adaptadores/acciones-contenido";
import { retirarDelOs } from "../adaptadores/retirar";
import { listar } from "../adaptadores/almacen-tareas";
import { botPredeterminado } from "../predeterminado";
import { listMemories } from "@/lib/memory-vault";
import type { DepsEjecutor } from "../adaptadores/ejecutor-acciones";

const bloque = (id: string, extra: object = {}): CanvasBlock => ({ id, kind: "text", x: 1, y: 2, w: 200, h: 100, title: id, data: { text: id }, ...extra }) as CanvasBlock;
const deps = (bot = botPredeterminado("yo", "yo")) => ({ router: { push: vi.fn() }, onStatus: vi.fn(), bot }) as unknown as DepsEjecutor;
const bloques = () => (est.lienzo as { blocks: CanvasBlock[] }).blocks;

describe("acciones de un bot sobre contenido", () => {
  beforeEach(() => {
    localStorage.clear();
    Object.assign(est, { lienzo: { id: "z1", title: "Ideas", owner: "yo", blocks: [bloque("a"), bloque("fijo", { locked: true })] }, guardados: [], uid: "yo", enviados: [] });
  });

  it("pizarra: añade, mueve y respeta lo bloqueado; deshacer lo repone", async () => {
    const antes = structuredClone(bloques());
    const r = await operarPizarra({ pizarra: "z1", operaciones: [
      { op: "añadir", texto: "nueva" }, { op: "mover", id: "a", x: 300 }, { op: "quitar", id: "fijo" },
    ] });
    expect(r.ok, r.motivo).toBe(true);
    expect(r.motivo).toContain("bloqueado");
    expect(bloques()).toHaveLength(3);
    expect(bloques()[0].x).toBe(300);
    const d = await operarPizarra({ pizarra: "z1", ...(r.previo.valor as object) });
    expect(d.ok, d.motivo).toBe(true);
    expect(bloques()).toEqual(antes);
  });

  it("pizarra ajena o enlace peligroso: no se guarda nada", async () => {
    const malo = ["java", "script:alert(1)"].join("");
    expect((await operarPizarra({ pizarra: "z1", operaciones: [{ op: "añadir", url: malo }] })).ok).toBe(false);
    est.uid = "otra";
    expect((await operarPizarra({ pizarra: "z1", operaciones: [{ op: "añadir", texto: "x" }] })).ok).toBe(false);
    expect(est.guardados).toHaveLength(0);
  });

  it("si la pizarra está abierta la cambia ella, y deshacer parte de lo que ella tenía", async () => {
    let abiertos = [bloque("a", { x: 77 })];
    const oir = (e: Event) => { e.preventDefault(); abiertos = (e as CustomEvent<DetallePizarraBot>).detail.aplicar(abiertos); };
    window.addEventListener(EVENTO_PIZARRA_BOT, oir);
    const r = await operarPizarra({ pizarra: "z1", operaciones: [{ op: "mover", id: "a", x: 5 }] });
    expect(est.guardados).toHaveLength(0);
    expect(abiertos[0].x).toBe(5);
    await operarPizarra({ pizarra: "z1", ...(r.previo.valor as object) });
    window.removeEventListener(EVENTO_PIZARRA_BOT, oir);
    expect(abiertos[0].x).toBe(77);
  });

  it("tarea y recuerdo se guardan de verdad y se retiran", async () => {
    const d = deps();
    const t = await crearTareaBot({ titulo: "Regar", criterios: ["tierra húmeda"] }, d);
    expect(t.ok, t.motivo).toBe(true);
    expect(listar(d.bot!.id)).toHaveLength(1);
    expect((await retirarDelOs(t.previo.idEnviado as string)).ok).toBe(true);
    expect(listar(d.bot!.id)).toHaveLength(0);
    const n = listMemories().length;
    const m = await recordarEnBoveda({ alcance: "personal", texto: "Le gusta el té" }, d);
    expect(m.ok, m.motivo).toBe(true);
    expect(listMemories()).toHaveLength(n + 1);
    expect((await retirarDelOs(m.previo.idEnviado as string)).ok).toBe(true);
    expect(listMemories()).toHaveLength(n);
  });

  it("un bot de grupo no escribe en la memoria personal", async () => {
    const grupo = { ...botPredeterminado("yo", "yo"), dueno: { tipo: "grupo" as const, id: "g1" } };
    expect((await recordarEnBoveda({ alcance: "personal", texto: "x" }, deps(grupo as never))).ok).toBe(false);
    expect((await crearTareaBot({ titulo: "x", criterios: ["y"] }, deps(grupo as never))).ok).toBe(false);
  });

  it("mensaje: solo a un chat tuyo, y se puede retirar", async () => {
    expect((await enviarMensaje({ canal: "ajeno", texto: "hola" })).ok).toBe(false);
    expect(est.enviados).toHaveLength(0);
    const r = await enviarMensaje({ canal: "h1", texto: "hola" });
    expect(est.enviados).toEqual([["h1", { body: "hola" }]]);
    expect((await retirarDelOs(r.previo.idEnviado as string)).ok).toBe(true);
  });
});
