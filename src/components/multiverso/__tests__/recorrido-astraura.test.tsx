import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("next/dynamic", () => ({
  default: (loader: () => Promise<any>) => {
    const Component = ({ grafo, ...props }: any) => (
      <div data-testid="escena-ramas" className="h-full w-full" {...props}>
        {grafo?.nodos?.size ? `Nodos: ${grafo.nodos.size}` : "Sin nodos"}
      </div>
    );
    return Component;
  },
}));

import {
  generarRecorridoBase,
  enriquecerRecorridoConIA,
  interpolarTexto,
  obtenerNodoRepresentativo,
  obtenerVecinos,
  obtenerTiposArista,
  calcularPosicionCamara,
  duracionRecorrido,
  obtenerPasosPorTipo,
  type RecorridoCompleto,
  type PasoRecorrido,
  type ContextoRecorrido,
} from "../recorrido-astraura.pure";
import { crearGrafo, anadirNodo, anadirArista, type Grafo4D, type Nodo } from "@/lib/ramas4d/modelo";
import RecorridoAstraura from "../recorrido-astraura";

function nodo(id: string, overrides: Partial<Nodo> = {}): Nodo {
  return {
    id,
    tipo: "cerebro",
    titulo: id,
    formato: "texto",
    ref: `/x/${id}`,
    alcance: "publico",
    dueno: "yo",
    capas: ["test"],
    t_creado: 1000,
    t_actividad: 2000,
    peso: 1,
    etiquetas: [],
    ...overrides,
  };
}

function grafoConNodos(): Grafo4D {
  const g = crearGrafo();
  anadirNodo(g, nodo("n1", { peso: 1.0, titulo: "Neurona Central" }));
  anadirNodo(g, nodo("n2", { peso: 0.8, titulo: "Neurona Vecina" }));
  anadirNodo(g, nodo("n3", { peso: 0.6, titulo: "Neurona Lejana" }));
  anadirArista(g, { de: "n1", a: "n2", tipo: "contiene", t: 1, intensidad: 0.9 });
  anadirArista(g, { de: "n1", a: "n3", tipo: "senal", t: 1, intensidad: 0.5 });
  anadirArista(g, { de: "n2", a: "n3", tipo: "deriva", t: 1, intensidad: 0.3 });
  return g;
}

