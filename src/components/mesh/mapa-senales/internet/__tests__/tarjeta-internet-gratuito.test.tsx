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
