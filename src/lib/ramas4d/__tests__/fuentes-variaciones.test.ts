import { describe, it, expect } from "vitest";
import type { Observador } from "../alcance";
import { CLAVES_PRIVADAS_PROHIBIDAS, validarNodo, type Nodo } from "../modelo";
import { construirNodosVariaciones, crearFuenteVariaciones } from "../fuentes/variaciones";
import type { FilaVariacion } from "../../variaciones/datos";

const AHORA = Date.parse("2026-12-15T10:00:00Z");
const yo: Observador = { id: "yo" };
const CLAVE = "cerebro:astraura";
const CLAVE_OTRA = "creacion:lienzo";
const refDe = (clave: string) => `/variaciones?clave=${encodeURIComponent(clave)}`;

function fila(sobre: Partial<FilaVariacion>): FilaVariacion {
  return {
    id: "v1", clave: CLAVE, familia: "cerebro", tipo: "variacion", titulo: "Astraura serena",
    descripcion: null, payload: { interno: "nunca-en-el-grafo" }, version: "2", de_variacion: null,
    licencia: "MIT", enlace_externo: null, etiquetas: ["voz"], tema: "calma", autor: "ana",
    publicado_en: "2026-12-01T00:00:00Z", usos: 40, valoracion_media: 4.5, valoraciones: 7,
    updated_at: "2026-12-10T00:00:00Z",
    ...sobre,
  };
}

describe("construirNodosVariaciones", () => {
  it("crea un nodo de variación por fila y un ancla por clave distinta", () => {
    const filas = [
      fila({ id: "v1" }),
      fila({ id: "v2" }),
      fila({ id: "v3", clave: CLAVE_OTRA, familia: "creacion", etiquetas: [] }),
    ];
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);
    expect([...nodos.keys()].sort()).toEqual([
      "clave:cerebro:astraura", "clave:creacion:lienzo", "var:v1", "var:v2", "var:v3",
    ]);
  });

  it("el nodo lleva la ficha pública, nunca el contenido", () => {
    const { nodos } = construirNodosVariaciones([fila({ usos: 250 })], yo, AHORA);
    const n = nodos.get("var:v1") as Nodo;
    expect(n.tipo).toBe("variacion");
    expect(n.formato).toBe("cualquiera");
    expect(n.ref).toBe(refDe(CLAVE));
    expect(n.alcance).toBe("publico");
    expect(n.dueno).toBe("ana");
    expect(n.capas).toEqual(["variaciones", "cerebro"]);
    expect(n.etiquetas).toEqual(["voz"]);
    expect(n.tema).toBe("calma");
    expect(n.peso).toBe(1);
    expect(nodos.get("var:v1")?.t_creado).toBe(AHORA);
    const ancla = nodos.get(`clave:${CLAVE}`) as Nodo;
    expect(ancla.tipo).toBe("capa");
    expect(ancla.ref).toBe(refDe(CLAVE));
    expect(validarNodo(ancla).valido).toBe(true);
  });

  it("el peso crece con los usos hasta el techo de 1", () => {
    const { nodos } = construirNodosVariaciones([fila({ usos: 40 })], yo, AHORA);
    expect(nodos.get("var:v1")?.peso).toBe(0.4);
  });

  it("une cada variación con su ancla y las derivas con su madre", () => {
    const filas = [
      fila({ id: "madre" }),
      fila({ id: "hija", de_variacion: "madre", titulo: "Astraura serena v3" }),
    ];
    const { aristas } = construirNodosVariaciones(filas, yo, AHORA);
    expect(aristas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ de: "var:hija", a: "var:madre", tipo: "deriva" }),
        expect.objectContaining({ de: "var:madre", a: `clave:${CLAVE}`, tipo: "variacion" }),
        expect.objectContaining({ de: "var:hija", a: `clave:${CLAVE}`, tipo: "variacion" }),
      ]),
    );
  });

  it("una deriva hacia una fila ausente no crea arista", () => {
    const { aristas } = construirNodosVariaciones([fila({ de_variacion: "fantasma" })], yo, AHORA);
    expect(aristas.some((a) => a.tipo === "deriva")).toBe(false);
  });

  it("el payload jamás aparece en ningún campo y todo pasa validarNodo", () => {
    const { nodos } = construirNodosVariaciones([fila({ tema: null })], yo, AHORA);
    expect(JSON.stringify([...nodos.values()])).not.toContain("nunca-en-el-grafo");
    for (const nodo of nodos.values()) {
      for (const clave of CLAVES_PRIVADAS_PROHIBIDAS) {
        expect(Object.keys(nodo)).not.toContain(clave);
      }
      expect(validarNodo(nodo).valido).toBe(true);
    }
    expect(nodos.get("var:v1")?.tema).toBeUndefined();
  });
});

describe("crearFuenteVariaciones", () => {
  it("lee con un cargador simulado y anuncia id y capa", async () => {
    const fuente = crearFuenteVariaciones(async () => [fila({ id: "v1" }), fila({ id: "v2" })]);
    const { nodos, aristas } = await fuente.leer(yo);
    expect(fuente.id).toBe("variaciones");
    expect(fuente.capa).toBe("variaciones");
    expect(nodos.size).toBe(3);
    expect(aristas).toHaveLength(2);
  });

  it("sin cargador devuelve el grafo vacío sin lanzar", async () => {
    const fuente = crearFuenteVariaciones();
    const { nodos, aristas } = await fuente.leer(yo);
    expect(nodos.size).toBe(0);
    expect(aristas).toEqual([]);
  });

  it("todos los nodos leídos pasan validarNodo", async () => {
    const fuente = crearFuenteVariaciones(async () => [
      fila({ id: "v1" }),
      fila({ id: "v2", de_variacion: "v1" }),
    ]);
    const { nodos } = await fuente.leer(yo);
    for (const nodo of nodos.values()) expect(validarNodo(nodo).valido).toBe(true);
  });
});