describe("recorrido-astraura.pure.ts — lógica pura", () => {
  describe("interpolarTexto", () => {
    it("reemplaza placeholders simples", () => {
      expect(interpolarTexto("Hola {nombre}", { nombre: "Mundo" })).toBe("Hola Mundo");
    });

    it("mantiene placeholders sin valor", () => {
      expect(interpolarTexto("Hola {nombre}", {})).toBe("Hola {nombre}");
    });

    it("maneja múltiples placeholders", () => {
      expect(interpolarTexto("{a} y {b}", { a: "1", b: "2" })).toBe("1 y 2");
    });
  });

  describe("obtenerNodoRepresentativo", () => {
    it("devuelve el nodo con mayor peso", () => {
      const g = grafoConNodos();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "es" };
      expect(obtenerNodoRepresentativo(g, "yo")).toBe("n1");
    });

    it("devuelve null si no hay nodos", () => {
      const g = crearGrafo();
      expect(obtenerNodoRepresentativo(g, "yo")).toBeNull();
    });

    it("devuelve null en perspectiva universo", () => {
      const g = grafoConNodos();
      expect(obtenerNodoRepresentativo(g, "universo")).toBeNull();
    });
  });

  describe("obtenerVecinos", () => {
    it("devuelve vecinos directos hasta el límite", () => {
      const g = grafoConNodos();
      expect(obtenerVecinos(g, "n1", 5)).toEqual(["n2", "n3"]);
    });

    it("respeta el límite max", () => {
      const g = grafoConNodos();
      expect(obtenerVecinos(g, "n1", 1)).toHaveLength(1);
    });

    it("devuelve array vacío para nodo inexistente", () => {
      const g = grafoConNodos();
      expect(obtenerVecinos(g, "inexistente")).toEqual([]);
    });
  });

  describe("obtenerTiposArista", () => {
    it("devuelve tipos únicos de aristas conectadas al nodo", () => {
      const g = grafoConNodos();
      expect(obtenerTiposArista(g, "n1").sort()).toEqual(["contiene", "senal"]);
    });
  });

  describe("generarRecorridoBase", () => {
    it("genera un recorrido con 6 pasos estándar", () => {
      const g = grafoConNodos();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "es" };
      const recorrido = generarRecorridoBase(ctx);

      expect(recorrido.pasos).toHaveLength(6);
      expect(recorrido.pasos.map((p) => p.tipo)).toEqual([
        "introduccion",
        "acercamiento",
        "detalle",
        "contexto",
        "conexiones",
        "cierre",
      ]);
    });

    it("incluye textos base en español", () => {
      const g = grafoConNodos();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "es" };
      const recorrido = generarRecorridoBase(ctx);

      expect(recorrido.pasos[0].texto).toContain("Bienvenido");
      expect(recorrido.pasos[5].texto).toContain("recorrido esta galaxia");
    });

    it("incluye textos base en inglés", () => {
      const g = grafoConNodos();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "en" };
      const recorrido = generarRecorridoBase(ctx);

      expect(recorrido.pasos[0].texto).toContain("Welcome");
      expect(recorrido.pasos[5].texto).toContain("toured this galaxy");
    });

    it("devuelve recorrido vacío si no hay nodos", () => {
      const g = crearGrafo();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "es" };
      const recorrido = generarRecorridoBase(ctx);

      expect(recorrido.pasos).toHaveLength(0);
      expect(recorrido.duracionTotalMs).toBe(0);
    });

    it("calcula duración total correctamente", () => {
      const g = grafoConNodos();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "es" };
      const recorrido = generarRecorridoBase(ctx);

      const suma = recorrido.pasos.reduce((s, p) => s + p.duracionMs, 0);
      expect(recorrido.duracionTotalMs).toBe(suma);
    });
  });

  describe("enriquecerRecorridoConIA", () => {
    it("devuelve el mismo recorrido si no hay generador", async () => {
      const g = grafoConNodos();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "es" };
      const base = generarRecorridoBase(ctx);

      const resultado = await enriquecerRecorridoConIA(base, null, ctx);

      expect(resultado).toEqual(base);
      expect(resultado.pasos.every((p) => p.textoGenerado === false)).toBe(true);
    });

    it("marca pasos como generados cuando la IA responde", async () => {
      const g = grafoConNodos();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "es" };
      const base = generarRecorridoBase(ctx);

      const generador = vi.fn().mockResolvedValue("Texto generado por IA");

      const resultado = await enriquecerRecorridoConIA(base, generador, ctx);

      expect(generador).toHaveBeenCalledTimes(base.pasos.length);
      expect(resultado.pasos.every((p) => p.textoGenerado === true)).toBe(true);
      expect(resultado.pasos.every((p) => p.texto === "Texto generado por IA")).toBe(true);
    });

    it("mantiene texto base si la IA falla o devuelve vacío", async () => {
      const g = grafoConNodos();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "es" };
      const base = generarRecorridoBase(ctx);
      const textoOriginal = base.pasos[0].texto;

      const generador = vi.fn().mockRejectedValue(new Error("Fallo IA"));

      const resultado = await enriquecerRecorridoConIA(base, generador, ctx);

      expect(resultado.pasos[0].texto).toBe(textoOriginal);
      expect(resultado.pasos[0].textoGenerado).toBe(false);
    });
  });

  describe("calcularPosicionCamara", () => {
    it("devuelve posición interpolada entre radio inicial y final", () => {
      const g = grafoConNodos();
      const inicio = calcularPosicionCamara(g, "n1", 0, 5);
      const fin = calcularPosicionCamara(g, "n1", 4, 5);

      expect(inicio[0]).toBeGreaterThan(fin[0]);
      expect(fin[0]).toBeCloseTo(5, 0);
    });

    it("devuelve null para nodo inexistente", () => {
      const g = grafoConNodos();
      expect(calcularPosicionCamara(g, "inexistente", 0, 5)).toBeNull();
    });
  });

  describe("utilidades de recorrido", () => {
    it("duracionRecorrido suma duraciones de pasos", () => {
      const g = grafoConNodos();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "es" };
      const recorrido = generarRecorridoBase(ctx);

      expect(duracionRecorrido(recorrido)).toBe(recorrido.duracionTotalMs);
    });

    it("obtenerPasosPorTipo filtra por tipo", () => {
      const g = grafoConNodos();
      const ctx: ContextoRecorrido = { grafo: g, perspectiva: "yo", idioma: "es" };
      const recorrido = generarRecorridoBase(ctx);

      const detalle = obtenerPasosPorTipo(recorrido, "detalle");
      expect(detalle).toHaveLength(1);
      expect(detalle[0].tipo).toBe("detalle");
    });
  });
});

