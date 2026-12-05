// TDD: pruebas de planificador.ts para Bonsai 2.5 27B.
import { describe, it, expect } from "vitest";
import { planificar, type EntradaPlanificador } from "../planificador";

describe("planificador Bonsai 2.5 27B", () => {
  it("debe sugerir 27B para tarea profunda en servidor con memoria", () => {
    const entrada: EntradaPlanificador = {
      tarea: "inference",
      dificultad: 0.9,
      privacidad: "publica",
      segundoPlano: false,
      perfil: {
        medio: "servidor",
        conexion: "rapida",
        ramMb: 16000,
      },
      presupuesto: { discoMb: 50000, ramMb: 16000 },
      instaladas: [],
      nodos: [{
        id: "nodo-servidor",
        tipo: "servidor-starseed",
        conectado: true,
        capas: [{ id: "ternary-bonsai2-27b", capa: "profunda", sha256: "a".repeat(64) }]
      }],
      preferencias: {
        activo: true,
        capas: { local: true, mesh: true, nube: true, colectiva: true },
        nivelador: 80,
        especifico: null
      }
    };
    const plan = planificar(entrada);
    expect(plan.modelo).toBe("ternary-bonsai2-27b");
    expect(plan.capa).toBe("profunda");
  });
});
