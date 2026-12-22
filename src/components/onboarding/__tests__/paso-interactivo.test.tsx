import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AVISO_TERMINOS_RED, SECCIONES_TERMINOS } from "@/lib/legal/terminos-red";
import { TERMINOS } from "@/lib/malla/internet-gratuito/ajustes";
import { automaticoAceptado } from "@/lib/malla/internet-gratuito/eleccion-cuenta";
import { _reiniciarCacheAvisosParaPruebas, estadoAviso } from "@/lib/sync/avisos-cuenta";
import { PasoInteractivo } from "../paso-interactivo";

beforeEach(() => {
  localStorage.clear();
  _reiniciarCacheAvisosParaPruebas();
});
afterEach(() => cleanup());

describe("guía · internet gratuito", () => {
  it("sin elegir queda apagado y lo dice", () => {
    render(<PasoInteractivo id="internet-gratuito" />);
    expect(screen.getByText(/queda apagado/)).toBeInTheDocument();
    expect(automaticoAceptado()).toBe(false);
  });

  it("los ajustes automáticos enseñan sus términos, piden marcar la casilla y se pueden retirar", () => {
    render(<PasoInteractivo id="internet-gratuito" />);
    fireEvent.click(screen.getByRole("button", { name: /^Ajustes automáticos/ }));
    for (const t of TERMINOS) expect(screen.getByText(t)).toBeInTheDocument();
    const casilla = screen.getByRole("checkbox") as HTMLInputElement;
    const aceptar = screen.getByRole("button", { name: "Aceptar los ajustes automáticos" });
    expect(casilla.checked).toBe(false);
    expect(aceptar).toBeDisabled();
    fireEvent.click(casilla);
    fireEvent.click(aceptar);
    expect(automaticoAceptado()).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent(/^Aceptado/);
    fireEvent.click(screen.getByRole("button", { name: "Retirar y apagar" }));
    expect(automaticoAceptado()).toBe(false);
  });

  it("configurar a mano abre los límites por antena y cómo colocar los nodos", async () => {
    render(<PasoInteractivo id="internet-gratuito" />);
    fireEvent.click(screen.getByRole("button", { name: /^Configurar cada nodo y neurona/ }));
    expect(await screen.findByRole("region", { name: "Internet gratuito" }, { timeout: 15_000 })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Cómo colocar tus nodos" }, { timeout: 15_000 })).toBeInTheDocument();
  }, 40_000);
});

describe("guía · términos", () => {
  it("enseña cada área y solo quedan aceptados al marcar la casilla", () => {
    render(<PasoInteractivo id="terminos" />);
    for (const s of SECCIONES_TERMINOS) expect(screen.getByText(s.titulo)).toBeInTheDocument();
    const casilla = screen.getByRole("checkbox") as HTMLInputElement;
    expect(casilla.checked).toBe(false);
    fireEvent.click(casilla);
    expect(estadoAviso(AVISO_TERMINOS_RED).estado).toBe("hecho");
    fireEvent.click(casilla);
    expect(estadoAviso(AVISO_TERMINOS_RED).estado).not.toBe("hecho");
    expect(screen.getByRole("link")).toHaveAttribute("href", "/terminos");
  });
});
