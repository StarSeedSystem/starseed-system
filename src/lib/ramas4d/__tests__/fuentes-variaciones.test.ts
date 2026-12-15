import { describe, it, expect } from "vitest";
import { validarNodo } from "../modelo";
import { construirNodosVariaciones, crearFuenteVariaciones } from "../fuentes/variaciones";
import type { FilaVariacion } from "../variaciones/datos";
import type { Observador } from "../alcance";

const AHORA = Date.parse("2026-11-28T12:00:00Z");
const yo: Observador = { id: "yo" };

function filasDeEjemplo(): FilaVariacion[] {
  return [
    {
      id: "v1", clave: "clave-a", familia: "familia-x", tipo: "variacion", titulo: "Variacion A",
      descripcion: null, payload: { datos: "test" }, version: null, de_variacion: null,
      licencia: "MIT", etiquetas: ["etq1"], tema: "tema-a", autor: "alice", publicado_en: "2026-11-20",
      usos: 50, valoracion_media: 0, valoraciones: 0, updated_at: "2026-11-20",
    },
    {
      id: "v2", clave: "clave-b", familia: "familia-y", tipo: "variacion", titulo: "Variacion B",
      descripcion: null, payload: { other: true }, version: null, de_variacion: "v1",
      licencia: "Apache", etiquetas: ["etq2"], tema: "tema-b", autor: "bob", publicado_en: "2026-11-21",
      usos: 200, valoracion_media: 0, valoraciones: 0, updated_at: "2026-11-21",
    },
    {
      id: "v3", clave: "clave-a", familia: "familia-x", tipo: "variacion", titulo: "Variacion C",
      descripcion: null, payload: { more: "data" }, version: null, de_variacion: null,
      licencia: "GPL", etiquetas: ["etq3"], tema: "tema-a", autor: "alice", publicado_en: "2026-11-22",
      usos: 10, valoracion_media: 0, valoraciones: 0, updated_at: "2026-11-22",
    },
  ];
}

describe("construirNodosVariaciones", () => {
  it("genera N nodos de variacion y un ancla por clave distinta", () => {
    const filas = filasDeEjemplo();
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    const variacionIds = [...nodos.keys()].filter((k) => k.startsWith("var:"));
    const anclaIds = [...nodos.keys()].filter((k) => k.startsWith("clave:"));
    expect(variacionIds.length).toBe(3);
    expect(anclaIds.length).toBe(2); // clave-a y clave-b (clave-a aparece twice)
  });

  it("de_variacion presente crea arista deriva", () => {
    const filas = filasDeEjemplo();
    const { nodos, aristas } = construirNodosVariaciones(filas, yo, AHORA);
    const derivaAristas = aristas.filter((a) => a.tipo === "deriva");
    expect(derivaAristas.length).toBeGreaterThan(0);
    const derivaDeV2 = derivaAristas.find((a) => a.de === "var:v2");
    expect(derivaDeV2).toBeDefined();
    expect(derivaDeV2?.a).toBe("var:v1");
  });

  it("de_variacion que apunta a fila ausente no crea arista", () => {
    const filas = [
      {
        id: "v1", clave: "clave-a", familia: "familia-x", tipo: "variacion", titulo: "Variacion A",
        descripcion: null, payload: { datos: "test" }, version: null, de_variacion: "nonexistent",
        licencia: "MIT", etiquetas: [], tema: "tema-a", autor: "alice", publicado_en: "2026-11-20",
        usos: 50, valoracion_media: 0, valoraciones: 0, updated_at: "2026-11-20",
      },
    ];
    const { nodos, aristas } = construirNodosVariaciones(filas, yo, AHORA);
    const derivaAristas = aristas.filter((a) => a.tipo === "deriva");
    expect(derivaAristas.length).toBe(0);
  });

  it("el payload no aparece en ningun campo del nodo", () => {
    const filas = filasDeEjemplo();
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    for (const [id, n] of nodos.entries()) {
      for (const clave of Object.keys(n)) {
        if (clave === "payload" || clave === "descripcion") {
          fail(`El campo '${clave}' no debe aparecer en el nodo ${id}`);
        }
      }
    }
  });

  it("todos los nodos pasan validarNodo de modelo.ts", () => {
    const filas = filasDeEjemplo();
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    for (const [, n] of nodos.entries()) {
      const resultado = validarNodo(n as any);
      expect(resultado.valido).toBe(true);
    }
  });

  it("sin cargador, leer devuelve nodos vaciales", async () => {
    const fuente = crearFuenteVariaciones();
    const observador: Observador = { id: "test" };
    const { nodos } = await fuente.leer(observador);
    expect(nodos.size).toBe(0);
  });

  it("con cargador y filas, leer devuelve nodos y aristas", async () => {
    const filas = filasDeEjemplo();
    const fuente = crearFuenteVariaciones((o) => Promise.resolve(filas));
    const observador: Observador = { id: "test" };
    const { nodos, aristas } = await fuente.leer(observador);
    expect(nodos.size).toBeGreaterThan(0);
    expect(aristas.length).toBeGreaterThan(0);
  });
});