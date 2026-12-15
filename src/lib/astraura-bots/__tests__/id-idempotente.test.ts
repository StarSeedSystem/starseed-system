import { describe, expect, it } from "vitest";
import {
  idDeTarea,
  registrarEnvio,
  relojMock,
  almacenMock,
  type HashFunc,
} from "../id-idempotente";

describe("idDeTarea", () => {
  it("genera siempre el mismo id para mismos argumentos", () => {
    const sesion = "sesion-abc";
    const llamada = "consultar Usuario con filtro activo";

    const id1 = idDeTarea(sesion, llamada);
    const id2 = idDeTarea(sesion, llamada);

    expect(id1).toBe(id2);
    expect(id1).toHaveLength(32);
    expect(id1).toMatch(/^[0-9a-f]+$/);
  });

  it("genera ids diferentes para argumentos diferentes", () => {
    const id1 = idDeTarea("sesion1", "consultar usuarios");
    const id2 = idDeTarea("sesion1", "consultar productos");
    const id3 = idDeTarea("sesion2", "consultar usuarios");

    expect(id1).not.toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id2).not.toBe(id3);
  });

  it("el separador \\u0000 evita colisiones entre 'a'+'bc' y 'ab'+'c'", () => {
    const id1 = idDeTarea("a", "bc");
    const id2 = idDeTarea("ab", "c");

    expect(id1).not.toBe(id2);
  });

  it("el separador también evita colisiones con strings vacíos", () => {
    const id1 = idDeTarea("", "abc");
    const id2 = idDeTarea("abc", "");
    const id3 = idDeTarea("a", "bc");
    const id4 = idDeTarea("ab", "c");

    expect(id1).not.toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id1).not.toBe(id4);
    expect(id2).not.toBe(id3);
    expect(id2).not.toBe(id4);
    expect(id3).not.toBe(id4);
  });

  it("acepta una función hash inyectada", () => {
    const hashPersonalizado: HashFunc = (texto) => "test-hex-64-chars-12345678901234567890123456789012";
    const id = idDeTarea("s", "l", hashPersonalizado);
    expect(id).toBe("test-hex-64-chars-12345678901234567890123456789012");
  });
});

describe("registrarEnvio", () => {
  it("crea y guarda un nuevo id si no existe", () => {
    const indice = new Map<string, string>();
    const sesion = "sesion-test";
    const llamada = "acción única";

    const resultado = registrarEnvio(indice, sesion, llamada, () => "nuevo-id-123");

    expect(resultado).toBe("nuevo-id-123");
    expect(indice.get("sesion-test\u0000acción única")).toBe("nuevo-id-123");
  });

  it("devuelve el id existente sin llamar a crear si ya existe", () => {
    const indice = new Map<string, string>();
    const clave = "sesion-existe\u0000llamada";
    indice.set(clave, "id-existente-456");

    let creado = false;
    const resultado = registrarEnvio(indice, "sesion-existe", "llamada", () => {
      creado = true;
      return "nuevo-id";
    });

    expect(resultado).toBe("id-existente-456");
    expect(creado).toBe(false);
  });

  it("mantiene el mismo id para mismas sesion+llamada múltiples veces", () => {
    const indice = new Map<string, string>();

    registrarEnvio(indice, "s", "l", () => "id1");
    const resultado = registrarEnvio(indice, "s", "l", () => "id2");
    const resultado2 = registrarEnvio(indice, "s", "l", () => "id3");

    expect(resultado).toBe("id1");
    expect(resultado2).toBe("id1");
  });
});

describe("tope de 5000 entradas", () => {
  it("descarta la entrada más antigua cuando se supera el tope", () => {
    const indice = new Map<string, string>();

    for (let i = 0; i < 5001; i++) {
      registrarEnvio(indice, `sesion${i}`, `llamada${i}`, () => `id${i}`);
    }

    expect(indice.size).toBe(5000);
    expect(indice.has("sesion0\u0000llamada0")).toBe(false);
    expect(indice.has("sesion1\u0000llamada1")).toBe(true);
  });

  it("el orden de inserción determina qué entra primero", () => {
    const indice = new Map<string, string>();

    for (let i = 0; i < 5000; i++) {
      indice.set(`clave${i}`, `id${i}`);
    }

    expect(indice.has("clave0")).toBe(true);

    for (let i = 5000; i < 5002; i++) {
      registrarEnvio(indice, `sesion${i}`, `llamada${i}`, () => `id${i}`);
    }

    expect(indice.has("clave0")).toBe(false);
    expect(indice.size).toBe(5000);
  });
});

describe("id tiene 32 caracteres hex", () => {
  it("todos los ids generados tienen exactamente 32 caracteres hexadecimales", () => {
    const testCases = [
      ["sesion1", "llamada corta"],
      ["sesion-con-guiones-y-guiones", "llamada-mucho-larga-que-debe-ser-suficientemente-larga-para-probar"],
      ["", "sin-sesion"],
      ["sin-llamada", ""],
      ["a", "bc"],
      ["ab", "c"],
    ];

    for (const [sesion, llamada] of testCases) {
      const id = idDeTarea(sesion, llamada);
      expect(id).toHaveLength(32);
      expect(id).toMatch(/^[0-9a-f]{32}$/);
    }
  });
});

describe("relojMock y almacenMock", () => {
  it("relojMock devuelve un número", () => {
    const ahora = relojMock.ahora();
    expect(typeof ahora).toBe("number");
    expect(ahora).toBeGreaterThan(0);
  });

  it("almacenMock tiene un índice vacío inicialmente", () => {
    expect(almacenMock.indice.size).toBe(0);
  });

  it("almacenMock puede usarse con registrarEnvio", () => {
    const resultado = registrarEnvio(
      almacenMock.indice,
      "sesion-test",
      "llamada-test",
      () => "id-usado",
    );
    expect(resultado).toBe("id-usado");
    expect(almacenMock.indice.size).toBe(1);
  });

  it("registrarEnvio con almacenMock devuelve el mismo id para mismas claves", () => {
    almacenMock.indice.clear();
    const id1 = registrarEnvio(
      almacenMock.indice,
      "sesion-idem",
      "llamada-idem",
      () => "id-primero",
    );
    const id2 = registrarEnvio(
      almacenMock.indice,
      "sesion-idem",
      "llamada-idem",
      () => "id-segundo",
    );
    expect(id1).toBe("id-primero");
    expect(id2).toBe("id-primero");
  });
});