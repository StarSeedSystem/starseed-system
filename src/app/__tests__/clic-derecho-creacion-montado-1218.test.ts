/** @vitest-environment node */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const APP_GLOBALS = join(process.cwd(), "src", "app", "(app)", "app-globals.tsx");

describe("ClicDerechoCreacion montado en app-globals.tsx (CRE1218c §4.3)", () => {
  it("importa ClicDerechoCreacion desde @/components/creacion/clic-derecho-creacion con next/dynamic", () => {
    const code = readFileSync(APP_GLOBALS, "utf8");
    expect(code).toMatch(
      /const\s+ClicDerechoCreacion\s*=\s*dynamic\s*\(\s*\(\s*\)\s*=>\s*import\s*\(\s*["']@\/components\/creacion\/clic-derecho-creacion["']\s*\)\s*\.\s*then\s*\(\s*\(m\)\s*=>\s*m\.ClicDerechoCreacion\s*\)/,
    );
  });

  it("usa ssr: false en la importación dinámica", () => {
    const code = readFileSync(APP_GLOBALS, "utf8");
    expect(code).toMatch(
      /const\s+ClicDerechoCreacion\s*=\s*dynamic\s*\([\s\S]*?ssr\s*:\s*false[\s\S]*?\)/,
    );
  });

  it("monta ClicDerechoCreacion una sola vez en AppGlobals", () => {
    const code = readFileSync(APP_GLOBALS, "utf8");
    const matches = code.match(/<ClicDerechoCreacion\s*\/>/g);
    expect(matches).toHaveLength(1);
  });

  it("ClicDerechoCreacion está junto a ClicDerechoGlobal en el JSX", () => {
    const code = readFileSync(APP_GLOBALS, "utf8");
    const globalIdx = code.indexOf("<ClicDerechoGlobal />");
    const creacionIdx = code.indexOf("<ClicDerechoCreacion />");
    expect(globalIdx).toBeGreaterThan(-1);
    expect(creacionIdx).toBeGreaterThan(-1);
    expect(creacionIdx).toBeGreaterThan(globalIdx);
  });
});

/** @vitest-environment jsdom */
import { describe as d, it as i, expect as e, vi } from "vitest";
import { entradasCreacion } from "../../components/creacion/clic-derecho-creacion";
import { verificarPropiedad } from "@/lib/creacion/propiedad";
import type { ContextoMenuTexto } from "@/components/traduccion/menu-texto";

vi.mock("@/lib/creacion/propiedad", () => ({
  verificarPropiedad: vi.fn(),
}));

function ctx(opciones: { seleccion?: string; objetivo?: Element | null; paginaTraducida?: boolean; editable?: boolean }): ContextoMenuTexto {
  return {
    seleccion: opciones.seleccion ?? "",
    objetivo: opciones.objetivo ?? null,
    paginaTraducida: opciones.paginaTraducida ?? false,
    editable: opciones.editable ?? false,
  };
}

d("entradasCreacion (pura)", () => {
  i("debe retornar la entrada de edición si es dueño", () => {
    (verificarPropiedad as any).mockReturnValue({ puedeEditar: true, claveVariacion: null });
    const acciones = { cuentaId: () => "test-user", editar: vi.fn(), alternativa: vi.fn() };
    const entradas = entradasCreacion(acciones);
    const entradaEditar = entradas.find((entrada) => entrada.id === "creacion-editar");
    e(entradaEditar!.visible!(ctx({}))).toBe(true);
  });

  i("debe retornar las entradas de alternativa si no es dueño", () => {
    (verificarPropiedad as any).mockReturnValue({ puedeEditar: false, claveVariacion: "test-clave" });
    const acciones = { cuentaId: () => "test-user", editar: vi.fn(), alternativa: vi.fn() };
    const entradas = entradasCreacion(acciones);
    const entradaPrivada = entradas.find((entrada) => entrada.id === "creacion-alternativa-privada");
    const entradaPublica = entradas.find((entrada) => entrada.id === "creacion-alternativa-publica");
    e(entradaPrivada!.visible!(ctx({}))).toBe(true);
    e(entradaPublica!.visible!(ctx({}))).toBe(true);
  });
});
