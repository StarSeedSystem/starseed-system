/**
 * FPV1221G · paso «elige tus capas» de la introducción.
 * FF-ONB-10..20: Elegir agente: sesiones CLI, manual, clave verificada, modelo, local, demo, ChatGPT, Codex, elección automática.
 * Vectores: adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallApp/OnboardingAgentStepSwift`.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import PasoCapas from "../paso-capas";
import { ajustesPorDefecto } from "@/lib/control-directo/perfil";

describe("paso «elige tus capas»", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("por defecto todas las capas en 'local' salvo planificador 'starseed' (igual que AJUSTES_CONTROL_DEFECTO)", () => {
    const ajustesInicial = ajustesPorDefecto();
    expect(ajustesInicial.capas.reflejo).toBe("local");
    expect(ajustesInicial.capas.decisor).toBe("local");
    expect(ajustesInicial.capas.anclaje).toBe("local");
    expect(ajustesInicial.capas.planificador).toBe("starseed");
  });

  it("usa AJUSTES_CONTROL_DEFECTO por defecto", () => {
    const ajustes = ajustesPorDefecto();
    expect(ajustes.capas).toEqual({
      reflejo: "local",
      decisor: "local",
      anclaje: "local",
      planificador: "starseed",
    });
  });

  it("el botón Probar está presente y al hacer clic muestra el modelo que respondió", async () => {
    render(<PasoCapas />);
    const botonProbar = screen.getByRole("button", { name: /Probar/ });
    expect(botonProbar).toBeTruthy();
    fireEvent.click(botonProbar);
    const resultado = await screen.findByTestId("modelo-resuelto");
    expect(resultado).toBeTruthy();
  });

  it("no contiene ChatGPT/Codex en las opciones de política", () => {
    render(<PasoCapas />);
    const selects = document.querySelectorAll("select");
    const valores = Array.from(selects).flatMap((s) => Array.from(s.options).map((o) => o.value));
    expect(valores).not.toContain("ChatGPT");
    expect(valores).not.toContain("Codex");
  });
});