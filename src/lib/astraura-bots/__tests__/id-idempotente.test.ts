import { describe, expect, it } from "vitest";
import { fnv1a64, hashPorDefecto, idDeTarea, registrarEnvio } from "../id-idempotente";

describe("fnv1a64 (hash FNV-1a 64 bits)", () => {
  it("es determinista: misma entrada → mismo hash", () => {
    expect(fnv1a64("hola")).toBe(fnv1a64("hola"));
    expect(fnv1a64("")).toBe(fnv1a64(""));
    expect(fnv1a64("a")).not.toBe(fnv1a64("b"));
  });

  it("entradas distintas producen hashes distintos (incluye caso separador)", () => {
    expect(fnv1a64("a" + "\u0000" + "bc")).not.toBe(fnv1a64("ab" + "\u0000" + "c"));
  });

  it("hashPorDefecto es fnv1a64", () => {
    expect(hashPorDefecto("test")).toBe(fnv1a64("test"));
  });
});

describe("idDeTarea", () => {
  it("devuelve cadena hex de 32 caracteres", () => {
    const id = idDeTarea("sesion-1", "llamar-algo");
    expect(id).toHaveLength(32);
    expect(id).toMatch(/^[0-9a-f]{32}$/);
  });

  it("mismos argumentos → mismo id", () => {
    const id1 = idDeTarea("sesion-1", "llamar-algo");
    const id2 = idDeTarea("sesion-1", "llamar-algo");
    expect(id1).toBe(id2);
  });

  it("argumentos distintos → ids distintos", () => {
    const id1 = idDeTarea("sesion-1", "llamar-algo");
    const id2 = idDeTarea("sesion-2", "llamar-algo");
    const id3 = idDeTarea("sesion-1", "otra-llamada");
    expect(id1).not.toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id2).not.toBe(id3);
  });

  it("el separador nulo evita colisiones 'a'+'bc' vs 'ab'+'c'", () => {
    const id1 = idDeTarea("a", "bc");
    const id2 = idDeTarea("ab", "c");
    expect(id1).not.toBe(id2);
  });

  it("funciona con hash inyectado personalizado", () => {
    const hashPersonalizado = (t: string) => BigInt(t.length) * BigInt(2);
    const id1 = idDeTarea("x", "y", hashPersonalizado);
    const id2 = idDeTarea("x", "y", hashPersonalizado);
    expect(id1).toBe(id2);
    expect(id1).toHaveLength(32);
  });
});

describe("registrarEnvio", () => {
  it("si el id ya existe, devuelve el existente SIN llamar a crear", () => {
    const indice = new Map<string, string>();
    let llamadasCrear = 0;
    const crear = () => { llamadasCrear++; return `creado-${llamadasCrear}`; };

    const id1 = registrarEnvio(indice, "s1", "llamada", crear);
    const id2 = registrarEnvio(indice, "s1", "llamada", crear);

    expect(id1).toBe(id2);
    expect(llamadasCrear).toBe(1);
  });

  it("si no existe, llama a crear, guarda y devuelve el nuevo id", () => {
    const indice = new Map<string, string>();
    let llamadasCrear = 0;
    const crear = () => { llamadasCrear++; return `creado-${llamadasCrear}`; };

    const id = registrarEnvio(indice, "s1", "llamada", crear);

    expect(llamadasCrear).toBe(1);
    expect(id).toBe("creado-1");
    expect(indice.size).toBe(1);
  });

  it("dos envíos iguales llaman a crear una sola vez", () => {
    const indice = new Map<string, string>();
    let llamadasCrear = 0;
    const crear = () => { llamadasCrear++; return `id-${llamadasCrear}`; };

    registrarEnvio(indice, "s1", "llamada", crear);
    registrarEnvio(indice, "s1", "llamada", crear);
    registrarEnvio(indice, "s1", "llamada", crear);

    expect(llamadasCrear).toBe(1);
  });

  it("envíos distintos llaman a crear cada uno", () => {
    const indice = new Map<string, string>();
    let llamadasCrear = 0;
    const crear = () => { llamadasCrear++; return `id-${llamadasCrear}`; };

    registrarEnvio(indice, "s1", "llamada-1", crear);
    registrarEnvio(indice, "s1", "llamada-2", crear);
    registrarEnvio(indice, "s2", "llamada-1", crear);

    expect(llamadasCrear).toBe(3);
  });

  it("tope de 5000: descarta la más antigua (FIFO)", () => {
    const indice = new Map<string, string>();
    let contador = 0;
    const crear = () => { contador++; return `id-${contador}`; };

    for (let i = 0; i < 5000; i++) {
      registrarEnvio(indice, `s${i}`, `llamada-${i}`, crear);
    }
    expect(indice.size).toBe(5000);

    registrarEnvio(indice, "snueva", "llamada-nueva", crear);
    expect(indice.size).toBe(5000);

    const primeraClave = indice.keys().next().value;
    expect(primeraClave).not.toBe(idDeTarea("s0", "llamada-0"));
  });

  it("funciona con hash inyectado personalizado", () => {
    const indice = new Map<string, string>();
    const hashPersonalizado = (t: string) => BigInt(t.length);
    let llamadasCrear = 0;
    const crear = () => { llamadasCrear++; return `id-${llamadasCrear}`; };

    registrarEnvio(indice, "x", "y", crear, hashPersonalizado);
    const id2 = registrarEnvio(indice, "x", "y", crear, hashPersonalizado);

    expect(llamadasCrear).toBe(1);
    expect(id2).toBe("id-1");
  });
});
