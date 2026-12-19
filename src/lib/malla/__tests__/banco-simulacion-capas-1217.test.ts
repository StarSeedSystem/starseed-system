/**
 * banco-simulacion-capas-1217 · Pruebas de la capa de privacidad (pública vs privada).
 * Verifica que los datos privados solo usen enlaces cifrados y que los públicos puedan usar los demás.
 */
import { describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import { planificarVias, type ContextoVias, type DatoVia } from "@/lib/malla/conectores/planificador-vias";
import type { PrivacidadDato, TipoDato, ViaViva } from "@/lib/malla/conectores/tipos";

function via(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): ViaViva {
  const e: EnlaceDisponible = { 
    etiqueta: p.id, 
    alcanza: { syncDeviceId: "B" }, 
    abierto: true, 
    sinInternet: true, 
    admite: { mensaje: true, archivo: true, flujo: false }, 
    cifrado: "cifrado", 
    ...p 
  };
  return { conectorId: e.tipo, enlace: e, ficha: fichaDeTipo(e.tipo, e) };
}

const ctx: ContextoVias = { bateria: null, coste: "libre" };
const dato = (tipo: TipoDato, bytes: number, privacidad: PrivacidadDato = "publico"): DatoVia => ({
  tipo, bytes, urgencia: "normal", privacidad, destino: { syncDeviceId: "B" },
});

describe("SIM1217 · Capas de privacidad", () => {
  it("privado: rechaza enlaces sin cifrado", () => {
    const cifrado = via({ id: "v1", tipo: "nativo", cifrado: "cifrado" });
    const sinCifrar = via({ id: "v2", tipo: "nativo", cifrado: "sin-cifrar" });
    const p = planificarVias(dato("mensaje", 100, "privado"), [cifrado, sinCifrar], ctx);
    
    expect(p.pasos.map((x) => x.enlaceId)).toEqual(["v1"]);
    expect(p.rechazadas.some((r) => r.enlaceId === "v2")).toBe(true);
    expect(p.rechazadas.find((r) => r.enlaceId === "v2")?.motivo).toMatch(/cifradas/i);
  });

  it("público: acepta enlaces sin cifrado", () => {
    const sinCifrar = via({ id: "v1", tipo: "nativo", cifrado: "sin-cifrar" });
    const p = planificarVias(dato("mensaje", 100, "publico"), [sinCifrar], ctx);
    
    expect(p.pasos.map((x) => x.enlaceId)).toEqual(["v1"]);
    expect(p.rechazadas).toEqual([]);
  });
});
