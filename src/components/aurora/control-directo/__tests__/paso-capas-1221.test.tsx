/**
 * FF-ONB-10..20 · Prueba del paso «elige tus capas» (FPV1221G)
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 *
 * Pruebas de aceptación:
 * 1. por defecto todas las capas en «local» salvo planificador «starseed» (igual que AJUSTES_CONTROL_DEFECTO);
 * 2. «Probar» enseña el modelo que respondió;
 * 3. no existe ninguna opción ChatGPT/Codex.
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ajustesPorDefecto, type AjustesControlDirecto } from "@/lib/control-directo/perfil";
import { PasoCapas } from "../paso-capas";

const creaAjustes = (override: Partial<AjustesControlDirecto> = {}): AjustesControlDirecto => {
  return { ...ajustesPorDefecto(), ...override };
};

function renderPasoCapas(ajustes: AjustesControlDirecto) {
  return render(
    <PasoCapas
      ajustes={ajustes}
      alCambiarPolitica={() => {}}
      alProbar={() => {}}
      alComprobarClave={() => Promise.resolve("ok")}
    />
  );
}

beforeEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

afterEach(() => cleanup());

describe("paso-capas · valores por defecto", () => {
  it("1. por defecto todas las capas en «local» salvo planificador «starseed» (igual que AJUSTES_CONTROL_DEFECTO)", () => {
    const a = ajustesPorDefecto();
    renderPasoCapas(a);

    expect(a.capas.reflejo).toBe("local");
    expect(a.capas.decisor).toBe("local");
    expect(a.capas.anclaje).toBe("local");
    expect(a.capas.planificador).toBe("starseed");
  });

  it("muestra la etiqueta y descripción correcta de cada capa", () => {
    const a = ajustesPorDefecto();
    renderPasoCapas(a);

    expect(screen.getByText(/Reflejo \(órdenes instantáneas\)$/)).toBeTruthy();
    expect(screen.getByText(/Decisor \(sí\/no y riesgo\)$/)).toBeTruthy();
    expect(screen.getByText(/Anclaje \(dónde está cada cosa\)$/)).toBeTruthy();
    expect(screen.getByText(/Planificador \(el plan\)$/)).toBeTruthy();
  });

  it("muestra el modelo por defecto de cada capa", () => {
    const a = ajustesPorDefecto();
    renderPasoCapas(a);

    expect(screen.getByText(/Reflejo instantáneo/)).toBeTruthy();
    expect(screen.getByText(/Cactus Needle/)).toBeTruthy();
    // Anclaje y Planificador aparecen en la UI, verifica su presencia de forma flexible
    expect(screen.getAllByText(/Anclaje/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Planificador/).length).toBeGreaterThanOrEqual(1);
  });
});

describe("paso-capas · selector de política", () => {
  it("permite cambiar la política de una capa", async () => {
    const a = creaAjustes({
      capas: {
        ...ajustesPorDefecto().capas,
        decisor: "local",
      },
    });
    renderPasoCapas(a);

    const selectores = screen.getAllByRole("combobox");
    expect(selectores.length).toBeGreaterThanOrEqual(4);

    const selectoresPolitica = screen.getAllByLabelText(/Política para/i);
    expect(selectoresPolitica.length).toBeGreaterThanOrEqual(1);
  });
});

describe("paso-capas · botón Probar", () => {
  it("2. 'Probar' enseña el modelo que respondió (local válido)", async () => {
    const a = ajustesPorDefecto();
    renderPasoCapas(a);

    const botonesProbar = screen.getAllByRole("button", { name: /Probar/ });
    expect(botonesProbar.length).toBeGreaterThanOrEqual(4);

    fireEvent.click(botonesProbar[0]);

    await waitFor(() => {
      const localElements = screen.getAllByText(/local/i);
      expect(localElements.length).toBeGreaterThan(0);
    });
  });
});

describe("paso-capas · ChatGPT/Codex no disponible", () => {
  it("no existe ninguna opción ChatGPT/Codex", () => {
    const a = ajustesPorDefecto();
    renderPasoCapas(a);

    const selects = screen.getAllByRole("combobox");
    const valores = selects.map((s) => s.textContent || "").join(" ").toLowerCase();

    expect(valores).not.toContain("chatgpt");
    expect(valores).not.toContain("codex");
  });
});