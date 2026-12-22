import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { normalizarEncendido, vistaEncendido, type EstadoEncendido } from "@/lib/neurons/encendido";

const llamar = vi.fn();
let disponible = true;
vi.mock("@/lib/nativa/puente", () => ({
  puenteNativo: () => ({ get disponible() { return disponible; }, llamar }),
}));
import { PanelEncendido } from "../panel-encendido";

const base: EstadoEncendido = { clase: "linux", automatico: true, activo: false, placa: "", sesionSola: null, discoCifrado: null, abre: null, faltaSuperposicion: false };

describe("encendido: lógica", () => {
  it("una app anterior o la web no inventan estado", () => {
    expect(normalizarEncendido({ plataforma: "linux" })).toBeNull();
    expect(normalizarEncendido(null)).toBeNull();
    expect(normalizarEncendido({ clase: "nevera" })).toBeNull();
  });
  it("Linux con todo puesto no deja pasos", () => {
    expect(vistaEncendido({ ...base, activo: true, placa: "encendera", sesionSola: true }).pasos).toEqual([]);
  });
  it("un PC manda a la BIOS y una placa que falla lo dice", () => {
    expect(vistaEncendido({ ...base, activo: true, placa: "firmware", sesionSola: true }).pasos[0]).toContain("Restore on AC Power Loss");
    expect(vistaEncendido({ ...base, activo: true, placa: "fallo", sesionSola: true }).pasos[0]).toContain("habrá que pulsar el botón");
  });
  it("un Mac portátil con FileVault no ofrece interruptor y avisa de la contraseña", () => {
    const v = vistaEncendido({ ...base, clase: "mac-portatil", discoCifrado: true, sesionSola: false });
    expect(v.interruptor).toBeNull();
    expect(v.pasos.join()).toContain("FileVault");
  });
  it("Android pide la superposición solo si se abre sola", () => {
    expect(vistaEncendido({ ...base, clase: "android", abre: true, faltaSuperposicion: true }).pasos[0]).toContain("Mostrar sobre otras apps");
    expect(vistaEncendido({ ...base, clase: "android", faltaSuperposicion: true }).pasos.join()).not.toContain("Mostrar sobre");
  });
});

describe("PanelEncendido", () => {
  beforeEach(() => { disponible = true; llamar.mockReset(); });
  afterEach(cleanup);

  it("en la web no pinta nada", () => {
    disponible = false;
    const { container } = render(<PanelEncendido />);
    expect(container.innerHTML).toBe("");
    expect(llamar).not.toHaveBeenCalled();
  });
  it("activa, relee el estado real y lo enseña", async () => {
    let activo = false;
    llamar.mockImplementation(async (orden: string, args?: { activo: boolean }) => {
      if (orden === "encendido_fijar") { activo = args?.activo === true; return { ok: true, valor: true }; }
      return { ok: true, valor: { clase: "linux", automatico: true, activo, placa: "encendera", sesion_sola: true } };
    });
    render(<PanelEncendido />);
    const s = await screen.findByRole("switch");
    expect(s.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(s);
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true"));
    expect(llamar).toHaveBeenCalledWith("encendido_fijar", { activo: true });
  });
  it("abrir a la vista tiene su propio interruptor, también en un portátil", async () => {
    let abre = true;
    llamar.mockImplementation(async (orden: string, args?: { abrir: boolean }) => {
      if (orden === "encendido_abrir") { abre = args?.abrir === true; return { ok: true, valor: null }; }
      return { ok: true, valor: { clase: "mac-portatil", automatico: false, activo: false, abre } };
    });
    render(<PanelEncendido />);
    fireEvent.click(await screen.findByRole("switch", { name: /a la vista/ }));
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false"));
    expect(screen.queryByRole("status")).toBeNull();
  });
  it("si se cierra el diálogo lo dice y sigue apagado", async () => {
    llamar.mockImplementation(async (orden: string) => orden === "encendido_fijar" ? { ok: true, valor: false } : { ok: true, valor: { clase: "linux", activo: false } });
    render(<PanelEncendido />);
    fireEvent.click(await screen.findByRole("switch"));
    expect((await screen.findByRole("status")).textContent).toContain("No se cambió nada");
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });
});
