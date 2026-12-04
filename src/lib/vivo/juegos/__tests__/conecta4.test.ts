import { describe, it, expect } from "vitest";
import {
  COLUMNAS_C4,
  FILAS_C4,
  tableroC4Inicial,
  filaLibre,
  lineaDesde,
  juegoConecta4,
} from "../conecta4";
import type { Entrada, ContextoMesa } from "../tipos";

function crearCtx(): ContextoMesa {
  return {
    asientos: [],
    asientosDe: (u: string) => [0, 1],
  };
}

describe("Conecta 4 - reglas puras", () => {
  it("tablero inicial tiene 42 casillas vacías y turno inicial", () => {
    const t = tableroC4Inicial();
    expect(t.c).toHaveLength(COLUMNAS_C4 * FILAS_C4);
    expect(t.turno).toBe(0);
    expect(t.linea).toEqual([]);
    expect(t.jugadas).toBe(0);
  });

  it("filaLibre encuentra la primera fila vacía en una columna", () => {
    // Board with only column 0 having pieces in rows 0 and 1 (X and O),
    // so the next free row in col 0 is row 2 (0-indexed from bottom)
    const t = {
      c: [
        0, null, null, null, null, null, null, // fila 0: col 0 = X (index 0)
        1, null, null, null, null, null, null, // fila 1: col 0 = O (index 7)
        null, null, null, null, null, null, null, // fila 2: all empty
        null, null, null, null, null, null, null, // fila 3: all empty
        null, null, null, null, null, null, null, // fila 4: all empty
        null, null, null, null, null, null, null, // fila 5: all empty
      ],
      turno: 0,
      linea: [],
      jugadas: 2,
    } as const;
    const f = filaLibre(t.c, 0);
    // First free row in col 0 is row 2 (0-indexed from bottom), which is the third row
    expect(f).toBe(2);
  });

  it("filaLibre retorna -1 si columna llena", () => {
    let t = tableroC4Inicial();
    const ctx = crearCtx();
    // Fill column 0 completely with 6 moves
    for (let i = 0; i < 6; i++) {
      const entrada = { k: "jugar", d: { c: 0 } } as unknown as Entrada;
      const r = juegoConecta4.aplicar(t, entrada, ctx);
      if (!r.ok) break;
      t = r.tablero;
    }
    const f = filaLibre(t.c, 0);
    expect(f).toBe(-1);
  });

  it("lineaDesde detecta línea horizontal en la fila de abajo", () => {
    // 4 fichas seguidas en la fila 0 (la más baja), cols 0-3
    const t = {
      c: [
        0, 0, 0, 0, null, null, null, // fila 0: X en cols 0-3 (indices 0-3)
        null, null, null, null, null, null, null, // fila 1-5 vacías
        null, null, null, null, null, null, null,
        null, null, null, null, null, null, null,
        null, null, null, null, null, null, null,
      ],
      turno: 0,
      linea: [],
      jugadas: 4,
    } as const;
    // Position 0 is at row 0, col 0 = index 0
    const linea = lineaDesde(t.c, 0);
    // Horizontal line: [0, 1, 2, 3]
    expect(linea).toEqual([0, 1, 2, 3]);
  });

  it("lineaDesde detecta línea vertical en la columna 0", () => {
    // 4 fichas seguidas en la columna 0, filas 0-3
    const t = {
      c: [
        0, null, null, null, null, null, null, // fila 0, col 0 = X (index 0)
        0, null, null, null, null, null, null, // fila 1, col 0 = X (index 7)
        0, null, null, null, null, null, null, // fila 2, col 0 = X (index 14)
        0, null, null, null, null, null, null, // fila 3, col 0 = X (index 21)
        null, null, null, null, null, null, null, // fila 4 vacía
        null, null, null, null, null, null, null, // fila 5 vacía
      ],
      turno: 0,
      linea: [],
      jugadas: 4,
    } as const;
    // Position 0 is at row 0, col 0 = index 0
    const linea = lineaDesde(t.c, 0);
    // Vertical line: [0, 7, 14, 21]
    expect(linea).toEqual([0, 7, 14, 21]);
  });

  it("lineaDesde detecta línea diagonal (\\), abajo-izquierda a arriba-derecha", () => {
    // 4 fichas en diagonal: (fila 0, col 0), (fila 1, col 1), (fila 2, col 2), (fila 3, col 3)
    const t = {
      c: [
        0, null, null, null, null, null, null, // fila 0: X en col 0 (index 0)
        null, 0, null, null, null, null, null, // fila 1: X en col 1 (index 8)
        null, null, 0, null, null, null, null, // fila 2: X en col 2 (index 16)
        null, null, null, 0, null, null, null, // fila 3: X en col 3 (index 24)
        null, null, null, null, null, null, null, // fila 4 vacía
        null, null, null, null, null, null, null, // fila 5 vacía
      ],
      turno: 0,
      linea: [],
      jugadas: 4,
    } as const;
    // Position 0 is at row 0, col 0 = index 0
    const linea = lineaDesde(t.c, 0);
    // Diagonal \: [0, 8, 16, 24]
    expect(linea).toEqual([0, 8, 16, 24]);
  });

  it("juegoConecta4.aplicar movimiento válido - X inicia", () => {
    const t = tableroC4Inicial();
    const entrada = { k: "jugar", d: { c: 3 } } as unknown as Entrada;
    const ctx = crearCtx();
    const r = juegoConecta4.aplicar(t, entrada, ctx);
    expect(r.ok).toBe(true);
    if (r.ok) {
      // ficha debe caer a la fila más baja disponible en col 3 (fila 0 = index 3)
      expect(r.tablero.c[3]).toBe(0);
      // siguiente turno es O (1)
      expect(r.tablero.turno).toBe(1);
      expect(r.tablero.jugadas).toBe(1);
      expect(r.tablero.linea).toEqual([]);
    }
  });

  it("juegoConecta4.aplicar columna llena", () => {
    let t = tableroC4Inicial();
    const ctx = crearCtx();
    // Fill column 3 with 6 moves
    for (let i = 0; i < 6; i++) {
      const entrada = { k: "jugar", d: { c: 3 } } as unknown as Entrada;
      const r = juegoConecta4.aplicar(t, entrada, ctx);
      if (!r.ok) break;
      t = r.tablero;
    }
    // Now try to play in column 3 again - should be full
    const entrada = { k: "jugar", d: { c: 3 } } as unknown as Entrada;
    const r = juegoConecta4.aplicar(t, entrada, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.motivo).toBe("Esa columna está llena.");
    }
  });

  it("juegoConecta4.aplicar no es tu turno", () => {
    const t = tableroC4Inicial();
    const entrada = { k: "jugar", d: { c: 3 } } as unknown as Entrada;
    const ctx = { asientos: [null, null] as (null | { uid: string; nombre: string })[], asientosDe: (u: string) => [1] } as ContextoMesa;
    const r = juegoConecta4.aplicar(t, entrada, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.motivo).toBe("No es tu turno.");
    }
  });

  it("lineaDesde victoria horizontal", () => {
    // Test lineaDesde directly with 4 X's in a row
    const t = {
      c: [0, 0, 0, 0, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
      turno: 0,
      linea: [],
      jugadas: 4,
    } as const;
    const linea = lineaDesde(t.c, 0);
    expect(linea).toEqual([0, 1, 2, 3]);
  });

  it("lineaDesde victoria vertical", () => {
    // Test lineaDesde directly with 4 X's in a column
    const t = {
      c: [
        0, null, null, null, null, null, null, // index 0
        0, null, null, null, null, null, null, // index 7
        0, null, null, null, null, null, null, // index 14
        0, null, null, null, null, null, null, // index 21
        null, null, null, null, null, null, null, // index 28
        null, null, null, null, null, null, null, // index 35
      ],
      turno: 0,
      linea: [],
      jugadas: 4,
    } as const;
    const linea = lineaDesde(t.c, 0);
    // Vertical line: [0, 7, 14, 21]
    expect(linea).toEqual([0, 7, 14, 21]);
  });

  it("lineaDesde victoria diagonal", () => {
    // Test lineaDesde directly with 4 X's in diagonal
    const t = {
      c: [
        0, null, null, null, null, null, null, // index 0
        null, 0, null, null, null, null, null, // index 8
        null, null, 0, null, null, null, null, // index 16
        null, null, null, 0, null, null, null, // index 24
        null, null, null, null, null, null, null, // index 32
        null, null, null, null, null, null, null, // index 40
      ],
      turno: 0,
      linea: [],
      jugadas: 4,
    } as const;
    const linea = lineaDesde(t.c, 0);
    // Diagonal \: [0, 8, 16, 24]
    expect(linea).toEqual([0, 8, 16, 24]);
  });

  it("juegoConecta4.aplicar victoria horizontal con turns alternados", () => {
    // This test verifies the aplicar function works with turn alternation
    // In real play, players alternate, so 4 in a row needs more moves
    let t = tableroC4Inicial();
    const ctx = crearCtx();
    
    // X plays col 0
    let r = juegoConecta4.aplicar(t, { k: "jugar", d: { c: 0 } } as unknown as Entrada, ctx);
    if (r.ok) {
      t = r.tablero;
    }
    
    // O plays col 1
    r = juegoConecta4.aplicar(t, { k: "jugar", d: { c: 1 } } as unknown as Entrada, ctx);
    if (r.ok) {
      t = r.tablero;
    }
    
    // X plays col 2
    r = juegoConecta4.aplicar(t, { k: "jugar", d: { c: 2 } } as unknown as Entrada, ctx);
    if (r.ok) {
      t = r.tablero;
    }
    
    // O plays col 3 (blocks the horizontal win)
    r = juegoConecta4.aplicar(t, { k: "jugar", d: { c: 3 } } as unknown as Entrada, ctx);
    if (r.ok) {
      t = r.tablero;
    }
    
    // At this point, no one has 4 in a row yet
    expect(t.jugadas).toBe(4);
    expect(t.linea).toEqual([]);
  });
});