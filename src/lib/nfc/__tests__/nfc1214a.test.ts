import { describe, it, expect } from "vitest";
import {
  VENTANA_MS,
  MAX_POR_MINUTO,
  MAX_POR_NEURONA_POR_MINUTO,
  estadoLimiteVacio,
  evaluarEncuentro,
  textoLimite,
  depurarLimite,
  type EstadoLimite,
} from "../limite-encuentros";

describe("limite-encuentros", () => {
  it("exporta constantes y estado vacío congelado", () => {
    expect(VENTANA_MS).toBe(60_000);
    expect(MAX_POR_MINUTO).toBe(6);
    expect(MAX_POR_NEURONA_POR_MINUTO).toBe(2);
    const est = estadoLimiteVacio();
    expect(est.global).toEqual([]);
    expect(est.porNeurona).toEqual({});
  });

  it("permite encuentros dentro del cupo y rechaza exceso global o por neurona, inmutando el estado", () => {
    let est = estadoLimiteVacio();
    const ahora = 100_000;

    // 1er encuentro neurona1
    const res1 = evaluarEncuentro(est, "neurona1", ahora);
    expect(res1.permitido).toBe(true);
    expect(Object.isFrozen(res1.estado)).toBe(true);
    expect(res1.estado.global).toHaveLength(1);
    expect(res1.estado.porNeurona["neurona1"]).toEqual([ahora]);
    est = res1.estado;

    // 2do encuentro neurona1 (permitido, neurona lleva 2)
    const res2 = evaluarEncuentro(est, "neurona1", ahora + 1000);
    expect(res2.permitido).toBe(true);
    est = res2.estado;

    // 3er encuentro neurona1 (rechazado por neurona, MAX_POR_NEURONA_POR_MINUTO = 2)
    const res3 = evaluarEncuentro(est, "neurona1", ahora + 2000);
    expect(res3.permitido).toBe(false);
    expect(res3.motivo).toBe("neurona");
    expect(res3.reintentarEnMs).toBeGreaterThan(0);
    // El estado devuelto en rechazo no debe tener la marca añadida
    expect(res3.estado.porNeurona["neurona1"]).toHaveLength(2);

    // Encuentros con otras neuronas hasta llegar a MAX_POR_MINUTO = 6 global
    // Ya llevamos 2 globales (neurona1). Faltan 4 globales.
    let estGlobal = est;
    for (let i = 2; i < 6; i++) {
      const r = evaluarEncuentro(estGlobal, `neurona${i}`, ahora + 3000 + i);
      expect(r.permitido).toBe(true);
      estGlobal = r.estado;
    }
    expect(estGlobal.global).toHaveLength(6);

    // 7mo encuentro global (de neurona nueva, que aún no superaría su límite individual de 2)
    const resGlobalMax = evaluarEncuentro(estGlobal, "neuronaNueva", ahora + 10_000);
    expect(resGlobalMax.permitido).toBe(false);
    expect(resGlobalMax.motivo).toBe("global");
    expect(resGlobalMax.reintentarEnMs).toBeGreaterThan(0);
  });

  it("respeta expiración de marcas pasados 60s", () => {
    let est = estadoLimiteVacio();
    const ahora = 100_000;
    const r1 = evaluarEncuentro(est, "n1", ahora);
    expect(r1.permitido).toBe(true);
    est = r1.estado;

    // Si pasan 61 segundos, la marca anterior expira y permite de nuevo
    const r2 = evaluarEncuentro(est, "n1", ahora + 61_000);
    expect(r2.permitido).toBe(true);
    expect(r2.estado.global).toEqual([ahora + 61_000]);
    expect(r2.estado.porNeurona["n1"]).toEqual([ahora + 61_000]);
  });

  it("rechaza neuronaId vacío o inválido", () => {
    const est = estadoLimiteVacio();
    const r = evaluarEncuentro(est, "", 100_000);
    expect(r.permitido).toBe(false);
    expect(r.motivo).toBe("neurona");
  });

  it("genera texto de límite en español", () => {
    expect(textoLimite("global", 15_000)).toContain("Demasiados encuentros");
    expect(textoLimite("neurona", 5000)).toContain("Demasiados encuentros");
  });

  it("depura límite borrando neuronas sin marcas vivas y limitando a máximo 200 neuronas", () => {
    const ahora = 200_000;
    const est: EstadoLimite = {
      global: [ahora - 1000],
      porNeurona: {
        vieja: [ahora - 70_000], // expirada
        activa: [ahora - 500],   // viva
      },
    };
    const dep = depurarLimite(est, ahora);
    expect(dep.porNeurona["vieja"]).toBeUndefined();
    expect(dep.porNeurona["activa"]).toEqual([ahora - 500]);

    // Probar límite de 200 neuronas
    const muchasPorNeurona: Record<string, number[]> = {};
    for (let i = 0; i < 250; i++) {
      muchasPorNeurona[`n_${i}`] = [ahora - i * 10]; // más pequeño i => más reciente
    }
    const estGrande: EstadoLimite = { global: [ahora], porNeurona: muchasPorNeurona };
    const depGrande = depurarLimite(estGrande, ahora);
    const keys = Object.keys(depGrande.porNeurona);
    expect(keys.length).toBeLessThanOrEqual(200);
  });
});
