/**
 * Ejemplo de skill coop-qa para StarSeed OS.
 * Prueba cooperación entre 3 participantes en una sala:
 * - Host (movil-ana) crea contenido
 * - Cliente 1 (portatil-bruno) edita
 * - Cliente 2 (tablet-carla) borra y recrea
 * Verifica: fusión determinista, lápidas, anti-eco, límite de elementos.
 */
import { describe, it, expect } from "vitest";
import {
  fusionarEstados,
  prioridadDeElemento,
  excedeLimite,
  resumirDivergencia,
  LIMITE_ELEMENTOS,
  type EstadoSala,
  type ElementoSala,
} from "../salas/sincronia-sala";

const T = 1_757_000_000_000;

function el(
  id: string,
  dispositivo: string,
  t: number,
  extra: Partial<ElementoSala> = {},
): ElementoSala {
  return { id, tipo: "nota", datos: { texto: `${id}@${dispositivo}` }, actualizadoEn: t, porDispositivo: dispositivo, ...extra };
}

function sala(elementos: ElementoSala[], reloj = 1, salaId = "sala-coop"): EstadoSala {
  const mapa: Record<string, ElementoSala> = {};
  for (const e of elementos) mapa[e.id] = e;
  return { salaId, elementos: mapa, reloj };
}

describe("coop-qa · Sala con 3 participantes (host + 2 clientes)", () => {
  // 1. Aserción del modo: 3 participantes, misma sala, reloj distinto
  it("MODO: 3 participantes, sala-coop, relojes 5/7/9", () => {
    const host = sala([el("nota-1", "movil-ana", T)], 5);
    const cliente1 = sala([el("nota-1", "portatil-bruno", T + 100)], 7);
    const cliente2 = sala([el("nota-1", "tablet-carla", T + 200)], 9);
    expect(host.salaId).toBe("sala-coop");
    expect(cliente1.salaId).toBe("sala-coop");
    expect(cliente2.salaId).toBe("sala-coop");
  });

  // 2. Fusión determinista: mismo resultado sin importar orden
  it("fusión determinista: host+cliente1 == cliente1+host", () => {
    const host = sala([el("w1", "movil-ana", T), el("solo-h", "movil-ana", T + 5)], 7);
    const c1 = sala([el("w1", "portatil-bruno", T), el("solo-c", "portatil-bruno", T + 3)], 9);
    const hc = fusionarEstados(host, c1, "tablet-observadora");
    const ch = fusionarEstados(c1, host, "tablet-observadora");
    expect(hc.resultado.elementos).toEqual(ch.resultado.elementos);
    expect(hc.conflictos).toEqual(ch.conflictos);
  });

  // 3. Lápidas: borrado más nuevo gana, edición posterior resucita
  it("lápida más nueva gana; edición posterior resucita", () => {
    const conNota = sala([el("n1", "movil-ana", T)]);
    const borrada = sala([el("n1", "portatil-bruno", T + 10, { borrado: true })]);
    const { resultado: r1 } = fusionarEstados(conNota, borrada, "tablet-observadora");
    expect(r1.elementos.n1.borrado).toBe(true);

    const reeditada = sala([el("n1", "tablet-carla", T + 20)]);
    const { resultado: r2 } = fusionarEstados(borrada, reeditada, "tablet-observadora");
    expect(r2.elementos.n1.borrado).toBeUndefined();
  });

  // 4. Anti-eco: cambios propios devueltos por el servidor se ignoran
  it("anti-eco: ignora rebote del propio dispositivo", () => {
    const local = sala([el("w1", "movil-ana", T)]);
    const eco = sala([el("w1", "movil-ana", T + 5000, { datos: { texto: "eco" } })]);
    const { resultado, conflictos } = fusionarEstados(local, eco, "movil-ana");
    expect(resultado.elementos.w1.actualizadoEn).toBe(T);
    expect(conflictos).toEqual([]);
  });

  // 5. Límite de elementos: avisa al rebasar, no trunca a escondidas
  it("límite: avisa con conflicto 'limite-excedido' y no trunca", () => {
    const mia = sala(Array.from({ length: LIMITE_ELEMENTOS }, (_, i) => el(`v${i}`, "movil-ana", T)));
    const suya = sala([el("extra", "portatil-bruno", T)]);
    const { resultado, conflictos } = fusionarEstados(mia, suya, "movil-ana");
    expect(conflictos).toContain("limite-excedido");
    expect(resultado.elementos.extra).toBeDefined();
  });

  // 6. Prioridades: presencia/cursor P0, contenido P1, escena P2, masivo P3
  it("prioridades: P0 presencia, P1 nota, P2 posición, P3 historial", () => {
    expect(prioridadDeElemento(el("p", "d", T, { tipo: "presencia" }))).toBe(0);
    expect(prioridadDeElemento(el("c", "d", T, { tipo: "Cursor:ana" }))).toBe(0);
    expect(prioridadDeElemento(el("n", "d", T, { tipo: "nota" }))).toBe(1);
    expect(prioridadDeElemento(el("s", "d", T, { tipo: "posicion" }))).toBe(2);
    expect(prioridadDeElemento(el("h", "d", T, { tipo: "historial" }))).toBe(3);
  });

  // 7. Divergencia: aviso honesto de cambios pendientes
  it("divergencia: cuenta cambios propios y ajenos", () => {
    const CUATRO_MIN = 4 * 60 * 1000;
    const comun = el("w0", "portatil-bruno", T + CUATRO_MIN);
    const mios = [comun, ...Array.from({ length: 12 }, (_, i) => el(`n${i}`, "movil-ana", T))];
    const frase = resumirDivergencia(sala(mios), sala([comun]));
    expect(frase).toBe("Llevas 12 cambios sin sincronizar desde hace 4 minutos.");
  });

  // 8. GEMelo DE MUTACIÓN: apagar corrección de lápidas → test debe fallar
  it("MUTATION TWIN: sin lógica de lápidas el test falla", () => {
    const borrada = sala([el("n1", "movil-ana", T + 10, { borrado: true })]);
    const ignorante = sala([el("n1", "portatil-bruno", T)]);
    const { resultado } = fusionarEstados(borrada, ignorante, "tablet-carla");
    // Si la corrección está apagada, la edición vieja revive la nota
    expect(resultado.elementos.n1.borrado).toBe(true);
  });
});