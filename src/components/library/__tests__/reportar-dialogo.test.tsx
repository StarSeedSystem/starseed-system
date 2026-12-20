import { describe, expect, it } from "vitest";
import {
  AVISO_PRIVADO,
  construirReporte,
  validarReporte,
  type BorradorReporte,
} from "../reportar-dialogo";

const base: BorradorReporte = {
  tipo: "fallo",
  version: "1.2.0",
  plataforma: "macOS",
  descripcion: "  Se cierra al abrir  ",
  pasos: "1. Abrir\n2. Tocar guardar",
  adjuntarRegistros: false,
};

describe("reportar-dialogo · formulario sin red", () => {
  it("el aviso dice que no se publica", () => {
    expect(AVISO_PRIVADO).toBe("Esto no se publica; lo reciben quienes mantienen esta versión");
  });

  it("rechaza descripción vacía o solo espacios", () => {
    expect(validarReporte({ ...base, descripcion: "   " })).toMatch(/descri/i);
    expect(validarReporte(base)).toBeNull();
  });

  it("rechaza si falta la versión", () => {
    expect(validarReporte({ ...base, version: "" })).toMatch(/versi/i);
  });

  it("construye la carga con registros desmarcados por defecto", () => {
    expect(construirReporte("app-1", base)).toEqual({
      paqueteId: "app-1",
      tipo: "fallo",
      version: "1.2.0",
      plataforma: "macOS",
      descripcion: "Se cierra al abrir",
      pasos: "1. Abrir\n2. Tocar guardar",
      adjuntarRegistros: false,
    });
  });

  it("solo adjunta registros si la persona lo marcó", () => {
    expect(construirReporte("a", { ...base, adjuntarRegistros: true }).adjuntarRegistros).toBe(true);
  });
});
