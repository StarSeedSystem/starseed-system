import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const est = vi.hoisted(() => ({ enviados: [] as unknown[] }));
vi.mock("@/lib/consumo/usuario", () => ({ uidActual: async () => null }));
vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: {}, updateConfig: vi.fn() }) }));
vi.mock("@/lib/social/os-profiles", () => ({ fetchProfilesByIds: async () => ({ u2: { displayName: "Luz" } }) }));
vi.mock("@/lib/messages/dm", () => ({
  listThreads: async () => [{ id: "h1", title: null, memberIds: ["u2"] }],
  sendMessage: async (id: string, m: unknown) => { est.enviados.push([id, m]); return { id: "m1" }; },
  softDeleteMessage: async () => true,
}));

import { botActivo, cerrarPropuesta, despacharDirectivas, propuestasBot, rechazarPropuesta } from "@/lib/astraura-bots/adaptadores/despacho-bot";
import { guiaDelBot } from "@/lib/astraura-bots/adaptadores/guia-bot";
import { describirAccion } from "@/lib/astraura-bots/descripcion-accion";
import { stripDirectives } from "@/lib/aurora/actions";
import { PropuestasBot } from "@/components/astraura-bots/propuestas-bot";

const entorno = { router: { push: vi.fn() } as never, onStatus: vi.fn() };
const bot = (tipo: string, args: object) => `Claro. [[BOT: ${JSON.stringify({ tipo, args })}]]`;
const mensaje = bot("mensaje.enviar", { canal: "h1", texto: "Nos vemos a las 5" });
const nivel = async (n: string) => localStorage.setItem("starseed.astraura.niveles-bots", JSON.stringify({ [(await botActivo()).id]: n }));
const widgets = () => JSON.parse(localStorage.getItem("starseed_widgets") ?? "{}").t1 as unknown[];

describe("lo que un bot pide en un chat", () => {
  beforeEach(() => {
    localStorage.clear();
    est.enviados = [];
    localStorage.setItem("starseed_dashboards", JSON.stringify([{ id: "t1", name: "Inicio", is_default: true }]));
    localStorage.setItem("starseed_widgets", JSON.stringify({ t1: [] }));
  });
  afterEach(() => {
    act(() => { for (const p of propuestasBot()) { rechazarPropuesta(p.id); cerrarPropuesta(p.id, true); } });
    cleanup();
  });

  it("un mensaje nunca sale solo, ni con la confianza al máximo: la tarjeta dice a quién y qué", async () => {
    await nivel("aplicar");
    render(<PropuestasBot />);
    let r: Awaited<ReturnType<typeof despacharDirectivas>> = [];
    await act(async () => { r = await despacharDirectivas(mensaje, entorno); });
    expect(r[0].mensaje).toContain("espera tu confirmación");
    expect(est.enviados).toHaveLength(0);
    expect(screen.getByText("Enviar un mensaje a «Luz»")).toBeTruthy();
    expect(screen.getByText("Nos vemos a las 5")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(est.enviados).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Deshacer" })).toBeTruthy());
  });

  it("rechazar no envía nada y quita la tarjeta", async () => {
    render(<PropuestasBot />);
    await act(async () => { await despacharDirectivas(mensaje, entorno); });
    fireEvent.click(screen.getByRole("button", { name: "Rechazar" }));
    expect(propuestasBot()).toHaveLength(0);
    expect(est.enviados).toHaveLength(0);
  });

  it("un chat que no es tuyo se rechaza sin tarjeta", async () => {
    const r = await despacharDirectivas(bot("mensaje.enviar", { canal: "otro", texto: "x" }), entorno);
    expect(r[0].ok).toBe(false);
    expect(propuestasBot()).toHaveLength(0);
  });

  it("confirmar un widget lo añade y «Deshacer» lo quita", async () => {
    await nivel("proponer");
    render(<PropuestasBot />);
    await act(async () => { await despacharDirectivas(bot("widget.añadir", { tablero: "principal", tipo: "clima" }), entorno); });
    expect(widgets()).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(widgets()).toHaveLength(1));
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }));
    await waitFor(() => expect(widgets()).toHaveLength(0));
  });

  it("dos propuestas a la vez no se bloquean entre sí", async () => {
    await nivel("proponer");
    await despacharDirectivas(mensaje + bot("widget.añadir", { tablero: "principal", tipo: "clima" }), entorno);
    expect(propuestasBot().filter((p) => p.fase === "esperando")).toHaveLength(2);
  });

  it("con el nivel «nada» no actúa ni se le ofrece al modelo", async () => {
    await nivel("nada");
    const r = await despacharDirectivas(bot("widget.añadir", { tablero: "principal", tipo: "clima" }), entorno);
    expect(r[0].ok).toBe(false);
    expect(widgets()).toHaveLength(0);
    expect(await guiaDelBot("añade el clima")).toBe("");
  });

  it("la guía lleva ids reales y no cuenta los chats si no vienen a cuento", async () => {
    const g = await guiaDelBot("añade el clima");
    expect(g).toContain("t1");
    expect(g).not.toContain("Luz");
    expect(await guiaDelBot("escríbele un mensaje a Luz")).toContain("h1 «Luz»");
  });

  it("antes de confirmar una interfaz se lee lo que trae", () => {
    const d = describirAccion({ tipo: "ui.proponer", args: { motivo: "Compra", uiSpec: { titulo: "Hoy", bloques: [{ props: {}, hijos: [{ props: { elementos: ["Pan"] } }] }] } } } as never);
    expect(d.detalle).toEqual(["Compra", "Pan"]);
  });

  it("la directiva nunca se lee ni se ve", () => {
    expect(stripDirectives(mensaje).trim()).toBe("Claro.");
  });
});
