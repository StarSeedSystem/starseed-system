/**
 * FF1221N1 · El interruptor «Puerta nativa propia» de Ajustes → Astraura → Control directo: apagado de fábrica, explica
 * lo que permite y que las contraseñas nunca, encender pasa por Rust (diálogo nativo), y enseña el permiso del sistema.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PuertaNativaPropia } from "../puerta-nativa-propia";
import { ControlDirectoSection } from "../control-directo-section";
import type { Invocar } from "@/lib/control-directo/puerta-propia";

const APAGADA = { concedida: false, parada: false, motor: "macos-cgevent", soporte: true, permiso_sistema: false, pantalla_bloqueada: false, foco_contrasena: false, vigia: true, pausa_ms: null };
const ENCENDIDA = { ...APAGADA, concedida: true, permiso_sistema: true };

beforeEach(() => {
  cleanup();
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

function invocador(estado: object, poner?: (args: unknown) => unknown): Invocar & ReturnType<typeof vi.fn> {
  return vi.fn(async (cmd: string, args?: unknown) => {
    if (cmd === "control_puerta_propia_estado") return estado;
    if (cmd === "control_puerta_propia_poner") return poner ? poner(args) : estado;
    throw new Error(cmd);
  }) as unknown as Invocar & ReturnType<typeof vi.fn>;
}

describe("PuertaNativaPropia", () => {
  it("fuera de la app nativa: apagada, deshabilitada y lo dice", () => {
    render(<PuertaNativaPropia invocar={null} />);
    const s = screen.getByRole("switch", { name: "Puerta nativa propia" });
    expect(s.getAttribute("aria-checked")).toBe("false");
    expect((s as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Solo en la app nativa/)).toBeTruthy();
  });

  it("explica exactamente lo que permite y que las contraseñas nunca", () => {
    render(<PuertaNativaPropia invocar={null} />);
    const caja = screen.getByTestId("puerta-nativa-propia").textContent ?? "";
    for (const frase of ["mover el puntero", "escribir texto", "abrir apps", "Nunca escribe en un campo de contraseña", "pantalla bloqueada", "diálogo propio", "no viaja con tu cuenta"]) {
      expect(caja, frase).toContain(frase);
    }
  });

  it("apagada de fábrica en la app; enseña que falta el permiso del sistema", async () => {
    render(<PuertaNativaPropia invocar={invocador(APAGADA)} />);
    await waitFor(() => expect(screen.getByText(/Accesibilidad de macOS/)).toBeTruthy());
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/falta \(dalo tú en el sistema/)).toBeTruthy();
  });

  it("encender lo pide a Rust (diálogo nativo) y solo entonces se ve encendida", async () => {
    const inv = invocador(APAGADA, () => ENCENDIDA);
    render(<PuertaNativaPropia invocar={inv} />);
    await waitFor(() => expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true"));
    expect(inv).toHaveBeenCalledWith("control_puerta_propia_poner", { encender: true });
    expect(screen.getByText("concedido")).toBeTruthy();
  });

  it("si la persona dice que no en el diálogo, sigue apagada y se dice", async () => {
    const inv = invocador(APAGADA, () => {
      throw new Error("no-confirmada");
    });
    render(<PuertaNativaPropia invocar={inv} />);
    await waitFor(() => expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(screen.getByText(/dijiste que no/)).toBeTruthy());
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  it("sin motor en este sistema no se puede encender y no se finge", async () => {
    render(<PuertaNativaPropia invocar={invocador({ ...APAGADA, motor: "sin-soporte", soporte: false })} />);
    await waitFor(() => expect(screen.getByText(/todavía no tiene motor/)).toBeTruthy());
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
  });

  it("parada con Esc dos veces: se ve apagada y pide volver a encenderla", async () => {
    render(<PuertaNativaPropia invocar={invocador({ ...ENCENDIDA, parada: true })} />);
    await waitFor(() => expect(screen.getByText(/Parada con Esc dos veces/)).toBeTruthy());
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  it("está en Ajustes → Astraura → Control directo y no toca los ajustes que viajan con la cuenta", async () => {
    render(<ControlDirectoSection invocarNativo={invocador(APAGADA)} />);
    expect(screen.getByTestId("puerta-nativa-propia")).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/Accesibilidad de macOS/)).toBeTruthy());
    expect(localStorage.length).toBe(0);
  });
});
