import { describe, it, expect } from "vitest";
import type { Observador } from "../alcance";
import { construirNodosVariaciones, crearFuenteVariaciones } from "../fuentes/variaciones";
import { validarNodo } from "../modelo";
import type { FilaVariacion } from "@/lib/variaciones/datos";

const yo: Observador = { id: "autor-1", contactos: [], grupos: [], comunidades: [] };
const otro: Observador = { id: "autor-2", contactos: [], grupos: [], comunidades: [] };
const AHORA = 1_000_000;

function filaBase(overrides: Partial<FilaVariacion> = {}): FilaVariacion {
  return {
    id: "v1",
    clave: "demo:proyecto",
    familia: "demo",
    tipo: "variacion",
    titulo: "Variación de prueba",
    descripcion: null,
    payload: { datos: "privados" },
    version: "1.0",
    de_variacion: null,
    licencia: "MIT",
    enlace_externo: null,
    etiquetas: ["test", "demo"],
    tema: "pruebas",
    autor: "autor-1",
    publicado_en: "2026-01-01T00:00:00Z",
    usos: 50,
    valoracion_media: 4,
    valoraciones: 10,
    updated_at: "2026-01-02T00:00:00Z",
    ...overrides,
  };
}

describe("construirNodosVariaciones", () => {
  it("crea un nodo por fila con id var:<id>, tipo variacion, formato cualquiera", () => {
    const filas = [filaBase({ id: "v1" })];
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    expect(nodos.has("var:v1")).toBe(true);
    const n = nodos.get("var:v1")!;
    expect(n.tipo).toBe("variacion");
    expect(n.formato).toBe("cualquiera");
  });

  it("ref apunta a /variaciones?clave=<clave codificada>", () => {
    const filas = [filaBase({ clave: "demo:proyecto" })];
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    expect(nodos.get("var:v1")?.ref).toBe("/variaciones?clave=demo%3Aproyecto");
  });

  it("alcance publico, dueno = autor, capas ['variaciones', familia]", () => {
    const filas = [filaBase({ autor: "autor-1", familia: "demo" })];
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    const n = nodos.get("var:v1")!;
    expect(n.alcance).toBe("publico");
    expect(n.dueno).toBe("autor-1");
    expect(n.capas).toEqual(["variaciones", "demo"]);
  });

  it("etiquetas = etiquetas de la fila + tipo", () => {
    const filas = [filaBase({ etiquetas: ["test", "demo"], tipo: "repo" })];
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    expect(nodos.get("var:v1")?.etiquetas).toEqual(["test", "demo", "repo"]);
  });

  it("peso = min(1, usos/100)", () => {
    const filas = [
      filaBase({ id: "v1", usos: 50 }),
      filaBase({ id: "v2", usos: 150 }),
      filaBase({ id: "v3", usos: 0 }),
    ];
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    expect(nodos.get("var:v1")?.peso).toBe(0.5);
    expect(nodos.get("var:v2")?.peso).toBe(1);
    expect(nodos.get("var:v3")?.peso).toBe(0);
  });

  it("crea un nodo de ancla por clave distinta (id clave:<clave>, tipo capa)", () => {
    const filas = [
      filaBase({ id: "v1", clave: "demo:a" }),
      filaBase({ id: "v2", clave: "demo:a" }),
      filaBase({ id: "v3", clave: "demo:b" }),
    ];
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    expect(nodos.has("clave:demo:a")).toBe(true);
    expect(nodos.has("clave:demo:b")).toBe(true);
    const ancla = nodos.get("clave:demo:a")!;
    expect(ancla.tipo).toBe("capa");
    expect(ancla.titulo).toBe("demo:a");
  });

  it("cada variación se une a su ancla con arista 'variacion'", () => {
    const filas = [filaBase({ id: "v1", clave: "demo:a" })];
    const { nodos, aristas } = construirNodosVariaciones(filas, yo, AHORA);
    expect(aristas.some((a) => a.de === "var:v1" && a.a === "clave:demo:a" && a.tipo === "variacion")).toBe(true);
  });

  it("de_variacion presente crea arista 'deriva' de la hija a la madre", () => {
    const filas = [
      filaBase({ id: "madre", clave: "demo:a" }),
      filaBase({ id: "hija", clave: "demo:a", de_variacion: "madre" }),
    ];
    const { aristas } = construirNodosVariaciones(filas, yo, AHORA);
    expect(aristas.some((a) => a.de === "var:hija" && a.a === "var:madre" && a.tipo === "deriva")).toBe(true);
  });

  it("de_variacion que apunta a fila ausente no crea arista", () => {
    const filas = [filaBase({ id: "hija", de_variacion: "fantasma" })];
    const { aristas } = construirNodosVariaciones(filas, yo, AHORA);
    expect(aristas.some((a) => a.tipo === "deriva")).toBe(false);
  });

  it("solo aristas entre nodos existentes (filtrado final)", () => {
    const filas = [
      filaBase({ id: "v1", autor: "autor-1" }),
      filaBase({ id: "v2", autor: "autor-2", de_variacion: "v1" }),
    ];
    const { nodos, aristas } = construirNodosVariaciones(filas, otro, AHORA);
    for (const a of aristas) {
      expect(nodos.has(a.de)).toBe(true);
      expect(nodos.has(a.a)).toBe(true);
    }
  });

  it("el payload no aparece en ningún campo del nodo", () => {
    const filas = [filaBase({ payload: { secreto: "no-debe-estar" } })];
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    const json = JSON.stringify([...nodos.values()]);
    expect(json).not.toContain("secreto");
    expect(json).not.toContain("no-debe-estar");
  });

  it("N filas generan N nodos de variación más un ancla por clave distinta", () => {
    const filas = [
      filaBase({ id: "v1", clave: "a:1" }),
      filaBase({ id: "v2", clave: "a:1" }),
      filaBase({ id: "v3", clave: "a:2" }),
    ];
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    const variaciones = [...nodos.keys()].filter((k) => k.startsWith("var:")).length;
    const anclas = [...nodos.keys()].filter((k) => k.startsWith("clave:")).length;
    expect(variaciones).toBe(3);
    expect(anclas).toBe(2);
  });

  it("todos los nodos pasan validarNodo de modelo.ts", () => {
    const filas = [
      filaBase({ id: "v1" }),
      filaBase({ id: "v2", clave: "otra:clave" }),
    ];
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    for (const n of nodos.values()) {
      expect(validarNodo(n).valido).toBe(true);
    }
  });
});

