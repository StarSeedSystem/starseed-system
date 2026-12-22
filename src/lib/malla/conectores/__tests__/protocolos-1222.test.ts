/* DSM1222 · Halow, onda corta y satélite en protocolos universales.
   Prueba que las fichas, las normas y la configuración universal coinciden.
*/

import { describe, expect, it } from "vitest";
import { fichaDeTipo } from "../fichas";
import { motivoNorma } from "../norma-medio";
import { configUniversalPorDefecto } from "../protocolos-universales";
import type { FichaCapacidades } from "../tipos";

const halow = fichaDeTipo("halow");
const hf = fichaDeTipo("hf");
const satelite = fichaDeTipo("satelite");

describe("DSM1222 · halow, hf y satelite", () => {
  it("halow: MTU 1500, alcance 1500 m, lleva flujos, costo gratis", () => {
    expect(halow).toMatchObject({
      mtu: 1500,
      alcanceM: 1500,
      llevaFlujos: true,
      coste: "gratis",
    });
  });

  it("hf: MTU 200, alcance null, sin flujos, costo gratis, norma radioafición", () => {
    expect(hf).toMatchObject({
      mtu: 200,
      alcanceM: null,
      llevaFlujos: false,
      coste: "gratis",
      norma: "radioaficion",
    });
  });

  it("satelite: MTU 340, alcance null, sin flujos, costo datos, norma satélite", () => {
    expect(satelite).toMatchObject({
      mtu: 340,
      alcanceM: null,
      llevaFlujos: false,
      coste: "datos",
      norma: "satelite",
    });
  });

  it("hf nace con habilitado: false en la config universal", () => {
    const cfg = configUniversalPorDefecto();
    expect(cfg.protocolos["hf"].habilitado).toBe(false);
  });

  it("hf nace con permiteCapaPrivada: false en la config universal", () => {
    const cfg = configUniversalPorDefecto();
    expect(cfg.protocolos["hf"].permiteCapaPrivada).toBe(false);
  });

  it("satelite nace con habilitado: false en la config universal", () => {
    const cfg = configUniversalPorDefecto();
    expect(cfg.protocolos["satelite"].habilitado).toBe(false);
  });

  it("motivoNorma: hf con privada/interno requiere licencia y sale en claro", () => {
    expect(motivoNorma("radioaficion", "privado", "cifrado")).toMatch(
      /prohíbe cifrar/
    );
    expect(motivoNorma("radioaficion", "interno", "cifrado")).toMatch(
      /prohíbe cifrar/
    );
  });

  it("motivoNorma: hf con público y autorizado no rechaza", () => {
    expect(motivoNorma("radioaficion", "publico", "sin-cifrar", ["radioaficion"])).toBeNull();
    expect(
      motivoNorma("radioaficion", "publico", "cifrado", ["radioaficion"])
    ).toMatch(/no deja emitir datos cifrados/);
  });

  it("motivoNorma: satelite siempre requiere permiso y pago", () => {
    expect(motivoNorma("satelite", "privado", "cifrado", [])).toMatch(/se paga/);
    expect(motivoNorma("satelite", "publico", "cifrado", [])).toMatch(/se paga/);
  });

  it("halow sin norma = uso libre (motivoNorma retorna null)", () => {
    expect(motivoNorma(halow.norma, "privado", "cifrado")).toBeNull();
  });
});
