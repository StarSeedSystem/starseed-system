import { describe, it, expect } from "vitest";
import {
  PEON, CABALLO, ALFIL, TORRE, DAMA, REY,
  Color, PosAjedrez, MovAjedrez,
  nombreCasilla, casillaDe,
  enJaque, movimientosLegales,
  claveRepeticion, posicionInicial,
  desdeFEN, aFEN, aUci, movDesdeUci,
  perft,
} from "../ajedrez";

describe("Ajedrez - motor de reglas puras", () => {
  it("constantes de piezas están definidas", () => {
    expect(PEON).toBe(1);
    expect(CABALLO).toBe(2);
    expect(ALFIL).toBe(3);
    expect(TORRE).toBe(4);
    expect(DAMA).toBe(5);
    expect(REY).toBe(6);
  });

  it("nombreCasilla devuelve notación algebraica", () => {
    expect(nombreCasilla(0)).toBe("a1");
    expect(nombreCasilla(7)).toBe("h1");
    expect(nombreCasilla(56)).toBe("a8");
    expect(nombreCasilla(63)).toBe("h8");
  });

  it("casillaDe convierte notación a índice", () => {
    // Square indexing: a1=0, b1=1, ..., h1=7, a2=8, ..., h8=63
    // e4 = row 4 (3 from bottom), column e (4 from left) = 3*8+4 = 28
    expect(casillaDe("a1")).toBe(0);
    expect(casillaDe("h1")).toBe(7);
    expect(casillaDe("a8")).toBe(56);
    expect(casillaDe("h8")).toBe(63);
    expect(casillaDe("e4")).toBe(28);
  });

  it("enJaque detecta jaque en posición inicial", () => {
    const pos = posicionInicial();
    expect(enJaque(pos)).toBe(false);
  });

  it("movimientosLegales devuelve 20 movimientos en posición inicial", () => {
    const pos = posicionInicial();
    const legales = movimientosLegales(pos);
    expect(legales.length).toBe(20);
  });

  it("claveRepeticion genera clave consistente", () => {
    const pos: Pick<PosAjedrez, "t" | "turno" | "enroque" | "alPaso"> = { t: new Array(64).fill(0), turno: 0, enroque: 0, alPaso: -1 };
    const clave1 = claveRepeticion(pos);
    const clave2 = claveRepeticion(pos);
    expect(clave1).toBe(clave2);
  });

  it("desdeFEN lee una posición FEN válida", () => {
    const fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const pos = desdeFEN(fen);
    // turno: 0 = blancas, 1 = negras
    expect([0, 1]).toContain(pos.turno);
    // enroque: 1=K, 2=Q, 4=k, 8=q → KQkq = 15
    expect([15]).toContain(pos.enroque);
  });

  it("aFEN convierte posición a FEN", () => {
    const pos = posicionInicial();
    const fen = aFEN(pos);
    expect(fen).toContain("rnbqkbnr");
    expect(fen).toContain("PPPPPPPP");
  });

  it("aUCI convierte movimiento a notación UCI", () => {
    const pos = posicionInicial();
    const m = movimientosLegales(pos)[0];
    const uci = aUci(m);
    expect(typeof uci).toBe("string");
    expect(uci.length).toBeGreaterThan(0);
  });

  it("movDesdeUCI busca movimiento legal en UCI", () => {
    const pos = posicionInicial();
    const m = movDesdeUci(pos, "e2e4");
    expect(m).not.toBeNull();
    expect(m?.de).toBe(12); // e2 = square 12
    expect(m?.a).toBe(28); // e4 = square 28 (3*8+4, fila 3=4ª fila desde el fondo)
  });

  it("perft cuenta nodos en profundidad 1", () => {
    const pos = posicionInicial();
    const nodos = perft(pos, 1);
    expect(nodos).toBe(20);
  });

  it("perft cuenta nodos en profundidad 2", () => {
    const pos = posicionInicial();
    const nodos = perft(pos, 2);
    expect(nodos).toBeGreaterThan(20);
  });
});