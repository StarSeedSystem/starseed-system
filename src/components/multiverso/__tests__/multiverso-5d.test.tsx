import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { SelectorPerspectiva, PERSPECTIVAS_DISPONIBLES, type PerspectivaRelativa } from "../perspectiva";
import { filtrarGrafoPorCapas, generarCapasDesdeGrafo, obtenerNodoCentral, alcanceParaPerspectiva } from "../utils";
import { capasUnicas, sistemasUnicos } from "@/lib/ramas4d/plantillas/todas";
import type { Grafo4D, Nodo, Arista } from "@/lib/ramas4d/modelo";
import type { ResultadoPlantilla } from "@/lib/ramas4d/plantillas/todas";
import { crearGrafo, anadirNodo, anadirArista } from "@/lib/ramas4d/modelo";

function crearGrafoPrueba(): Grafo4D {
  const grafo = crearGrafo();

  const nodos: Nodo[] = [
    {
      id: "neurona:yo",
      tipo: "neurona",
      titulo: "Mi neurona",
      formato: "enlace",
      ref: "/neurona/yo",
      alcance: "privado",
      dueno: "yo",
      capas: ["cerebros", "neurona"],
      t_creado: 1000,
      t_actividad: 1000,
      peso: 1.0,
      etiquetas: ["central"],
    },
    {
      id: "cerebro:principal",
      tipo: "cerebro",
      titulo: "Cerebro principal",
      formato: "enlace",
      ref: "/cerebro/principal",
      alcance: "privado",
      dueno: "yo",
      capas: ["cerebros", "cerebro"],
      t_creado: 1000,
      t_actividad: 1000,
      peso: 0.9,
      etiquetas: ["principal"],
    },
    {
      id: "carpeta:proyectos",
      tipo: "carpeta",
      titulo: "Proyectos",
      formato: "enlace",
      ref: "/cerebro/proyectos",
      alcance: "grupo",
      dueno: "yo",
      capas: ["cerebros", "carpeta"],
      t_creado: 1000,
      t_actividad: 1000,
      peso: 0.8,
      etiquetas: ["trabajo"],
    },
    {
      id: "edu:ruta-ts",
      tipo: "leccion",
      titulo: "TypeScript avanzado",
      formato: "enlace",
      ref: "/educacion/ts",
      alcance: "publico",
      dueno: "yo",
      capas: ["educacion", "ruta"],
      t_creado: 1000,
      t_actividad: 1000,
      peso: 0.85,
      etiquetas: ["educacion"],
    },
    {
      id: "crea:proyecto-web",
      tipo: "proyecto",
      titulo: "Web personal",
      formato: "enlace",
      ref: "/creacion/web",
      alcance: "comunidad",
      dueno: "yo",
      capas: ["creacion", "proyecto"],
      t_creado: 1000,
      t_actividad: 1000,
      peso: 0.9,
      etiquetas: ["creacion"],
    },
  ];

  for (const n of nodos) {
    anadirNodo(grafo, n);
  }

  anadirArista(grafo, { de: "neurona:yo", a: "cerebro:principal", tipo: "contiene", t: 1000, intensidad: 1 });
  anadirArista(grafo, { de: "cerebro:principal", a: "carpeta:proyectos", tipo: "contiene", t: 1000, intensidad: 1 });
  anadirArista(grafo, { de: "neurona:yo", a: "edu:ruta-ts", tipo: "usa", t: 1000, intensidad: 0.7 });
  anadirArista(grafo, { de: "neurona:yo", a: "crea:proyecto-web", tipo: "usa", t: 1000, intensidad: 0.8 });

  return grafo;
}

function crearPlantillasPrueba(): Record<string, ResultadoPlantilla | null> {
  return {
    educacion: null,
    cerebros: null,
    creacion: null,
    politica: null,
    cultura: null,
    ia: null,
    metagenesis: null,
  };
}

