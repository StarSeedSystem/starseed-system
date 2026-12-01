import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProduccionStarSeedPanel } from "@/components/library/produccion-starseed-panel";

vi.mock("@/lib/capas-personales/produccion-starseed", () => {
  const mockCaso = {
    id: "caso-03",
    numero: 3,
    nombre: "Génesis del Símbolo — Película",
    categoria: "1-peliculas-ensayos",
    fase: 5,
    estado: "✅",
    siguientePaso: "Publicación programada",
    hay: ["Intro v4", "Banda sonora"],
    falta: ["Difusión"],
    historial: ["2026-10-25: Aprobado"],
    drive: { carpetaId: "1abc", url: "https://drive.google.com/drive/folders/1abc" },
    maggabox: { ruta: "produccion-starseed/1-peliculas/03-genesis" },
    higgsfield: { proyectoId: "hgf-03", carpetaId: "hgf-03/08-montaje" },
    ficha: { existe: true, url: "https://docs.google.com/doc/1" },
    guion: { existe: true, url: "https://docs.google.com/doc/2" },
    indice: { existe: true, url: "https://docs.google.com/doc/3" },
  };

  const mockCategorias = [
    {
      id: "1-peliculas-ensayos",
      label: "1 · Películas y ensayos",
      icon: "Film",
      descripcion: "Largometrajes y piezas de autor",
      proyectos: [{ id: "caso-03", numero: 3, nombre: "Génesis del Símbolo — Película", categoria: "1-peliculas-ensayos", casos: [mockCaso] }],
    },
    {
      id: "6-banco-ideas",
      label: "6 · Banco de ideas",
      icon: "Lightbulb",
      descripcion: "Ideas en bruto",
      proyectos: [],
    },
  ];

  const mockEtapas = [
    { id: "00-ficha-plan", label: "00 Ficha y plan", orden: 0 },
    { id: "01-guion", label: "01 Guion", orden: 1 },
    { id: "02-storyboard", label: "02 Storyboard", orden: 2 },
    { id: "03-plan-escenas", label: "03 Plan de escenas", orden: 3 },
    { id: "04-bocetos-blender", label: "04 Bocetos Blender", orden: 4 },
    { id: "05-referencias", label: "05 Referencias", orden: 5 },
    { id: "06-assets", label: "06 Assets", orden: 6 },
    { id: "07-higgsfield", label: "07 Higgsfield", orden: 7 },
    { id: "08-montaje-finales", label: "08 Montaje y finales", orden: 8 },
    { id: "09-publicacion-difusion", label: "09 Publicación y difusión", orden: 9 },
  ];

  return {
    getCapaProduccionIndex: () => ({
      version: "1.0.0",
      actualizado: new Date().toISOString(),
      categorias: mockCategorias,
      resumenCasos: [mockCaso],
    }),
    getCasosByCategoria: (cat: string) => (cat === "1-peliculas-ensayos" ? [mockCaso] : []),
    getAllCasos: () => [mockCaso],
    CATEGORIAS_PRODUCCION: mockCategorias.map(({ proyectos, ...rest }) => rest),
    getEtapasParaCategoria: () => mockEtapas,
    estadoOrden: (estado: string) => ({ "✅": 0, "🔄": 1, "🟡": 2, "⏸": 3, "en-desarrollo": 4 })[estado] ?? 4,
    faseLabel: (fase: number) => `Fase ${fase}/5`,
    barraFase: (fase: number) => "[█████]",
  };
});

vi.mock("@/lib/network/malla-neuronas", () => ({
  useMallaNeuronasEstado: () => ({
    misDispositivos: [],
    cercanas: [],
    loading: false,
  }),
}));

vi.mock("@/components/ui/button", () => ({
  Button: ({ children, onClick, disabled, variant, className, ...props }: any) => (
    <button onClick={onClick} disabled={disabled} className={className} {...props}>
      {children}
    </button>
  ),
}));

vi.mock("@/components/ui/glass-card", () => ({
  GlassCard: ({ children, className, ...props }: any) => (
    <div className={className} {...props}>{children}</div>
  ),
}));

vi.mock("@/components/ui/badge", () => ({
  Badge: ({ children, className, variant, ...props }: any) => (
    <span className={className} {...props}>{children}</span>
  ),
}));

describe("ProduccionStarSeedPanel", () => {
  it("renderiza el título y resumen en modo compacto", () => {
    render(<ProduccionStarSeedPanel compact />);
    expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText(/1 proyecto/)).toBeInTheDocument();
  });

  it("muestra las categorías en modo compacto", () => {
    render(<ProduccionStarSeedPanel compact />);
    expect(screen.getByText("1 · Películas y ensayos")).toBeInTheDocument();
    expect(screen.getByText("6 · Banco de ideas")).toBeInTheDocument();
  });

  it("muestra contadores de estado en modo compacto", () => {
    render(<ProduccionStarSeedPanel compact />);
    expect(screen.getByText("✅")).toBeInTheDocument();
  });

  it("llama onOpenFicha al hacer clic en botón Ficha", () => {
    const onOpenFicha = vi.fn();
    render(<ProduccionStarSeedPanel compact onOpenFicha={onOpenFicha} />);
    const botonFicha = screen.getByText("Ficha");
    fireEvent.click(botonFicha);
    expect(onOpenFicha).toHaveBeenCalled();
  });

  it("en modo expandido muestra barra de fase al expandir categoría", () => {
    render(<ProduccionStarSeedPanel compact={false} />);
    const catButton = screen.getByText("1 · Películas y ensayos");
    fireEvent.click(catButton);
    expect(screen.getByText("Fase 5/5")).toBeInTheDocument();
    expect(screen.getByText("[█████]")).toBeInTheDocument();
  });

  it("en modo expandido muestra botones de acción por caso", () => {
    render(<ProduccionStarSeedPanel compact={false} />);
    const catButton = screen.getByText("1 · Películas y ensayos");
    fireEvent.click(catButton);
    expect(screen.getByText("Ficha")).toBeInTheDocument();
    expect(screen.getByText("Drive")).toBeInTheDocument();
    expect(screen.getByText("Neurona")).toBeInTheDocument();
  });
});