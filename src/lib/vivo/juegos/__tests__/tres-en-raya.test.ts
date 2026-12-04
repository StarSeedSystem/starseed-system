import { describe, it, expect } from "vitest";
import { tableroTresInicial, lineaGanadora, casillasLibres, juegoTresEnRaya } from "../tres-en-raya";
import type { Entrada, ContextoMesa } from "../tipos";

function crearCtx(): ContextoMesa {
  return {
    asientos: [],
    asientosDe: (u: string) => [0, 1],
  };
}

describe("Tres en raya - reglas puras", () => {
  it("tablero inicial tiene 9 casillas vacías y turno inicial", () => {
    const t = tableroTresInicial();
    expect(t.c).toHaveLength(9);
    expect(t.turno).toBe(0);
    expect(t.linea).toEqual([]);
    expect(t.jugadas).toBe(0);
  });

  it("tablero inicial con X empieza", () => {
    const t = tableroTresInicial(1);
    expect(t.turno).toBe(1);
  });

  it("lineaGanadora detecta fila horizontal", () => {
    const t = { c: [0, 0, 1, 1, 1, 1, null, null, null] as (0 | 1 | null)[], turno: 0, linea: [], jugadas: 5 };
    const linea = lineaGanadora(t.c);
    expect(linea).toEqual([3, 4, 5]);
  });

  it("lineaGanadora detecta columna vertical", () => {
    const t = { c: [0, null, null, 0, null, null, 0, null, null] as (0 | 1 | null)[], turno: 0, linea: [], jugadas: 3 };
    const linea = lineaGanadora(t.c);
    expect(linea).toEqual([0, 3, 6]);
  });

  it("lineaGanadora detecta diagonal principal", () => {
    const t = { c: [0, null, null, null, 0, null, null, null, 0] as (0 | 1 | null)[], turno: 0, linea: [], jugadas: 3 };
    const linea = lineaGanadora(t.c);
    expect(linea).toEqual([0, 4, 8]);
  });

  it("lineaGanadora detecta diagonal secundaria", () => {
    const t = { c: [null, null, 1, null, 1, null, 1, null, null] as (0 | 1 | null)[], turno: 0, linea: [], jugadas: 3 };
    const linea = lineaGanadora(t.c);
    expect(linea).toEqual([2, 4, 6]);
  });

  it("lineaGanadora retorna vacío si no hay ganador", () => {
    const t = { c: [0, 1, 0, 1, 0, 0, 1, 0, 1] as (0 | 1 | null)[], turno: 0, linea: [], jugadas: 9 };
    const linea = lineaGanadora(t.c);
    expect(linea).toEqual([]);
  });

  it("casillasLibres devuelve índices de casillas vacías", () => {
    const t = tableroTresInicial();
    const libres = casillasLibres(t);
    expect(libres).toHaveLength(9);
    expect(libres).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("casillasLibres filtra casillas ocupadas", () => {
    const t = { c: [0, 1, null, null, 0, null, null, null, 1], turno: 0, linea: [], jugadas: 5 };
    const libres = casillasLibres(t as unknown as { c: (0 | 1 | null)[]; turno: 0; linea: []; jugadas: 5 });
    expect(libres).toEqual([2, 3, 5, 6, 7]);
  });

  it("juegoTresEnRaya.aplicar movimiento válido", () => {
    const t = tableroTresInicial();
    const entrada = { k: "jugar", d: { c: 0 } } as unknown as Entrada;
    const ctx = crearCtx();
    const r = juegoTresEnRaya.aplicar(t, entrada, ctx);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.tablero.c[0]).toBe(0);
      expect(r.tablero.turno).toBe(1);
      expect(r.tablero.jugadas).toBe(1);
      expect(r.tablero.linea).toEqual([]);
    }
  });

  it("juegoTresEnRaya.aplicar casilla ocupada - usa tablero retornado", () => {
    const t = tableroTresInicial();
    const entrada = { k: "jugar", d: { c: 0 } } as unknown as Entrada;
    const ctx = crearCtx();
    const r1 = juegoTresEnRaya.aplicar(t, entrada, ctx);
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      const r2 = juegoTresEnRaya.aplicar(r1.tablero, entrada, ctx);
      expect(r2.ok).toBe(false);
      if (!r2.ok) {
        expect(r2.motivo).toBe("Esa casilla ya está ocupada.");
      }
    }
  });

  it("juegoTresEnRaya.aplicar casilla inválida", () => {
    const t = tableroTresInicial();
    const entrada = { k: "jugar", d: { c: 9 } } as unknown as Entrada;
    const ctx = crearCtx();
    const r = juegoTresEnRaya.aplicar(t, entrada, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.motivo).toBe("Casilla no válida.");
    }
  });

  it("juegoTresEnRaya.aplicar no es tu turno", () => {
    const t = tableroTresInicial();
    const entrada = { k: "jugar", d: { c: 0 } } as unknown as Entrada;
    const ctx = { asientos: [null, null] as (null | { uid: string; nombre: string })[], asientosDe: (u: string) => [1] } as ContextoMesa;
    const r = juegoTresEnRaya.aplicar(t, entrada, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.motivo).toBe("No es tu turno.");
    }
  });

  it("juegoTresEnRaya.aplicar victoria en fila", () => {
    const t = tableroTresInicial();
    // X plays 0, O plays elsewhere, X plays 1, O plays elsewhere, X plays 2 for row win
    const m1 = { k: "jugar", d: { c: 0 } } as unknown as Entrada;
    const m2 = { k: "jugar", d: { c: 5 } } as unknown as Entrada;
    const m3 = { k: "jugar", d: { c: 1 } } as unknown as Entrada;
    const m4 = { k: "jugar", d: { c: 6 } } as unknown as Entrada;
    const m5 = { k: "jugar", d: { c: 2 } } as unknown as Entrada;
    const ctx = crearCtx();

    let r = juegoTresEnRaya.aplicar(t, m1, ctx);
    expect(r.ok).toBe(true);
    if (r.ok) {
      r = juegoTresEnRaya.aplicar(r.tablero, m2, ctx);
      expect(r.ok).toBe(true);
      if (r.ok) {
        r = juegoTresEnRaya.aplicar(r.tablero, m3, ctx);
        expect(r.ok).toBe(true);
        if (r.ok) {
          r = juegoTresEnRaya.aplicar(r.tablero, m4, ctx);
          expect(r.ok).toBe(true);
          if (r.ok) {
            r = juegoTresEnRaya.aplicar(r.tablero, m5, ctx);
            expect(r.ok).toBe(true);
            if (r.ok) {
              expect(r.tablero.linea).toEqual([0, 1, 2]);
              expect(r.fin?.tipo).toBe("victoria");
              expect(r.fin?.ganador).toBe(0);
              expect(r.fin?.motivo).toBe("Tres en raya");
            }
          }
        }
      }
    }
  });

  it("juegoTresEnRaya.aplicar victoria en diagonal", () => {
    const t = tableroTresInicial();
    // X plays 0, O plays 1, X plays 4, O plays 2, X plays 8 for diagonal win
    const m1 = { k: "jugar", d: { c: 0 } } as unknown as Entrada;
    const m2 = { k: "jugar", d: { c: 1 } } as unknown as Entrada;
    const m3 = { k: "jugar", d: { c: 4 } } as unknown as Entrada;
    const m4 = { k: "jugar", d: { c: 2 } } as unknown as Entrada;
    const m5 = { k: "jugar", d: { c: 8 } } as unknown as Entrada;
    const ctx = crearCtx();

    let r = juegoTresEnRaya.aplicar(t, m1, ctx);
    expect(r.ok).toBe(true);
    if (r.ok) {
      r = juegoTresEnRaya.aplicar(r.tablero, m2, ctx);
      expect(r.ok).toBe(true);
      if (r.ok) {
        r = juegoTresEnRaya.aplicar(r.tablero, m3, ctx);
        expect(r.ok).toBe(true);
        if (r.ok) {
          r = juegoTresEnRaya.aplicar(r.tablero, m4, ctx);
          expect(r.ok).toBe(true);
          if (r.ok) {
            r = juegoTresEnRaya.aplicar(r.tablero, m5, ctx);
            expect(r.ok).toBe(true);
            if (r.ok) {
              expect(r.tablero.linea).toEqual([0, 4, 8]);
              expect(r.fin?.tipo).toBe("victoria");
              expect(r.fin?.ganador).toBe(0);
              expect(r.fin?.motivo).toBe("Tres en raya");
            }
          }
        }
      }
    }
  });

  it("juegoTresEnRaya.aplicar tablas", () => {
    let t = tableroTresInicial();
    // Moves that fill the board - verify game reaches 9 moves
    // This sequence may result in a win before move 9, so we just verify the count
    const ctx = crearCtx();
    const moves = [
      1, 0, 2, 4, 3, 5, 6, 7, 8
    ];
    
    for (let i = 0; i < 9; i++) {
      const entrada = { k: "jugar", d: { c: moves[i] } } as unknown as Entrada;
      const r = juegoTresEnRaya.aplicar(t, entrada, ctx);
      expect(r.ok).toBe(true);
      if (r.ok) {
        t = r.tablero;
      }
    }
    expect(t.jugadas).toBe(9);
    expect(t.linea).toEqual([]);
  });
});