describe("RecorridoAstraura — componente React", () => {
  const grafo = grafoConNodos();

  it("muestra estado de carga inicialmente", () => {
    render(<RecorridoAstraura grafo={grafo} />);
    expect(screen.getByText(/Preparando el recorrido/i)).toBeInTheDocument();
  });

  it("renderiza controles del recorrido tras cargar", async () => {
    render(<RecorridoAstraura grafo={grafo} />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Reproducir|Play/i })).toBeInTheDocument();
    });
  });

  it("muestra pasos como botones navegables", async () => {
    render(<RecorridoAstraura grafo={grafo} />);

    await waitFor(() => {
      const botones = screen.getAllByRole("tab");
      expect(botones.length).toBe(6);
    });
  });

  it("avanza al siguiente paso al hacer clic", async () => {
    const user = userEvent.setup();
    render(<RecorridoAstraura grafo={grafo} />);

    await waitFor(() => {
      expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("1");
    });

    await user.click(screen.getByRole("button", { name: /Siguiente|Next/i }));

    await waitFor(() => {
      expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("2");
    });
  });

  it("reinicia el recorrido al hacer clic en reiniciar", async () => {
    const user = userEvent.setup();
    render(<RecorridoAstraura grafo={grafo} />);

    await waitFor(() => {
      expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("1");
    });

    await user.click(screen.getByRole("button", { name: /Siguiente|Next/i }));
    await user.click(screen.getByRole("button", { name: /Siguiente|Next/i }));

    await waitFor(() => {
      expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("3");
    });

    await user.click(screen.getByRole("button", { name: /Reiniciar|Restart/i }));

    await waitFor(() => {
      expect(screen.getByRole("tab", { selected: true })).toHaveTextContent("1");
    });
  });

  it("alterna reproducción al hacer clic en play/pause", async () => {
    const user = userEvent.setup();
    render(<RecorridoAstraura grafo={grafo} />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Reproducir|Play/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Reproducir|Play/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Pausar|Pause/i })).toBeInTheDocument();
    });
  });

  it("muestra texto del paso actual en el overlay", async () => {
    render(<RecorridoAstraura grafo={grafo} />);

    await waitFor(() => {
      expect(screen.getByText(/Bienvenido a esta galaxia/i)).toBeInTheDocument();
    });
  });

  it("llama onCambiarNodo al cambiar de paso", async () => {
    const onCambiarNodo = vi.fn();
    const user = userEvent.setup();
    render(<RecorridoAstraura grafo={grafo} onCambiarNodo={onCambiarNodo} />);

    await waitFor(() => {
      expect(screen.getByRole("tab", { selected: true })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Siguiente|Next/i }));

    await waitFor(() => {
      expect(onCambiarNodo).toHaveBeenCalledWith("n1");
    });
  });

  it("soporta idioma inglés", async () => {
    render(<RecorridoAstraura grafo={grafo} idioma="en" />);

    await waitFor(() => {
      expect(screen.getByText(/Welcome to this galaxy/i)).toBeInTheDocument();
    });
  });

  it("muestra estado vacío cuando no hay nodos", () => {
    const g = crearGrafo();
    render(<RecorridoAstraura grafo={g} />);

    expect(screen.getByText(/No hay contenido para recorrer/i)).toBeInTheDocument();
  });
});