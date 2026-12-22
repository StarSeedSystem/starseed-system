/**
 * Pruebas del historial del portapapeles (Ola 1217b).
 * Cubre: esSeguro, agregarCopia, fijarCopia, borrarCopia, borrarTodo,
 * pausar/reanudar/estaPausado, cargarPortapapeles/guardarPortapapeles.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  PORTAPAPELES_STORAGE_KEY,
  MAXIMO_ELEMENTOS,
  CLAVE_SEGURA_PREFIXES,
  TOKEN_REGEX,
  agregarCopia,
  obtenerHistorial,
  fijarCopia,
  borrarCopia,
  borrarTodo,
  pausar,
  reanudar,
  estaPausado,
  esSeguro,
  cargarPortapapeles,
  guardarPortapapeles,
  getDefaultEstado,
  type EstadoPortapapeles,
} from "../portapapeles";

vi.mock("@/lib/safe-storage", () => ({
  safeGet: vi.fn(),
  safeSet: vi.fn(),
  safeRemove: vi.fn(),
}));

import { safeGet, safeSet, safeRemove } from "@/lib/safe-storage";

/* ------------------------------------------------------------------ */
/*  Constantes                                                         */
/* ------------------------------------------------------------------ */

describe("constantes del portapapeles", () => {
  it("MAXIMO_ELEMENTOS es un número positivo razonable", () => {
    expect(MAXIMO_ELEMENTOS).toBeGreaterThan(0);
    expect(MAXIMO_ELEMENTOS).toBe(50);
  });

  it("CLAVE_SEGURA_PREFIXES contiene prefijos esperados", () => {
    expect(CLAVE_SEGURA_PREFIXES).toContain("pk_");
    expect(CLAVE_SEGURA_PREFIXES).toContain("sk_");
    expect(CLAVE_SEGURA_PREFIXES).toContain("api_");
    expect(CLAVE_SEGURA_PREFIXES).toContain("password_");
  });

  it("TOKEN_REGEX coincide con tokens largos base64", () => {
    expect(TOKEN_REGEX.test("YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXoxMjM0NTY3ODkw")).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/*  esSeguro                                                           */
/* ------------------------------------------------------------------ */

describe("esSeguro", () => {
  it("devuelve true para texto con prefijo de clave segura", () => {
    expect(esSeguro("pk_live_abc123")).toBe(true);
    expect(esSeguro("sk_test_xyz")).toBe(true);
    expect(esSeguro("api_key_123")).toBe(true);
    expect(esSeguro("secret_token")).toBe(true);
    expect(esSeguro("password_1234")).toBe(true);
  });

  it("devuelve true para JWT", () => {
    const jwt = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjM0NTY3ODkwIn0", "dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U"].join(".");
    expect(esSeguro(jwt)).toBe(true);
  });

  it("devuelve true para cadena larga de hex sin espacios", () => {
    expect(esSeguro("a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4")).toBe(true);
    expect(esSeguro("00112233445566778899aabbccddeeff")).toBe(true);
  });

  it("devuelve false para texto normal", () => {
    expect(esSeguro("Hola mundo")).toBe(false);
    expect(esSeguro("mi correo es test@ejemplo.com")).toBe(false);
    expect(esSeguro("")).toBe(false);
    expect(esSeguro("  ")).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/*  agregarCopia                                                       */
/* ------------------------------------------------------------------ */

describe("agregarCopia", () => {
  const estadoBase: EstadoPortapapeles = getDefaultEstado();

  it("añade una copia al inicio del historial", () => {
    const r = agregarCopia(estadoBase, "texto de prueba");
    expect(r.historial).toHaveLength(1);
    expect(r.historial[0].texto).toBe("texto de prueba");
  });

  it("excluye copias seguras", () => {
    const r = agregarCopia(estadoBase, "pk_live_abc123");
    expect(r.historial).toHaveLength(0);
  });

  it("recorta al añadir cuando se supera el límite", () => {
    let estado = getDefaultEstado();
    for (let i = 0; i < MAXIMO_ELEMENTOS + 5; i++) {
      estado = agregarCopia(estado, `item-${i}`);
    }
    expect(estado.historial).toHaveLength(MAXIMO_ELEMENTOS);
  });

  it("asigna timestamp y id únicos", () => {
    const r = agregarCopia(estadoBase, "texto unico");
    expect(r.historial[0].id).toMatch(/^[0-9]+-[a-z0-9]+$/);
    expect(typeof r.historial[0].timestamp).toBe("number");
  });

  it("mantiene las fijadas al recortar", () => {
    let estado = getDefaultEstado();
    for (let i = 0; i < MAXIMO_ELEMENTOS; i++) {
      estado = agregarCopia(estado, `item-${i}`);
    }
    // Fijar la primera (que ahora es la más antigua)
    const idMasAntigua = estado.historial[estado.historial.length - 1].id;
    estado = fijarCopia(estado, idMasAntigua);
    // Añadir una más, debería recortar pero mantener la fijada
    estado = agregarCopia(estado, "nuevo-item");
    expect(estado.historial).toHaveLength(MAXIMO_ELEMENTOS);
    expect(estado.historial.some((c) => c.id === idMasAntigua && c.fijada)).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/*  obtenerHistorial                                                   */
/* ------------------------------------------------------------------ */

describe("obtenerHistorial", () => {
  it("devuelve el historial ordenado (más reciente primero)", () => {
    let estado = agregarCopia(getDefaultEstado(), "primero");
    estado = agregarCopia(estado, "segundo");
    const historial = obtenerHistorial(estado);
    expect(historial[0].texto).toBe("segundo");
    expect(historial[1].texto).toBe("primero");
  });

  it("devuelve array vacío cuando no hay copias", () => {
    const historial = obtenerHistorial(getDefaultEstado());
    expect(historial).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/*  fijarCopia                                                         */
/* ------------------------------------------------------------------ */

describe("fijarCopia", () => {
  it("fija una copia por id", () => {
    let estado = agregarCopia(getDefaultEstado(), "fijar esto");
    const id = estado.historial[0].id;
    estado = fijarCopia(estado, id);
    expect(estado.historial[0].fijada).toBe(true);
  });

  it("no hace nada si el id no existe", () => {
    const estado = getDefaultEstado();
    const r = fijarCopia(estado, "no-existe");
    expect(r).toBe(estado);
  });
});

/* ------------------------------------------------------------------ */
/*  borrarCopia                                                        */
/* ------------------------------------------------------------------ */

describe("borrarCopia", () => {
  it("borra una copia por id", () => {
    let estado = agregarCopia(getDefaultEstado(), "borrar esto");
    const id = estado.historial[0].id;
    estado = borrarCopia(estado, id);
    expect(estado.historial).toHaveLength(0);
  });

  it("no hace nada si el id no existe", () => {
    const estado = getDefaultEstado();
    const r = borrarCopia(estado, "no-existe");
    expect(r).toBe(estado);
  });
});

/* ------------------------------------------------------------------ */
/*  borrarTodo                                                         */
/* ------------------------------------------------------------------ */

describe("borrarTodo", () => {
  it("vacía el historial", () => {
    let estado = agregarCopia(getDefaultEstado(), "item");
    estado = agregarCopia(estado, "item2");
    expect(estado.historial).toHaveLength(2);
    estado = borrarTodo(estado);
    expect(estado.historial).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/*  pausar / reanudar / estaPausado                                    */
/* ------------------------------------------------------------------ */

describe("pausar / reanudar / estaPausado", () => {
  it("pausa la captura", () => {
    const r = pausar(getDefaultEstado());
    expect(r.pausado).toBe(true);
  });

  it("reanuda la captura", () => {
    const r = reanudar(pausar(getDefaultEstado()));
    expect(r.pausado).toBe(false);
  });

  it("consulta si está pausado", () => {
    expect(estaPausado(getDefaultEstado())).toBe(false);
    expect(estaPausado(pausar(getDefaultEstado()))).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/*  cargarPortapapeles / guardarPortapapeles (mock de safe-storage)   */
/* ------------------------------------------------------------------ */

describe("cargarPortapapeles / guardarPortapapeles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("guarda y carga el estado correctamente", () => {
    const estado: EstadoPortapapeles = {
      historial: [{ id: "1", texto: "prueba", timestamp: Date.now(), fijada: false }],
      pausado: false,
    };

    (safeGet as ReturnType<typeof vi.fn>).mockReturnValue(JSON.stringify(estado));
    (safeSet as ReturnType<typeof vi.fn>).mockReturnValue(true);

    guardarPortapapeles(estado);
    expect(safeSet).toHaveBeenCalledWith(PORTAPAPELES_STORAGE_KEY, JSON.stringify(estado));

    const cargado = cargarPortapapeles();
    expect(safeGet).toHaveBeenCalledWith(PORTAPAPELES_STORAGE_KEY);
    expect(cargado.historial).toHaveLength(1);
    expect(cargado.historial[0].texto).toBe("prueba");
  });

  it("devuelve estado por defecto si no hay nada guardado", () => {
    (safeGet as ReturnType<typeof vi.fn>).mockReturnValue(null);

    const cargado = cargarPortapapeles();
    expect(safeGet).toHaveBeenCalledWith(PORTAPAPELES_STORAGE_KEY);
    expect(cargado.historial).toEqual([]);
    expect(cargado.pausado).toBe(false);
  });

  it("devuelve estado por defecto si el JSON es inválido", () => {
    (safeGet as ReturnType<typeof vi.fn>).mockReturnValue("no-es-json");

    const cargado = cargarPortapapeles();
    expect(cargado.historial).toEqual([]);
    expect(cargado.pausado).toBe(false);
  });

  it("devuelve estado por defecto si el estado cargado no es válido", () => {
    (safeGet as ReturnType<typeof vi.fn>).mockReturnValue(JSON.stringify({ historial: "no-array", pausado: false }));

    const cargado = cargarPortapapeles();
    expect(cargado.historial).toEqual([]);
    expect(cargado.pausado).toBe(false);
  });

  it("llama a safeSet al guardar", () => {
    const estado: EstadoPortapapeles = {
      historial: [{ id: "1", texto: "prueba", timestamp: Date.now(), fijada: false }],
      pausado: true,
    };

    (safeSet as ReturnType<typeof vi.fn>).mockReturnValue(true);

    guardarPortapapeles(estado);
    expect(safeSet).toHaveBeenCalledWith(PORTAPAPELES_STORAGE_KEY, JSON.stringify(estado));
  });

  it("no hace nada si window no está definido (SSR)", () => {
    // Simular entorno sin window
    const originalWindow = global.window;
    // @ts-ignore
    delete global.window;

    const estado: EstadoPortapapeles = {
      historial: [{ id: "1", texto: "prueba", timestamp: Date.now(), fijada: false }],
      pausado: false,
    };

    guardarPortapapeles(estado);
    expect(safeSet).not.toHaveBeenCalled();

    const cargado = cargarPortapapeles();
    expect(cargado.historial).toEqual([]);
    expect(cargado.pausado).toBe(false);

    // Restaurar window
    global.window = originalWindow;
  });
});