describe("SelectorPerspectiva", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("renderiza las cuatro perspectivas con sus iconos y títulos", () => {
    render(
      <SelectorPerspectiva valor="yo" alCambiar={vi.fn()} />,
    );

    expect(screen.getByRole("radio", { name: /yo/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /mi grupo/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /mi comunidad/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /una neurona/i })).toBeInTheDocument();
  });

  it("marca la perspectiva activa visualmente", () => {
    render(
      <SelectorPerspectiva valor="grupo" alCambiar={vi.fn()} />,
    );

    const activo = screen.getByRole("radio", { name: /mi grupo/i });
    expect(activo).toHaveAttribute("aria-checked", "true");
    expect(activo).toHaveClass("bg-primary");
  });

  it("llama al callback al cambiar de perspectiva", () => {
    const onChange = vi.fn();
    render(
      <SelectorPerspectiva valor="yo" alCambiar={onChange} />,
    );

    fireEvent.click(screen.getByRole("radio", { name: /mi comunidad/i }));
    expect(onChange).toHaveBeenCalledWith("comunidad");
  });

  it("muestra el id de neurona cuando la perspectiva es neurona y se proporciona", () => {
    render(
      <SelectorPerspectiva valor="neurona" alCambiar={vi.fn()} neuronaId="neurona:abc123" />,
    );

    expect(screen.getByText((content) => content.includes("neurona:abc1") && content.includes("…"))).toBeInTheDocument();
  });

  it("no muestra id de neurona en otras perspectivas", () => {
    render(
      <SelectorPerspectiva valor="yo" alCambiar={vi.fn()} neuronaId="neurona:abc123" />,
    );

    expect(screen.queryByText((content) => content.includes("neurona:"))).not.toBeInTheDocument();
  });
});

describe("PERSPECTIVAS_DISPONIBLES", () => {
  it("tiene exactamente 4 perspectivas con ids únicos", () => {
    expect(PERSPECTIVAS_DISPONIBLES).toHaveLength(4);
    const ids = PERSPECTIVAS_DISPONIBLES.map((p) => p.id);
    expect(new Set(ids).size).toBe(4);
  });

  it("cada perspectiva tiene título, descripción, icono y alcances", () => {
    for (const p of PERSPECTIVAS_DISPONIBLES) {
      expect(p.titulo).toBeTruthy();
      expect(p.descripcion).toBeTruthy();
      expect(p.icono).toBeTruthy();
      expect(Array.isArray(p.alcanceIncluido)).toBe(true);
      expect(p.alcanceIncluido.length).toBeGreaterThan(0);
    }
  });

  it("la perspectiva 'yo' solo incluye alcance privado", () => {
    const yo = PERSPECTIVAS_DISPONIBLES.find((p) => p.id === "yo");
    expect(yo?.alcanceIncluido).toEqual(["privado"]);
  });

  it("la perspectiva 'comunidad' incluye todos los alcances", () => {
    const comunidad = PERSPECTIVAS_DISPONIBLES.find((p) => p.id === "comunidad");
    expect(comunidad?.alcanceIncluido).toEqual(["privado", "contactos", "grupo", "comunidad", "publico"]);
  });
});

describe("filtrarGrafoPorCapas", () => {
  it("filtra nodos por capas activas y alcance permitido", () => {
    const grafo = crearGrafoPrueba();
    const capasActivas = new Set(["cerebros", "neurona"]);
    const alcancePermitido = ["privado"];

    const resultado = filtrarGrafoPorCapas(grafo, capasActivas, alcancePermitido);

    expect(resultado.nodos.has("neurona:yo")).toBe(true);
    expect(resultado.nodos.has("cerebro:principal")).toBe(true);
    expect(resultado.nodos.has("carpeta:proyectos")).toBe(false);
    expect(resultado.nodos.has("edu:ruta-ts")).toBe(false);
    expect(resultado.nodos.has("crea:proyecto-web")).toBe(false);
  });

  it("conserva aristas solo entre nodos que pasan el filtro", () => {
    const grafo = crearGrafoPrueba();
    const capasActivas = new Set(["cerebros", "neurona"]);
    const alcancePermitido = ["privado"];

    const resultado = filtrarGrafoPorCapas(grafo, capasActivas, alcancePermitido);

    const aristasValidas = resultado.aristas.filter(
      (a) => resultado.nodos.has(a.de) && resultado.nodos.has(a.a),
    );
    expect(aristasValidas.length).toBe(resultado.aristas.length);
    expect(resultado.aristas.some((a) => a.de === "neurona:yo" && a.a === "cerebro:principal")).toBe(true);
  });

  it("con capas vacías no devuelve ningún nodo", () => {
    const grafo = crearGrafoPrueba();
    const capasActivas = new Set<string>();
    const alcancePermitido = ["privado"];

    const resultado = filtrarGrafoPorCapas(grafo, capasActivas, alcancePermitido);

    expect(resultado.nodos.size).toBe(0);
    expect(resultado.aristas.length).toBe(0);
  });

  it("con todas las capas activas y alcance amplio devuelve todo", () => {
    const grafo = crearGrafoPrueba();
    const capasActivas = new Set(["cerebros", "neurona", "carpeta", "educacion", "ruta", "creacion", "proyecto"]);
    const alcancePermitido = ["privado", "contactos", "grupo", "comunidad", "publico"];

    const resultado = filtrarGrafoPorCapas(grafo, capasActivas, alcancePermitido);

    expect(resultado.nodos.size).toBe(grafo.nodos.size);
  });
});

