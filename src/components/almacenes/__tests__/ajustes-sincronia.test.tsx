import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { AppearanceProvider } from "@/context/appearance-context";
import { planPorDefecto, type PlanSincronia } from "@/lib/almacenes/sincronia";
import {
  AjustesSincronia,
  conAceptarSinPreguntar,
  conFiltro,
  etiquetaCuando,
  etiquetaDireccion,
  etiquetaModoCopia,
  intervaloLegible,
  normalizarLista,
  resumenFiltro,
} from "../ajustes-sincronia";

const PLAN: PlanSincronia = planPorDefecto("vol-usb");

const pintar = (props: Partial<Parameters<typeof AjustesSincronia>[0]> = {}) =>
  render(
    <AppearanceProvider>
      <AjustesSincronia plan={PLAN} onPlan={vi.fn()} {...props} />
    </AppearanceProvider>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ajustes de sincronía · etiquetas en español", () => {
  it("nombra dirección, cuándo y modo de copia", () => {
    expect(etiquetaDireccion("ambas")).toBe("Ambas direcciones");
    expect(etiquetaDireccion("enviar")).toBe("Solo enviar");
    expect(etiquetaDireccion("recibir")).toBe("Solo recibir");
    expect(etiquetaCuando("tiempo_real")).toBe("Tiempo real");
    expect(etiquetaCuando("al_conectar")).toBe("Al conectarse");
    expect(etiquetaCuando("programada")).toBe("Programada");
    expect(etiquetaCuando("manual")).toBe("A mano");
    expect(etiquetaModoCopia("respaldo_vivo")).toBe("Respaldo vivo");
    expect(etiquetaModoCopia("replica_congelada")).toBe("Réplica congelada");
  });

  it("describe el intervalo programado sin inventar unidades", () => {
    expect(intervaloLegible(undefined)).toBe("Cada 1 h");
    expect(intervaloLegible(60_000)).toBe("Cada 1 min");
    expect(intervaloLegible(900_000)).toBe("Cada 15 min");
    expect(intervaloLegible(3_600_000)).toBe("Cada 1 h");
    expect(intervaloLegible(7_200_000)).toBe("Cada 2 h");
    expect(intervaloLegible(86_400_000)).toBe("Cada 1 día");
  });
});

describe("ajustes de sincronía · reglas del contrato", () => {
  it("aceptar sin preguntar solo se enciende con neurona reconocida", () => {
    expect(conAceptarSinPreguntar(PLAN, true, false).aceptarSinPreguntar).toBe(false);
    expect(conAceptarSinPreguntar(PLAN, true, true).aceptarSinPreguntar).toBe(true);
    expect(
      conAceptarSinPreguntar({ ...PLAN, aceptarSinPreguntar: true }, false, true).aceptarSinPreguntar,
    ).toBe(false);
  });

  it("normaliza listas de carpetas y extensiones", () => {
    expect(normalizarLista("  ")).toBeUndefined();
    expect(normalizarLista(" fotos, música ,, ")).toEqual(["fotos", "música"]);
    expect(normalizarLista(".JPG, png")).toEqual(["jpg", "png"]);
  });

  it("resume el filtro para entenderlo de un vistazo", () => {
    expect(resumenFiltro({})).toBe("Todo");
    expect(resumenFiltro({ carpetas: ["fotos"], extensiones: ["jpg", "png"] })).toBe(
      "1 carpeta · 2 tipos",
    );
    expect(resumenFiltro({ tamMaximo: 10 * 1_048_576 })).toBe("≤ 10 MB");
  });

  it("conFiltro limpia lo vacío y conserva el resto del plan", () => {
    const con = conFiltro(PLAN, { carpetas: ["fotos"], extensiones: [] });
    expect(con.filtro.carpetas).toEqual(["fotos"]);
    expect(con.filtro.extensiones).toBeUndefined();
    expect(con.direccion).toBe(PLAN.direccion);
  });
});

describe("ajustes de sincronía · montaje con datos simulados", () => {
  it("muestra el panel y el aviso de que los conflictos nunca pisan", () => {
    pintar();
    expect(screen.getByText("Sincronía")).toBeInTheDocument();
    expect(screen.getByText(/nunca pisan/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Carpetas/)).toBeInTheDocument();
  });

  it("sin neurona reconocida, aceptar sin preguntar está apagado y no cambia", async () => {
    const onPlan = vi.fn();
    pintar({ onPlan });
    const sw = screen.getByRole("switch", { name: /Aceptar sin preguntar/ });
    expect(sw).not.toBeChecked();
    expect(sw).toBeDisabled();
    await userEvent.click(sw);
    expect(onPlan).not.toHaveBeenCalled();
  });

  it("con neurona reconocida, el interruptor sí actualiza el plan", async () => {
    const onPlan = vi.fn();
    pintar({ onPlan, neuronaReconocida: true });
    const sw = screen.getByRole("switch", { name: /Aceptar sin preguntar/ });
    expect(sw).not.toBeDisabled();
    await userEvent.click(sw);
    expect(onPlan).toHaveBeenCalledWith(expect.objectContaining({ aceptarSinPreguntar: true }));
  });

  it("al escribir un tamaño máximo propone el filtro en bytes", () => {
    const onPlan = vi.fn();
    pintar({ onPlan });
    const input = screen.getByLabelText(/Tamaño máximo/);
    fireEvent.change(input, { target: { value: "10" } });
    expect(onPlan).toHaveBeenLastCalledWith(
      expect.objectContaining({ filtro: expect.objectContaining({ tamMaximo: 10 * 1_048_576 }) }),
    );
  });

  it("al programar la sincronía aparece el intervalo en minutos", () => {
    pintar({ plan: { ...PLAN, cuando: "programada" } });
    expect(screen.getByLabelText(/Cada cuántos minutos/)).toBeInTheDocument();
  });
});
