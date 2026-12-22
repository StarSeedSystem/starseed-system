/**
 * FPR1221E · Aviso previo del primer uso con modelos que salen de la neurona.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AvisoPrevio } from "../aviso-previo";
import { ControladorControlUI } from "@/lib/control-directo/control-ui";
import { guardarAjustesControl, leerAjustesControl, receptoresSinConsentimiento } from "@/lib/control-directo/perfil";

const pintar = (props: Partial<Parameters<typeof AvisoPrevio>[0]> = {}) => {
  const c = new ControladorControlUI();
  const aceptar = vi.spyOn(c, "aceptarSalida");
  const rechazar = vi.spyOn(c, "rechazarSalida");
  const vista = render(<AvisoPrevio controlador={c} idioma="es" confiarSinteticos {...props} />);
  return { aceptar, rechazar, vista };
};
const boton = (name: string) => screen.getByRole("button", { name });

describe("AvisoPrevio", () => {
  beforeEach(() => {
    window.localStorage.clear();
    guardarAjustesControl({ capas: { planificador: "pago" } });
  });
  afterEach(() => cleanup());

  it("lista los 2 receptores sin consentimiento y «Aceptar y seguir» llama a aceptarSalida", () => {
    const alAceptar = vi.fn();
    const { aceptar } = pintar({ alAceptar });
    const tabla = screen.getByRole("table").textContent ?? "";
    expect(tabla).toContain("Proveedores externos gratuitos");
    expect(tabla).toContain("Proveedores externos de pago");
    expect(tabla).toContain("Qué sale");
    expect(tabla).toContain("Para qué");
    expect(screen.getAllByRole("button")).toHaveLength(2);
    fireEvent.click(boton("Aceptar y seguir"));
    expect(aceptar).toHaveBeenCalledTimes(1);
    expect(alAceptar).toHaveBeenCalledTimes(1);
    expect(receptoresSinConsentimiento(leerAjustesControl())).toEqual([]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("«Solo local» llama a rechazarSalida y no consiente ningún externo", () => {
    const { aceptar, rechazar } = pintar();
    fireEvent.click(boton("Solo local"));
    expect(rechazar).toHaveBeenCalledTimes(1);
    expect(aceptar).not.toHaveBeenCalled();
    expect(leerAjustesControl().consentimiento.receptores).toEqual([]);
    expect(screen.getByRole("status").textContent).toContain("No se envió nada");
  });

  it("un receptor nuevo vuelve a pedir el aviso y solo lista el nuevo", () => {
    guardarAjustesControl({ capas: { planificador: "externo" } });
    pintar();
    fireEvent.click(boton("Aceptar y seguir"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    act(() => void guardarAjustesControl({ capas: { planificador: "pago" } }));
    const tabla = screen.getByRole("table").textContent ?? "";
    expect(tabla).toContain("de pago");
    expect(tabla).not.toContain("gratuitos");
  });

  it("no consiente lo que no se enseñó: si la lista cambió sin aviso, la repinta y no acepta", () => {
    guardarAjustesControl({ capas: { planificador: "externo" } });
    let ajustes = leerAjustesControl();
    const { aceptar } = pintar({ leerAjustes: () => ajustes });
    ajustes = { ...ajustes, capas: { ...ajustes.capas, planificador: "pago" } };
    fireEvent.click(boton("Aceptar y seguir"));
    expect(aceptar).not.toHaveBeenCalled();
    expect(screen.getByRole("table").textContent).toContain("de pago");
    expect(screen.getByRole("status").textContent).toContain("La lista cambió");
  });

  it("un clic sintético no consiente", () => {
    const { aceptar } = pintar({ confiarSinteticos: false });
    fireEvent.click(boton("Aceptar y seguir"));
    expect(aceptar).not.toHaveBeenCalled();
  });

  it("en inglés usa textos en inglés", () => {
    pintar({ idioma: "en" });
    expect(boton("Accept and continue")).toBeTruthy();
    expect(boton("Local only")).toBeTruthy();
    expect(screen.getByRole("table").textContent).toContain("Paid external providers");
  });
});
