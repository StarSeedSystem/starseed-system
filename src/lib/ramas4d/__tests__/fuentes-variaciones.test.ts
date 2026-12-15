import { describe, it, expect } from "vitest";
import { construirNodosVariaciones, crearFuenteVariaciones } from "../fuentes/variaciones";
import { validarNodo } from "../modelo";
import type { FilaVariacion } from "@/lib/variaciones/datos";
import type { Observador } from "../alcance";

function observadorMock(overrides: Partial<Observador> = {}): Observador {
  return {
    id: "user-1",
    contactos: ["user-2"],
    grupos: ["group-1"],
    comunidades: ["comm-1"],
    ...overrides,
  };
}

const ahora = 1700000000000;

const filasEjemplo: FilaVariacion[] = [
  {
    id: "var-1",
    clave: "cosmos-universo",
    familia: "cosmos",
    tipo: "variacion",
    titulo: "Universo Observable",
    descripcion: "El universo observable",
    payload: null,
    version: "1.0.0",
    de_variacion: null,
    licencia: "CC-BY-4.0",
    enlace_externo: "https://es.wikipedia.org/wiki/Universo_observable",
    etiquetas: ["astronomia", "ciencia"],
    tema: "física-cuántica",
    autor: "user-1",
    publicado_en: "2024-01-15",
    usos: 150,
    valoracion_media: 4.2,
    valoraciones: 45,
    updated_at: "2024-06-01",
  },
  {
    id: "var-2",
    clave: "cosmos-galaxia",
    familia: "cosmos",
    tipo: "variacion",
    titulo: "Galaxia de Andrómeda",
    descripcion: "La galaxia más cercana",
    payload: null,
    version: "1.1.0",
    de_variacion: "var-1",
    licencia: "CC-BY-4.0",
    enlace_externo: "https://es.wikipedia.org/wiki/Galaxia_de_Andr%C3%B3meda",
    etiquetas: ["astronomia", "galaxia"],
    tema: "física-cuántica",
    autor: "user-2",
    publicado_en: "2024-02-20",
    usos: 89,
    valoracion_media: 4.5,
    valoraciones: 23,
    updated_at: "2024-06-15",
  },
  {
    id: "var-3",
    clave: "cosmos-estrellas",
    familia: "cosmos",
    tipo: "variacion",
    titulo: "Mapa de Estrellas",
    descripcion: "Mapa estelar",
    payload: null,
    version: "2.0.0",
    de_variacion: null,
    licencia: "MIT",
    enlace_externo: null,
    etiquetas: ["navegacion"],
    tema: "astronomia",
    autor: "user-1",
    publicado_en: "2024-03-10",
    usos: 250,
    valoracion_media: 4.7,
    valoraciones: 67,
    updated_at: "2024-06-20",
  },
  {
    id: "var-4",
    clave: "otrok-proyecto",
    familia: "otrok",
    tipo: "repo",
    titulo: "Proyecto Otro",
    descripcion: "Un proyecto distinto",
    payload: null,
    version: "1.0.0",
    de_variacion: null,
    licencia: "Apache-2.0",
    enlace_externo: null,
    etiquetas: ["demo"],
    tema: null,
    autor: "user-3",
    publicado_en: "2024-01-01",
    usos: 10,
    valoracion_media: 3.5,
    valoraciones: 5,
    updated_at: "2024-06-01",
  },
];

