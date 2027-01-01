/** La lista de lo que sobra en la USB (USV0101A): borrar pide dos pulsaciones y dice si es la única copia. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GrupoSobras, SobrasUsb } from "@/lib/usb-viva/tipos";

vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "ninguno" }, styling: {}, liquidGlass: {} } }) }));
const pedirSobras = vi.fn();
const decidirSobras = vi.fn();
vi.mock("@/lib/usb-viva/cliente", () => ({ pedirSobras: () => pedirSobras(), decidirSobras: (...a: unknown[]) => decidirSobras(...a), SinUsb: class extends Error {} }));

import { SobrasUsbPanel } from "../sobras-usb";

const grupo = (mas: Partial<GrupoSobras> = {}): GrupoSobras => ({ id: "g1", carpeta: "viva/7-Google-Drive/P", motivo: "Ya no están", otraCopia: false, bytes: 2048, n: 1, archivos: [{ ruta: "viva/7-Google-Drive/P/a.txt", bytes: 2048 }], decision: null, ...mas });
const sobras = (...grupos: GrupoSobras[]): SobrasUsb => ({ revisadaMs: 1, sinMirar: [], borrado: null, grupos });

describe("lo que sobra en la USB", () => {
  beforeEach(() => { pedirSobras.mockReset().mockResolvedValue(sobras(grupo())); decidirSobras.mockReset().mockResolvedValue(sobras(grupo({ decision: "borrar" }))); });
  afterEach(cleanup);

  it("borrar pide confirmarlo y después se puede deshacer", async () => {
    render(<SobrasUsbPanel />);
    expect(await screen.findByText(/No hay otra copia en la USB/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }));
    expect(decidirSobras).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Sí, borrar" }));
    await waitFor(() => expect(decidirSobras).toHaveBeenCalledWith("g1", "borrar"));
    fireEvent.click(await screen.findByRole("button", { name: "No borrar" }));
    await waitFor(() => expect(decidirSobras).toHaveBeenLastCalledWith("g1", "nada"));
  });

  it("lo conservado no vuelve a pedirse y sin revisión no enseña nada", async () => {
    pedirSobras.mockResolvedValue(sobras(grupo({ decision: "conservar" })));
    const { unmount } = render(<SobrasUsbPanel />);
    expect(await screen.findByText(/No hay nada por decidir/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Borrar" })).toBeNull();
    unmount();
    pedirSobras.mockResolvedValue({ ...sobras(), revisadaMs: null });
    const { container } = render(<SobrasUsbPanel />);
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });
});
