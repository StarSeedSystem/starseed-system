// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pedirDondeEjecutar } from "@/lib/servidores-starseed/abrir";
import { NO_DISPONIBLE } from "@/lib/servidores-starseed/interruptores";
import { PROPOSITO } from "@/lib/servidores-starseed/textos";
import { PanelServidoresStarseed } from "../panel-servidores-starseed";
import { VentanaDondeEjecutar } from "../ventana-donde-ejecutar";

afterEach(cleanup);
vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "primary" } } }) }));

const ir = (pestana: string) => { window.history.replaceState(null, "", `/servidores-starseed?pestana=${pestana}`); return render(<PanelServidoresStarseed />); };

describe("Servidores StarSeed", () => {
  beforeEach(() => { vi.stubGlobal("fetch", vi.fn()); });

  it.each(["que-es", "simulador", "cartera"])("«%s» explica a dónde va el dinero", (p) => {
    ir(p);
    expect(screen.getByText(PROPOSITO.corto)).toBeInTheDocument();
    expect(screen.getByText(PROPOSITO.meta)).toBeInTheDocument();
  });

  it.each([["simulador", "Contratar"], ["cartera", "Comprar Semillas"], ["limites", "Parar todo"]])("en «%s» el botón «%s» no se puede pulsar", (p, boton) => {
    ir(p);
    expect(screen.getByRole("button", { name: boton })).toBeDisabled();
    expect(screen.getAllByText(NO_DISPONIBLE).length).toBeGreaterThan(0);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("el simulador recalcula al mover un control", () => {
    ir("simulador");
    const antes = document.querySelector("[aria-live]")!.textContent;
    fireEvent.change(screen.getByLabelText("Tamaño"), { target: { value: "9" } });
    expect(document.querySelector("[aria-live]")!.textContent).not.toBe(antes);
  });
});

describe("ventana «Dónde ejecutar…»", () => {
  it("abre aquí, y deja apagado lo que necesita servidores", () => {
    const abrirAqui = vi.fn();
    render(<VentanaDondeEjecutar />);
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => pedirDondeEjecutar({ nombre: "Plano", abrirAqui }));
    const v = within(screen.getByRole("dialog"));
    expect(v.getByRole("button", { name: /En servidores StarSeed/ })).toBeDisabled();
    expect(v.getByRole("button", { name: /con refuerzo/ })).toBeDisabled();
    fireEvent.click(v.getByRole("button", { name: /^Aquí\s*En este/ }));
    expect(abrirAqui).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
