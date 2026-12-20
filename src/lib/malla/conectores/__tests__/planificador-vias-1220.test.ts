/**
 * SIM1217C — El multitrayecto respeta la privacidad por capa.
 * Lo de una capa privada (`privado` / `interno`) nunca sale por un enlace que dice «sin cifrar»
 * (app anterior sin sesión cifrada), ni entra en el reparto de un archivo grande, aunque la
 * persona no haya activado «Exigir cifrado»: la política de transporte (cristal/cifrado/politica)
 * hace obligatorio el cifrado de punta a punta para esas clases por CUALQUIER medio.
 * Lo público sigue pudiendo ir sin cifrar (firmado). Y el fraccionado por antenas deja fuera de la
 * capa privada las antenas que no permiten cifrar (radioaficionado).
 */
import { describe, expect, it } from "vitest";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { politicaDeTransporte } from "@/lib/malla/cristal/cifrado/politica";
import { crearClaveContenido } from "@/lib/malla/cifrado-archivo";
import { paresDeElecciones, planificarFraccionado, type ParAntenaCanal } from "@/lib/network/radios/fraccionado";
import { fichaDeTipo } from "../fichas";
import { planificarVias, type ContextoVias, type DatoVia } from "../planificador-vias";
import type { ViaViva } from "../tipos";

const MB = 1024 * 1024;
function via(p: Partial<EnlaceDisponible> & Pick<EnlaceDisponible, "id" | "tipo">): ViaViva {
  const enlace: EnlaceDisponible = {
    etiqueta: p.id, alcanza: { syncDeviceId: "B" }, abierto: true, sinInternet: true,
    admite: { mensaje: true, archivo: true, flujo: false }, ...p,
  };
  return { conectorId: enlace.tipo, enlace, ficha: fichaDeTipo(enlace.tipo, enlace) };
}
// Sin «Exigir cifrado»: la capa sola tiene que bastar.
const ctx: ContextoVias = { bateria: null, coste: "libre" };
const dato = (o: Partial<DatoVia> = {}): DatoVia => ({ tipo: "mensaje", bytes: 100, urgencia: "normal", privacidad: "privado", destino: { syncDeviceId: "B" }, ...o });

const viejo = via({ id: "nativo:viejo", tipo: "nativo", cifrado: "sin-cifrar", capacidadKbps: 40_000, ruta: "misma-red-local" });
const nuevo = via({ id: "nativo:nuevo", tipo: "nativo", cifrado: "cifrado", capacidadKbps: 10_000, ruta: "misma-red-local" });
const bleViejo = via({ id: "ble:viejo", tipo: "ble", cifrado: "sin-cifrar", capacidadKbps: 300, maxBytes: 20 * MB });
const webrtc = via({ id: "local:1", tipo: "local", capacidadKbps: 20_000, admite: { mensaje: true, archivo: true, flujo: true } });

