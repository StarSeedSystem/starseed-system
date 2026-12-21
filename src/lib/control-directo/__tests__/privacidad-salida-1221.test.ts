// @vitest-environment jsdom
/**
 * FPR1221B · Salida de datos: lista de destinos permitidos y modo «solo local».
 * Pruebas de privacidad y egress allowlist.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { urlPermitida, transporteVigilado } from "../privacidad";
import { ajustesPorDefecto, aceptarReceptores, normalizarAjustesControl } from "../perfil";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("urlPermitida · salida de datos FPR1221B", () => {
  it("con soloLocal: loopback http://127.0.0.1:8790/completion pasa y https://api.ejemplo.com no (fetch no llamado)", () => {
    const ajustes = { ...ajustesPorDefecto(), soloLocal: true };

    // Loopback debe pasar
    expect(urlPermitida("http://127.0.0.1:8790/completion", ajustes)).toBe(true);

    // Externo debe fallar
    expect(urlPermitida("https://api.ejemplo.com/v1", ajustes)).toBe(false);
  });

  it("http:// a un host remoto nunca pasa (aunque sea https interno)", () => {
    const ajustes = ajustesPorDefecto();

    // http:// a host externo siempre falso
    expect(urlPermitida("http://externo.com/dato", ajustes)).toBe(false);
  });

  it("receptor externo sin consentimiento se rechaza", () => {
    const ajustes = ajustesPorDefecto();

    // Sin consentimiento: externo rechazado
    expect(urlPermitida("https://api.ejemplo.com/v1", ajustes)).toBe(false);
  });

  it("con consentimiento explícito: externo aceptado pasa", () => {
    // Crear ajustes con consentimiento pre-acordado
    const conConsentimiento = normalizarAjustesControl({
      ...ajustesPorDefecto(),
      consentimiento: { receptores: ["externos-gratis"], aceptadoEn: "2026-12-21T00:00:00.000Z" }
    });

    // Con consentimiento explícito, externo debe pasar
    expect(urlPermitida("https://api.ejemplo.com/v1", conConsentimiento)).toBe(true);
  });

  it("receptor externo sin consentimiento se rechaza; tras aceptarReceptores, pasa", () => {
    const ajustes = { ...ajustesPorDefecto(), soloLocal: false, capas: { reflejo: "local", decisor: "local", anclaje: "local", planificador: "externo" } };

    // Sin consentimiento: externo rechazado
    expect(urlPermitida("https://api.ejemplo.com/v1", ajustes)).toBe(false);

    // Tras aceptarReceptores, pasa
    const conConsentimiento = aceptarReceptores(ajustes, "2026-12-21T00:00:00.000Z");
    expect(urlPermitida("https://api.ejemplo.com/v1", conConsentimiento)).toBe(true);
  });

  it("transporteVigilado rechaza lo no permitido sin llamar al fetch", async () => {
    const mockFetch = vi.fn();
    let llamada = false;

    const fetchMock = async (input: RequestInfo, init?: RequestInit) => {
      llamada = true;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const ajustes = { ...ajustesPorDefecto(), soloLocal: true };
    const vigilado = transporteVigilado(fetchMock, ajustes);

    // Intentar llamar a un externo con soloLocal debe lanzar error sin hacer fetch
    try {
      await vigilado("https://api.ejemplo.com/v1", { method: "GET" });
      // Si no lanza, verificamos que fetch no fue llamado
      expect(llamada).toBe(false);
    } catch (e) {
      // Error esperado
      expect(llamada).toBe(false);
    }

    // Con loopback y soloLocal, sí debe pasar
    const result = await vigilado("http://127.0.0.1:8790/completion", { method: "GET" });
    expect(result.ok).toBe(true);
  });

  it("sin soloLocal, http://127.0.0.1:8790/completion pasa (loopback siempre permitido)", () => {
    const ajustes = ajustesPorDefecto();
    expect(urlPermitida("http://127.0.0.1:8790/completion", ajustes)).toBe(true);
  });

  it("con soloLocal, dirección IPv6 [::1] http://[::1]/completion pasa y https://api.ejemplo.com no", () => {
    const ajustes = { ...ajustesPorDefecto(), soloLocal: true };
    expect(urlPermitida("http://[::1]/completion", ajustes)).toBe(true);
    expect(urlPermitida("https://api.ejemplo.com/v1", ajustes)).toBe(false);
  });

  it("http:// a un host externo never pasa aunque sea HTTPS y sin soloLocal", () => {
    const ajustes = ajustesPorDefecto();
    expect(urlPermitida("http://externo.com/dato", ajustes)).toBe(false);
    expect(urlPermitida("https://externo.com/dato", ajustes)).toBe(false);
  });
});