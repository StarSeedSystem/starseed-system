/**
 * SIM1217C · banco de simulación — capas de privacidad en el planificador multitrayecto.
 * Prueba que `planificarVias` respeta la clase de privacidad SIN necesitar `exigirCifrado`:
 * - privado/interno: solo vías con cifrado E2E (`cifrado === "cifrado"`)
 * - publico: vías firmadas (cualquier menos `sin-cifrar`)
 */
import { describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import { planificarVias, type ContextoVias, type DatoVia } from "@/lib/malla/conectores/planificador-vias";
import type { PrivacidadDato, ViaViva } from "@/lib/malla/conectores/tipos";

const MB = 1024 * 1024;

function via(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): ViaViva {
  const e: EnlaceDisponible = {
    etiqueta: p.id,
    alcanza: { syncDeviceId: "B" },
    abierto: true,
    sinInternet: true,
    admite: { mensaje: true, archivo: true, flujo: false },
    ...p,
  };
  return { conectorId: e.tipo, enlace: e, ficha: fichaDeTipo(e.tipo, e) };
}

const ctx: ContextoVias = { bateria: null, coste: "libre" };

const dato = (tipo: "mensaje" | "archivo", bytes: number, privacidad: PrivacidadDato = "publico"): DatoVia => ({
  tipo,
  bytes,
  urgencia: "normal",
  privacidad,
  destino: { syncDeviceId: "B", identidadRele: "fp", nodoLora: 1 },
});

describe("SIM1217C · planificador: capa privada solo usa vías E2E, pública usa firmadas", () => {
  // Enlaces de prueba con diferentes estados de cifrado
  const sinCifrar = via({ id: "nativo:viejo", tipo: "nativo", cifrado: "sin-cifrar", capacidadKbps: 20_000 });
  const pendiente = via({ id: "nativo:pendiente", tipo: "nativo", cifrado: "pendiente", capacidadKbps: 15_000 });
  const propio = via({ id: "local:webrtc", tipo: "local", cifrado: "propio", capacidadKbps: 25_000, admite: { mensaje: true, archivo: true, flujo: true } });
  const noDice = via({ id: "cuenta:turn", tipo: "cuenta", cifrado: "no-dice", capacidadKbps: 3_000, ruta: "reenviado-turn" });
  const cifradoE2E = via({ id: "nativo:nuevo", tipo: "nativo", cifrado: "cifrado", capacidadKbps: 10_000 });

  it("CAPA PRIVADA: solo acepta cifrado E2E (cifrado), rechaza sin-cifrar/pendiente/propio/no-dice", () => {
    const p = planificarVias(dato("mensaje", 100, "privado"), [sinCifrar, pendiente, propio, noDice, cifradoE2E], ctx);
    expect(p.pasos.map((x) => x.enlaceId)).toEqual(["nativo:nuevo"]);
    expect(p.rechazadas.some((r) => r.enlaceId === "nativo:viejo" && /cifrado|E2E|extremo/.test(r.motivo))).toBe(true);
    expect(p.rechazadas.some((r) => r.enlaceId === "nativo:pendiente" && /cifrado|E2E|extremo/.test(r.motivo))).toBe(true);
    expect(p.rechazadas.some((r) => r.enlaceId === "local:webrtc" && /cifrado|E2E|extremo/.test(r.motivo))).toBe(true);
    expect(p.rechazadas.some((r) => r.enlaceId === "cuenta:turn" && /cifrado|E2E|extremo/.test(r.motivo))).toBe(true);
  });

  it("CAPA INTERNA: igual que privada, solo cifrado E2E", () => {
    const p = planificarVias(dato("mensaje", 100, "interno"), [sinCifrar, cifradoE2E], ctx);
    expect(p.pasos.map((x) => x.enlaceId)).toEqual(["nativo:nuevo"]);
  });

  it("CAPA PÚBLICA: acepta firmadas (cifrado, propio, pendiente, no-dice), rechaza solo sin-cifrar", () => {
    const p = planificarVias(dato("mensaje", 100, "publico"), [sinCifrar, pendiente, propio, noDice, cifradoE2E], ctx);
    // Debe usar las firmadas, preferiendo la de mayor capacidad/menor rango
    const ids = p.pasos.map((x) => x.enlaceId);
    expect(ids).not.toContain("nativo:viejo"); // sin-cifrar rechazado
    expect(ids.length).toBeGreaterThan(0); // al menos una vía firmada usada
    // Las firmadas permitidas: cifrado, propio, pendiente, no-dice
    for (const id of ids) {
      expect(["nativo:nuevo", "local:webrtc", "nativo:pendiente", "cuenta:turn"]).toContain(id);
    }
  });

  it("CAPA PRIVADA sin vías E2E: dato espera (ninguno) con propuesta, no sale en claro", () => {
    const p = planificarVias(dato("mensaje", 100, "privado"), [sinCifrar, pendiente, propio, noDice], ctx);
    expect(p.escalon).toBe("ninguno");
    expect(p.pasos).toEqual([]);
    expect(p.proponer).toBe(true);
    expect(p.rechazadas.length).toBe(4);
  });

  it("CAPA PÚBLICA sin vías firmadas (solo sin-cifrar): dato espera", () => {
    const p = planificarVias(dato("mensaje", 100, "publico"), [sinCifrar], ctx);
    expect(p.escalon).toBe("ninguno");
    expect(p.pasos).toEqual([]);
  });

  it("ARCHIVO privado: mismo filtro de cifrado E2E", () => {
    const p = planificarVias(dato("archivo", 5 * MB, "privado"), [sinCifrar, cifradoE2E], ctx);
    expect(p.pasos.map((x) => x.enlaceId)).toEqual(["nativo:nuevo"]);
  });

  it("ARCHIVO público: usa vías firmadas", () => {
    const p = planificarVias(dato("archivo", 5 * MB, "publico"), [sinCifrar, propio, cifradoE2E], ctx);
    const ids = p.pasos.map((x) => x.enlaceId);
    expect(ids).not.toContain("nativo:viejo");
    expect(ids.length).toBeGreaterThan(0);
  });

  it("exigirCifrado=true sigue funcionando y es más estricto (rechaza también pendiente/no-dice en público)", () => {
    const ctxStrict: ContextoVias = { ...ctx, ajustes: { exigirCifrado: true } };
    // En público con exigirCifrado, solo E2E
    const p = planificarVias(dato("mensaje", 100, "publico"), [sinCifrar, pendiente, propio, noDice, cifradoE2E], ctxStrict);
    expect(p.pasos.map((x) => x.enlaceId)).toEqual(["nativo:nuevo"]);
  });
});
