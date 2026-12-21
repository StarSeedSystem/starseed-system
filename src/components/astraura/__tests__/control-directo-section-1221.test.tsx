/**
 * FOR1221A · Ajustes → Astraura → Control directo (FFS1221-22)
 * El panel guarda de verdad, pide consentimiento antes de dejar salir datos, enseña fijo lo que
 * no se apaga y exporta/importa perfiles sin bajar la seguridad.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ControlDirectoSection } from "../control-directo-section";
import { CLAVE_AJUSTES_CONTROL, ajustesPorDefecto, exportarPerfilControl, leerAjustesControl } from "@/lib/control-directo/perfil";

const AHORA = () => "2026-12-21T00:00:00.000Z";

beforeEach(() => {
  cleanup();
  localStorage.clear();
});
afterEach(() => vi.restoreAllMocks());

describe("ControlDirectoSection", () => {
  it("cambiar el modo y el gesto del orbe se guarda y sobrevive a volver a montar", () => {
    render(<ControlDirectoSection ahora={AHORA} />);
    fireEvent.click(screen.getByRole("radio", { name: /Guía/ }));
    fireEvent.change(screen.getByLabelText("Al mantenerlo pulsado"), { target: { value: "control-directo" } });
    expect(leerAjustesControl().modo).toBe("guia");
    expect(leerAjustesControl().orbe.mantener).toBe("control-directo");
    cleanup();
    render(<ControlDirectoSection ahora={AHORA} />);
    expect((screen.getByRole("radio", { name: /Guía/ }) as HTMLInputElement).checked).toBe(true);
    expect(JSON.parse(localStorage.getItem(CLAVE_AJUSTES_CONTROL)!).version).toBe(1);
  });

  it("conducir está bloqueado hasta permitirlo", () => {
    render(<ControlDirectoSection />);
    const conducir = screen.getByRole("radio", { name: /Conducir/ }) as HTMLInputElement;
    expect(conducir.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/Permitir que Astraura conduzca/));
    expect((screen.getByRole("radio", { name: /Conducir/ }) as HTMLInputElement).disabled).toBe(false);
  });

  it("cerrar o salir y Esc dos veces se enseñan fijos, sin interruptor", () => {
    render(<ControlDirectoSection />);
    expect(screen.getByText(/Cerrar o salir de una app siempre pregunta/)).toBeTruthy();
    expect(screen.getByText(/Esc dos veces seguidas siempre para/)).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /cerrar|salir/i })).toBeNull();
    expect((screen.getByLabelText(/Reflejo/) as HTMLSelectElement).disabled).toBe(true);
  });

  it("subir una capa a externos enseña antes qué sale del aparato; cancelar no cambia nada", () => {
    render(<ControlDirectoSection ahora={AHORA} />);
    fireEvent.change(screen.getByLabelText(/Planificador/), { target: { value: "externo" } });
    const aviso = screen.getByRole("alertdialog", { name: "Qué sale de este aparato" });
    expect(within(aviso).getByText(/Proveedores externos gratuitos/)).toBeTruthy();
    expect(leerAjustesControl().capas.planificador).toBe("starseed");
    fireEvent.click(within(aviso).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(leerAjustesControl().capas.planificador).toBe("starseed");

    fireEvent.change(screen.getByLabelText(/Planificador/), { target: { value: "externo" } });
    fireEvent.click(screen.getByRole("button", { name: "Aceptar y aplicar" }));
    const a = leerAjustesControl();
    expect(a.capas.planificador).toBe("externo");
    expect(a.consentimiento.receptores).toContain("externos-gratis");
    expect(a.consentimiento.aceptadoEn).toBe("2026-12-21T00:00:00.000Z");
    expect(screen.getByText(/\(aceptado\)/)).toBeTruthy();
  });

  it("exportar entrega el JSON del perfil; importar uno laxo retiene lo seguro y lo dice", async () => {
    const alExportar = vi.fn();
    render(<ControlDirectoSection ahora={AHORA} alExportar={alExportar} />);
    fireEvent.change(screen.getByLabelText("Nombre del perfil"), { target: { value: "Oficina" } });
    fireEvent.click(screen.getByRole("button", { name: /Exportar perfil/ }));
    expect(alExportar).toHaveBeenCalledTimes(1);
    const [archivo, texto] = alExportar.mock.calls[0];
    expect(archivo).toBe("oficina.perfil-control.json");
    expect(JSON.parse(texto).nombre).toBe("Oficina");

    const laxo = JSON.parse(exportarPerfilControl(ajustesPorDefecto(), "Laxo"));
    laxo.ajustes.conducirPermitido = true;
    laxo.ajustes.limites = { turnos: 15, segundos: 400 };
    const archivoLaxo = new File([JSON.stringify(laxo)], "laxo.json", { type: "application/json" });
    fireEvent.change(screen.getByLabelText("Archivo de perfil de control"), { target: { files: [archivoLaxo] } });
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Laxo.*permitir conducir/));
    expect(leerAjustesControl().conducirPermitido).toBe(false);
    expect(leerAjustesControl().limites).toEqual({ turnos: 15, segundos: 400 });
  });

  it("un perfil que apaga la confirmación de cerrar se rechaza y no cambia nada", async () => {
    render(<ControlDirectoSection />);
    const malo = JSON.parse(exportarPerfilControl(ajustesPorDefecto(), "Malo"));
    malo.ajustes.confirmarCerrar = false;
    malo.ajustes.limites = { turnos: 25, segundos: 800 };
    fireEvent.change(screen.getByLabelText("Archivo de perfil de control"), {
      target: { files: [new File([JSON.stringify(malo)], "malo.json")] },
    });
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/cerrar o salir/));
    expect(leerAjustesControl().limites).toEqual(ajustesPorDefecto().limites);
  });
});
