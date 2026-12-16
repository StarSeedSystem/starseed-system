import { describe, it, expect } from "vitest";
import { validarNodo, type Nodo, type Arista } from "../modelo";
import { visiblePara, type Observador } from "../alcance";
import { construirNodosVariaciones, crearFuenteVariaciones } from "../fuentes/variaciones";
import type { FilaVariacion } from "@/lib/variaciones/datos";

const AHORA = Date.parse("2026-11-28T12:00:00Z");

const yo: Observador = { id: "autor-1" };

const filas: FilaVariacion[] = [
  {
    id: "var-1",
    clave: "proyecto:xyz",
    familia: "proyecto",
    tipo: "variacion",
    titulo: "Variante A",
    descripcion: "Una variación",
    payload: { tipo: "texto", datos: "ejemplo" },
    version: "v1",
    de_variacion: null,
    licencia: "CC-BY-4.0",
    enlace_externo: null,
    etiquetas: ["demo", "prueba"],
    tema: "desarrollo",
    autor: "autor-1",
    publicado_en: "2026-11-20",
    usos: 45,
    valoracion_media: 4.2,
    valoraciones: 10,
    updated_at: "2026-11-20T10:00:00Z",
  },
  {
    id: "var-2",
    clave: "proyecto:xyz",
    familia: "proyecto",
    tipo: "adaptacion",
    titulo: "Variante B",
    descripcion: "Otra variación",
    payload: { tipo: "imagen", url: "test.png" },
    version: "v1",
    de_variacion: "var-1",
    licencia: "MIT",
    enlace_externo: null,
    etiquetas: ["demo"],
    tema: "diseño",
    autor: "autor-2",
    publicado_en: "2026-11-21",
    usos: 120,
    valoracion_media: 4.8,
    valoraciones: 15,
    updated_at: "2026-11-21T10:00:00Z",
  },
  {
    id: "var-3",
    clave: "otro:campo",
    familia: "otro",
    tipo: "nota",
    titulo: "Nota independiente",
    descripcion: "Una nota",
    payload: { tipo: "vacio" },
    version: null,
    de_variacion: null,
    licencia: "GPL-3.0",
    enlace_externo: null,
    etiquetas: [],
    tema: null,
    autor: "autor-3",
    publicado_en: "2026-11-22",
    usos: 5,
    valoracion_media: 3.5,
    valoraciones: 2,
    updated_at: "2026-11-22T10:00:00Z",
  },
  {
    id: "var-4",
    clave: "proyecto:xyz",
    familia: "proyecto",
    tipo: "repo",
    titulo: "Variante C sin madre",
    descripcion: "Deriva a inexistente",
    payload: { tipo: "repo", url: "github:abc" },
    version: "v2",
    de_variacion: "var-inexistente",
    licencia: "Apache-2.0",
    enlace_externo: null,
    etiquetas: ["repo"],
    tema: "código",
    autor: "autor-1",
    publicado_en: "2026-11-23",
    usos: 200,
    valoracion_media: 4.9,
    valoraciones: 30,
    updated_at: "2026-11-23T10:00:00Z",
  },
];

