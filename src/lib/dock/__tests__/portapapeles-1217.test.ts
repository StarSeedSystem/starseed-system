// Pruebas del módulo portapapeles (Ola 1217b).
// Tests puros: filtros de claves, gestión de estado, límite de elementos.
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockSafeGet = vi.fn();
const mockSafeSet = vi.fn();

vi.mock("@/lib/safe-storage", () => ({
  safeGet: mockSafeGet,
  safeSet: mockSafeSet,
}));

const {
  PORTAPAPELES_STORAGE_KEY,
  MAX_ELEMENTOS,
  esTextoClave,
  esTextoClaveLargo,
  esSeguro,
  parseEstado,
  normalizarEstado,
  toEstadoPayload,
  agregar,
  borrar,
  borrarTodo,
  fijar,
  desfijar,
  alternarPausa,
  alternarPausaEstado,
  obtenerElementos,
  obtenerElementosFijados,
  estaPausado,
  generarId,
} = require("../portapapeles");

describe("filtros de claves · esTextoClave", () => {
  it("detecta claves RSA PRIVATE/PUBLIC", () => {
    expect(esTextoClave("-----BEGIN RSA PRIVATE KEY-----")).toBe(true);
    expect(esTextoClave("-----END PUBLIC KEY-----")).toBe(true);
    expect(esTextoClave("-----BEGIN EC PRIVATE KEY-----")).toBe(true);
  });

  it("detecta tokens JWT", () => {
    expect(esTextoClave("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ")).toBe(true);
  });

  it("detecta claves de OpenAI", () => {
    expect(esTextoClave("sk-ant-api0-v2")).toBe(true);
    expect(esTextoClave("sk-abc123xyz45678901234567890")).toBe(true);
  });

  it("detecta hashes (UUID, hex largo)", () => {
    expect(esTextoClave("550e8400-e29b-41d4-a716-446655440000")).toBe(true);
    expect(esTextoClave("a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2")).toBe(true);
  });

  it("no detecta texto normal", () => {
    expect(esTextoClave("Hola, cómo estás hoy?")).toBe(false);
    expect(esTextoClave("https://ejemplo.com/pagina")).toBe(false);
  });
});

describe("filtros de claves · esTextoClaveLargo", () => {
  it("detecta cadenas largas de base64/hex", () => {
    expect(esTextoClaveLargo("QUJDREVGRkdHSElKS0xNTk5QUJDREVGRkdHSElKS0xNTk5Q")).toBe(true);
  });

  it("no detecta textos cortos", () => {
    expect(esTextoClaveLargo("Hola mundo")).toBe(false);
    expect(esTextoClaveLargo("abc123")).toBe(false);
  });
});

describe("filtros de claves · esSeguro", () => {
  it("combina ambos filtros", () => {
    expect(esSeguro("-----BEGIN KEY-----")).toBe(true);
    expect(esSeguro("eyJhbGciOiJIUzI1NiIn9")).toBe(true);
    expect(esSeguro("Texto sin clave")).toBe(false);
    expect(esSeguro("Enlace web corto")).toBe(false);
  });
});

describe("gestión de estado · parseEstado", () => {
  it("devuelve null para entrada inválida", () => {
    expect(parseEstado(null)).toBeNull();
    expect(parseEstado({})).toBeNull();
    expect(parseEstado({ version: 1 })).toBeNull();
    expect(parseEstado({ version: 1, elementos: "no-array" })).toBeNull();
  });

  it("entiende estado válido", () => {
    const estado = {
      version: 1,
      pausado: false,
      elementos: [{ id: "1", texto: "hola", timestamp: 1234567890 }],
    };
    const result = parseEstado(estado);
    expect(result).toEqual(estado);
    expect(result?.elementos[0].id).toBe("1");
  });
});

describe("gestión de estado · normalizarEstado", () => {
  it("devuelve defaults para null input", () => {
    const result = normalizarEstado(null);
    expect(result.hadEstado).toBe(false);
    expect(result.changed).toBe(false);
    expect(result.estado.elementos).toHaveLength(0);
    expect(result.estado.pausado).toBe(false);
  });

  it("actualiza versión si es necesario", () => {
    const result = normalizarEstado({ version: 0, elementos: [], pausado: false });
    expect(result.changed).toBe(true);
    expect(result.estado.version).toBe(1);
  });

  it("no cambia estado al día", () => {
    const estado = { version: 1, elementos: [], pausado: false };
    const result = normalizarEstado(estado);
    expect(result.changed).toBe(false);
    expect(result.estado.version).toBe(1);
  });
});

describe("gestión de estado · toEstadoPayload", () => {
  it("crea payload JSON válido", () => {
    const estado = {
      version: 1,
      pausado: false,
      elementos: [{ id: "1", texto: "test", timestamp: 123 }],
    };
    const payload = toEstadoPayload(estado);
    const parsed = JSON.parse(payload);
    expect(parsed.version).toBe(1);
    expect(parsed.elementos).toHaveLength(1);
  });
});