describe("SIM1217C · privacidad por capa en el planificador de vías", () => {
  it("la política exige E2E para privado e interno por cualquier medio (contrato del que parte la prueba)", () => {
    for (const clase of ["privado", "interno"] as const) {
      for (const medio of ["wifi-lan", "webrtc", "ble", "lora", "servidor"] as const) {
        expect(politicaDeTransporte(clase, medio, 0).cifradoE2E).toBe(true);
      }
    }
    expect(politicaDeTransporte("publico", "wifi-lan", 0).cifradoE2E).toBe(false);
  });

  for (const privacidad of ["privado", "interno"] as const) {
    it(`${privacidad}: el enlace «sin cifrar» se rechaza con motivo aunque «Exigir cifrado» esté apagado`, () => {
      const p = planificarVias(dato({ privacidad }), [viejo, nuevo], ctx);
      expect(p.pasos.map((x) => x.enlaceId)).toEqual(["nativo:nuevo"]);
      expect(p.rechazadas.find((r) => r.enlaceId === "nativo:viejo")?.motivo).toMatch(/cifr/i);
    });

    it(`${privacidad}: si solo queda el enlace «sin cifrar», el dato espera (no sale en claro)`, () => {
      const p = planificarVias(dato({ privacidad }), [viejo], ctx);
      expect(p.pasos).toEqual([]);
      expect(p.escalon).toBe("ninguno");
    });

    it(`${privacidad}: un archivo grande no lleva trozos por ningún carril «sin cifrar» (TCP nativo ni Bluetooth)`, () => {
      // Los pasos son los carriles que el multitrayecto automático (transporte-universal · enlacesDeArchivo) usa a la vez.
      const p = planificarVias(dato({ privacidad, tipo: "archivo", bytes: 8 * MB }), [webrtc, viejo, bleViejo, nuevo], ctx);
      const ids = p.pasos.map((x) => x.enlaceId);
      expect(ids).toContain("local:1");
      expect(ids).toContain("nativo:nuevo");
      expect(ids).not.toContain("nativo:viejo");
      expect(ids).not.toContain("ble:viejo");
      expect(Object.keys(p.reparto?.porEnlace ?? {})).not.toContain("nativo:viejo");
    });
  }

  it("público: los carriles «sin cifrar» siguen valiendo (va firmado)", () => {
    const p = planificarVias(dato({ privacidad: "publico" }), [viejo, nuevo], ctx);
    expect(p.pasos.map((x) => x.enlaceId)).toContain("nativo:viejo");
    const a = planificarVias(dato({ privacidad: "publico", tipo: "archivo", bytes: 8 * MB }), [webrtc, viejo, bleViejo], ctx);
    expect(a.pasos.map((x) => x.enlaceId)).toEqual(expect.arrayContaining(["local:1", "nativo:viejo", "ble:viejo"]));
  });

  it("«Exigir cifrado» conserva su motivo propio (no se pisa el texto de los ajustes)", () => {
    const p = planificarVias(dato(), [viejo, nuevo], { ...ctx, ajustes: { exigirCifrado: true } });
    expect(p.rechazadas.find((r) => r.enlaceId === "nativo:viejo")?.motivo).toMatch(/Exigir cifrado/);
  });
});

describe("SIM1217C · fraccionado por antenas: la capa privada no usa antenas que no cifran (guarda)", () => {
  it("paresDeElecciones marca HF/VHF/UHF como no cifrables y la capa privada las deja fuera de todos los trozos", async () => {
    const pares: ParAntenaCanal[] = paresDeElecciones([
      { antenaId: "lora-1", clase: "lora", canal: { id: "slot19" }, kbpsUtiles: 5 },
      { antenaId: "vhf-1", clase: "vhf", canal: { id: "145.500" }, kbpsUtiles: 9 },
      { antenaId: "ble-1", clase: "ble", canal: null, kbpsUtiles: 200 },
    ]);
    expect(pares.find((p) => p.antenaId === "vhf-1")?.cifradoPermitido).toBe(false);
    const clave = (await crearClaveContenido("sim1217c"))!;
    const contenido = new Uint8Array(6000).map((_, i) => (i * 37) & 0xff);
    const plan = await planificarFraccionado(contenido, pares, { idFlujo: "sim1217c", capa: "privada", tamTrozo: 500 }, { clave });
    expect(plan.error ?? null).toBeNull();
    expect(plan.trozos.length).toBeGreaterThan(0);
    expect(plan.trozos.some((t) => t.parId.startsWith("vhf-1"))).toBe(false);
    expect(plan.avisos.join(" ")).toMatch(/no permite cifrar/);
    // Ningún trozo viaja en claro por la capa privada.
    const claro = contenido.slice(0, 500);
    expect(plan.trozos.every((t) => t.bytes.length !== claro.length || t.bytes.some((b, i) => b !== claro[i]))).toBe(true);
  });

  it("si la única antena no cifra, la capa privada no envía nada", async () => {
    const clave = (await crearClaveContenido("sim1217c-b"))!;
    const plan = await planificarFraccionado(new Uint8Array(100), [{ id: "hf/7.1", antenaId: "hf", canalId: "7.1", capacidadKbps: 1, cifradoPermitido: false }], { idFlujo: "x", capa: "privada" }, { clave });
    expect(plan.error).toMatch(/utilizable/);
    expect(plan.trozos ?? []).toEqual([]);
  });
});