describe("construirNodosVariaciones", () => {
  it("crea un nodo por fila con los atributos correctos", () => {
    const { nodos, aristas } = construirNodosVariaciones(filas, yo, AHORA);

    const nodo1 = nodos.get("var:var-1");
    expect(nodo1).toBeDefined();
    expect(nodo1?.tipo).toBe("variacion");
    expect(nodo1?.formato).toBe("cualquiera");
    expect(nodo1?.ref).toBe("/variaciones?clave=proyecto%3Axyz");
    expect(nodo1?.alcance).toBe("publico");
    expect(nodo1?.dueno).toBe("autor-1");
    expect(nodo1?.capas).toEqual(["variaciones", "proyecto"]);
    expect(nodo1?.etiquetas).toEqual(["demo", "prueba"]);
    expect(nodo1?.tema).toBe("desarrollo");
    expect(nodo1?.peso).toBe(0.45);
  });

  it("crea un nodo de ancla por clave distinta", () => {
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);

    expect(nodos.has("clave:proyecto:xyz")).toBe(true);
    expect(nodos.has("clave:otro:campo")).toBe(true);

    const ancla = nodos.get("clave:proyecto:xyz");
    expect(ancla?.tipo).toBe("capa");
    expect(ancla?.titulo).toBe("proyecto:xyz");
  });

  it("crea arista de tipo variacion entre ancla y variación", () => {
    const { nodos, aristas } = construirNodosVariaciones(filas, yo, AHORA);

    const arista = aristas.find((a) => a.tipo === "variacion");
    expect(arista).toBeDefined();
    expect(arista?.de).toBe("clave:proyecto:xyz");
    expect(arista?.a).toBe("var:var-1");
  });

  it("crea arista deriva cuando de_variacion apunta a otra fila existente", () => {
    const { aristas } = construirNodosVariaciones(filas, yo, AHORA);

    const deriva = aristas.find((a) => a.tipo === "deriva");
    expect(deriva).toBeDefined();
    expect(deriva?.de).toBe("var:var-1");
    expect(deriva?.a).toBe("var:var-2");
  });

  it("no crea arista deriva cuando de_variacion apunta a fila inexistente", () => {
    const { aristas } = construirNodosVariaciones(filas, yo, AHORA);

    const derivaInexistente = aristas.filter((a) => a.tipo === "deriva");
    expect(derivaInexistente.some((d) => d.a === "var:var-4")).toBe(false);
  });

  it("calcula peso como min(1, usos/100)", () => {
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);

    expect(nodos.get("var:var-1")?.peso).toBe(0.45);
    expect(nodos.get("var:var-3")?.peso).toBe(0.05);
  });

  it("peso se mantiene en 1 cuando usos >= 100", () => {
    const altaUsosFila: FilaVariacion = {
      ...filas[0],
      id: "var-alta",
      usos: 150,
    };
    const { nodos } = construirNodosVariaciones([altaUsosFila], yo, AHORA);
    expect(nodos.get("var:var-alta")?.peso).toBe(1);
  });

  it("no incluye payload en ningún campo del nodo", () => {
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);

    for (const nodo of nodos.values()) {
      expect(nodo).not.toHaveProperty("payload");
    }
  });

  it("solo crea nodos visibles para el observador", () => {
    const observadorNoPropietario: Observador = { id: "otro-usuario" };

    const { nodos } = construirNodosVariaciones(filas, observadorNoPropietario, AHORA);

    for (const nodo of nodos.values()) {
      expect(visiblePara(nodo, observadorNoPropietario)).toBe(true);
    }
  });

  it("todos los nodos pasan validarNodo", () => {
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);

    for (const nodo of nodos.values()) {
      expect(validarNodo(nodo).valido).toBe(true);
    }
  });

  it("n filas generan N nodos de variación más un ancla por clave", () => {
    const { nodos } = construirNodosVariaciones(filas, yo, AHORA);

    const nodosVariacion = [...nodos.values()].filter((n) => n.id.startsWith("var:"));
    const anclas = [...nodos.values()].filter((n) => n.id.startsWith("clave:"));

    expect(nodosVariacion.length).toBe(filas.length);
    expect(anclas.length).toBe(2);
  });
});

describe("crearFuenteVariaciones", () => {
  it("retorna una fuente con id variaciones y capa variaciones", () => {
    const fuente = crearFuenteVariaciones();
    expect(fuente.id).toBe("variaciones");
    expect(fuente.capa).toBe("variaciones");
  });

  it("sin cargador, leer() devuelve nodos vacíos", async () => {
    const fuente = crearFuenteVariaciones();
    const resultado = await fuente.leer(yo);
    expect(resultado.nodos.size).toBe(0);
    expect(resultado.aristas).toEqual([]);
  });

  it("con cargador simulado, leer() procesa las filas", async () => {
    const fuente = crearFuenteVariaciones(async () => filas);
    const resultado = await fuente.leer(yo);

    expect(resultado.nodos.size).toBe(6);
    expect(resultado.aristas.length).toBeGreaterThan(0);
  });

  it("permite suscribirse y recibir eventos", async () => {
    let eventosRecibidos: any[] = [];
    const fuente = crearFuenteVariaciones(async () => filas);

    fuente.suscribir((e) => {
      eventosRecibidos.push(e);
    });

    await fuente.leer(yo);

    expect(eventosRecibidos.length).toBe(1);
    expect(eventosRecibidos[0].tipo).toBe("fuente_leida");
    expect(eventosRecibidos[0].datos.fuenteId).toBe("variaciones");
  });
});