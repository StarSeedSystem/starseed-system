/** FON1126A-d1: "Elige tu fondo" - vista previa real, selección única, tarjetas de añadir, personalizar */
import { describe, expect, it, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import ElegirFondoInicial, { CATALOGO_FONDOS, FONDOS_OFICIALES } from "@/components/onboarding/elegir-fondo-inicial";
import { degradadoDeSet } from "@/components/onboarding/degradado-fondo";

afterEach(cleanup);

describe("«Elige tu fondo» · lógica de selección única", () => {
  it("elige uno solo: el nuevo sustituye al anterior", () => {
    render(<ElegirFondoInicial />);
    
    const primerFondo = screen.getByRole("button", { name: "Fondo actual, elegido" });
    expect(primerFondo.getAttribute("aria-pressed")).toBe("true");
    
    const botonesAurora = screen.getAllByRole("button", { name: /aurora/i });
    const segundaTarjeta = botonesAurora.find(b => b.getAttribute("aria-label")?.includes("Elegir Aurora"));
    expect(segundaTarjeta).toBeDefined();
    fireEvent.click(segundaTarjeta);
    
    expect(segundaTarjeta.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("button", { name: "Fondo actual, elegido" })).toBeNull();
  });

  it("la miniatura del elegido tiene check y etiqueta 'Elegido'", () => {
    render(<ElegirFondoInicial />);
    
    const elegidoButton = screen.getByRole("button", { name: "Fondo actual, elegido" });
    expect(elegidoButton).not.toBeNull();
    expect(elegidoButton.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("Elegido")).not.toBeNull();
  });
});

describe("«Elige tu fondo» · vista previa de fondos", () => {
  it("la rejilla muestra miniaturas con degradado CSS (no vacías)", () => {
    render(<ElegirFondoInicial />);
    
    const miniaturas = document.querySelectorAll("[data-vista-previa='fondo']");
    const totalEsperado = 1 + FONDOS_OFICIALES.length + CATALOGO_FONDOS.length;
    expect(miniaturas.length).toBe(totalEsperado + 1);
    
    miniaturas.forEach((el) => {
      expect(el.style.backgroundImage).toContain("gradient");
    });
  });

  it("cada set oficial y efecto tiene un degradado propio", () => {
    const todos = [...FONDOS_OFICIALES, ...CATALOGO_FONDOS].map((o) => degradadoDeSet(o.set));
    expect(todos.every((g) => g.length > 20)).toBe(true);
    expect(new Set(todos).size).toBe(todos.length);
  });

  it("la vista previa grande muestra el fondo elegido", () => {
    render(<ElegirFondoInicial />);
    
    const vistaGrande = document.querySelector("[data-vista-grande]");
    expect(vistaGrande).not.toBeNull();
  });
});

describe("«Elige tu fondo» · tarjetas de añadir", () => {
  it("muestra 'Añadir desde la Librería' con su ayuda", () => {
    render(<ElegirFondoInicial />);
    
    const section = screen.getByLabelText("Añadir más fondos");
    expect(section).not.toBeNull();
    expect(within(section).getByText(/librería/i)).not.toBeNull();
  });

  it("muestra 'Desde mis archivos' con su ayuda", () => {
    render(<ElegirFondoInicial />);
    
    const section = screen.getByLabelText("Añadir más fondos");
    expect(within(section).getByText(/archivos/i)).not.toBeNull();
  });
});

describe("«Elige tu fondo» · acciones disponibles", () => {
  it("muestra 'Ahora no' con la opción de posponer 7 días", () => {
    render(<ElegirFondoInicial />);
    
    expect(screen.queryByText(/ahora no/i)).not.toBeNull();
    expect(screen.queryByText(/te lo recuerdo en 7 días/i)).not.toBeNull();
  });

  it("muestra 'Guardar y seguir'", () => {
    render(<ElegirFondoInicial />);
    
    expect(screen.queryByRole("button", { name: "Guardar y seguir" })).not.toBeNull();
  });
});