describe("generarCapasDesdeGrafo", () => {
  it("extrae capas únicas del grafo y les asigna color y sistemas", () => {
    const grafo = crearGrafoPrueba();
    const plantillas = crearPlantillasPrueba();

    const capas = generarCapasDesdeGrafo(grafo, plantillas);

    expect(capas.length).toBeGreaterThan(0);
    const idsCapas = capas.map((c) => c.id).sort();
    expect(idsCapas).toEqual(["cerebros", "cerebro", "carpeta", "creacion", "educacion", "neurona", "proyecto", "ruta"]);

    for (const capa of capas) {
      expect(capa.titulo).toBeTruthy();
      expect(capa.color).toMatch(/^hsl\(/);
      expect(Array.isArray(capa.sistemas)).toBe(true);
      expect(typeof capa.activa).toBe("boolean");
    }
  });

  it("ordena las capas alfabéticamente", () => {
    const grafo = crearGrafoPrueba();
    const plantillas = crearPlantillasPrueba();

    const capas = generarCapasDesdeGrafo(grafo, plantillas);

    const ids = capas.map((c) => c.id);
    expect(ids).toEqual([...ids].sort());
  });
});

describe("obtenerNodoCentral", () => {
  it("devuelve la neurona indicada cuando la perspectiva es neurona", () => {
    const grafo = crearGrafoPrueba();
    const nodo = obtenerNodoCentral(grafo, "neurona", "neurona:yo");

    expect(nodo).not.toBeNull();
    expect(nodo?.id).toBe("neurona:yo");
  });

  it("devuelve el nodo con mayor peso efectivo cuando no hay neurona especificada", () => {
    const grafo = crearGrafoPrueba();
    const nodo = obtenerNodoCentral(grafo, "yo");

    expect(nodo).not.toBeNull();
    expect(nodo?.id).toBe("neurona:yo");
  });

  it("considera nodos raíz (sin aristas 'contiene' entrantes) con mayor peso", () => {
    const grafo = crearGrafo();

    anadirNodo(grafo, {
      id: "a", tipo: "neurona", titulo: "A", formato: "enlace", ref: "/a", alcance: "privado", dueno: "yo",
      capas: ["test"], t_creado: 1, t_actividad: 1, peso: 0.5, etiquetas: [],
    });
    anadirNodo(grafo, {
      id: "b", tipo: "neurona", titulo: "B", formato: "enlace", ref: "/b", alcance: "privado", dueno: "yo",
      capas: ["test"], t_creado: 1, t_actividad: 1, peso: 0.8, etiquetas: [],
    });
    anadirArista(grafo, { de: "a", a: "b", tipo: "contiene", t: 1, intensidad: 1 });

    const nodo = obtenerNodoCentral(grafo, "yo");
    expect(nodo?.id).toBe("a");
  });
});

describe("capasUnicas (desde todas.ts)", () => {
  it("devuelve array vacío cuando no hay plantillas", () => {
    const plantillas = crearPlantillasPrueba();
    const capas = capasUnicas(plantillas);
    expect(capas).toEqual([]);
  });
});

describe("sistemasUnicos (desde todas.ts)", () => {
  it("devuelve array vacío cuando no hay plantillas", () => {
    const plantillas = crearPlantillasPrueba();
    const sistemas = sistemasUnicos(plantillas);
    expect(sistemas).toEqual([]);
  });
});

describe("Integración: flujo completo de perspectiva y filtrado", () => {
  it("cambiar perspectiva cambia el alcance permitido y por tanto los nodos visibles", () => {
    const grafo = crearGrafoPrueba();
    const capasActivas = new Set(["cerebros", "neurona", "carpeta", "educacion", "ruta", "creacion", "proyecto"]);

    const alcanceYo = alcanceParaPerspectiva("yo");
    const alcanceComunidad = alcanceParaPerspectiva("comunidad");

    const resultadoYo = filtrarGrafoPorCapas(grafo, capasActivas, alcanceYo);
    const resultadoComunidad = filtrarGrafoPorCapas(grafo, capasActivas, alcanceComunidad);

    expect(resultadoYo.nodos.size).toBeLessThan(resultadoComunidad.nodos.size);
    expect(resultadoComunidad.nodos.has("crea:proyecto-web")).toBe(true);
    expect(resultadoYo.nodos.has("crea:proyecto-web")).toBe(false);
  });
});