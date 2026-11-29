/**
 * Ajustes de sincronía (Cerebros › Almacenes) — prueba con datos simulados.
 *
 * Cubre la costura pública de `@/components/almacenes/ajustes-sincronia`:
 * etiquetas en español, guardas del contrato (aceptar sin preguntar solo con
 * neurona reconocida; la programada siempre con intervalo; los conflictos nunca
 * pisan) y el montaje del panel de ajustes con datos simulados.
 */
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { planPorDefecto } from "@/lib/almacenes/sincronia";
import {
  AjustesSincronia,
  etiquetaCuando,
  etiquetaDireccion,
  etiquetaModoCopia,
  intervaloLegible,
  normalizarPlan,
  parsearLista,
  puedeAceptarSinPreguntar,
  resumenSincronia,
} from "../ajustes-sincronia";

const PLAN = planPorDefecto("vol-usb");

const pintar = (props: Partial<Parameters<typeof AjustesSincronia>[0]> = {}) => {
  const onChange = vi.fn();
  render(<AjustesSincronia plan={PLAN} onChange={onChange} {...props} />);
  return { onChange };
};

describe("ajustes de sincronía · funciones puras", () => {
  it("las opciones se nombran en español", () => {
    expect(etiquetaDireccion("enviar")).toBe("Enviar");
    expect(etiquetaDireccion("recibir")).toBe("Recibir");
    expect(etiquetaDireccion("ambas")).toBe("Enviar y recibir");
    expect(etiquetaCuando("tiempo_real")).toBe("Tiempo real");
    expect(etiquetaCuando("al_conectar")).toBe("Al conectar");
    expect(etiquetaCuando("programada")).toBe("Programada");
    expect(etiquetaCuando("manual")).toBe("A mano");
    expect(etiquetaModoCopia("replica_congelada")).toBe("Réplica congelada");
    expect(etiquetaModoCopia("respaldo_vivo")).toBe("Respaldo vivo");
  });

  it("«aceptar sin preguntar» solo con neurona reconocida", () => {
    expect(puedeAceptarSinPreguntar(PLAN, false)).toBe(false);
    expect(puedeAceptarSinPreguntar(PLAN, true)).toBe(true);
    const forzado = { ...PLAN, aceptarSinPreguntar: true };
    expect(normalizarPlan(forzado, false).aceptarSinPreguntar).toBe(false);
    expect(normalizarPlan(forzado, true).aceptarSinPreguntar).toBe(true);
  });

  it("la sincronía programada siempre lleva intervalo", () => {
    const plan = normalizarPlan({ ...PLAN, cuando: "programada" }, true);
    expect(plan.cadaMs).toBe(3_600_000);
  });

  it("una lista suelta se limpia y una lista vacía no deja rubbish", () => {
    expect(parsearLista(" fotos , , musica ")).toEqual(["fotos", "musica"]);
    expect(parsearLista("   ")).toEqual([]);
  });

  it("el intervalo se lee en español", () => {
    expect(intervaloLegible(900_000)).toBe("Cada 15 minutos");
    expect(intervaloLegible(3_600_000)).toBe("Cada hora");
    expect(intervaloLegible(undefined)).toBe("Cada hora");
  });

  it("el resumen dice dirección y momento", () => {
    const resumen = resumenSincronia(PLAN);
    expect(resumen).toContain("Enviar y recibir");
    expect(resumen).toContain("A mano");
  });
});

describe("ajustes de sincronía · montaje con datos simulados", () => {
  it("enseña las secciones y el aviso de que los conflictos nunca pisan", () => {
    pintar();
    expect(screen.getByText("Sincronía")).toBeInTheDocument();
    expect(screen.getByText(/Los conflictos nunca pisan/)).toBeInTheDocument();
    expect(screen.getByText(/Autoenrutado/)).toBeInTheDocument();
  });

  it("cambiar la dirección entrega el plan nuevo", async () => {
    const { onChange } = pintar();
    await userEvent.click(screen.getByRole("radio", { name: "Recibir" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ direccion: "recibir" }));
  });

  it("«aceptar sin preguntar» está bloqueado sin neurona reconocida", async () => {
    const { onChange } = pintar();
    const interruptor = screen.getByRole("switch", { name: "Aceptar sin preguntar" });
    expect(interruptor).toBeDisabled();
    await userEvent.click(interruptor);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("con neurona reconocida el interruptor se puede activar", async () => {
    const { onChange } = pintar({ neuronaReconocida: true });
    const interruptor = screen.getByRole("switch", { name: "Aceptar sin preguntar" });
    expect(interruptor).not.toBeDisabled();
    await userEvent.click(interruptor);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ aceptarSinPreguntar: true }));
  });
});
