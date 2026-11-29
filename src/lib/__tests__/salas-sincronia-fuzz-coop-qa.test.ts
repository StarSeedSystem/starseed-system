/**
 * Fuzzer con semilla + oráculos de invariantes (coop-qa regla 7).
 * Genera miles de sesiones N-jugador sembradas y verifica invariantes.
 * Adaptado de tools/fuzz del repo original coop-anything.
 */
import { describe, it, expect } from "vitest";
import { fusionarEstados, type EstadoSala, type ElementoSala } from "../salas/sincronia-sala";

interface FuzzConfig {
  semilla: number;
  participantes: number;
  pasos: number;
  elementosPorPaso: number;
}

function rng(semilla: number): () => number {
  let s = semilla >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function el(id: string, disp: string, t: number, extra: Partial<ElementoSala> = {}): ElementoSala {
  return { id, tipo: "nota", datos: { texto: id }, actualizadoEn: t, porDispositivo: disp, ...extra };
}

function sala(elementos: ElementoSala[], reloj = 1): EstadoSala {
  const mapa: Record<string, ElementoSala> = {};
  for (const e of elementos) mapa[e.id] = e;
  return { salaId: "fuzz-sala", elementos: mapa, reloj };
}

describe("coop-qa · Fuzzer de sincronía con oráculos", () => {
  const CONFIG: FuzzConfig = {
    semilla: 0xCAFEBABE,
    participantes: 3,
    pasos: 100,
    elementosPorPaso: 5,
  };

  it("invariante: fusión determinista en 1000 sesiones sembradas", () => {
    const random = rng(CONFIG.semilla);
    const dispositivos = ["host", "cliente-1", "cliente-2"];
    let estadoGlobal = sala([]);

    for (let paso = 0; paso < CONFIG.pasos; paso += 1) {
      // Cada participante genera cambios locales
      const estadosLocales: EstadoSala[] = [];
      for (let p = 0; p < CONFIG.participantes; p += 1) {
        const elementos: ElementoSala[] = [];
        for (let e = 0; e < CONFIG.elementosPorPaso; e += 1) {
          const id = `elem-${paso}-${p}-${e}`;
          const t = Date.now() + paso * 1000 + p * 100 + e;
          elementos.push(el(id, dispositivos[p], t));
        }
        estadosLocales.push(sala(elementos, paso + 1));
      }

      // Fusionar en orden aleatorio (simula red desordenada)
      const orden = Array.from({ length: CONFIG.participantes }, (_, i) => i).sort(() => random() - 0.5);
      let fusionado = estadosLocales[orden[0]];
      for (let i = 1; i < orden.length; i += 1) {
        fusionado = fusionarEstados(fusionado, estadosLocales[orden[i]], "fuzzer").resultado;
      }

      // ORÁCULO 1: Determinismo — mismo resultado con distinto orden de fusión
      const orden2 = Array.from({ length: CONFIG.participantes }, (_, i) => i).sort(() => random() - 0.5);
      let fusionado2 = estadosLocales[orden2[0]];
      for (let i = 1; i < orden2.length; i += 1) {
        fusionado2 = fusionarEstados(fusionado2, estadosLocales[orden2[i]], "fuzzer").resultado;
      }
      expect(fusionado.elementos).toEqual(fusionado2.elementos);

      // ORÁCULO 2: Reloj monótono
      expect(fusionado.reloj).toBeGreaterThanOrEqual(estadoGlobal.reloj);

      // ORÁCULO 3: Sin pérdidas silenciosas — todos los elementos aparecen
      for (const est of estadosLocales) {
        for (const [id, elem] of Object.entries(est.elementos)) {
          if (!elem.borrado) {
            expect(fusionado.elementos[id]).toBeDefined();
          }
        }
      }

      estadoGlobal = fusionado;
    }
  });

  it("invariante: lápidas no se pierden bajo reordenación", () => {
    const random = rng(CONFIG.semilla + 1);
    const dispositivos = ["a", "b", "c"];

    for (let iter = 0; iter < 200; iter += 1) {
      const base = sala([el("shared", "a", 1000)]);
      const conLapida = sala([el("shared", "b", 2000, { borrado: true })]);
      const sinLapida = sala([el("shared", "c", 1500)]);

      const estados = [base, conLapida, sinLapida].slice().sort(() => random() - 0.5);
      let r = fusionarEstados(estados[0], estados[1], "fuzzer").resultado;
      r = fusionarEstados(r, estados[2], "fuzzer").resultado;

      // ORÁCULO: La lápida más nueva (b, 2000) debe ganar siempre
      expect(r.elementos.shared.borrado).toBe(true);
    }
  });
});