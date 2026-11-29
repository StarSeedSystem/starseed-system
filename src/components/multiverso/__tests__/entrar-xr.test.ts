import { describe, it, expect, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("lucide-react", () => ({ Glasses: () => null }));
vi.mock("@/components/xr/shell/use-capacidades-xr", () => ({ useCapacidadesXR: vi.fn() }));
vi.mock("@/components/xr/shell/almacen-xr", () => ({ obtenerAlmacenXR: vi.fn() }));
vi.mock("@/components/vivo/espacial/use-sesion-xr", () => ({ mensajeErrorXR: (e: unknown) => String(e) }));

import type { CapacidadesXR } from "@/lib/xr/capacidades";
import type { ModoXR } from "@/lib/xr/tipos";
import {
  debeMostrarEntradaXR,
  descripcionEntradaXR,
  etiquetaEntradaXR,
  modosEntradaXR,
} from "../entrar-xr";

function caps(modos: ModoXR[]): CapacidadesXR {
  return {
    plataforma: "quest",
    visor: true,
    modos,
    recomendado: "vr-inmersivo",
    entradas: ["mandos"],
    funciones: [],
    ofrecerSesion: false,
    motivos: [],
    avisos: [],
  };
}

describe("entrar-xr · solo donde se puede", () => {
  it("lista solo los modos inmersivos y en orden estable", () => {
    expect(modosEntradaXR(caps(["2d", "3d-pantalla", "ar-mano", "vr-inmersivo", "ar-passthrough"]))).toEqual([
      "vr-inmersivo",
      "ar-passthrough",
      "ar-mano",
    ]);
    expect(modosEntradaXR(caps(["2d", "3d-pantalla"]))).toEqual([]);
  });

  it("no muestra botón mientras sondea ni cuando no hay ningún modo inmersivo", () => {
    expect(debeMostrarEntradaXR({ estado: "sondeando", modos: ["vr-inmersivo"] })).toBe(false);
    expect(debeMostrarEntradaXR({ estado: "listo", modos: [] })).toBe(false);
    expect(debeMostrarEntradaXR({ estado: "listo", modos: ["ar-mano"] })).toBe(true);
  });
});

describe("entrar-xr · textos del Multiverso", () => {
  it("cada modo tiene etiqueta y descripción propias, sin prometer de más", () => {
    expect(etiquetaEntradaXR("vr-inmersivo")).toBe("Entrar en VR");
    expect(etiquetaEntradaXR("ar-passthrough")).toBe("Entrar en AR");
    expect(etiquetaEntradaXR("ar-mano")).toContain("AR");
    for (const modo of ["vr-inmersivo", "ar-passthrough", "ar-mano"] as const) {
      expect(descripcionEntradaXR(modo)).toContain("Multiverso");
    }
  });
});
