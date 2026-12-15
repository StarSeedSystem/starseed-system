import { describe, expect, it } from "vitest";
import { idDeTarea, registrarEnvio, type HashFn } from "../id-idempotente";

describe("idDeTarea", () => {
  it("mismos argumentos → mismo id", () => {
    const id1 = idDeTarea("sesion-1", "llamar-api");
    const id2 = idDeTarea("sesion-1", "llamar-api");
    expect(id1).toBe(id2);
  });

  it("argumentos distintos → ids distintos", () => {
    const id1 = idDeTarea("sesion-1", "llamar-api");
    const id2 = idDeTarea("sesion-2", "llamar-api");
    const id3 = idDeTarea("sesion-1", "otra-llamada");
    expect(id1).not.toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id2).not.toBe(id3);
  });

  it("el separador evita colisiones 'a'+'bc' vs 'ab'+'c'", () => {
    const id1 = idDeTarea("a", "bc");
    const id2 = idDeTarea("ab", "c");
    expect(id1).not.toBe(id2);
  });

  it("el id tiene 32 caracteres hexadecimales", () => {
    const id = idDeTarea("test", "llamada");
    expect(id).toMatch(/^[0-9a-f]{32}$/);
  });

  it("función hash inyectada: usa la función proporcionada", () => {
    const hashPersonalizada: HashFn = (texto) => "abcdef0123456789abcdef0123456789";
    const id = idDeTarea("sesion", "llamada", hashPersonalizada);
    expect(id).toBe("abcdef0123456789abcdef0123456789");
  });
});

describe("registrarEnvio", () => {
  it("primer envío llama a crear y guarda el id", () => {
    const indice = new Map<string, string>();
    let creaciones = 0;
    const id = registrarEnvio(indice, "sesion-1", "llamar-api", () => {
      creaciones++;
      return "id-creado-1";
    });
    expect(id).toBe("id-creado-1");
    expect(creaciones).toBe(1);
    expect(indice.size).toBe(1);
  });

  it("segundo envío igual devuelve el id existente SIN llamar a crear", () => {
    const indice = new Map<string, string>();
    let creaciones = 0;
    const crear = () => {
      creaciones++;
      return "id-creado-" + creaciones;
    };
    const id1 = registrarEnvio(indice, "sesion-1", "llamar-api", crear);
    const id2 = registrarEnvio(indice, "sesion-1", "llamar-api", crear);
    expect(id1).toBe(id2);
    expect(creaciones).toBe(1);
  });

  it("envíos distintos llaman a crear cada uno", () => {
    const indice = new Map<string, string>();
    let creaciones = 0;
    const crear = () => {
      creaciones++;
      return "id-" + creaciones;
    };
    registrarEnvio(indice, "sesion-1", "llamada-1", crear);
    registrarEnvio(indice, "sesion-1", "llamada-2", crear);
    registrarEnvio(indice, "sesion-2", "llamada-1", crear);
    expect(creaciones).toBe(3);
    expect(indice.size).toBe(3);
  });

  it("tope de 5000 entradas: se descarta la más antigua", () => {
    const indice = new Map<string, string>();
    for (let i = 0; i < 5001; i++) {
      registrarEnvio(indice, `sesion-${i}`, `llamada-${i}`, () => `id-${i}`);
    }
    expect(indice.size).toBe(5000);
    const claveAntigua = idDeTarea("sesion-0", "llamada-0");
    const claveNueva = idDeTarea("sesion-5000", "llamada-5000");
    expect(indice.has(claveAntigua)).toBe(false);
    expect(indice.has(claveNueva)).toBe(true);
  });

  it("el índice usa el id computado como clave y el id creado como valor", () => {
    const indice = new Map<string, string>();
    const idCreado = "mi-id-creado";
    registrarEnvio(indice, "s", "l", () => idCreado);
    const clave = idDeTarea("s", "l");
    expect(indice.get(clave)).toBe(idCreado);
  });
});
