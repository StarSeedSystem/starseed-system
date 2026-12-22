/**
 * FPV1221F · Oferta de modelo real cuando solo hay demo (FF-APP-20).
 * Idea de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `PopoverView.swift`;
 * los casos son propios de StarSeed, no vectores copiados.
 */

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControladorControlUI, type EstadoControlUI } from "@/lib/control-directo/control-ui";
import { guardarAjustesControl } from "@/lib/control-directo/perfil";
import { CompaneroCaja } from "../companero-caja";

const TEXTO = "Ahora mismo Astraura solo puede ensayar: instala BitNet o Laya desde la Librería";

const c = new ControladorControlUI();
const estado = (p: Partial<EstadoControlUI> = {}): EstadoControlUI => ({ ...c.getSnapshot(), abierta: true, ...p });

/** Pinta la caja; si la revisión es local, espera a que sondee los cuatro planificadores y acabe. */
async function pintar(sondear: (url: string) => Promise<boolean>, sondeos = 4) {
  const espia = vi.fn(sondear);
  render(<CompaneroCaja estado={estado()} controlador={c} sondear={espia} />);
  await waitFor(() => expect(espia).toHaveBeenCalledTimes(sondeos));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  return espia;
}

describe("oferta de modelo real", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("sin planificador real se ve la oferta", async () => {
    guardarAjustesControl({ capas: { planificador: "local" } });
    await pintar(async () => false);
    expect(screen.getByText(TEXTO)).toBeTruthy();
  });

  it("con uno local que responde no se ve", async () => {
    guardarAjustesControl({ capas: { planificador: "local" } });
    const sondear = await pintar(async (url) => url.includes(":8790"));
    expect(sondear).toHaveBeenCalledWith("http://127.0.0.1:8790/v1");
    expect(screen.queryByText(TEXTO)).toBeNull();
  });

  it("el botón lleva a la ficha de la Librería", async () => {
    guardarAjustesControl({ capas: { planificador: "local" } });
    await pintar(async () => false);
    expect(screen.getByRole("link", { name: "Instalar BitNet" }).getAttribute("href")).toBe("/library?q=BitNet");
    expect(screen.getByRole("link", { name: "Instalar Laya" }).getAttribute("href")).toBe("/library?q=laya");
  });

  it("con la nube de StarSeed permitida y con red no se ofrece ni se sondea", async () => {
    const sondear = await pintar(async () => false, 0);
    expect(sondear).not.toHaveBeenCalled();
    expect(screen.queryByText(TEXTO)).toBeNull();
  });

  it("sin red, la nube no cuenta: se ofrece instalar uno local", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    await pintar(async () => false);
    expect(screen.getByText(TEXTO)).toBeTruthy();
  });
});
