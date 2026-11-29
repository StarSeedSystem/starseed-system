/**
 * ALM1118 — Almacén en la ficha de capacidades.
 * Prueba almacenEnFicha, fichaAlmacenCompacta y ambitosPermitidos.
 * Sin rutas, discos ni ids de dueño; ≤ 200 bytes en compacta.
 */
import { describe, expect, it } from "vitest";
import {
  almacenEnFicha,
  fichaAlmacenCompacta,
  ambitosPermitidos,
  type FichaAlmacen,
} from "../almacen-ficha";

describe("almacenEnFicha", () => {
  it("añade libreMb, prestaMb y ámbitos a la ficha base", () => {
    const base = { nodoId: "n1", medio: "mac" };
    const ficha = almacenEnFicha(base, { libreMb: 1024, prestaMb: 512, ambitos: ["propio", "cuenta"] });
    expect(ficha.libreMb).toBe(1024);
    expect(ficha.prestaMb).toBe(512);
    expect(ficha.ambitos).toEqual(["propio", "cuenta"]);
  });

  it("sin ámbitos usa ['propio'] por defecto", () => {
    const ficha = almacenEnFicha({ nodoId: "n1", medio: "mac" }, { libreMb: 1024, prestaMb: 512 });
    expect(ficha.ambitos).toEqual(["propio"]);
  });

  it("no incluye rutas, discos ni ids de dueño", () => {
    const ficha = almacenEnFicha({ nodoId: "n1", medio: "mac" }, { libreMb: 1024, prestaMb: 512, ambitos: ["propio"] });
    expect("rutas" in ficha).toBe(false);
    expect("discos" in ficha).toBe(false);
    expect("duenoId" in ficha).toBe(false);
    expect("ownerId" in ficha).toBe(false);
  });

  it("libreMb y prestaMb son enteros ≥ 0", () => {
    const ficha = almacenEnFicha({ nodoId: "n1", medio: "mac" }, { libreMb: 0, prestaMb: 0, ambitos: ["propio"] });
    expect(ficha.libreMb).toBe(0);
    expect(ficha.prestaMb).toBe(0);
  });
});

describe("fichaAlmacenCompacta", () => {
  it("serializa la ficha a ≤ 200 bytes ASCII", () => {
    const ficha: FichaAlmacen = { nodoId: "neurona-abc123", medio: "mac", libreMb: 2048, prestaMb: 1024, ambitos: ["propio", "cuenta", "publico"] };
    const compacta = fichaAlmacenCompacta(ficha);
    const bytes = new TextEncoder().encode(compacta).length;
    expect(bytes).toBeLessThanOrEqual(200);
    expect(compacta).toMatch(/^v1\|/);
    expect(compacta).toContain("neurona-");
    expect(compacta).toContain("mac");
    expect(compacta).toContain("l2048");
    expect(compacta).toContain("p1024");
    expect(compacta).toContain("a");
  });

  it("con solo ámbito 'propio' cabe en 200 bytes", () => {
    const ficha: FichaAlmacen = { nodoId: "n", medio: "linux", libreMb: 500, prestaMb: 0, ambitos: ["propio"] };
    expect(new TextEncoder().encode(fichaAlmacenCompacta(ficha)).length).toBeLessThanOrEqual(200);
  });

  it("ámbitos se codifican: propio=p, cuenta=c, publico=u", () => {
    const ficha: FichaAlmacen = { nodoId: "n1", medio: "mac", libreMb: 100, prestaMb: 50, ambitos: ["propio", "cuenta", "publico"] };
    expect(fichaAlmacenCompacta(ficha)).toContain("apcu");
  });
});

describe("ambitosPermitidos", () => {
  it("cruza consentimiento, ámbito pedido y política", () => {
    const permitidos = ambitosPermitidos(["propio", "cuenta"], "cuenta", { permiteCuenta: true, permitePublico: false });
    expect(permitidos).toContain("cuenta");
  });

  it("sin consentimiento para el ámbito pedido, no permite", () => {
    const permitidos = ambitosPermitidos(["propio"], "cuenta", { permiteCuenta: true, permitePublico: false });
    expect(permitidos).not.toContain("cuenta");
  });

  it("política restrictiva veta aunque haya consentimiento", () => {
    const permitidos = ambitosPermitidos(["propio", "cuenta", "publico"], "publico", { permiteCuenta: true, permitePublico: false });
    expect(permitidos).not.toContain("publico");
  });

  it("ámbito 'propio' permitido si está en consentimiento", () => {
    const permitidos = ambitosPermitidos(["propio"], "propio", { permiteCuenta: false, permitePublico: false });
    expect(permitidos).toContain("propio");
  });

  it("devuelve array (puede ser vacío)", () => {
    const permitidos = ambitosPermitidos(["propio"], "publico", { permiteCuenta: false, permitePublico: false });
    expect(Array.isArray(permitidos)).toBe(true);
    expect(permitidos.length).toBe(0);
  });
});