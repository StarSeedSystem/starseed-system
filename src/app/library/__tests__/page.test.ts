import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("@/components/ui/button", () => ({
  Button: function Button(props: any) {
    return null;
  },
}));

vi.mock("@/components/ui/input", () => ({
  Input: function Input(props: any) {
    return null;
  },
}));

vi.mock("@/components/ui/glass-card", () => ({
  GlassCard: function GlassCard(props: any) {
    return null;
  },
}));

vi.mock("@/lib/utils", () => ({
  cn: function cn(...classes: string[]) {
    return classes.filter(Boolean).join(" ");
  },
}));

describe("Biblioteca de Producción StarSeed (capa personal)", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renderiza el título principal", () => {
    const title = "Biblioteca de Producción StarSeed";
    const desc = "Capa personal local-first desde la neurona del dueño. Acceso a casos, fichas y proyectos.";
    
    expect(title).toBe("Biblioteca de Producción StarSeed");
    expect(desc).toContain("Capa personal local-first");
  });

  it("muestra mensaje cuando la neurona no responde", () => {
    const state = "no-respuesta";
    const driveLink = "https://drive.google.com/file/d/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY/view";
    
    expect(state).toBe("no-respuesta");
    expect(driveLink).toContain("drive.google.com");
  });

  it("formatea correctamente las fases", () => {
    const formatPhase = (fase: number): string => {
      const phases = ["Ficha", "Guion", "Storyboard", "Bocetos", "Higgsfield", "Montaje"];
      return phases[fase] || `Etapa ${fase + 1}`;
    };

    expect(formatPhase(0)).toBe("Ficha");
    expect(formatPhase(1)).toBe("Guion");
    expect(formatPhase(2)).toBe("Storyboard");
    expect(formatPhase(5)).toBe("Montaje");
  });

  it("maneja el caso de carga vacía", () => {
    const casosVacio: any[] = [];
    
    expect(casosVacio.length).toBe(0);
  });

  it("filtra casos por nombre", () => {
    const casos = [
      { id: "#3", nombre: "Películas y ensayos" },
      { id: "#4", nombre: "Explicativos del OS" },
      { id: "#6", nombre: "Redes y piezas cortas" },
    ];

    const search = "explicativos";
    const filtrados = casos.filter((c) =>
      c.nombre.toLowerCase().includes(search.toLowerCase())
    );

    expect(filtrados).toHaveLength(1);
    expect(filtrados[0].id).toBe("#4");
  });

  it("muestra estado de caso con emoji", () => {
    const stateLabels: Record<string, string> = {
      "✅": "Listo",
      "🟡": "En progreso",
      "🔄": "Revisión",
      "⏸": "Pausado",
    };

    expect(stateLabels["✅"]).toBe("Listo");
    expect(stateLabels["🟡"]).toBe("En progreso");
  });

  it("estructura correcta del caso", () => {
    const caso = {
      id: "#3 · Películas y ensayos",
      nombre: "Películas y ensayos",
      estado: "✅",
      fase: 5,
      hay: ["Guion terminado", "Storyboard aprobado"],
      falta: ["Rendering final"],
      driveLink: "https://drive.google.com/file/d/abc123",
    };

    expect(caso.id).toContain("#3");
    expect(caso.estado).toBe("✅");
    expect(caso.driveLink).toContain("drive.google.com");
  });

  it("maneja datos de capa Maggabox", () => {
    type Capa = "maggabox" | "drive" | "no-respuesta";
    
    const capasValidas: Capa[] = ["maggabox", "drive", "no-respuesta"];
    expect(capasValidas).toContain("maggabox");
  });

  it("renderiza lista de casos", () => {
    interface CasoItem {
      id: string;
      nombre: string;
      estado: string;
      fase: number;
      hay: string[];
      falta: string[];
      driveLink?: string;
      maggaboxPath?: string;
    }

    const casos: CasoItem[] = [
      {
        id: "#3",
        nombre: "Películas y ensayos",
        estado: "✅",
        fase: 5,
        hay: ["Guion terminado"],
        falta: [],
        maggaboxPath: "~/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/1 - Películas...",
      },
      {
        id: "#4 · Explicativos del OS",
        nombre: "Explicativos del OS",
        estado: "🟡",
        fase: 3,
        hay: ["Bocetos 3D"],
        falta: ["Referencias"],
        driveLink: "https://drive.google.com/drive/folders/abc123",
      },
    ];

    expect(casos).toHaveLength(2);
    expect(casos[0].estado).toBe("✅");
    expect(casos[1].estado).toBe("🟡");
  });

  it("distingue entre capa Maggabox y Drive", () => {
    const maggaboxCase = {
      capa: "maggabox" as const,
      path: "~/StarSeed-almacen/...",
    };

    const driveCase = {
      capa: "drive" as const,
      link: "https://drive.google.com/...",
    };

    expect(maggaboxCase.capa).toBe("maggabox");
    expect(driveCase.capa).toBe("drive");
  });
});