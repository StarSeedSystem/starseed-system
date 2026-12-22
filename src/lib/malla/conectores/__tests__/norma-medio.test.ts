/** DSM1222 · Radioafición y satélite: nunca solos, nunca con datos privados ni cifrados por radioafición. */
import { describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { fichaDeTipo } from "../fichas";
import { motivoNorma } from "../norma-medio";
import { planificarVias, type ContextoVias, type DatoVia } from "../planificador-vias";
import type { PrivacidadDato, ViaViva } from "../tipos";

const enlace = (id: string, p: Partial<EnlaceDisponible> = {}): EnlaceDisponible => ({
  id, tipo: "nativo", etiqueta: id, alcanza: { uid: "B" }, abierto: true, sinInternet: true,
  admite: { mensaje: true, archivo: true, flujo: false }, ...p,
});
const via = (medio: string, p: Partial<EnlaceDisponible> = {}): ViaViva => {
  const e = enlace(`${medio}:1`, p);
  return { conectorId: medio, enlace: e, ficha: fichaDeTipo(medio, e) };
};
const dato = (privacidad: PrivacidadDato): DatoVia => ({ tipo: "mensaje", bytes: 50, urgencia: "normal", privacidad, destino: { uid: "B" } });
const ctx = (normasAutorizadas?: NonNullable<ContextoVias["ajustes"]>["normasAutorizadas"]): ContextoVias => ({ bateria: null, coste: "libre", ajustes: { normasAutorizadas } });

describe("norma de cada medio", () => {
  it("los medios libres no cambian", () => {
    for (const t of ["local", "ble", "lora", "halow", "reticulum", "wifi-direct"]) expect(motivoNorma(fichaDeTipo(t).norma, "privado", "cifrado")).toBeNull();
  });

  it("radioafición: ni privado ni interno, aunque la persona la autorice", () => {
    for (const p of ["privado", "interno"] as const) {
      const plan = planificarVias(dato(p), [via("hf")], ctx(["radioaficion"]));
      expect(plan.pasos).toHaveLength(0);
      expect(plan.rechazadas[0].motivo).toMatch(/prohíbe cifrar/);
    }
  });

  it("radioafición: tampoco un enlace cifrado, aunque el dato sea público", () => {
    expect(motivoNorma("radioaficion", "publico", "cifrado", ["radioaficion"])).toMatch(/no deja emitir datos cifrados/);
    expect(motivoNorma("radioaficion", "publico", "pendiente", ["radioaficion"])).toMatch(/no deja emitir datos cifrados/);
  });

  it("radioafición: lo público va solo con permiso", () => {
    expect(planificarVias(dato("publico"), [via("hf")], ctx()).pasos).toHaveLength(0);
    expect(planificarVias(dato("publico"), [via("hf")], ctx(["radioaficion"])).pasos).toHaveLength(1);
  });

  it("satélite: nunca gasta sin permiso, ni siendo la única vía", () => {
    const sin = planificarVias(dato("privado"), [via("satelite", { cifrado: "cifrado" })], ctx(["radioaficion"]));
    expect(sin.pasos).toHaveLength(0);
    expect(sin.rechazadas[0].motivo).toMatch(/se paga/);
    expect(planificarVias(dato("privado"), [via("satelite", { cifrado: "cifrado" })], ctx(["satelite"])).pasos).toHaveLength(1);
  });

  it("HaLow lleva flujos y es libre: es Wi‑Fi normal bajo 1 GHz", () => {
    expect(fichaDeTipo("halow")).toMatchObject({ llevaFlujos: true, coste: "gratis", medida: false });
  });
});
