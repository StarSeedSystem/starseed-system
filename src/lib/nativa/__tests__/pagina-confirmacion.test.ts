import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

const CLAVE_CONFIRMACION = "ss:pagina-confirmada-build";

interface EstadoConfirmacion {
  build: string;
  confirmada: boolean;
}

// Mock sessionStorage para entornos node
const sessionStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();

global.sessionStorage = sessionStorageMock as any;

function leerEstadoConfirmacion(): EstadoConfirmacion | null {
  try {
    const v = sessionStorage.getItem(CLAVE_CONFIRMACION);
    if (!v) return null;
    const parsed = JSON.parse(v);
    if (parsed.build && typeof parsed.confirmada === "boolean") {
      return parsed;
    }
  } catch {
    /* */
  }
  return null;
}

function guardarEstadoConfirmacion(build: string, confirmada: boolean) {
  try {
    sessionStorage.setItem(CLAVE_CONFIRMACION, JSON.stringify({ build, confirmada }));
  } catch {
    /* */
  }
}

describe("CAP1125C · confirmación de página tras relevo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.removeItem(CLAVE_CONFIRMACION);
  });

  it("leerEstadoConfirmacion/guardarEstadoConfirmacion: manejan el almacén correctamente", () => {
    // Guardar
    guardarEstadoConfirmacion("buildXYZ", true);

    // Leer
    const leido = leerEstadoConfirmacion();
    expect(leido).toEqual({ build: "buildXYZ", confirmada: true });

    // Sobrescribir con false
    guardarEstadoConfirmacion("buildABC", false);
    const leido2 = leerEstadoConfirmacion();
    expect(leido2).toEqual({ build: "buildABC", confirmada: false });
  });

  it("leerEstadoConfirmacion: devuelve null si no hay datos", () => {
    const leido = leerEstadoConfirmacion();
    expect(leido).toBeNull();
  });

  it("guardarEstadoConfirmacion: maneja datos inválidos al leer", () => {
    // Guardar datos inválidos
    sessionStorage.setItem(CLAVE_CONFIRMACION, "no-json");

    const leido = leerEstadoConfirmacion();
    expect(leido).toBeNull();
  });

  it("leerEstadoConfirmacion: ignora estructura inválida", () => {
    // Guardar estructura inválida
    sessionStorage.setItem(CLAVE_CONFIRMACION, JSON.stringify({ build: 123, confirmada: "yes" }));

    const leido = leerEstadoConfirmacion();
    expect(leido).toBeNull();
  });

  it("leerEstadoConfirmacion: ignora build vacío", () => {
    sessionStorage.setItem(CLAVE_CONFIRMACION, JSON.stringify({ build: "", confirmada: true }));

    const leido = leerEstadoConfirmacion();
    expect(leido).toBeNull();
  });
});