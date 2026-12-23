import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TarjetaInternetGratuito } from "../tarjeta-internet-gratuito";
import { leerGratuito } from "@/lib/malla/internet-gratuito/ajustes";
import { activarInternetGratuito } from "@/lib/malla/puerta/servicio";
import { leerAjustesPuerta } from "@/lib/malla/puerta/politica";

beforeEach(() => {
  activarInternetGratuito(false);
  window.localStorage.clear();
});
afterEach(cleanup);

const encender = () => {
  fireEvent.click(screen.getByRole("button", { name: "Ver términos y encender" }));
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Encender" }));
};

describe("Internet gratuito", () => {
  it("no se enciende sin leer y aceptar los términos", () => {
    render(<TarjetaInternetGratuito />);
    fireEvent.click(screen.getByRole("button", { name: "Ver términos y encender" }));
    expect(screen.getByRole("button", { name: "Encender" })).toBeDisabled();
    expect(leerGratuito().terminos).toBeNull();
    expect(leerAjustesPuerta().publica.ofrecer).toBe(false);
  });

  it("aceptar enciende ofrecer y usar; apagar quita las dos", () => {
    render(<TarjetaInternetGratuito />);
    encender();
    expect(leerAjustesPuerta().publica).toMatchObject({ ofrecer: true, usar: true });
    fireEvent.click(screen.getByRole("button", { name: "Apagar" }));
    expect(leerAjustesPuerta().publica).toMatchObject({ ofrecer: false, usar: false });
    expect(leerGratuito().terminos).toBeNull();
  });

  it("los datos limitados piden los dos números y se pueden retirar", () => {
    render(<TarjetaInternetGratuito />);
    encender();
    expect(leerGratuito().limitada).toBeNull();
    const permitir = screen.getByRole("button", { name: "Permitir", hidden: true });
    fireEvent.change(screen.getByLabelText(/Velocidad/), { target: { value: "500" } });
    expect(permitir).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Al día/), { target: { value: "100" } });
    fireEvent.click(permitir);
    expect(leerGratuito().limitada).toEqual({ kbps: 500, mbDia: 100 });
    fireEvent.click(screen.getByRole("button", { name: "No compartirlos", hidden: true }));
    expect(leerGratuito().limitada).toBeNull();
  });

  it("avisa de mirar el contrato con la compañía antes de encender, sin impedirlo", () => {
    render(<TarjetaInternetGratuito />);
    expect(screen.queryByRole("note", { name: "Aviso sobre tu compañía" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ver términos y encender" }));
    expect(screen.getByRole("note", { name: "Aviso sobre tu compañía" })).toHaveTextContent(/mira tu contrato/);
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Encender" }));
    expect(leerAjustesPuerta().publica.ofrecer).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(screen.queryByRole("note", { name: "Aviso sobre tu compañía" })).toBeNull();
  });
});
