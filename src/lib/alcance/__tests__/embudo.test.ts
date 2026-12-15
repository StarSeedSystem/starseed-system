import { describe, expect, it } from "vitest";

import { construirEmbudo, hoyToca } from "@/lib/alcance/embudo";

describe("construirEmbudo", () => {
  it("retorna ceros y texto amable con entrada nula", () => {
    const r = construirEmbudo(null);
    expect(r.total).toBe(0);
    expect(r.texto).toBe("Todavía no hay contactos en seguimiento.");
  });

  it("calcula etapas con porcentajes correctos para cadena 10/6/3/1", () => {
    const resumen = { total: 20, por_estado: { descubierto: 10, investigado: 6, prospecto: 3, borrador: 1 } };
    const r = construirEmbudo(resumen);
    expect(r.total).toBe(20);
    expect(r.etapas[0].cantidad).toBe(10);
    expect(r.etapas[0].porcentajeDelTotal).toBe(50);
    expect(r.etapas[1].conversionDesdeAnterior).toBe(60);
    expect(r.etapas[2].conversionDesdeAnterior).toBe(50);
    expect(r.etapas[3].conversionDesdeAnterior).toBe(33);
  });

  it("ignora estados desconocidos", () => {
    const resumen = { total: 10, por_estado: { descubierto: 5, desconocido: 3 } };
    const r = construirEmbudo(resumen);
    expect(r.etapas[0].cantidad).toBe(5);
    expect(r.total).toBe(10);
    expect(r.texto).toContain("10 personas");
  });

  it("trata cantidades no numéricas y negativas como 0", () => {
    const r = construirEmbudo({ total: -5 as any, por_estado: { descubierto: -1 as any } });
    expect(r.total).toBe(0);
    expect(r.etapas[0].cantidad).toBe(0);
  });

  it("genera texto para el panel", () => {
    const resumen = { total: 5, por_estado: { descubierto: 3, colabora: 2 } };
    const r = construirEmbudo(resumen);
    expect(r.texto).toBe("5 personas en seguimiento; 2 ya colaboran.");
  });

  it("incluye laterales aparte", () => {
    const resumen = { total: 15, por_estado: { descubierto: 10, "en pausa": 3, baja: 2 } };
    const r = construirEmbudo(resumen);
    expect(r.laterales.find(l => l.id === "en pausa")?.cantidad).toBe(3);
    expect(r.laterales.find(l => l.id === "baja")?.cantidad).toBe(2);
  });
});

describe("hoyToca", () => {
  it("filtra vencidos y ordena por fecha ascendente, luego id", () => {
    const proximos = [
      { id: "b", estado: "prospecto", fechaToca: "2026-12-15" },
      { id: "a", estado: "descubierto", fechaToca: "2026-12-14" },
      { id: "c", estado: "descubierto", fechaToca: "2026-12-15" },
      { id: "d", estado: "prospecto", fechaToca: "2026-12-13" },
    ];
    const r = hoyToca(proximos, "2026-12-15", 5);
    expect(r).toHaveLength(4);
    expect(r[0].id).toBe("d");
    expect(r[1].id).toBe("a");
    expect(r[2].id).toBe("b");
    expect(r[3].id).toBe("c");
  });

  it("respeta el límite", () => {
    const proximos = [
      { id: "a", estado: "descubierto", fechaToca: "2026-12-15" },
      { id: "b", estado: "descubierto", fechaToca: "2026-12-15" },
      { id: "c", estado: "descubierto", fechaToca: "2026-12-15" },
    ];
    const r = hoyToca(proximos, "2026-12-15", 2);
    expect(r).toHaveLength(2);
  });

  it("ignora elementos sin fechaToca", () => {
    const proximos = [
      { id: "a", estado: "descubierto", fechaToca: "2026-12-15" },
      { id: "b", estado: "descubierto" },
    ];
    const r = hoyToca(proximos, "2026-12-15");
    expect(r).toHaveLength(1);
    expect(r[0].id).toBe("a");
  });
});