describe("crearFuenteVariaciones", () => {
  it("id 'variaciones', capa 'variaciones'", () => {
    const fuente = crearFuenteVariaciones();
    expect(fuente.id).toBe("variaciones");
    expect(fuente.capa).toBe("variaciones");
  });

  it("sin cargador, leer() devuelve nodos vacíos sin lanzar", async () => {
    const fuente = crearFuenteVariaciones();
    const { nodos, aristas } = await fuente.leer(yo);
    expect(nodos.size).toBe(0);
    expect(aristas.length).toBe(0);
  });

  it("con cargador simulado, devuelve nodos y aristas", async () => {
    const filas = [filaBase({ id: "v1" }), filaBase({ id: "v2", de_variacion: "v1" })];
    const fuente = crearFuenteVariaciones(async () => filas);
    const { nodos, aristas } = await fuente.leer(yo);
    expect(nodos.has("var:v1")).toBe(true);
    expect(nodos.has("var:v2")).toBe(true);
    expect(aristas.some((a) => a.tipo === "deriva")).toBe(true);
  });

  it("suscribir devuelve función de limpieza", () => {
    const fuente = crearFuenteVariaciones();
    let llamado = false;
    const desuscribir = fuente.suscribir(() => { llamado = true; });
    expect(typeof desuscribir).toBe("function");
    desuscribir();
    expect(llamado).toBe(false);
  });
});