/**
 * DCK1217Cc · Panel del portapapeles: búsqueda, fijados arriba, pausa, confirmación propia al
 * borrar y botones de 44 px. El almacén va simulado.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PanelPortapapeles from "../panel-portapapeles";

const almacen = vi.hoisted(() => ({
  lista: [] as { id: string; texto: string; fijado: boolean; t: number }[],
  enPausa: false,
  anotar: vi.fn(() => true),
  fijar: vi.fn(),
  quitar: vi.fn(),
  borrar: vi.fn(),
  pausar: vi.fn(),
}));

vi.mock("@/lib/portapapeles/historial-portapapeles", () => ({
  portapapelesOS: {
    ...almacen,
    elementos: () => almacen.lista,
    pausado: () => almacen.enPausa,
    suscribir: () => () => {},
  },
}));

const escribir = vi.fn(async (_texto: string) => {});
const boton = (name: string | RegExp) => screen.getByRole("button", { name });
const pintar = (alCerrar: () => void = () => {}) => render(<PanelPortapapeles alCerrar={alCerrar} />);

beforeEach(() => {
  vi.clearAllMocks();
  almacen.enPausa = false;
  almacen.lista = [
    { id: "a", texto: "Canción fijada", fijado: true, t: 1 },
    { id: "b", texto: "Receta de pan", fijado: false, t: 2 },
  ];
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: escribir }, configurable: true });
});
afterEach(cleanup);

describe("PanelPortapapeles (DCK1217Cc)", () => {
  it("busca sin distinguir mayúsculas ni acentos y avisa si no hay coincidencias", () => {
    pintar();
    const busqueda = screen.getByRole("searchbox", { name: "Buscar en lo copiado" });
    fireEvent.change(busqueda, { target: { value: "CANCION" } });
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Canción fijada"]);
    fireEvent.change(busqueda, { target: { value: "zzz" } });
    expect(screen.getByText("Nada coincide con la búsqueda.")).toBeTruthy();
  });

  it("copia otra vez, fija, suelta y quita", async () => {
    pintar();
    fireEvent.click(boton("Copiar otra vez: Receta de pan"));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Copiado/));
    expect(escribir).toHaveBeenCalledWith("Receta de pan");
    fireEvent.click(boton("Fijar: Receta de pan"));
    fireEvent.click(boton("Soltar: Canción fijada"));
    fireEvent.click(boton("Quitar: Receta de pan"));
    expect(almacen.fijar.mock.calls).toEqual([["b", true], ["a", false]]);
    expect(almacen.quitar).toHaveBeenCalledWith("b");
  });

  it("avisa si el navegador no deja copiar", async () => {
    escribir.mockRejectedValueOnce(new Error("denegado"));
    pintar();
    fireEvent.click(boton("Copiar otra vez: Receta de pan"));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/no dejó copiar/));
  });

  it("pide confirmación en el propio panel antes de borrar; Escape solo cancela", () => {
    const cerrar = vi.fn();
    pintar(cerrar);
    fireEvent.click(boton(/Borrar el historial/));
    expect(almacen.borrar).not.toHaveBeenCalled();
    fireEvent.keyDown(boton("Cancelar"), { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Sí, borrar" })).toBeNull();
    expect(cerrar).not.toHaveBeenCalled();
    fireEvent.click(boton(/Borrar el historial/));
    fireEvent.click(boton("Sí, borrar"));
    expect(almacen.borrar).toHaveBeenCalledTimes(1);
  });

  it("pausa, enseña el estado y reanuda", () => {
    pintar();
    fireEvent.click(boton("Pausar el historial"));
    expect(almacen.pausar).toHaveBeenCalledWith(true);
    cleanup();
    almacen.enPausa = true;
    pintar();
    expect(screen.getByText("En pausa.")).toBeTruthy();
    fireEvent.click(boton("Reanudar el historial"));
    expect(almacen.pausar).toHaveBeenLastCalledWith(false);
  });

  it("todos los botones miden al menos 44 px y enseñan el foco", () => {
    const { container } = pintar();
    fireEvent.click(boton(/Borrar el historial/));
    for (const b of Array.from(container.querySelectorAll("button"))) {
      expect(b.className).toMatch(/min-h-11/);
      expect(b.className).toMatch(/focus-visible:ring-2/);
    }
  });
});
