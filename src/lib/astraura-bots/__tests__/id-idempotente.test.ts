import { describe, expect, it } from "vitest";
import { idDeTarea, registrarEnvio, tipoIndiceIdempotente } from "../id-idempotente";

const SESION = "sesion-abc";
const LLAMADA = "llamar-algo";

describe("idDeTarea", () => {
  it("mismos argumentos producen el mismo id", () => {
    const id1 = idDeTarea(SESION, LLAMADA);
    const id2 = idDeTarea(SESION, LLAMADA);
    expect(id1).toBe(id2);
  });

  it("argumentos distintos producen ids distintos", () => {
    const id1 = idDeTarea(SESION, LLAMADA);
    const id2 = idDeTarea("otra-sesion", LLAMADA);
    const id3 = idDeTarea(SESION, "otra-llamada");
    expect(id1).not.toBe(id2);
    expect(id1).not.toBe(id3);
  });

  it("el separador evita colisiones a+b+c vs ab+c", () => {
    const id1 = idDeTarea("a", "bc");
    const id2 = idDeTarea("ab", "c");
    expect(id1).not.toBe(id2);
  });

  it("el id tiene 32 caracteres hexadecimales", () => {
    const id = idDeTarea(SESION, LLAMADA);
    expect(id).toHaveLength(32);
    expect(id).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe("registrarEnvio", () => {
  it("si ya existe devuelve el id existente SIN llamar a crear", () => {
    const indice = new Map<string, string>();
    const existente = "abcdef1234567890abcdef1234567890";
    indice.set(`${SESION}\u0000${LLAMADA}`, existente);

    let crearLlamado = false;
    const id = registrarEnvio(indice, SESION, LLAMADA, () => {
      crearLlamado = true;
      return "nuevo-id-que-no-debe-usarse";
    });

    expect(id).toBe(existente);
    expect(crearLlamado).toBe(false);
  });

  it("si no existe, llama a crear, guarda y devuelve el nuevo id", () => {
    const indice = new Map<string, string>();
    const nuevoId = "11111111111111111111111111111111";

    const id = registrarEnvio(indice, SESION, LLAMADA, () => nuevoId);

    expect(id).toBe(nuevoId);
    expect(indice.get(`${SESION}\u0000${LLAMADA}`)).toBe(nuevoId);
  });

  it("tope de 5000 entradas: descarta la más antigua", () => {
    const indice = new Map<string, string>();

    for (let i = 0; i < 5000; i++) {
      registrarEnvio(indice, `sesion-${i}`, `llamada-${i}`, () => `id-${i}`);
    }
    expect(indice.size).toBe(5000);

    registrarEnvio(indice, "nueva-sesion", "nueva-llamada", () => "nuevo-id");
    expect(indice.size).toBe(5000);

    expect(indice.has("sesion-0\u0000llamada-0")).toBe(false);
    expect(indice.has("nueva-sesion\u0000nueva-llamada")).toBe(true);
  });
});

describe("tipoIndiceIdempotente", () => {
  it("exporta el tipo para uso externo", () => {
    const indice: tipoIndiceIdempotente = new Map();
    indice.set("clave", "valor");
    expect(indice.get("clave")).toBe("valor");
  });
});