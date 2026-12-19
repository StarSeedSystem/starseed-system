import { describe, it, expect } from "vitest";
import { ACCIONES_DESTRUCTIVAS, MAX_COLA, decidir, encolar, nivelEfectivo, nivelExigido, validarOrden, type OrdenCreacion } from "../ordenes";

describe("validarOrden", () => {
  it("acepta listar, abrir, cerrar y accion", () => {
    expect(validarOrden({ orden: "listar" })).toEqual({ ok: true, orden: { tipo: "listar" } });
    expect(validarOrden({ orden: "abrir", id: "lienzo", ventana: true })).toEqual({ ok: true, orden: { tipo: "abrir", id: "lienzo", ventana: true } });
    expect(validarOrden({ orden: "cerrar", id: "lienzo" })).toMatchObject({ ok: true });
    expect(validarOrden({ orden: "accion", id: "tabla", nombre: "guardar" })).toMatchObject({ ok: true, orden: { datos: {} } });
  });
  it("rechaza claves desconocidas, ids raros y órdenes inventadas", () => {
    expect(validarOrden({ orden: "listar", id: "x" }).ok).toBe(false);
    expect(validarOrden({ orden: "abrir", id: "../etc" }).ok).toBe(false);
    expect(validarOrden({ orden: "abrir", id: "a", extra: 1 }).ok).toBe(false);
    expect(validarOrden({ orden: "ejecutar", id: "a" }).ok).toBe(false);
    expect(validarOrden(null).ok).toBe(false);
    expect(validarOrden({ orden: "accion", id: "a", nombre: "Guardar" }).ok).toBe(false);
  });
  it("rechaza un nivel que no existe y recuerda el que sí", () => {
    expect(validarOrden({ orden: "listar", nivel: "dios" }).ok).toBe(false);
    expect(validarOrden({ orden: "listar", nivel: "ver" })).toMatchObject({ ok: true, nivelPedido: "ver" });
  });
});

describe("niveles y decisión", () => {
  const abrir: OrdenCreacion = { tipo: "abrir", id: "lienzo", ventana: false };
  it("cada orden exige su nivel", () => {
    expect(nivelExigido({ tipo: "listar" })).toBe("ver");
    expect(nivelExigido(abrir)).toBe("controlar");
    expect(nivelExigido({ tipo: "accion", id: "a", nombre: "guardar", datos: {} })).toBe("modificar");
    expect(nivelExigido({ tipo: "accion", id: "a", nombre: "borrar", datos: {} })).toBe("administrar");
  });
  it("el nivel pedido solo baja el techo, nunca lo sube", () => {
    expect(nivelEfectivo("controlar", "administrar")).toBe("controlar");
    expect(nivelEfectivo("administrar", "ver")).toBe("ver");
    expect(nivelEfectivo("modificar")).toBe("modificar");
  });
  it("un nivel bajo no abre ni modifica", () => {
    expect(decidir(abrir, "ver", false)).toEqual({ estado: "nivel-insuficiente", exigido: "controlar" });
    expect(decidir(abrir, "controlar", false)).toEqual({ estado: "permitida" });
  });
  it("lo destructivo pide confirmación aunque el nivel alcance", () => {
    for (const nombre of ACCIONES_DESTRUCTIVAS) {
      const o: OrdenCreacion = { tipo: "accion", id: "a", nombre, datos: {} };
      expect(decidir(o, "administrar", false).estado).toBe("pide-confirmacion");
      expect(decidir(o, "administrar", true).estado).toBe("permitida");
    }
  });
});

describe("encolar", () => {
  it("no muta y descarta las más viejas al pasar del tope", () => {
    const base: OrdenCreacion[] = [];
    let cola = base;
    for (let i = 0; i < MAX_COLA + 5; i++) cola = encolar(cola, { tipo: "cerrar", id: `h${i}` });
    expect(base).toHaveLength(0);
    expect(cola).toHaveLength(MAX_COLA);
    expect(cola[0]).toEqual({ tipo: "cerrar", id: "h5" });
  });
});
