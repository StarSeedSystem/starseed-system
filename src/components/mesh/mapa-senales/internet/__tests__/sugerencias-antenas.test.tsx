// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const nodos = vi.fn();
const preguntar = vi.fn();
vi.mock("@/lib/malla/internet-gratuito/avisos-antenas", async (real) => ({ ...(await real<object>()), nodosDeLaCuenta: () => nodos(), preguntarAstraura: (...x: unknown[]) => preguntar(...x) }));
vi.mock("@/lib/messages/dm", () => ({ listThreads: async () => [{ id: "g1", kind: "group", title: "Sangha" }, { id: "d1", kind: "dm", title: "Privado" }] }));
import { SugerenciasAntenas } from "../sugerencias-antenas";

const caja = { id: "caja", nombre: "Maggabox", so: "linux", esEste: true, antenas: [{ daInternet: true, emite: true, aLaVez: false }], cables: [{ conectado: false, daInternet: false }] };

describe("INT1222-I · tarjeta «Cómo colocar tus nodos»", () => {
  beforeEach(() => { window.localStorage.clear(); nodos.mockResolvedValue([caja]); preguntar.mockReset(); });
  afterEach(cleanup);

  it("enseña la sugerencia y la respuesta de Astraura; si falla, la sugerencia sigue", async () => {
    render(<SugerenciasAntenas />);
    expect(await screen.findByText("Conecta Maggabox por cable, o añade una antena")).toBeTruthy();
    preguntar.mockRejectedValueOnce(new Error("sin modelos")).mockResolvedValueOnce({ texto: "1. Pon el cable.", modelo: "Bonsai" });
    fireEvent.click(screen.getByRole("button", { name: "Pedir ayuda a Astraura" }));
    expect((await screen.findByRole("alert")).textContent).toContain("sin modelos");
    fireEvent.click(screen.getByRole("button", { name: "Pedir ayuda a Astraura" }));
    expect(await screen.findByText("1. Pon el cable.")).toBeTruthy();
    expect(screen.getByText("Respondió Bonsai")).toBeTruthy();
  });

  it("publicar en un grupo se elige a mano y solo salen chats de grupo", async () => {
    render(<SugerenciasAntenas />);
    const d = (await screen.findByText(/Publicarlo también/)).closest("details")!;
    d.open = true;
    fireEvent(d, new Event("toggle"));
    const c = (await screen.findByLabelText("Sangha")) as HTMLInputElement;
    expect(c.checked).toBe(false);
    expect(screen.queryByLabelText("Privado")).toBeNull();
    fireEvent.click(c);
    expect(JSON.parse(window.localStorage.getItem("starseed.sugerencias-antenas.v1")!).chats).toEqual(["g1"]);
  });
});
