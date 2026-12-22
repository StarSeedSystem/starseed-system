/**
 * FGU1221C · Componente de la introducción al control directo.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GuiaIntroControlDirecto, type GuiaIntroControlDirectoProps } from "../guia-control-directo";
import { guardarAjustesControl, leerAjustesControl } from "@/lib/control-directo/perfil";

vi.mock("@/context/appearance-context", () => ({
  useAppearance: () => ({ config: { themeStore: { activeMode: "primary" } } }),
}));

const pintar = (props: Partial<GuiaIntroControlDirectoProps> = {}) => {
  const llamadas = { alTerminar: vi.fn(), alCerrar: vi.fn(), alDiagnostico: vi.fn() };
  render(<GuiaIntroControlDirecto {...llamadas} {...props} />);
  return { ...llamadas, user: userEvent.setup() };
};
const boton = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const titulo = () => screen.getByRole("heading", { level: 2, name: /·/ }).textContent;

describe("GuiaIntroControlDirecto", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => cleanup());

  it("Tab llega a «Seguir» y Enter avanza", async () => {
    const { user } = pintar();
    expect(titulo()).toContain("1 de 10");
    for (let i = 0; i < 8 && document.activeElement !== boton("Seguir"); i++) await user.tab();
    expect(document.activeElement).toBe(boton("Seguir"));
    await user.keyboard("{Enter}");
    expect(titulo()).toContain("2 de 10");
    await user.click(boton("Atrás"));
    expect(titulo()).toContain("1 de 10");
  });

  it("en privacidad «Seguir» está desactivado hasta decidir", async () => {
    const { user } = pintar({ estadoInicial: { paso: "privacidad" } });
    expect(boton("Seguir").disabled).toBe(true);
    await user.click(boton("De acuerdo con estos ajustes"));
    expect(boton("Seguir").disabled).toBe(false);
  });

  it("«Solo local» deja todas las capas en esta neurona", async () => {
    const { user } = pintar({ estadoInicial: { paso: "privacidad" } });
    await user.click(boton("Solo local"));
    expect(Object.values(leerAjustesControl().capas)).toEqual(["local", "local", "local", "local"]);
    expect(leerAjustesControl().privacidad.soloLocal).toBe(true);
    expect(boton("Seguir").disabled).toBe(false);
  });

  it("con un externo sin aceptar usa el aviso previo y no deja seguir", () => {
    guardarAjustesControl({ capas: { planificador: "externo" } });
    pintar({ estadoInicial: { paso: "privacidad", privacidadAceptada: true } });
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(boton("Seguir").disabled).toBe(true);
  });

  it("permisos: abre Diagnóstico y se puede saltar quedando pendiente", async () => {
    const { user, alDiagnostico, alCerrar } = pintar({ estadoInicial: { paso: "permisos" } });
    await user.click(boton("Abrir Diagnóstico"));
    expect(alDiagnostico).toHaveBeenCalledTimes(1);
    await user.click(boton("Saltar por ahora"));
    expect(titulo()).toContain("8 de 10");
    expect(screen.getByText(/La voz no sale de esta neurona/)).toBeTruthy();
    await user.click(boton("Cerrar"));
    expect(alCerrar).toHaveBeenCalledWith(expect.objectContaining({ permisosPendientes: ["permisos"] }));
  });

  it("el final enseña el atajo de hablar, guarda los interruptores y termina", async () => {
    guardarAjustesControl({ atajos: { ...leerAjustesControl().atajos, hablar: "ctrl+shift+k" } });
    const { user, alTerminar } = pintar({ estadoInicial: { paso: "final" } });
    expect(screen.getByText("ctrl+shift+k")).toBeTruthy();
    await user.click(screen.getByRole("switch", { name: "Mostrar el compañero" }));
    await user.click(screen.getByRole("switch", { name: "Hablar las respuestas" }));
    await waitFor(() => expect(leerAjustesControl().voz.hablarRespuestas).toBe(true));
    expect(leerAjustesControl().companero.mostrar).toBe(false);
    await user.click(boton("Terminar"));
    expect(alTerminar).toHaveBeenCalledTimes(1);
  });
});
