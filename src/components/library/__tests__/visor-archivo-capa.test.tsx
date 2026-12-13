import { describe, it, expect, vi, beforeEach } from "vitest";
import { vistaPreviaDrive } from "../visor-archivo-capa";
import { render, screen, waitFor } from "@testing-library/react";
import { AppearanceProvider } from "@/context/appearance-context";
import { VisorArchivoCapa } from "../visor-archivo-capa";
import "@testing-library/jest-dom/vitest";

const renderWithProvider = (ui: React.ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

describe("vistaPreviaDrive", () => {
  it("extrae ID de archivo de Drive y devuelve URL de vista previa", () => {
    const enlace = "https://drive.google.com/file/d/1abc123/view?usp=sharing";
    expect(vistaPreviaDrive(enlace)).toBe("https://drive.google.com/file/d/1abc123/preview");
  });

  it("extrae ID de Google Doc y devuelve URL de vista previa", () => {
    const enlace = "https://docs.google.com/document/d/1doc456/edit";
    expect(vistaPreviaDrive(enlace)).toBe("https://docs.google.com/document/d/1doc456/preview");
  });

  it("devuelve null para enlaces de carpeta de Drive", () => {
    const enlace = "https://drive.google.com/drive/folders/1folder789";
    expect(vistaPreviaDrive(enlace)).toBeNull();
  });

  it("devuelve null para basura/URLs inválidas", () => {
    expect(vistaPreviaDrive("https://example.com/archivo.pdf")).toBeNull();
    expect(vistaPreviaDrive("no-es-url")).toBeNull();
    expect(vistaPreviaDrive("")).toBeNull();
  });

  it("maneja URLs con parámetros extra", () => {
    const enlace = "https://drive.google.com/file/d/1xyz789/view?usp=drive_link&resourcekey=xyz";
    expect(vistaPreviaDrive(enlace)).toBe("https://drive.google.com/file/d/1xyz789/preview");
  });
});

describe("VisorArchivoCapa", () => {
  const mockFetch = vi.fn();
  global.fetch = mockFetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renderiza <video> para archivo mp4", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        nombre: "video.mp4",
        tipo: "video",
        mime: "video/mp4",
        rawUrl: "https://example.com/video.mp4",
        contenido: "",
        ruta: "/video.mp4",
      }),
    });

    renderWithProvider(<VisorArchivoCapa ruta="/video.mp4" onCerrar={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByTestId("visor-cerrar")).toBeInTheDocument();
    });

    const video = screen.getByTestId("visor-video") as HTMLVideoElement;
    expect(video).toBeInTheDocument();
    expect(video.src).toBe("https://example.com/video.mp4");
  });

  it("renderiza markdown con react-markdown para archivo .md", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        nombre: "documento.md",
        tipo: "markdown",
        mime: "text/markdown",
        rawUrl: "https://example.com/documento.md",
        contenido: "# Título\n\nContenido **markdown**.",
        ruta: "/documento.md",
      }),
    });

    renderWithProvider(<VisorArchivoCapa ruta="/documento.md" onCerrar={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("Título")).toBeInTheDocument();
    });

    expect(screen.getByText(/markdown/)).toBeInTheDocument();
  });

  it("muestra botón 'Abrir en Drive' cuando hay driveLink", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        nombre: "archivo.pdf",
        tipo: "pdf",
        mime: "application/pdf",
        rawUrl: "https://example.com/archivo.pdf",
        contenido: "",
        ruta: "/archivo.pdf",
        driveLink: "https://drive.google.com/file/d/1abc123/view",
      }),
    });

    renderWithProvider(<VisorArchivoCapa ruta="/archivo.pdf" onCerrar={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("Abrir en Drive")).toBeInTheDocument();
    });
  });

  it("renderiza JSON formateado para archivo .json", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        nombre: "datos.json",
        tipo: "json",
        mime: "application/json",
        rawUrl: "https://example.com/datos.json",
        contenido: '{"clave": "valor", "num": 123}',
        ruta: "/datos.json",
      }),
    });

    renderWithProvider(<VisorArchivoCapa ruta="/datos.json" onCerrar={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/clave.*valor/)).toBeInTheDocument();
    });
  });
});