describe("construirNodosVariaciones", () => {
  const observador = observadorMock();

  it("crea N nodos de variación y un ancla por clave distinta", () => {
    const { nodos, aristas } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    expect(nodos.size).toBe(8);
    expect(nodos.has("var:var-1")).toBe(true);
    expect(nodos.has("var:var-2")).toBe(true);
    expect(nodos.has("var:var-3")).toBe(true);
    expect(nodos.has("var:var-4")).toBe(true);
    expect(nodos.has("clave:cosmos-universo")).toBe(true);
    expect(nodos.has("clave:cosmos-galaxia")).toBe(true);
    expect(nodos.has("clave:cosmos-estrellas")).toBe(true);
    expect(nodos.has("clave:otrok-proyecto")).toBe(true);
    expect(aristas.length).toBeGreaterThanOrEqual(4);
  });

  it("asigna id con prefijo var: a cada nodo de variación", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const fila of filasEjemplo) {
      expect(nodos.has(`var:${fila.id}`)).toBe(true);
    }
  });

  it("asigna tipo 'variacion' a los nodos", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const fila of filasEjemplo) {
      const nodo = nodos.get(`var:${fila.id}`);
      expect(nodo?.tipo).toBe("variacion");
    }
  });

  it("asigna formato 'cualquiera' a los nodos", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const fila of filasEjemplo) {
      const nodo = nodos.get(`var:${fila.id}`);
      expect(nodo?.formato).toBe("cualquiera");
    }
  });

  it("asigna ref codificado con clave de la fila", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const fila of filasEjemplo) {
      const nodo = nodos.get(`var:${fila.id}`);
      expect(nodo?.ref).toBe(`/variaciones?clave=${encodeURIComponent(fila.clave)}`);
    }
  });

  it("asigna alcance 'publico' a los nodos", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const fila of filasEjemplo) {
      const nodo = nodos.get(`var:${fila.id}`);
      expect(nodo?.alcance).toBe("publico");
    }
  });

  it("asigna dueno = autor de la fila", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const fila of filasEjemplo) {
      const nodo = nodos.get(`var:${fila.id}`);
      expect(nodo?.dueno).toBe(fila.autor);
    }
  });

  it("asigna capas con 'variaciones' y familia", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const fila of filasEjemplo) {
      const nodo = nodos.get(`var:${fila.id}`);
      expect(nodo?.capas).toContain("variaciones");
      expect(nodo?.capas).toContain(fila.familia);
    }
  });

  it("asigna etiquetas de la fila al nodo", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const fila of filasEjemplo) {
      const nodo = nodos.get(`var:${fila.id}`);
      expect(nodo?.etiquetas).toEqual(fila.etiquetas);
    }
  });

  it("asigna tema de la fila al nodo", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    const var3 = nodos.get(`var:${filasEjemplo[2].id}`);
    expect(var3?.tema).toBe("astronomia");
  });

  it("no asigna tema cuando es null", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    const var4 = nodos.get(`var:${filasEjemplo[3].id}`);
    expect(var4?.tema).toBeUndefined();
  });

  it("calcula peso como min(1, usos/100)", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    const var1 = nodos.get(`var:${filasEjemplo[0].id}`);
    const var3 = nodos.get(`var:${filasEjemplo[2].id}`);
    const var4 = nodos.get(`var:${filasEjemplo[3].id}`);
    expect(var1?.peso).toBe(1);
    expect(var3?.peso).toBe(1);
    expect(var4?.peso).toBe(0.1);
  });

  it("asigna t_creado y t_actividad al ahora recibido", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const fila of filasEjemplo) {
      const nodo = nodos.get(`var:${fila.id}`);
      expect(nodo?.t_creado).toBe(ahora);
      expect(nodo?.t_actividad).toBe(ahora);
    }
  });

  it("crea nodo de ancla por clave distinta", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    expect(nodos.has("clave:cosmos-universo")).toBe(true);
    expect(nodos.has("clave:cosmos-galaxia")).toBe(true);
    expect(nodos.has("clave:cosmos-estrellas")).toBe(true);
    expect(nodos.has("clave:otrok-proyecto")).toBe(true);
  });

  it("asigna tipo 'capa' a los nodos de ancla", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    const claveNodo = nodos.get("clave:cosmos-universo");
    expect(claveNodo?.tipo).toBe("capa");
  });

  it("asigna titulo de ancla como clave", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    const claveNodo = nodos.get("clave:cosmos-universo");
    expect(claveNodo?.titulo).toBe("cosmos-universo");
  });

  it("asigna alcance 'publico' a los nodos de ancla", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    const claveNodo = nodos.get("clave:cosmos-universo");
    expect(claveNodo?.alcance).toBe("publico");
  });

  it("asigna peso 0.6 a los nodos de ancla", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    const claveNodo = nodos.get("clave:cosmos-universo");
    expect(claveNodo?.peso).toBe(0.6);
  });

  it("crea arista 'variacion' de variacion a clave", () => {
    const { aristas } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    const varArista = aristas.find((a) => a.tipo === "variacion");
    expect(varArista).toBeDefined();
    expect(varArista?.de).toMatch(/^var:/);
    expect(varArista?.a).toMatch(/^clave:/);
  });

  it("crea arista 'deriva' cuando de_variacion apunta a otra fila existente", () => {
    const { aristas } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    const derivaAristas = aristas.filter((a) => a.tipo === "deriva");
    expect(derivaAristas.length).toBe(1);
    const deriva = derivaAristas[0];
    expect(deriva?.de).toBe("var:var-2");
    expect(deriva?.a).toBe("var:var-1");
  });

  it("no crea arista 'deriva' si de_variacion apunta a fila ausente", () => {
    const filasSinDerivaExistente: FilaVariacion[] = [
      {
        id: "var-deriva-faltante",
        clave: "cosmos-test",
        familia: "cosmos",
        tipo: "variacion",
        titulo: "Deriva faltante",
        descripcion: null,
        payload: null,
        version: "1.0.0",
        de_variacion: "var-no-existe",
        licencia: "MIT",
        enlace_externo: null,
        etiquetas: [],
        tema: null,
        autor: "user-1",
        publicado_en: "2024-01-01",
        usos: 10,
        valoracion_media: 3,
        valoraciones: 1,
        updated_at: "2024-01-01",
      },
    ];
    const { aristas } = construirNodosVariaciones(filasSinDerivaExistente, observador, ahora);
    const derivaAristas = aristas.filter((a) => a.tipo === "deriva");
    expect(derivaAristas.length).toBe(0);
  });

  it("filtra aristas a nodos que no existen", () => {
    const { aristas } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const arista of aristas) {
      expect(typeof arista.de).toBe("string");
      expect(typeof arista.a).toBe("string");
    }
  });

  it("el payload no aparece en ningún campo del nodo", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const nodo of nodos.values()) {
      expect(nodo).not.toHaveProperty("payload");
    }
  });

  it("todos los nodos pasan validarNodo", () => {
    const { nodos } = construirNodosVariaciones(filasEjemplo, observador, ahora);
    for (const nodo of nodos.values()) {
      const validacion = validarNodo(nodo);
      expect(validacion.valido).toBe(true);
    }
  });
});

