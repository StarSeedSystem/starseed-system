import { describe, expect, it } from "vitest";
import { definicionesCreacion, ordenDesdeLlamada } from "../astraura-herramientas";
import { herramientas } from "../registro";
import { herramientaPorId, respetaReglaDeLicencia } from "@/lib/protomolecula/catalogo-herramientas";

describe("definiciones de Astraura del Centro de Creación", () => {
  const defs = definicionesCreacion();
  const porNombre = (n: string) => defs.find((d) => d.nombre === n);

  it("ofrece listar, abrir, cerrar y accion con su nivel", () => {
    expect(defs.map((d) => d.nombre)).toEqual(["creacion_listar", "creacion_abrir", "creacion_cerrar", "creacion_accion"]);
    expect(porNombre("creacion_listar")?.nivel).toBe("ver");
    expect(porNombre("creacion_abrir")?.nivel).toBe("controlar");
    expect(porNombre("creacion_accion")?.nivel).toBe("modificar");
  });

  it("el parámetro «id» solo admite herramientas del registro, sin repetir", () => {
    const ids = porNombre("creacion_abrir")?.parametros.properties.id.enum ?? [];
    const delRegistro = [...new Set(herramientas().map((h) => h.id))];
    expect(ids).toEqual(delRegistro);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("ordenDesdeLlamada", () => {
  it("traduce una llamada válida a la orden del contrato", () => {
    const r = ordenDesdeLlamada("creacion_abrir", { id: "lienzo", ventana: true });
    expect(r).toEqual({ ok: true, orden: { tipo: "abrir", id: "lienzo", ventana: true } });
  });

  it("listar no lleva argumentos", () => {
    expect(ordenDesdeLlamada("creacion_listar", {})).toEqual({ ok: true, orden: { tipo: "listar" } });
    expect(ordenDesdeLlamada("creacion_listar", { id: "x" }).ok).toBe(false);
  });

  it("rechaza una herramienta que no está en el registro", () => {
    const r = ordenDesdeLlamada("creacion_cerrar", { id: "no-existe" });
    expect(r.ok).toBe(false);
  });

  it("rechaza una función desconocida y argumentos que no son objeto", () => {
    expect(ordenDesdeLlamada("creacion_borrar_todo", {}).ok).toBe(false);
    expect(ordenDesdeLlamada("creacion_abrir", null).ok).toBe(false);
  });

  it("no deja que la llamada suba el nivel por su cuenta", () => {
    const r = ordenDesdeLlamada("creacion_accion", { id: "lienzo", nombre: "guardar", nivel: "administrar" });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.nivelPedido).toBeUndefined();
  });
});

describe("ficha del Centro en el catálogo de la Protomolécula", () => {
  it("existe, es verificable y cumple la regla de licencias", () => {
    const h = herramientaPorId("centro-creacion-starseed");
    expect(h).toBeDefined();
    if (!h) return;
    expect(h.control.via).toContain("http");
    expect(respetaReglaDeLicencia(h)).toBe(true);
  });
});
