/** @vitest-environment jsdom */
import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";
import { entradasCreacion } from "../../components/creacion/clic-derecho-creacion";
import { verificarPropiedad } from "@/lib/creacion/propiedad";

vi.mock("@/lib/creacion/propiedad", () => ({
  verificarPropiedad: vi.fn(),
}));

describe("ClicDerechoCreacion", () => {
  it("debe retornar la entrada de edición si es dueño", () => {
    (verificarPropiedad as any).mockReturnValue({ puedeEditar: true, claveVariacion: null });
    const acciones = { cuentaId: () => "test-user", editar: vi.fn(), alternativa: vi.fn() };
    const entradas = entradasCreacion(acciones);
    const entradaEditar = entradas.find((e) => e.id === "creacion-editar");
    expect(entradaEditar?.visible({ objetivo: null })).toBe(true);
  });

  it("debe retornar las entradas de alternativa si no es dueño", () => {
    (verificarPropiedad as any).mockReturnValue({ puedeEditar: false, claveVariacion: "test-clave" });
    const acciones = { cuentaId: () => "test-user", editar: vi.fn(), alternativa: vi.fn() };
    const entradas = entradasCreacion(acciones);
    const entradaPrivada = entradas.find((e) => e.id === "creacion-alternativa-privada");
    const entradaPublica = entradas.find((e) => e.id === "creacion-alternativa-publica");
    expect(entradaPrivada?.visible({ objetivo: null })).toBe(true);
    expect(entradaPublica?.visible({ objetivo: null })).toBe(true);
  });
});