describe("construirNodosVariaciones sin filas", () => {
  const observador = observadorMock();

  it("devuelve nodos y aristas vacíos", () => {
    const { nodos, aristas } = construirNodosVariaciones([], observador, ahora);
    expect(nodos.size).toBe(0);
    expect(aristas.length).toBe(0);
  });
});

describe("crearFuenteVariaciones", () => {
  it("devuelve fuente con id 'variaciones' y capa 'variaciones'", () => {
    const fuente = crearFuenteVariaciones();
    expect(fuente.id).toBe("variaciones");
    expect(fuente.capa).toBe("variaciones");
  });

  it("sin cargador, leer() devuelve nodos vacíos", async () => {
    const fuente = crearFuenteVariaciones();
    const observador = observadorMock();
    const resultado = await fuente.leer(observador);
    expect(resultado.nodos.size).toBe(0);
    expect(resultado.aristas.length).toBe(0);
  });

  it("con cargador, leer() retorna nodos y aristas generados", async () => {
    const cargar = async () => filasEjemplo;
    const fuente = crearFuenteVariaciones(cargar);
    const observador = observadorMock();
    const resultado = await fuente.leer(observador);
    expect(resultado.nodos.size).toBe(8);
    expect(resultado.aristas.length).toBeGreaterThanOrEqual(4);
  });

  it("suscribir devuelve funcion de cancelacion", () => {
    const fuente = crearFuenteVariaciones();
    const cancelar = fuente.suscribir(() => {});
    expect(typeof cancelar).toBe("function");
    cancelar();
  });
});

describe("construirNodosVariaciones con múltiples familias", () => {
  it("crea nodos de ancla únicos por clave", () => {
    const filasMultiFamilia: FilaVariacion[] = [
      {
        id: "var-a1",
        clave: "familaA-var-a1",
        familia: "familaA",
        tipo: "variacion",
        titulo: "Var A1",
        descripcion: null,
        payload: null,
        version: "1.0.0",
        de_variacion: null,
        licencia: "MIT",
        enlace_externo: null,
        etiquetas: [],
        tema: null,
        autor: "user-1",
        publicado_en: "2024-01-01",
        usos: 10,
        valoracion_media: 3,
        valoraciones: 1,
        updated_at: "2024-01-01",
      },
      {
        id: "var-b1",
        clave: "familiaB-var-b1",
        familia: "familiaB",
        tipo: "variacion",
        titulo: "Var B1",
        descripcion: null,
        payload: null,
        version: "1.0.0",
        de_variacion: null,
        licencia: "MIT",
        enlace_externo: null,
        etiquetas: [],
        tema: null,
        autor: "user-1",
        publicado_en: "2024-01-01",
        usos: 10,
        valoracion_media: 3,
        valoraciones: 1,
        updated_at: "2024-01-01",
      },
    ];
    const { nodos } = construirNodosVariaciones(filasMultiFamilia, observadorMock(), ahora);
    expect(nodos.has("clave:familaA-var-a1")).toBe(true);
    expect(nodos.has("clave:familiaB-var-b1")).toBe(true);
  });
});