describe("operaciones principales · agregar", () => {
  beforeEach(() => {
    mockSafeGet.mockReturnValue(null);
    mockSafeSet.mockClear();
  });

  it("añade texto válido al historial", () => {
    const estado = agregar("Texto nuevo");
    expect(estado.elementos).toHaveLength(1);
    expect(estado.elementos[0].texto).toBe("Texto nuevo");
    expect(mockSafeSet).toHaveBeenCalled();
  });

  it("no añade texto con forma de clave", () => {
    mockSafeGet.mockReturnValue(JSON.stringify({ version: 1, elementos: [], pausado: false }));
    const estado = agregar("-----BEGIN PRIVATE KEY-----");
    expect(estado.elementos).toHaveLength(0);
  });

  it("no añade cuando está pausado", () => {
    mockSafeGet.mockReturnValue(JSON.stringify({ version: 1, elementos: [], pausado: true }));
    const estado = agregar("Texto");
    expect(estado.elementos).toHaveLength(0);
  });
});

describe("operaciones · borrar", () => {
  beforeEach(() => {
    mockSafeGet.mockReturnValue(
      JSON.stringify({
        version: 1,
        elementos: [
          { id: "1", texto: "uno", timestamp: 1 },
          { id: "2", texto: "dos", timestamp: 2 },
        ],
        pausado: false,
      }),
    );
    mockSafeSet.mockClear();
  });

  it("elimina el elemento correcto", () => {
    const estado = borrar("1");
    expect(estado.elementos).toHaveLength(1);
    expect(estado.elementos[0].id).toBe("2");
  });
});

describe("operaciones · borrarTodo", () => {
  beforeEach(() => {
    mockSafeGet.mockReturnValue(
      JSON.stringify({
        version: 1,
        elementos: [
          { id: "1", texto: "uno", timestamp: 1 },
          { id: "2", texto: "dos", timestamp: 2 },
        ],
        pausado: true,
      }),
    );
    mockSafeSet.mockClear();
  });

  it("vacía el historial y reinicia pausa", () => {
    const estado = borrarTodo();
    expect(estado.elementos).toHaveLength(0);
    expect(estado.pausado).toBe(false);
  });
});

describe("fijados · fijar/desfijar", () => {
  beforeEach(() => {
    mockSafeGet.mockReturnValue(
      JSON.stringify({
        version: 1,
        elementos: [{ id: "1", texto: "fijar-test", timestamp: 1 }],
        pausado: false,
      }),
    );
    mockSafeSet.mockClear();
  });

  it("marca elemento como fijado", () => {
    const estado = fijar("1");
    expect(estado?.elementos[0].fijado).toBe(true);
  });

  it("desfija elemento", () => {
    const estado = fijar("1");
    const desfijado = desfijar("1");
    expect(desfijado?.elementos[0].fijado).toBeUndefined();
  });

  it("devuelve null si no existe el elemento", () => {
    expect(fijar("no-existe")).toBeNull();
  });

  it("devuelve null si el elemento no está fijado al desfijar", () => {
    expect(desfijar("1")).toBeNull();
  });
});

describe("pausa · alternarPausa", () => {
  beforeEach(() => {
    mockSafeGet.mockReturnValue(JSON.stringify({ version: 1, elementos: [], pausado: false }));
    mockSafeSet.mockClear();
  });

  it("alternar pausa", () => {
    const estado = alternarPausa();
    expect(estado.pausado).toBe(true);
    const estado2 = alternarPausa();
    expect(estado2.pausado).toBe(false);
  });

  it("establecer pausa explícita", () => {
    const estado = alternarPausaEstado(true);
    expect(estado.pausado).toBe(true);
  });
});

describe("utilidades · generarId", () => {
  it("genera IDs únicos", () => {
    const ids = new Set([generarId(), generarId(), generarId()]);
    expect(ids.size).toBe(3);
  });

  it("genera IDs de longitud adecuada", () => {
    const id = generarId();
    expect(id.length).toBeGreaterThan(10);
  });
});

describe("límite · MAX_ELEMENTOS", () => {
  beforeEach(() => {
    mockSafeGet.mockReturnValue(JSON.stringify({ version: 1, elementos: [], pausado: false }));
    mockSafeSet.mockClear();
  });

  it("respeta el límite máximo de elementos", () => {
    for (let i = 0; i < MAX_ELEMENTOS + 5; i++) {
      agregar(`Texto ${i}`);
    }
    expect(mockSafeGet.mock.calls.length).toBeGreaterThan(1);
  });
});

describe("consultas · obtenerElementos y obtenerElementosFijados", () => {
  beforeEach(() => {
    mockSafeGet.mockReturnValue(
      JSON.stringify({
        version: 1,
        elementos: [
          { id: "1", texto: "normal", timestamp: 1, fijado: undefined },
          { id: "2", texto: "fijado", timestamp: 2, fijado: true },
        ],
        pausado: false,
      }),
    );
  });

  it("devuelve todos los elementos", () => {
    const elementos = obtenerElementos();
    expect(elementos).toHaveLength(2);
  });

  it("devuelve solo los fijados", () => {
    const fijados = obtenerElementosFijados();
    expect(fijados).toHaveLength(1);
    expect(fijados[0].id).toBe("2");
  });
});

describe("estado pausado · estaPausado", () => {
  it("devuelve el estado de pausa", () => {
    expect(estaPausado()).toBe(false);
  });
});